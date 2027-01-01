import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { appPool, withRoleTx } from '../db/pool.js';
import { authenticate, requireAdmin, requireRecentReauth } from '../middleware/auth.js';
import {
  encryptSecret,
  escapeCsvCell,
  generateBase32Secret,
  sanitizePlainText,
} from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';

export const adminRouter = Router();

adminRouter.use(authenticate);

// ============================================================================
// 1. DASHBOARD KPIs (Date-range selectable + explicit conversion denominator)
// ============================================================================
adminRouter.get(
  '/dashboard',
  requireAdmin(['owner', 'support', 'marketer', 'accountant']),
  async (req, res) => {
    const days = Math.min(365, Math.max(1, Number(req.query.days || 30)));
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const data = await withRoleTx(req.auth!.adminRole!, req.auth!.userId, async (c) => {
      const [
        usersTotal,
        newUsersInPeriod,
        activePlusUsers,
        pendingPayments,
        revenueByCurrency,
        refundsByCurrency,
        expensesByCurrency,
        openTickets,
        activeOffers,
        paidUsersInPeriod,
      ] = await Promise.all([
        c.query('SELECT COUNT(*)::int AS cnt FROM profiles WHERE deleted_at IS NULL'),
        c.query('SELECT COUNT(*)::int AS cnt FROM profiles WHERE deleted_at IS NULL AND created_at >= $1', [since]),
        c.query("SELECT COUNT(DISTINCT user_id)::int AS cnt FROM entitlements WHERE tier = 'plus' AND status = 'active' AND expires_at > NOW()"),
        c.query("SELECT COUNT(*)::int AS cnt FROM orders WHERE status = 'awaiting_review'"),
        c.query(
          `SELECT currency_code,
                  COALESCE(SUM(gross_amount_minor), 0)::bigint AS gross_minor,
                  COALESCE(SUM(fee_amount_minor), 0)::bigint AS fee_minor,
                  COALESCE(SUM(net_amount_minor), 0)::bigint AS net_minor,
                  COUNT(*)::int AS payment_count
           FROM payments
           WHERE collected_at >= $1
           GROUP BY currency_code`,
          [since]
        ),
        c.query(
          `SELECT currency_code, COALESCE(SUM(amount_minor), 0)::bigint AS refunded_minor
           FROM refunds
           WHERE refunded_at >= $1
           GROUP BY currency_code`,
          [since]
        ),
        c.query(
          `SELECT currency_code, COALESCE(SUM(amount_minor), 0)::bigint AS opex_minor
           FROM operational_expenses
           WHERE incurred_date >= $1::date
           GROUP BY currency_code`,
          [since]
        ),
        c.query("SELECT COUNT(*)::int AS cnt FROM support_tickets WHERE status IN ('open', 'in_progress')"),
        c.query("SELECT COUNT(*)::int AS cnt FROM offers WHERE status = 'active' AND NOW() >= starts_at AND NOW() < ends_at"),
        c.query(
          `SELECT COUNT(DISTINCT p.user_id)::int AS cnt
           FROM payments p
           JOIN profiles pr ON pr.id = p.user_id
           WHERE pr.created_at >= $1`,
          [since]
        ),
      ]);

      const denom = Number(newUsersInPeriod.rows[0].cnt);
      const numer = Number(paidUsersInPeriod.rows[0].cnt);
      const conversionRatePct = denom > 0 ? Number(((numer / denom) * 100).toFixed(2)) : 0;

      return {
        periodDays: days,
        since: since.toISOString(),
        usersTotal: Number(usersTotal.rows[0].cnt),
        newUsersInPeriod: denom,
        activePlusUsers: Number(activePlusUsers.rows[0].cnt),
        pendingPaymentsCount: Number(pendingPayments.rows[0].cnt),
        openTicketsCount: Number(openTickets.rows[0].cnt),
        activeOffersCount: Number(activeOffers.rows[0].cnt),
        revenueByCurrency: revenueByCurrency.rows,
        refundsByCurrency: refundsByCurrency.rows,
        expensesByCurrency: expensesByCurrency.rows,
        conversionRate: {
          ratePercent: conversionRatePct,
          numerator: numer,
          denominator: denom,
          definitionAr: `المستخدمون الذين دفعوا خلال آخر ${days} يوماً ÷ إجمالي المسجلين الجدد خلال نفس الفترة (${denom})`,
        },
      };
    });

    res.json(data);
  }
);

// ============================================================================
// 2. USERS MANAGEMENT (Strictly NO balances, transactions, notes, or impersonation!)
// ============================================================================
adminRouter.get(
  '/users',
  requireAdmin(['owner', 'support', 'accountant']),
  async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));
    const offset = (page - 1) * pageSize;

    const result = await withRoleTx(req.auth!.adminRole!, req.auth!.userId, async (c) => {
      const whereClause = q
        ? `WHERE p.deleted_at IS NULL AND (LOWER(p.email) LIKE $1 OR p.id::text LIKE $1 OR LOWER(p.full_name) LIKE $1)`
        : `WHERE p.deleted_at IS NULL`;
      const params = q ? [`%${q}%`, pageSize, offset] : [pageSize, offset];
      const limitOffset = q ? `LIMIT $2 OFFSET $3` : `LIMIT $1 OFFSET $2`;

      const countRes = await c.query(
        `SELECT COUNT(*)::int AS total FROM profiles p ${whereClause}`,
        q ? [`%${q}%`] : []
      );
      const listRes = await c.query(
        `SELECT p.id, p.email, p.full_name, p.locale, p.default_currency,
                p.email_verified, p.cloud_suspended, p.cloud_suspended_reason,
                p.last_active_approx, p.created_at,
                ar.role AS admin_role,
                (SELECT e.tier FROM entitlements e WHERE e.user_id = p.id AND e.tier = 'plus' AND e.status = 'active' AND e.expires_at > NOW() ORDER BY e.expires_at DESC LIMIT 1) AS active_tier,
                (SELECT e.source FROM entitlements e WHERE e.user_id = p.id AND e.tier = 'plus' AND e.status = 'active' AND e.expires_at > NOW() ORDER BY e.expires_at DESC LIMIT 1) AS active_source,
                (SELECT e.expires_at FROM entitlements e WHERE e.user_id = p.id AND e.tier = 'plus' AND e.status = 'active' AND e.expires_at > NOW() ORDER BY e.expires_at DESC LIMIT 1) AS active_expires_at,
                (SELECT COUNT(*)::int FROM devices d WHERE d.user_id = p.id AND d.revoked_at IS NULL) AS active_devices_count,
                (SELECT COUNT(*)::int FROM support_tickets t WHERE t.user_id = p.id) AS tickets_count
         FROM profiles p
         LEFT JOIN admin_roles ar ON ar.user_id = p.id
         ${whereClause}
         ORDER BY p.created_at DESC
         ${limitOffset}`,
        params
      );

      return {
        total: Number(countRes.rows[0].total),
        page,
        pageSize,
        users: listRes.rows.map((u) => ({
          ...u,
          active_tier: u.active_tier || 'free',
        })),
      };
    });

    res.json(result);
  }
);

