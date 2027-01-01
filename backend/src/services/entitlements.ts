import { PoolClient } from 'pg';
import { withRoleTx } from '../db/pool.js';
import { signEntitlementToken } from '../utils/security.js';

export interface ActiveEntitlement {
  tier: 'free' | 'plus';
  source: string;
  startsAt: string | null;
  expiresAt: string | null;
  status: string;
  autoRenew: boolean;
  signedToken: ReturnType<typeof signEntitlementToken>;
}

export async function getEffectiveEntitlement(
  userId: string,
  client?: PoolClient
): Promise<ActiveEntitlement> {
  const exec = async (c: PoolClient) => {
    const { rows } = await c.query(
      `SELECT id, tier, source, starts_at, expires_at, status, auto_renew
       FROM entitlements
       WHERE user_id = $1
         AND tier = 'plus'
         AND status IN ('active', 'grace')
         AND expires_at > NOW()
       ORDER BY expires_at DESC
       LIMIT 1`,
      [userId]
    );

    if (rows.length > 0) {
      const e = rows[0];
      const expiresAt = new Date(e.expires_at);
      return {
        tier: 'plus' as const,
        source: e.source as string,
        startsAt: new Date(e.starts_at).toISOString(),
        expiresAt: expiresAt.toISOString(),
        status: e.status as string,
        autoRenew: Boolean(e.auto_renew),
        signedToken: signEntitlementToken(userId, 'plus', e.source, expiresAt),
      };
    }

    return {
      tier: 'free' as const,
      source: 'default_free',
      startsAt: null,
      expiresAt: null,
      status: 'active',
      autoRenew: false,
      signedToken: signEntitlementToken(userId, 'free', 'default_free', null),
    };
  };

  if (client) return exec(client);
  return withRoleTx('system', userId, exec);
}

export interface OfferEvaluationInput {
  planCode: string;
  baseAmountMinor: number;
  userId: string | null;
  userEmail: string | null;
  promoCode?: string | null;
  channel: 'web' | 'play_billing';
}

export interface EvaluatedOffer {
  offerId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  badgeAr: string;
  badgeEn: string;
  benefitType: 'percent_off' | 'fixed_off' | 'bonus_days';
  benefitValue: number;
  discountAmountMinor: number;
  finalAmountMinor: number;
  bonusDays: number;
  endsAt: string;
  remainingQuota: number | null;
  reservationTtlMinutes: number;
}

/**
 * Evaluates all active web offers server-side (even if scheduled jobs are stopped).
 * Overlap rule: highest priority (lowest priority integer), then lowest final price, never below 0.
 * NEVER uses user spending history for targeting.
 */