adminRouter.get(
  '/users/:id',
  requireAdmin(['owner', 'support', 'accountant']),
  async (req, res) => {
    const userId = req.params.id;
    const detail = await withRoleTx(req.auth!.adminRole!, req.auth!.userId, async (c) => {
      const uRes = await c.query(
        `SELECT p.id, p.email, p.full_name, p.locale, p.default_currency,
                p.email_verified, p.cloud_suspended, p.cloud_suspended_reason,
                p.last_active_approx, p.created_at, ar.role AS admin_role
         FROM profiles p
         LEFT JOIN admin_roles ar ON ar.user_id = p.id
         WHERE p.id = $1`,
        [userId]
      );
      if (uRes.rows.length === 0) return null;

      const [devices, entitlements, grants, tickets] = await Promise.all([
        c.query(
          'SELECT id, device_name, platform, app_version, channel, last_seen_at, revoked_at FROM devices WHERE user_id = $1 ORDER BY last_seen_at DESC',
          [userId]
        ),
        c.query(
          'SELECT id, tier, source, starts_at, expires_at, status, auto_renew, revoked_reason, created_at FROM entitlements WHERE user_id = $1 ORDER BY created_at DESC',
          [userId]
        ),
        c.query(
          'SELECT id, entitlement_id, days_granted, reason, granted_by, revoked_at, revoke_reason, created_at FROM owner_grants WHERE user_id = $1 ORDER BY created_at DESC',
          [userId]
        ),
        c.query(
          'SELECT id, ticket_number, subject, status, created_at FROM support_tickets WHERE user_id = $1 ORDER BY created_at DESC',
          [userId]
        ),
      ]);

      return {
        user: uRes.rows[0],
        devices: devices.rows,
        entitlements: entitlements.rows,
        grants: grants.rows,
        tickets: tickets.rows,
        privacyNotice: 'البيانات المالية الشخصية (الأرصدة، الحركات، الملاحظات) محجوبة تماماً عن لوحة الإدارة بسياسات قاعدة البيانات.',
      };
    });

    if (!detail) {
      res.status(404).json({ error: 'USER_NOT_FOUND' });
      return;
    }
    res.json(detail);
  }
);

// Suspend or Restore Cloud Access (explicitly distinct from store billing cancellation!)
adminRouter.post(
  '/users/:id/cloud-access',
  requireAdmin(['owner']),
  requireRecentReauth,
  async (req, res) => {
    const suspend = Boolean(req.body?.suspend);
    const reason = sanitizePlainText(String(req.body?.reason || ''));
    if (!reason || reason.length < 3) {
      res.status(400).json({ error: 'REASON_REQUIRED', message: 'يجب توثيق سبب الإجراء.' });
      return;
    }
    await appPool.query(
      `UPDATE profiles SET cloud_suspended = $1, cloud_suspended_reason = $2, updated_at = NOW() WHERE id = $3`,
      [suspend, suspend ? reason : null, req.params.id]
    );
    if (suspend) {
      await appPool.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
        req.params.id,
      ]);
    }
    await writeAuditLog({
      actorId: req.auth!.userId,
      actorRole: req.auth!.adminRole!,
      action: suspend ? 'suspend_cloud_access' : 'restore_cloud_access',
      targetType: 'user',
      targetId: req.params.id,
      reason,
      result: 'success',
      diff: { cloud_suspended: suspend, note: 'Does NOT cancel external store billing subscriptions' },
      ipAddress: req.ip,
    });
    res.json({
      updated: true,
      cloudSuspended: suspend,
      noticeAr: 'تم تحديث الوصول السحابي فقط؛ هذا الإجراء لا يلغي فوترة المتجر إن وجدت ولا يحذف بيانات جهاز المستخدم.',
    });
  }
);

// Revoke all sessions for a user
adminRouter.post(
  '/users/:id/revoke-sessions',
  requireAdmin(['owner', 'support']),
  async (req, res) => {
    const reason = sanitizePlainText(String(req.body?.reason || 'طلب أمان من الإدارة'));
    await appPool.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [
      req.params.id,
    ]);
    await writeAuditLog({
      actorId: req.auth!.userId,
      actorRole: req.auth!.adminRole!,
      action: 'revoke_user_sessions',
      targetType: 'user',
      targetId: req.params.id,
      reason,
      result: 'success',
      ipAddress: req.ip,
    });
    res.json({ revoked: true });
  }
);

// Send password reset link to a user
adminRouter.post(
  '/users/:id/send-reset',
  requireAdmin(['owner', 'support']),
  async (req, res) => {
    const token = crypto.randomBytes(24).toString('hex');
    const { rows } = await appPool.query(
      `UPDATE profiles
       SET password_reset_token = $1, password_reset_expires_at = NOW() + INTERVAL '1 hour'
       WHERE id = $2 RETURNING email`,
      [token, req.params.id]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'USER_NOT_FOUND' });
      return;
    }
    await appPool.query(
      'INSERT INTO mail_outbox (to_email, subject, body_text, token_preview) VALUES ($1,$2,$3,$4)',
      [rows[0].email, 'رابط استعادة كلمة المرور — باقي', `رمز الاستعادة: ${token}`, token]
    );
    await writeAuditLog({
      actorId: req.auth!.userId,
      actorRole: req.auth!.adminRole!,
      action: 'send_password_reset',
      targetType: 'user',
      targetId: req.params.id,
      reason: String(req.body?.reason || 'Support request'),
      result: 'success',
      ipAddress: req.ip,
    });
    res.json({ sent: true });
  }
);