export async function evaluateBestOffer(
  input: OfferEvaluationInput
): Promise<EvaluatedOffer | null> {
  return withRoleTx('system', input.userId, async (client) => {
    // Expire overdue reservations first so remaining quota is accurate
    await client.query(
      `UPDATE offer_reservations
       SET status = 'expired', updated_at = NOW()
       WHERE status = 'active' AND expires_at <= NOW()`
    );

    // Determine user's subscription audience status (never spending!)
    let userTier: 'new' | 'free' | 'plus' | 'expired' = 'new';
    if (input.userId) {
      const entRes = await client.query(
        `SELECT status, expires_at FROM entitlements WHERE user_id = $1 AND tier = 'plus' ORDER BY expires_at DESC LIMIT 1`,
        [input.userId]
      );
      if (entRes.rows.length === 0) {
        userTier = 'free';
      } else {
        const latest = entRes.rows[0];
        if (latest.status === 'active' && new Date(latest.expires_at) > new Date()) {
          userTier = 'plus';
        } else {
          userTier = 'expired';
        }
      }
    }

    const { rows: offers } = await client.query(
      `SELECT o.*,
              (SELECT COUNT(*)::int FROM offer_redemptions r WHERE r.offer_id = o.id) AS consumed_count,
              (SELECT COUNT(*)::int FROM offer_reservations rv WHERE rv.offer_id = o.id AND rv.status = 'active' AND rv.expires_at > NOW()) AS reserved_count
       FROM offers o
       WHERE o.channel = $1
         AND o.status = 'active'
         AND NOW() >= o.starts_at
         AND NOW() < o.ends_at`,
      [input.channel]
    );

    const eligible: Array<EvaluatedOffer & { priority: number }> = [];

    for (const o of offers) {
      // Plan match
      const targetPlans: string[] = o.target_plan_codes || [];
      if (targetPlans.length > 0 && !targetPlans.includes(input.planCode)) {
        continue;
      }

      // Promo code check
      if (o.promo_code && o.promo_code.trim() !== '') {
        if (!input.promoCode || input.promoCode.trim().toUpperCase() !== o.promo_code.trim().toUpperCase()) {
          continue;
        }
      }

      // Audience check
      if (o.audience_type === 'free_only' && input.userId && userTier !== 'free' && userTier !== 'new') {
        continue;
      }
      if (o.audience_type === 'expired_only' && userTier !== 'expired') {
        continue;
      }
      if (o.audience_type === 'all_new' && input.userId && userTier !== 'free' && userTier !== 'new') {
        continue;
      }
      if (o.audience_type === 'allowlist') {
        const allow: string[] = (o.allowlist_emails || []).map((e: string) => e.toLowerCase());
        if (!input.userEmail || !allow.includes(input.userEmail.toLowerCase())) {
          continue;
        }
      }

      // Total quota check
      let remainingQuota: number | null = null;
      if (o.max_total_redemptions !== null) {
        const used = Number(o.consumed_count) + Number(o.reserved_count);
        remainingQuota = Math.max(0, Number(o.max_total_redemptions) - used);
        if (remainingQuota <= 0) continue;
      }

      // Per-account limit check
      if (input.userId) {
        const { rows: uUsed } = await client.query(
          `SELECT
            (SELECT COUNT(*)::int FROM offer_redemptions WHERE offer_id = $1 AND user_id = $2) +
            (SELECT COUNT(*)::int FROM offer_reservations WHERE offer_id = $1 AND user_id = $2 AND status = 'active' AND expires_at > NOW()) AS cnt`,
          [o.id, input.userId]
        );
        if (Number(uUsed[0].cnt) >= Number(o.max_per_account)) {
          continue;
        }
      }

      // Calculate integer discount (strict integer math, never float, never < 0)
      let discountAmountMinor = 0;
      let bonusDays = 0;
      const benefitVal = Number(o.benefit_value);
      if (o.benefit_type === 'percent_off') {
        discountAmountMinor = Math.floor((input.baseAmountMinor * benefitVal) / 100);
      } else if (o.benefit_type === 'fixed_off') {
        discountAmountMinor = Math.min(input.baseAmountMinor, benefitVal);
      } else if (o.benefit_type === 'bonus_days') {
        bonusDays = benefitVal;
      }
      const finalAmountMinor = Math.max(0, input.baseAmountMinor - discountAmountMinor);

      eligible.push({
        offerId: o.id,
        code: o.code,
        nameAr: o.name_ar,
        nameEn: o.name_en,
        badgeAr: o.badge_ar || '',
        badgeEn: o.badge_en || '',
        benefitType: o.benefit_type,
        benefitValue: benefitVal,
        discountAmountMinor,
        finalAmountMinor,
        bonusDays,
        endsAt: new Date(o.ends_at).toISOString(),
        remainingQuota,
        reservationTtlMinutes: Number(o.reservation_ttl_minutes),
        priority: Number(o.priority),
      });
    }

    if (eligible.length === 0) return null;

    // Overlap rule: priority ascending (lower = higher priority), then lowest final price
    eligible.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      if (a.finalAmountMinor !== b.finalAmountMinor) return a.finalAmountMinor - b.finalAmountMinor;
      return b.bonusDays - a.bonusDays;
    });

    const { priority: _p, ...best } = eligible[0];
    return best;
  });
}