// Grant Free Days (Owner ONLY, documented reason, tracked separately from revenue!)
adminRouter.post(
  '/users/:id/grant-days',
  requireAdmin(['owner']),
  requireRecentReauth,
  async (req, res) => {
    const days = Number(req.body?.days);
    const reason = sanitizePlainText(String(req.body?.reason || ''));
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      res.status(400).json({ error: 'INVALID_DAYS', message: 'عدد الأيام يجب أن يكون بين 1 و365.' });
      return;
    }
    if (reason.length < 3) {
      res.status(400).json({ error: 'REASON_REQUIRED', message: 'يرجى كتابة سبب المنحة.' });
      return;
    }

    const result = await withRoleTx('owner', req.auth!.userId, async (c) => {
      const cur = await c.query(
        `SELECT MAX(expires_at) AS max_exp FROM entitlements
         WHERE user_id = $1 AND tier = 'plus' AND status = 'active' AND expires_at > NOW()`,
        [req.params.id]
      );
      const baseStart = cur.rows[0]?.max_exp ? new Date(cur.rows[0].max_exp) : new Date();
      const startsAt = baseStart > new Date() ? baseStart : new Date();
      const expiresAt = new Date(startsAt.getTime() + days * 24 * 60 * 60 * 1000);

      const entRes = await c.query(
        `INSERT INTO entitlements (user_id, tier, source, starts_at, expires_at, status, auto_renew)
         VALUES ($1, 'plus', 'owner_grant', $2, $3, 'active', FALSE) RETURNING id`,
        [req.params.id, startsAt, expiresAt]
      );
      const grantRes = await c.query(
        `INSERT INTO owner_grants (user_id, entitlement_id, days_granted, reason, granted_by)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [req.params.id, entRes.rows[0].id, days, reason, req.auth!.userId]
      );
      await writeAuditLog(
        {
          actorId: req.auth!.userId,
          actorRole: 'owner',
          action: 'grant_free_days',
          targetType: 'user',
          targetId: req.params.id,
          reason,
          result: 'success',
          diff: { days, expiresAt: expiresAt.toISOString(), grantId: grantRes.rows[0].id },
          ipAddress: req.ip,
        },
        c
      );
      return grantRes.rows[0];
    });

    res.status(201).json({ grant: result });
  }
);

// Revoke an Owner Grant ONLY (never touches paid subscriptions!)
adminRouter.post(
  '/grants/:grantId/revoke',
  requireAdmin(['owner']),
  requireRecentReauth,
  async (req, res) => {
    const reason = sanitizePlainText(String(req.body?.reason || ''));
    if (reason.length < 3) {
      res.status(400).json({ error: 'REASON_REQUIRED' });
      return;
    }
    const revoked = await withRoleTx('owner', req.auth!.userId, async (c) => {
      const g = await c.query('SELECT * FROM owner_grants WHERE id = $1 AND revoked_at IS NULL', [
        req.params.grantId,
      ]);
      if (g.rows.length === 0) return null;
      await c.query(
        'UPDATE owner_grants SET revoked_by = $1, revoked_at = NOW(), revoke_reason = $2 WHERE id = $3',
        [req.auth!.userId, reason, req.params.grantId]
      );
      await c.query(
        `UPDATE entitlements SET status = 'revoked', revoked_reason = $1, updated_at = NOW()
         WHERE id = $2 AND source = 'owner_grant'`,
        [reason, g.rows[0].entitlement_id]
      );
      await writeAuditLog(
        {
          actorId: req.auth!.userId,
          actorRole: 'owner',
          action: 'revoke_owner_grant',
          targetType: 'owner_grant',
          targetId: req.params.grantId,
          reason,
          result: 'success',
          ipAddress: req.ip,
        },
        c
      );
      return g.rows[0];
    });
    if (!revoked) {
      res.status(404).json({ error: 'GRANT_NOT_FOUND' });
      return;
    }
    res.json({ revoked: true });
  }
);

// ============================================================================
// 3. STAFF & RBAC ROLES (Owner ONLY; blocks self-escalation & deleting last owner)
// ============================================================================
adminRouter.get('/staff', requireAdmin(['owner']), async (_req, res) => {
  const { rows } = await appPool.query(
    `SELECT ar.user_id, p.email, p.full_name, ar.role, ar.totp_enabled, ar.created_at
     FROM admin_roles ar
     JOIN profiles p ON p.id = ar.user_id
     ORDER BY ar.created_at ASC`
  );
  res.json({ staff: rows });
});

adminRouter.post('/staff', requireAdmin(['owner']), requireRecentReauth, async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    fullName: z.string().min(2).max(120),
    role: z.enum(['owner', 'support', 'marketer', 'accountant']),
    tempPassword: z.string().min(10).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
    return;
  }
  const email = parsed.data.email.trim().toLowerCase();
  const totpSecret = generateBase32Secret();
  const totpEnc = encryptSecret(totpSecret);

  // Check if profile exists, else create
  let userId: string;
  const existing = await appPool.query('SELECT id FROM profiles WHERE email = $1', [email]);
  let generatedPassword: string | null = null;
  if (existing.rows.length > 0) {
    userId = existing.rows[0].id;
  } else {
    generatedPassword = parsed.data.tempPassword || crypto.randomBytes(9).toString('base64url');
    const hash = await bcrypt.hash(generatedPassword, 10);
    const created = await appPool.query(
      `INSERT INTO profiles (email, password_hash, full_name, email_verified)
       VALUES ($1, $2, $3, TRUE) RETURNING id`,
      [email, hash, parsed.data.fullName]
    );
    userId = created.rows[0].id;
  }

  // Prevent self-escalation / self-role-change
  if (userId === req.auth!.userId) {
    res.status(403).json({ error: 'SELF_MODIFICATION_FORBIDDEN', message: 'لا يمكن تعديل صلاحياتك ذاتياً.' });
    return;
  }

  await appPool.query(
    `INSERT INTO admin_roles (user_id, role, totp_secret_enc, totp_enabled, invited_by)
     VALUES ($1, $2, $3, TRUE, $4)
     ON CONFLICT (user_id) DO UPDATE SET role = EXCLUDED.role, updated_at = NOW()`,
    [userId, parsed.data.role, totpEnc, req.auth!.userId]
  );

  await writeAuditLog({
    actorId: req.auth!.userId,
    actorRole: 'owner',
    action: 'assign_staff_role',
    targetType: 'admin_role',
    targetId: userId,
    result: 'success',
    diff: { email, role: parsed.data.role },
    ipAddress: req.ip,
  });

  res.status(201).json({
    staff: { userId, email, role: parsed.data.role },
    totpSetupSecret: totpSecret,
    generatedPassword,
  });
});

adminRouter.delete('/staff/:userId', requireAdmin(['owner']), requireRecentReauth, async (req, res) => {
  if (req.params.userId === req.auth!.userId) {
    res.status(403).json({ error: 'SELF_DELETE_FORBIDDEN', message: 'لا يمكنك حذف دورك بنفسك.' });
    return;
  }
  try {
    const del = await appPool.query('DELETE FROM admin_roles WHERE user_id = $1 RETURNING role', [
      req.params.userId,
    ]);
    if (del.rows.length === 0) {
      res.status(404).json({ error: 'NOT_FOUND' });
      return;
    }
    await writeAuditLog({
      actorId: req.auth!.userId,
      actorRole: 'owner',
      action: 'remove_staff_role',
      targetType: 'admin_role',
      targetId: req.params.userId,
      result: 'success',
      diff: { removedRole: del.rows[0].role },
      ipAddress: req.ip,
    });
    res.json({ deleted: true });
  } catch (err: any) {
    if (String(err?.message).includes('CANNOT_REMOVE_LAST_OWNER')) {
      res.status(409).json({ error: 'CANNOT_REMOVE_LAST_OWNER', message: 'لا يمكن حذف آخر مالك في النظام.' });
      return;
    }
    res.status(500).json({ error: 'DELETE_STAFF_FAILED' });
  }
});

// ============================================================================
// 4. PLANS, PRICES & COLLECTION METHODS
// ============================================================================
adminRouter.get('/plans', requireAdmin(['owner', 'accountant', 'marketer']), async (_req, res) => {
  const { rows: plans } = await appPool.query(
    `SELECT p.*, pv.id AS price_version_id, pv.currency_code, pv.amount_minor,
            pv.renewal_mode, pv.trial_days, pv.terms_ar, pv.terms_en, pv.effective_from
     FROM plans p
     JOIN plan_price_versions pv ON pv.plan_id = p.id AND pv.is_current = TRUE
     ORDER BY pv.amount_minor ASC`
  );
  const { rows: methods } = await appPool.query('SELECT * FROM collection_methods ORDER BY is_simulation ASC, code ASC');
  res.json({ plans, collectionMethods: methods });
});

adminRouter.post('/plans/:planId/price', requireAdmin(['owner']), requireRecentReauth, async (req, res) => {
  const schema = z.object({
    amountMinor: z.number().int().min(0),
    currencyCode: z.enum(['IQD', 'USD']).default('IQD'),
    renewalMode: z.enum(['manual', 'auto']).default('manual'),
    trialDays: z.number().int().min(0).max(60).default(7),
    termsAr: z.string().min(5),
    termsEn: z.string().min(5),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR' });
    return;
  }
  const d = parsed.data;
  // Create a new immutable price version so already-purchased orders keep their snapshotted price & terms!
  await appPool.query('UPDATE plan_price_versions SET is_current = FALSE, effective_to = NOW() WHERE plan_id = $1 AND is_current = TRUE', [
    req.params.planId,
  ]);
  const { rows } = await appPool.query(
    `INSERT INTO plan_price_versions (plan_id, currency_code, amount_minor, renewal_mode, trial_days, terms_ar, terms_en, is_current)
     VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE) RETURNING *`,
    [req.params.planId, d.currencyCode, d.amountMinor, d.renewalMode, d.trialDays, sanitizePlainText(d.termsAr), sanitizePlainText(d.termsEn)]
  );
  await writeAuditLog({
    actorId: req.auth!.userId,
    actorRole: 'owner',
    action: 'update_plan_price_version',
    targetType: 'plan',
    targetId: req.params.planId,
    result: 'success',
    diff: { amountMinor: d.amountMinor, currencyCode: d.currencyCode },
    ipAddress: req.ip,
  });
  res.status(201).json({ priceVersion: rows[0] });
});

adminRouter.patch('/collection-methods/:id', requireAdmin(['owner']), requireRecentReauth, async (req, res) => {
  const { labelAr, instructionsAr, accountIdentifier, isEnabled, isVerifiedByOwner } = req.body || {};
  const { rows } = await appPool.query(
    `UPDATE collection_methods
     SET label_ar = COALESCE($1, label_ar),
         instructions_ar = COALESCE($2, instructions_ar),
         account_identifier = COALESCE($3, account_identifier),
         is_enabled = COALESCE($4, is_enabled),
         is_verified_by_owner = COALESCE($5, is_verified_by_owner),
         updated_by = $6,
         updated_at = NOW()
     WHERE id = $7
     RETURNING *`,
    [
      labelAr ? sanitizePlainText(labelAr) : null,
      instructionsAr ? sanitizePlainText(instructionsAr) : null,
      accountIdentifier !== undefined ? sanitizePlainText(String(accountIdentifier)) : null,
      typeof isEnabled === 'boolean' ? isEnabled : null,
      typeof isVerifiedByOwner === 'boolean' ? isVerifiedByOwner : null,
      req.auth!.userId,
      req.params.id,
    ]
  );
  if (rows.length === 0) {
    res.status(404).json({ error: 'NOT_FOUND' });
    return;
  }
  await writeAuditLog({
    actorId: req.auth!.userId,
    actorRole: 'owner',
    action: 'update_collection_method',
    targetType: 'collection_method',
    targetId: req.params.id,
    result: 'success',
    diff: { isEnabled, isVerifiedByOwner },
    ipAddress: req.ip,
  });
  res.json({ method: rows[0] });
});

// ============================================================================
// 5. OFFERS & CAMPAIGNS (4-step wizard, lifecycle, metrics, atomic quota)
// ============================================================================
adminRouter.get('/offers', requireAdmin(['owner', 'marketer', 'accountant']), async (_req, res) => {
  const { rows } = await appPool.query(
    `SELECT o.*,
            (SELECT COUNT(*)::int FROM offer_views v WHERE v.offer_id = o.id) AS unique_views,
            (SELECT COUNT(*)::int FROM orders ord WHERE ord.offer_id = o.id) AS orders_count,
            (SELECT COUNT(*)::int FROM offer_redemptions r WHERE r.offer_id = o.id) AS approved_redemptions,
            (SELECT COUNT(*)::int FROM offer_reservations rv WHERE rv.offer_id = o.id AND rv.status = 'active' AND rv.expires_at > NOW()) AS active_reservations,
            (SELECT COALESCE(SUM(p.net_amount_minor), 0)::bigint FROM payments p JOIN orders ord ON ord.id = p.order_id WHERE ord.offer_id = o.id) -
            (SELECT COALESCE(SUM(rf.amount_minor), 0)::bigint FROM refunds rf JOIN orders ord ON ord.id = rf.order_id WHERE ord.offer_id = o.id) AS net_collected_after_refunds
     FROM offers o
     ORDER BY o.created_at DESC`
  );
  res.json({ offers: rows });
});

const offerSchema = z.object({
  code: z.string().min(2).max(60),
  nameAr: z.string().min(2).max(120),
  nameEn: z.string().min(2).max(120),
  descriptionAr: z.string().max(400).optional().default(''),
  descriptionEn: z.string().max(400).optional().default(''),
  channel: z.enum(['web', 'play_billing']).default('web'),
  status: z.enum(['draft', 'scheduled', 'active', 'paused', 'ended', 'archived']).default('draft'),
  audienceType: z.enum(['all_new', 'free_only', 'expired_only', 'allowlist']).default('free_only'),
  allowlistEmails: z.array(z.string().email()).optional().default([]),
  benefitType: z.enum(['percent_off', 'fixed_off', 'bonus_days']),
  benefitValue: z.number().int().positive(),
  targetPlanCodes: z.array(z.string()).default(['plus_yearly']),
  promoCode: z.string().max(40).nullable().optional(),
  priority: z.number().int().min(1).max(1000).default(100),
  maxTotalRedemptions: z.number().int().positive().nullable().optional(),
  maxPerAccount: z.number().int().positive().default(1),
  reservationTtlMinutes: z.number().int().min(5).max(1440).default(30),
  startsAt: z.string(),
  endsAt: z.string(),
  badgeAr: z.string().max(60).optional().default(''),
  badgeEn: z.string().max(60).optional().default(''),
});

adminRouter.post('/offers', requireAdmin(['owner', 'marketer']), async (req, res) => {
  const parsed = offerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (d.benefitType === 'percent_off' && d.benefitValue > 100) {
    res.status(400).json({ error: 'INVALID_PERCENT', message: 'النسبة المئوية لا يمكن أن تتجاوز 100%.' });
    return;
  }
  if (new Date(d.endsAt) <= new Date(d.startsAt)) {
    res.status(400).json({ error: 'INVALID_DATES', message: 'تاريخ النهاية يجب أن يكون بعد تاريخ البداية.' });
    return;
  }

  try {
    const { rows } = await appPool.query(
      `INSERT INTO offers (
         code, name_ar, name_en, description_ar, description_en, channel, status,
         audience_type, allowlist_emails, benefit_type, benefit_value, target_plan_codes,
         promo_code, priority, max_total_redemptions, max_per_account, reservation_ttl_minutes,
         starts_at, ends_at, badge_ar, badge_en, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
       RETURNING *`,
      [
        d.code.trim().toUpperCase(),
        sanitizePlainText(d.nameAr),
        sanitizePlainText(d.nameEn),
        sanitizePlainText(d.descriptionAr),
        sanitizePlainText(d.descriptionEn),
        d.channel,
        d.status,
        d.audienceType,
        d.allowlistEmails.map((e) => e.toLowerCase()),
        d.benefitType,
        d.benefitValue,
        d.targetPlanCodes,
        d.promoCode ? d.promoCode.trim().toUpperCase() : null,
        d.priority,
        d.maxTotalRedemptions ?? null,
        d.maxPerAccount,
        d.reservationTtlMinutes,
        d.startsAt,
        d.endsAt,
        sanitizePlainText(d.badgeAr),
        sanitizePlainText(d.badgeEn),
        req.auth!.userId,
      ]
    );

    await writeAuditLog({
      actorId: req.auth!.userId,
      actorRole: req.auth!.adminRole!,
      action: 'create_offer',
      targetType: 'offer',
      targetId: rows[0].id,
      result: 'success',
      diff: { code: rows[0].code, status: rows[0].status },
      ipAddress: req.ip,
    });
    res.status(201).json({ offer: rows[0] });
  } catch (err: any) {
    if (String(err?.code) === '23505') {
      res.status(409).json({ error: 'DUPLICATE_OFFER_CODE', message: 'رمز العرض مستخدم مسبقاً.' });
      return;
    }
    res.status(500).json({ error: 'CREATE_OFFER_FAILED' });
  }
});

// Offer Lifecycle Actions: publish, pause, resume, end, archive, duplicate
adminRouter.post('/offers/:id/:action', requireAdmin(['owner', 'marketer']), async (req, res) => {
  const { id, action } = req.params;
  if (action === 'duplicate') {
    const orig = await appPool.query('SELECT * FROM offers WHERE id = $1', [id]);
    if (orig.rows.length === 0) {
      res.status(404).json({ error: 'OFFER_NOT_FOUND' });
      return;
    }
    const o = orig.rows[0];
    const newCode = `${o.code}_COPY_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const { rows } = await appPool.query(
      `INSERT INTO offers (
         code, name_ar, name_en, description_ar, description_en, channel, status,
         audience_type, allowlist_emails, benefit_type, benefit_value, target_plan_codes,
         promo_code, priority, max_total_redemptions, max_per_account, reservation_ttl_minutes,
         starts_at, ends_at, badge_ar, badge_en, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,'draft',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
       RETURNING *`,
      [
        newCode, `${o.name_ar} (نسخة)`, `${o.name_en} (Copy)`, o.description_ar, o.description_en,
        o.channel, o.audience_type, o.allowlist_emails, o.benefit_type, o.benefit_value,
        o.target_plan_codes, null, o.priority, o.max_total_redemptions, o.max_per_account,
        o.reservation_ttl_minutes, o.starts_at, o.ends_at, o.badge_ar, o.badge_en, req.auth!.userId,
      ]
    );
    res.status(201).json({ offer: rows[0] });
    return;
  }

  const statusMap: Record<string, string> = {
    publish: 'active',
    schedule: 'scheduled',
    pause: 'paused',
    resume: 'active',
    end: 'ended',
    archive: 'archived',
  };
  const nextStatus = statusMap[action];
  if (!nextStatus) {
    res.status(400).json({ error: 'INVALID_ACTION' });
    return;
  }

  // Note: Pausing stops new orders while existing active reservations remain intact in offer_reservations!
  const { rows } = await appPool.query(
    'UPDATE offers SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
    [nextStatus, id]
  );
  if (rows.length === 0) {
    res.status(404).json({ error: 'OFFER_NOT_FOUND' });
    return;
  }
  await writeAuditLog({
    actorId: req.auth!.userId,
    actorRole: req.auth!.adminRole!,
    action: `offer_${action}`,
    targetType: 'offer',
    targetId: id,
    reason: String(req.body?.reason || ''),
    result: 'success',
    diff: { status: nextStatus },
    ipAddress: req.ip,
  });
  res.json({ offer: rows[0] });
});

// ============================================================================
// 6. FINANCE: Payment Verification Queue, Approve, Reject, Refund, OpEx, CSV
// ============================================================================
adminRouter.get('/finance/orders', requireAdmin(['owner', 'accountant']), async (req, res) => {
  const status = req.query.status ? String(req.query.status) : null;
  const channel = req.query.channel ? String(req.query.channel) : null;
  const planCode = req.query.planCode ? String(req.query.planCode) : null;
  const offerId = req.query.offerId ? String(req.query.offerId) : null;
  const page = Math.max(1, Number(req.query.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));

  const filters: string[] = [];
  const params: unknown[] = [];
  if (status) { params.push(status); filters.push(`o.status = $${params.length}`); }
  if (channel) { params.push(channel); filters.push(`o.channel = $${params.length}`); }
  if (planCode) { params.push(planCode); filters.push(`pl.code = $${params.length}`); }
  if (offerId) { params.push(offerId); filters.push(`o.offer_id = $${params.length}`); }

  const where = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';
  const data = await withRoleTx(req.auth!.adminRole!, req.auth!.userId, async (c) => {
    const cnt = await c.query(
      `SELECT COUNT(*)::int AS total FROM orders o JOIN plans pl ON pl.id = o.plan_id ${where}`,
      params
    );
    const list = await c.query(
      `SELECT o.*, pr.email AS user_email, pl.code AS plan_code, pl.name_ar AS plan_name_ar,
              off.code AS offer_code, off.name_ar AS offer_name_ar,
              cm.label_ar AS method_label_ar, cm.is_simulation
       FROM orders o
       JOIN profiles pr ON pr.id = o.user_id
       JOIN plans pl ON pl.id = o.plan_id
       LEFT JOIN offers off ON off.id = o.offer_id
       LEFT JOIN collection_methods cm ON cm.id = o.collection_method_id
       ${where}
       ORDER BY o.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize]
    );
    return { total: Number(cnt.rows[0].total), page, pageSize, orders: list.rows };
  });
  res.json(data);
});

// Atomic Payment Approval (Accountant & Owner, requires recent re-auth)
adminRouter.post(
  '/finance/orders/:orderId/approve',
  requireAdmin(['owner', 'accountant']),
  requireRecentReauth,
  async (req, res) => {
    const externalReference = sanitizePlainText(String(req.body?.externalReference || ''));
    const feeAmountMinor = Math.max(0, Math.trunc(Number(req.body?.feeAmountMinor || 0)));
    const notes = sanitizePlainText(String(req.body?.notes || 'مطابق مع كشف التحصيل'));
    if (externalReference.length < 4) {
      res.status(400).json({ error: 'REFERENCE_REQUIRED', message: 'يجب تأكيد رقم المرجع المطابق لكشف التحصيل.' });
      return;
    }

    try {
      const approved = await withRoleTx(req.auth!.adminRole!, req.auth!.userId, async (c) => {
        const r = await c.query(
          'SELECT * FROM atomic_approve_order_payment($1, $2, $3, $4, $5)',
          [req.params.orderId, req.auth!.userId, externalReference, feeAmountMinor, notes]
        );
        await writeAuditLog(
          {
            actorId: req.auth!.userId,
            actorRole: req.auth!.adminRole!,
            action: 'approve_order_payment',
            targetType: 'order',
            targetId: req.params.orderId,
            reason: notes,
            result: 'success',
            diff: { externalReference, feeAmountMinor, newExpiresAt: r.rows[0].new_expires_at },
            ipAddress: req.ip,
          },
          c
        );
        return r.rows[0];
      });
      res.json({ approved: true, result: approved });
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('ORDER_ALREADY_APPROVED')) {
        res.status(409).json({ error: 'ORDER_ALREADY_APPROVED', message: 'تم اعتماد هذا الطلب مسبقاً ولا يمكن اعتماده مرتين.' });
        return;
      }
      if (msg.includes('DUPLICATE_PAYMENT_REFERENCE')) {
        res.status(409).json({ error: 'DUPLICATE_PAYMENT_REFERENCE', message: 'مرجع الدفع هذا مسجل لطلب آخر مسبقاً.' });
        return;
      }
      if (msg.includes('ORDER_NOT_REVIEWABLE')) {
        res.status(409).json({ error: 'ORDER_NOT_REVIEWABLE', message: 'الطلب ليس في حالة قابلة للاعتماد.' });
        return;
      }
      console.error('[approve]', err);
      res.status(500).json({ error: 'APPROVE_FAILED' });
    }
  }
);

adminRouter.post(
  '/finance/orders/:orderId/reject',
  requireAdmin(['owner', 'accountant']),
  async (req, res) => {
    const reason = sanitizePlainText(String(req.body?.reason || ''));
    if (reason.length < 3) {
      res.status(400).json({ error: 'REASON_REQUIRED', message: 'يجب ذكر سبب الرفض بوضوح.' });
      return;
    }
    const rejected = await withRoleTx(req.auth!.adminRole!, req.auth!.userId, async (c) => {
      const u = await c.query(
        `UPDATE orders
         SET status = 'rejected', review_notes = $1, reviewed_by = $2, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = $3 AND status IN ('pending_payment', 'awaiting_review', 'disputed')
         RETURNING *`,
        [reason, req.auth!.userId, req.params.orderId]
      );
      if (u.rows.length === 0) return null;
      await c.query(
        "UPDATE offer_reservations SET status = 'released', updated_at = NOW() WHERE order_id = $1 AND status = 'active'",
        [req.params.orderId]
      );
      await writeAuditLog(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.adminRole!,
          action: 'reject_order_payment',
          targetType: 'order',
          targetId: req.params.orderId,
          reason,
          result: 'success',
          ipAddress: req.ip,
        },
        c
      );
      return u.rows[0];
    });
    if (!rejected) {
      res.status(409).json({ error: 'ORDER_NOT_REJECTABLE' });
      return;
    }
    res.json({ rejected: true, order: rejected });
  }
);

adminRouter.post(
  '/finance/orders/:orderId/refund',
  requireAdmin(['owner', 'accountant']),
  requireRecentReauth,
  async (req, res) => {
    const reason = sanitizePlainText(String(req.body?.reason || ''));
    const externalRefundRef = sanitizePlainText(String(req.body?.externalRefundRef || ''));
    if (reason.length < 3) {
      res.status(400).json({ error: 'REASON_REQUIRED' });
      return;
    }
    const refunded = await withRoleTx(req.auth!.adminRole!, req.auth!.userId, async (c) => {
      const pRes = await c.query('SELECT * FROM payments WHERE order_id = $1', [req.params.orderId]);
      if (pRes.rows.length === 0) return null;
      const p = pRes.rows[0];
      const amount = req.body?.amountMinor ? Math.min(Number(p.gross_amount_minor), Number(req.body.amountMinor)) : Number(p.gross_amount_minor);
      const rf = await c.query(
        `INSERT INTO refunds (payment_id, order_id, user_id, currency_code, amount_minor, reason, external_refund_ref, refunded_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [p.id, p.order_id, p.user_id, p.currency_code, amount, reason, externalRefundRef || null, req.auth!.userId]
      );
      await c.query("UPDATE orders SET status = 'refunded', review_notes = $1, updated_at = NOW() WHERE id = $2", [
        reason,
        req.params.orderId,
      ]);
      await c.query(
        "UPDATE entitlements SET status = 'revoked', revoked_reason = $1, updated_at = NOW() WHERE source_ref_id = $2",
        [reason, req.params.orderId]
      );
      await writeAuditLog(
        {
          actorId: req.auth!.userId,
          actorRole: req.auth!.adminRole!,
          action: 'refund_order_payment',
          targetType: 'order',
          targetId: req.params.orderId,
          reason,
          result: 'success',
          diff: { amountMinor: amount, externalRefundRef },
          ipAddress: req.ip,
        },
        c
      );
      return rf.rows[0];
    });
    if (!refunded) {
      res.status(404).json({ error: 'PAYMENT_NOT_FOUND' });
      return;
    }
    res.json({ refunded: true, refund: refunded });
  }
);

// Financial Summary (strictly separates collected revenue, refunds, fees, opex, manual vs auto, excludes pending & grants!)
adminRouter.get('/finance/summary', requireAdmin(['owner', 'accountant']), async (_req, res) => {
  const [payments, refunds, expenses, grantsCount, pendingOrders] = await Promise.all([
    appPool.query(
      `SELECT p.currency_code, o.renewal_mode, p.is_simulation,
              COALESCE(SUM(p.gross_amount_minor), 0)::bigint AS gross_minor,
              COALESCE(SUM(p.fee_amount_minor), 0)::bigint AS fee_minor,
              COALESCE(SUM(p.net_amount_minor), 0)::bigint AS net_minor,
              COUNT(*)::int AS count
       FROM payments p
       JOIN orders o ON o.id = p.order_id
       GROUP BY p.currency_code, o.renewal_mode, p.is_simulation`
    ),
    appPool.query(
      `SELECT currency_code, COALESCE(SUM(amount_minor), 0)::bigint AS refunded_minor, COUNT(*)::int AS count
       FROM refunds GROUP BY currency_code`
    ),
    appPool.query(
      `SELECT currency_code, COALESCE(SUM(amount_minor), 0)::bigint AS opex_minor, COUNT(*)::int AS count
       FROM operational_expenses GROUP BY currency_code`
    ),
    appPool.query('SELECT COUNT(*)::int AS count, COALESCE(SUM(days_granted), 0)::int AS total_days FROM owner_grants WHERE revoked_at IS NULL'),
    withRoleTx('accountant', null, (c) =>
      c.query("SELECT COUNT(*)::int AS count, COALESCE(SUM(final_amount_minor), 0)::bigint AS pending_minor FROM orders WHERE status IN ('pending_payment', 'awaiting_review')")
    ),
  ]);

  const opexList = await appPool.query('SELECT * FROM operational_expenses ORDER BY incurred_date DESC LIMIT 50');

  res.json({
    collectedByCurrencyAndRenewal: payments.rows,
    refundsByCurrency: refunds.rows,
    operationalExpensesByCurrency: expenses.rows,
    operationalExpenses: opexList.rows,
    ownerGrantsSeparated: grantsCount.rows[0],
    pendingOrdersExcludedFromRevenue: pendingOrders.rows[0],
    accountingNoteAr: 'الطلبات المعلقة والمنح المجانية لا تُحتسب ضمن الإيراد المحصّل.',
  });
});

adminRouter.post('/finance/expenses', requireAdmin(['owner', 'accountant']), async (req, res) => {
  const schema = z.object({
    title: z.string().min(2).max(160),
    category: z.string().max(60).default('hosting'),
    currencyCode: z.enum(['IQD', 'USD']).default('IQD'),
    amountMinor: z.number().int().positive(),
    incurredDate: z.string(),
    notes: z.string().max(400).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR' });
    return;
  }
  const d = parsed.data;
  const { rows } = await appPool.query(
    `INSERT INTO operational_expenses (title, category, currency_code, amount_minor, incurred_date, notes, recorded_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [sanitizePlainText(d.title), sanitizePlainText(d.category), d.currencyCode, d.amountMinor, d.incurredDate, sanitizePlainText(d.notes), req.auth!.userId]
  );
  res.status(201).json({ expense: rows[0] });
});

// Excel-safe UTF-8 BOM CSV export with formula injection neutralization
adminRouter.get('/finance/export.csv', requireAdmin(['owner', 'accountant']), async (_req, res) => {
  const { rows } = await appPool.query(
    `SELECT p.collected_at, o.order_number, pr.email, pl.code AS plan_code,
            o.channel, o.renewal_mode, p.currency_code,
            p.gross_amount_minor, p.fee_amount_minor, p.net_amount_minor,
            p.external_reference, p.is_simulation
     FROM payments p
     JOIN orders o ON o.id = p.order_id
     JOIN profiles pr ON pr.id = p.user_id
     JOIN plans pl ON pl.id = o.plan_id
     ORDER BY p.collected_at DESC`
  );
  const headers = [
    'التاريخ',
    'رقم الطلب',
    'البريد',
    'الخطة',
    'القناة',
    'نوع التجديد',
    'العملة',
    'الإجمالي',
    'الرسوم',
    'الصافي',
    'مرجع التحصيل',
    'محاكاة',
  ];
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) =>
      [
        r.collected_at,
        r.order_number,
        r.email,
        r.plan_code,
        r.channel,
        r.renewal_mode,
        r.currency_code,
        r.gross_amount_minor,
        r.fee_amount_minor,
        r.net_amount_minor,
        r.external_reference,
        r.is_simulation ? 'نعم' : 'لا',
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="baqi-finance-report.csv"');
  res.send('\uFEFF' + lines.join('\r\n'));
});

// ============================================================================
// 7. CMS CONTENT & NOTIFICATIONS (Sanitized, separated web vs app service)
// ============================================================================
adminRouter.get('/cms', requireAdmin(['owner', 'marketer']), async (_req, res) => {
  const { rows } = await appPool.query('SELECT * FROM cms_content ORDER BY key');
  res.json({ items: rows });
});

adminRouter.put('/cms/:key', requireAdmin(['owner', 'marketer']), async (req, res) => {
  const key = req.params.key.replace(/[^a-z0-9_]/gi, '');
  const valueAr = sanitizePlainText(String(req.body?.valueAr ?? ''));
  const valueEn = sanitizePlainText(String(req.body?.valueEn ?? ''));
  const contentType = ['text', 'markdown', 'json', 'boolean'].includes(req.body?.contentType)
    ? req.body.contentType
    : 'text';
  const { rows } = await appPool.query(
    `INSERT INTO cms_content (key, value_ar, value_en, content_type, updated_by, updated_at)
     VALUES ($1,$2,$3,$4,$5,NOW())
     ON CONFLICT (key) DO UPDATE
       SET value_ar = EXCLUDED.value_ar, value_en = EXCLUDED.value_en,
           content_type = EXCLUDED.content_type, updated_by = EXCLUDED.updated_by, updated_at = NOW()
     RETURNING *`,
    [key, valueAr, valueEn, contentType, req.auth!.userId]
  );
  await writeAuditLog({
    actorId: req.auth!.userId,
    actorRole: req.auth!.adminRole!,
    action: 'update_cms_content',
    targetType: 'cms_content',
    targetId: key,
    result: 'success',
    ipAddress: req.ip,
  });
  res.json({ item: rows[0] });
});

adminRouter.get('/campaigns', requireAdmin(['owner', 'marketer']), async (_req, res) => {
  const { rows } = await appPool.query('SELECT * FROM notifications_campaigns ORDER BY created_at DESC');
  res.json({ campaigns: rows });
});

adminRouter.post('/campaigns', requireAdmin(['owner', 'marketer']), async (req, res) => {
  const schema = z.object({
    channel: z.enum(['web_campaign', 'app_service']),
    titleAr: z.string().min(2).max(140),
    titleEn: z.string().min(2).max(140),
    bodyAr: z.string().min(2).max(1000),
    bodyEn: z.string().min(2).max(1000),
    targetAudience: z.string().default('consented_web'),
    quietHoursStart: z.number().int().min(0).max(23).default(22),
    quietHoursEnd: z.number().int().min(0).max(23).default(8),
    frequencyCapDays: z.number().int().min(1).max(90).default(7),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR' });
    return;
  }
  const d = parsed.data;
  const { rows } = await appPool.query(
    `INSERT INTO notifications_campaigns
       (channel, title_ar, title_en, body_ar, body_en, target_audience, quiet_hours_start, quiet_hours_end, frequency_cap_days, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      d.channel,
      sanitizePlainText(d.titleAr),
      sanitizePlainText(d.titleEn),
      sanitizePlainText(d.bodyAr),
      sanitizePlainText(d.bodyEn),
      d.targetAudience,
      d.quietHoursStart,
      d.quietHoursEnd,
      d.frequencyCapDays,
      req.auth!.userId,
    ]
  );
  res.status(201).json({ campaign: rows[0] });
});

adminRouter.post('/campaigns/:id/test-owner', requireAdmin(['owner', 'marketer']), async (req, res) => {
  const { rows } = await appPool.query('SELECT * FROM notifications_campaigns WHERE id = $1', [req.params.id]);
  if (rows.length === 0) {
    res.status(404).json({ error: 'NOT_FOUND' });
    return;
  }
  const c = rows[0];
  await appPool.query(
    'INSERT INTO mail_outbox (to_email, subject, body_text) VALUES ($1,$2,$3)',
    [req.auth!.email, `[اختبار مالك] ${c.title_ar}`, `${c.body_ar}\n\n---\n${c.body_en}`]
  );
  await appPool.query(
    "UPDATE notifications_campaigns SET status = 'tested', test_sent_to = $1 WHERE id = $2",
    [req.auth!.email, c.id]
  );
  res.json({ tested: true, sentTo: req.auth!.email });
});

// ============================================================================
// 8. SUPPORT, DELETION REQUESTS, OPERATIONS HEALTH & IMMUTABLE AUDIT LOGS
// ============================================================================
adminRouter.get('/support/tickets', requireAdmin(['owner', 'support']), async (_req, res) => {
  const { rows } = await appPool.query(
    `SELECT t.*, p.email AS assigned_email
     FROM support_tickets t
     LEFT JOIN profiles p ON p.id = t.assigned_to
     ORDER BY t.created_at DESC`
  );
  res.json({ tickets: rows });
});

adminRouter.post('/support/tickets/:id/reply', requireAdmin(['owner', 'support']), async (req, res) => {
  const message = sanitizePlainText(String(req.body?.message || ''));
  const status = ['open', 'in_progress', 'resolved', 'closed'].includes(req.body?.status)
    ? req.body.status
    : 'in_progress';
  if (message.length < 2) {
    res.status(400).json({ error: 'MESSAGE_REQUIRED' });
    return;
  }
  await appPool.query(
    'INSERT INTO support_ticket_replies (ticket_id, author_id, author_role, message) VALUES ($1,$2,$3,$4)',
    [req.params.id, req.auth!.userId, req.auth!.adminRole!, message]
  );
  await appPool.query(
    'UPDATE support_tickets SET status = $1, assigned_to = COALESCE(assigned_to, $2), updated_at = NOW() WHERE id = $3',
    [status, req.auth!.userId, req.params.id]
  );
  res.json({ replied: true, status });
});

adminRouter.get('/operations', requireAdmin(['owner', 'support']), async (_req, res) => {
  const [deletions, backups, failedSyncs, crashes, maintenance, outbox] = await Promise.all([
    appPool.query('SELECT * FROM account_deletion_requests ORDER BY created_at DESC LIMIT 30'),
    appPool.query('SELECT * FROM backup_logs ORDER BY created_at DESC LIMIT 20'),
    appPool.query('SELECT * FROM sync_job_failures ORDER BY created_at DESC LIMIT 20'),
    appPool.query('SELECT * FROM crash_stats ORDER BY last_seen_at DESC LIMIT 20'),
    appPool.query("SELECT value_en FROM cms_content WHERE key = 'cloud_maintenance_mode'"),
    appPool.query('SELECT id, to_email, subject, created_at FROM mail_outbox ORDER BY created_at DESC LIMIT 15'),
  ]);
  res.json({
    serverHealth: {
      status: 'healthy',
      uptimeSeconds: Math.floor(process.uptime()),
      databaseConnected: true,
      cloudMaintenanceMode: maintenance.rows[0]?.value_en === 'true',
      timestampUtc: new Date().toISOString(),
    },
    deletionRequests: deletions.rows,
    backupLogs: backups.rows,
    failedSyncJobs: failedSyncs.rows,
    sanitizedCrashStats: crashes.rows,
    recentLocalOutbox: outbox.rows,
  });
});

adminRouter.get('/audit-logs', requireAdmin(['owner', 'accountant']), async (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
  const { rows } = await appPool.query(
    `SELECT a.*, p.email AS actor_email
     FROM audit_logs a
     LEFT JOIN profiles p ON p.id = a.actor_id
     ORDER BY a.created_at DESC
     LIMIT $1`,
    [limit]
  );
  res.json({ logs: rows });
});
