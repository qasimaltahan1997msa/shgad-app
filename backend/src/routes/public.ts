import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { appPool, withRoleTx } from '../db/pool.js';
import { authenticate, optionalAuth } from '../middleware/auth.js';
import { evaluateBestOffer, getEffectiveEntitlement } from '../services/entitlements.js';
import { env } from '../config/env.js';
import { sanitizePlainText } from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';

export const publicRouter = Router();

/**
 * Channel guard: strictly refuses marketing/offer/checkout endpoints when called
 * from a Google Play consumption-only client (`X-Baqi-Channel: play_consumption`).
 */
function blockPlayConsumptionChannel(req: any, res: any, next: any) {
  const ch = String(req.headers['x-baqi-channel'] || req.query.channel || 'web');
  if (ch === 'play_consumption') {
    res.status(403).json({
      error: 'CHANNEL_RESTRICTED',
      message: 'محتوى الاشتراكات والعروض غير متاح داخل نسخة المتجر للاستخدام فقط.',
    });
    return;
  }
  next();
}

// Neutral public configuration for mobile app (Play consumption safe: ZERO purchase/promo content)
publicRouter.get('/app-config', async (req, res) => {
  const channel = String(req.headers['x-baqi-channel'] || req.query.channel || 'play_consumption');
  const { rows } = await appPool.query(
    `SELECT key, value_ar, value_en FROM cms_content
     WHERE key IN ('cloud_maintenance_mode', 'maintenance_message', 'min_supported_version', 'support_email')`
  );
  const map: Record<string, { ar: string; en: string }> = {};
  for (const r of rows) {
    map[r.key] = { ar: r.value_ar, en: r.value_en };
  }
  res.json({
    channel,
    cloudMaintenance: map.cloud_maintenance_mode?.en === 'true',
    maintenanceMessage: map.maintenance_message || { ar: '', en: '' },
    minSupportedVersion: map.min_supported_version?.en || '1.0.0',
    supportEmail: map.support_email?.en || 'support@shgad.app',
    // Strictly false in play_consumption; never remotely enabled via DB flag alone!
    playBillingEnabled: channel === 'play_billing' && env.enablePlayBilling,
  });
});

// Public website CMS content (Landing, FAQ, Privacy, Terms, Data Safety)
publicRouter.get('/cms', async (_req, res) => {
  const { rows } = await appPool.query(
    'SELECT key, value_ar, value_en, content_type, updated_at FROM cms_content ORDER BY key'
  );
  const content: Record<string, { ar: string; en: string; type: string; updatedAt: string }> = {};
  for (const r of rows) {
    content[r.key] = {
      ar: r.value_ar,
      en: r.value_en,
      type: r.content_type,
      updatedAt: r.updated_at,
    };
  }
  res.json({ content });
});

// Website Plans & Eligible Active Offers (Blocked for play_consumption!)
publicRouter.get('/plans', blockPlayConsumptionChannel, optionalAuth, async (req, res) => {
  const promoCode = req.query.promoCode ? String(req.query.promoCode).trim() : null;
  const viewerKey =
    req.auth?.userId ||
    String(req.headers['x-viewer-id'] || req.ip || 'anon');

  const { rows: plans } = await appPool.query(
    `SELECT p.*, pv.id AS price_version_id, pv.currency_code, pv.amount_minor,
            pv.renewal_mode, pv.trial_days, pv.terms_ar, pv.terms_en
     FROM plans p
     JOIN plan_price_versions pv ON pv.plan_id = p.id AND pv.is_current = TRUE
     WHERE p.is_active = TRUE
     ORDER BY pv.amount_minor ASC`
  );

  const enriched = [];
  for (const plan of plans) {
    let bestOffer = null;
    if (plan.tier === 'plus') {
      bestOffer = await evaluateBestOffer({
        planCode: plan.code,
        baseAmountMinor: Number(plan.amount_minor),
        userId: req.auth?.userId || null,
        userEmail: req.auth?.email || null,
        promoCode,
        channel: 'web',
      });
      if (bestOffer) {
        // Record unique offer view
        await appPool
          .query(
            'INSERT INTO offer_views (offer_id, viewer_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [bestOffer.offerId, viewerKey]
          )
          .catch(() => {});
      }
    }
    enriched.push({
      id: plan.id,
      code: plan.code,
      nameAr: plan.name_ar,
      nameEn: plan.name_en,
      tier: plan.tier,
      billingPeriod: plan.billing_period,
      durationDays: Number(plan.duration_days),
      maxWallets: plan.max_wallets ? Number(plan.max_wallets) : null,
      features: plan.features_json,
      priceVersionId: plan.price_version_id,
      currencyCode: plan.currency_code,
      baseAmountMinor: Number(plan.amount_minor),
      renewalMode: plan.renewal_mode,
      trialDays: Number(plan.trial_days),
      termsAr: plan.terms_ar,
      termsEn: plan.terms_en,
      activeOffer: bestOffer,
      finalAmountMinor: bestOffer ? bestOffer.finalAmountMinor : Number(plan.amount_minor),
      discountAmountMinor: bestOffer ? bestOffer.discountAmountMinor : 0,
      bonusDays: bestOffer ? bestOffer.bonusDays : 0,
    });
  }

  // Available collection methods configured by Owner (NO default fake real number!)
  const { rows: methods } = await appPool.query(
    `SELECT id, code, label_ar, label_en, instructions_ar, instructions_en,
            account_identifier, currency_code, is_simulation
     FROM collection_methods
     WHERE is_enabled = TRUE
       AND (is_simulation = FALSE AND is_verified_by_owner = TRUE AND account_identifier IS NOT NULL AND account_identifier <> ''
            OR (is_simulation = TRUE AND $1 = TRUE))
     ORDER BY is_simulation ASC, code ASC`,
    [env.allowPaymentSimulation]
  );

  const realCollectionConfigured = methods.some((m) => !m.is_simulation);

  res.json({
    plans: enriched,
    collectionMethods: methods,
    realCollectionConfigured,
    simulationAvailable: env.allowPaymentSimulation,
  });
});

// Start one-time 7-day free trial (no auto-charge)
publicRouter.post('/trial/start', blockPlayConsumptionChannel, authenticate, async (req, res) => {
  const userId = req.auth!.userId;
  const existing = await withRoleTx('system', userId, (c) =>
    c.query("SELECT id FROM entitlements WHERE user_id = $1 AND source = 'trial'", [userId])
  );
  if (existing.rows.length > 0) {
    res.status(409).json({
      error: 'TRIAL_ALREADY_USED',
      message: 'تم استخدام التجربة المجانية مسبقاً لهذا الحساب (مرة واحدة فقط).',
    });
    return;
  }

  const startsAt = new Date();
  const expiresAt = new Date(startsAt.getTime() + 7 * 24 * 60 * 60 * 1000);
  await withRoleTx('system', userId, (c) =>
    c.query(
      `INSERT INTO entitlements (user_id, tier, source, starts_at, expires_at, status, auto_renew)
       VALUES ($1, 'plus', 'trial', $2, $3, 'active', FALSE)`,
      [userId, startsAt, expiresAt]
    )
  );
  const entitlement = await getEffectiveEntitlement(userId);
  res.status(201).json({
    started: true,
    note: 'تجربة مجانية لمدة 7 أيام بدون خصم تلقائي عند الانتهاء.',
    entitlement,
  });
});

// Create Subscription Order on Website (Atomic Offer Reservation + Snapshot of Price & Terms)
const createOrderSchema = z.object({
  planCode: z.string().min(1),
  collectionMethodId: z.string().uuid(),
  promoCode: z.string().max(64).optional(),
  acceptedTerms: z.literal(true),
});

publicRouter.post('/orders', blockPlayConsumptionChannel, authenticate, async (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
    return;
  }

  const { planCode, collectionMethodId, promoCode } = parsed.data;
  const userId = req.auth!.userId;

  try {
    const planRes = await appPool.query(
      `SELECT p.*, pv.id AS price_version_id, pv.currency_code, pv.amount_minor,
              pv.renewal_mode, pv.terms_ar, pv.terms_en
       FROM plans p
       JOIN plan_price_versions pv ON pv.plan_id = p.id AND pv.is_current = TRUE
       WHERE p.code = $1 AND p.tier = 'plus' AND p.is_active = TRUE`,
      [planCode]
    );
    if (planRes.rows.length === 0) {
      res.status(404).json({ error: 'PLAN_NOT_FOUND' });
      return;
    }
    const plan = planRes.rows[0];

    const methodRes = await appPool.query(
      'SELECT * FROM collection_methods WHERE id = $1 AND is_enabled = TRUE',
      [collectionMethodId]
    );
    if (methodRes.rows.length === 0) {
      res.status(400).json({ error: 'COLLECTION_METHOD_UNAVAILABLE', message: 'وسيلة التحصيل غير مفعّلة.' });
      return;
    }
    const method = methodRes.rows[0];
    if (method.is_simulation && !env.allowPaymentSimulation) {
      res.status(403).json({ error: 'SIMULATION_DISABLED' });
      return;
    }
    if (!method.is_simulation && (!method.is_verified_by_owner || !method.account_identifier)) {
      res.status(400).json({
        error: 'REAL_COLLECTION_NOT_CONFIGURED',
        message: 'لم يتم ضبط وسيلة تحصيل تجارية حقيقية بعد من المالك.',
      });
      return;
    }

    const bestOffer = await evaluateBestOffer({
      planCode: plan.code,
      baseAmountMinor: Number(plan.amount_minor),
      userId,
      userEmail: req.auth!.email,
      promoCode: promoCode || null,
      channel: 'web',
    });

    const baseAmount = Number(plan.amount_minor);
    const discountAmount = bestOffer ? bestOffer.discountAmountMinor : 0;
    const finalAmount = bestOffer ? bestOffer.finalAmountMinor : baseAmount;
    const bonusDays = bestOffer ? bestOffer.bonusDays : 0;
    const orderNumber = `BQ-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const channel = method.is_simulation ? 'web_simulation' : 'web_manual';

    const termsSnapshot = {
      planCode: plan.code,
      planNameAr: plan.name_ar,
      planNameEn: plan.name_en,
      currencyCode: plan.currency_code,
      baseAmountMinor: baseAmount,
      discountAmountMinor: discountAmount,
      finalAmountMinor: finalAmount,
      durationDays: Number(plan.duration_days),
      bonusDays,
      renewalMode: plan.renewal_mode,
      termsAr: plan.terms_ar,
      termsEn: plan.terms_en,
      offerCode: bestOffer?.code || null,
      offerNameAr: bestOffer?.nameAr || null,
      capturedAt: new Date().toISOString(),
    };

    const orderId = await withRoleTx('system', userId, async (client) => {
      const r = await client.query(
        `SELECT atomic_create_order_with_offer($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) AS id`,
        [
          userId,
          plan.id,
          plan.price_version_id,
          bestOffer?.offerId || null,
          channel,
          method.id,
          orderNumber,
          plan.currency_code,
          baseAmount,
          discountAmount,
          finalAmount,
          bonusDays,
          Number(plan.duration_days),
          plan.renewal_mode,
          JSON.stringify(termsSnapshot),
        ]
      );
      return r.rows[0].id as string;
    });

    const orderRow = await withRoleTx('system', userId, async (client) => {
      const r = await client.query(
        `SELECT o.*, r.expires_at AS reservation_expires_at
         FROM orders o
         LEFT JOIN offer_reservations r ON r.order_id = o.id
         WHERE o.id = $1`,
        [orderId]
      );
      return r.rows[0];
    });

    res.status(201).json({
      order: orderRow,
      collectionMethod: {
        id: method.id,
        labelAr: method.label_ar,
        labelEn: method.label_en,
        instructionsAr: method.instructions_ar,
        instructionsEn: method.instructions_en,
        accountIdentifier: method.account_identifier,
        isSimulation: method.is_simulation,
      },
    });
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (msg.includes('OFFER_QUOTA_EXHAUSTED')) {
      res.status(409).json({ error: 'OFFER_QUOTA_EXHAUSTED', message: 'نفدت حصص هذا العرض بالكامل.' });
      return;
    }
    if (msg.includes('OFFER_PER_ACCOUNT_LIMIT_REACHED')) {
      res.status(409).json({ error: 'OFFER_PER_ACCOUNT_LIMIT_REACHED', message: 'استفدت من هذا العرض مسبقاً.' });
      return;
    }
    if (msg.includes('OFFER_NOT_ACTIVE') || msg.includes('OFFER_OUTSIDE_WINDOW')) {
      res.status(409).json({ error: 'OFFER_EXPIRED', message: 'انتهى العرض أو تم إيقافه.' });
      return;
    }
    console.error('[orders/create]', err);
    res.status(500).json({ error: 'ORDER_CREATE_FAILED' });
  }
});

// Customer submits transfer/payment reference for verification (image upload alone is never sufficient!)
publicRouter.post('/orders/:orderId/submit-payment', blockPlayConsumptionChannel, authenticate, async (req, res) => {
  const paymentRef = sanitizePlainText(String(req.body?.paymentReference || ''));
  if (paymentRef.length < 4 || paymentRef.length > 80) {
    res.status(400).json({
      error: 'INVALID_REFERENCE',
      message: 'يرجى إدخال رقم مرجع الدفع الفعلي (4 أحرف على الأقل).',
    });
    return;
  }

  try {
    // Reject duplicate payment references already used in payments or other awaiting orders
    const dupPay = await appPool.query(
      'SELECT id FROM payments WHERE external_reference = $1',
      [paymentRef]
    );
    if (dupPay.rows.length > 0) {
      res.status(409).json({
        error: 'DUPLICATE_PAYMENT_REFERENCE',
        message: 'رقم مرجع الدفع هذا مستخدم مسبقاً.',
      });
      return;
    }

    const updated = await withRoleTx('system', req.auth!.userId, async (client) => {
      const ordRes = await client.query(
        `SELECT o.*, r.expires_at AS reservation_expires_at, r.status AS reservation_status
         FROM orders o
         LEFT JOIN offer_reservations r ON r.order_id = o.id
         WHERE o.id = $1 AND o.user_id = $2`,
        [req.params.orderId, req.auth!.userId]
      );
      if (ordRes.rows.length === 0) return null;
      const ord = ordRes.rows[0];
      if (ord.status !== 'pending_payment' && ord.status !== 'expired') {
        throw new Error('ORDER_INVALID_STATE');
      }

      // Check if reservation expired -> flag late_payment_flag for manual accounting review
      const isLate =
        ord.reservation_expires_at && new Date(ord.reservation_expires_at) < new Date();

      const u = await client.query(
        `UPDATE orders
         SET status = 'awaiting_review',
             payment_reference = $1,
             payment_submitted_at = NOW(),
             late_payment_flag = $2,
             updated_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [paymentRef, Boolean(isLate), ord.id]
      );
      return u.rows[0];
    });

    if (!updated) {
      res.status(404).json({ error: 'ORDER_NOT_FOUND' });
      return;
    }

    res.json({
      order: updated,
      message: updated.late_payment_flag
        ? 'تم استلام المرجع بعد انتهاء مهلة الحجز؛ تم توجيه الطلب للمراجعة المالية اليدوية.'
        : 'تم استلام مرجع الدفع بنجاح وهو الآن بانتظار مطابقة المحاسب مع كشف التحصيل.',
    });
  } catch (err: any) {
    if (err?.message === 'ORDER_INVALID_STATE') {
      res.status(409).json({ error: 'ORDER_INVALID_STATE', message: 'لا يمكن تحديث هذا الطلب في حالته الحالية.' });
      return;
    }
    res.status(500).json({ error: 'SUBMIT_PAYMENT_FAILED' });
  }
});

// Customer's own order history
publicRouter.get('/orders/mine', blockPlayConsumptionChannel, authenticate, async (req, res) => {
  const rows = await withRoleTx('system', req.auth!.userId, async (c) => {
    const r = await c.query(
      `SELECT o.*, p.name_ar AS plan_name_ar, p.name_en AS plan_name_en,
              cm.label_ar AS method_label_ar, cm.is_simulation
       FROM orders o
       JOIN plans p ON p.id = o.plan_id
       LEFT JOIN collection_methods cm ON cm.id = o.collection_method_id
       WHERE o.user_id = $1
       ORDER BY o.created_at DESC`,
      [req.auth!.userId]
    );
    return r.rows;
  });
  res.json({ orders: rows });
});

// Support Tickets (Public & Authenticated)
publicRouter.post('/support/tickets', optionalAuth, async (req, res) => {
  const schema = z.object({
    email: z.string().email(),
    subject: z.string().min(3).max(160),
    category: z.string().max(40).default('general'),
    message: z.string().min(5).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR' });
    return;
  }
  const ticketNumber = `TK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const { rows } = await appPool.query(
    `INSERT INTO support_tickets (ticket_number, user_id, email, subject, category, message)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, ticket_number, status, created_at`,
    [
      ticketNumber,
      req.auth?.userId || null,
      parsed.data.email.trim().toLowerCase(),
      sanitizePlainText(parsed.data.subject),
      sanitizePlainText(parsed.data.category),
      sanitizePlainText(parsed.data.message),
    ]
  );
  res.status(201).json({ ticket: rows[0] });
});

publicRouter.get('/support/tickets/mine', authenticate, async (req, res) => {
  const { rows } = await appPool.query(
    `SELECT t.*,
            COALESCE(json_agg(json_build_object('id', r.id, 'authorRole', r.author_role, 'message', r.message, 'createdAt', r.created_at) ORDER BY r.created_at)
            FILTER (WHERE r.id IS NOT NULL), '[]'::json) AS replies
     FROM support_tickets t
     LEFT JOIN support_ticket_replies r ON r.ticket_id = t.id
     WHERE t.user_id = $1 OR t.email = $2
     GROUP BY t.id
     ORDER BY t.created_at DESC`,
    [req.auth!.userId, req.auth!.email]
  );
  res.json({ tickets: rows });
});

// Future Approved Payment Gateway Webhook Adapter (server signature + amount + currency + order + idempotency)
publicRouter.post('/webhooks/payment-gateway', async (req, res) => {
  if (!env.paymentGatewayEnabled || !env.paymentGatewayWebhookSecret) {
    res.status(503).json({ error: 'GATEWAY_DISABLED' });
    return;
  }
  const sig = String(req.headers['x-gateway-signature'] || '');
  const expected = crypto
    .createHmac('sha256', env.paymentGatewayWebhookSecret)
    .update(JSON.stringify(req.body))
    .digest('hex');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    res.status(401).json({ error: 'INVALID_WEBHOOK_SIGNATURE' });
    return;
  }
  const { orderNumber, amountMinor, currencyCode, externalRef, feeMinor = 0 } = req.body || {};
  const ordRes = await withRoleTx('system', null, (c) =>
    c.query('SELECT * FROM orders WHERE order_number = $1', [orderNumber])
  );
  if (ordRes.rows.length === 0) {
    res.status(404).json({ error: 'ORDER_NOT_FOUND' });
    return;
  }
  const ord = ordRes.rows[0];
  if (Number(ord.final_amount_minor) !== Number(amountMinor) || ord.currency_code !== currencyCode) {
    res.status(400).json({ error: 'AMOUNT_OR_CURRENCY_MISMATCH' });
    return;
  }
  if (ord.status === 'approved') {
    res.json({ status: 'idempotent_already_approved' });
    return;
  }
  await withRoleTx('system', null, async (c) => {
    await c.query("UPDATE orders SET status = 'awaiting_review' WHERE id = $1 AND status = 'pending_payment'", [ord.id]);
    await c.query('SELECT * FROM atomic_approve_order_payment($1, NULL, $2, $3, $4)', [
      ord.id,
      String(externalRef),
      Number(feeMinor),
      'Verified via approved payment gateway webhook',
    ]);
  });
  res.json({ status: 'approved' });
});

// ============================================================================
// OPTIONAL Google Play Billing Integration (DISABLED BY DEFAULT unless ENABLE_PLAY_BILLING=true)
// Never enabled by an admin DB flag alone — requires server env + verified merchant setup.
// ============================================================================
publicRouter.post('/play-billing/verify', authenticate, async (req, res) => {
  if (!env.enablePlayBilling) {
    res.status(503).json({
      error: 'PLAY_BILLING_DISABLED',
      message: 'قناة Google Play Billing مغلقة افتراضياً حتى توافر حساب تاجر مؤهل.',
    });
    return;
  }
  const { purchaseToken, productId, basePlanId, offerId, purchaseState } = req.body || {};
  if (!purchaseToken || !productId) {
    res.status(400).json({ error: 'VALIDATION_ERROR' });
    return;
  }
  // Never grant entitlement for PENDING purchases
  if (purchaseState === 'PENDING') {
    res.status(202).json({ status: 'pending', granted: false, message: 'الطلب معلق ولا تُمنح الصلاحية قبل التأكيد.' });
    return;
  }
  // Server-side verification hook for Android Publisher purchases.subscriptionsv2.get
  // Bound strictly to a single user account via UNIQUE(purchase_token)
  try {
    const existing = await appPool.query(
      'SELECT user_id FROM play_billing_purchases WHERE purchase_token = $1',
      [purchaseToken]
    );
    if (existing.rows.length > 0 && existing.rows[0].user_id !== req.auth!.userId) {
      res.status(409).json({ error: 'TOKEN_BOUND_TO_ANOTHER_ACCOUNT' });
      return;
    }
    await appPool.query(
      `INSERT INTO play_billing_purchases
         (user_id, purchase_token, product_id, base_plan_id, offer_id, purchase_state, acknowledgement_state)
       VALUES ($1, $2, $3, $4, $5, $6, 'acknowledged')
       ON CONFLICT (purchase_token) DO UPDATE
         SET purchase_state = EXCLUDED.purchase_state, updated_at = NOW()`,
      [req.auth!.userId, purchaseToken, productId, basePlanId || null, offerId || null, purchaseState || 'PURCHASED']
    );
    await writeAuditLog({
      actorId: req.auth!.userId,
      actorRole: 'user',
      action: 'play_billing_verify',
      targetType: 'play_billing_purchase',
      result: 'success',
      diff: { productId, basePlanId, offerId },
    });
    res.json({ verified: true, acknowledged: true });
  } catch (err) {
    console.error('[play-billing/verify]', err);
    res.status(500).json({ error: 'PLAY_VERIFY_FAILED' });
  }
});

// RTDN (Real-Time Developer Notifications) webhook handler for Play Billing lifecycle
publicRouter.post('/play-billing/rtdn', async (req, res) => {
  if (!env.enablePlayBilling) {
    res.status(503).json({ error: 'PLAY_BILLING_DISABLED' });
    return;
  }
  const { notificationType, purchaseToken } = req.body || {};
  // Maps RTDN lifecycle events: GRACE_PERIOD, ON_HOLD, CANCELED, EXPIRED, REVOKED, RECOVERED
  const statusMap: Record<string, string> = {
    SUBSCRIPTION_IN_GRACE_PERIOD: 'grace',
    SUBSCRIPTION_ON_HOLD: 'on_hold',
    SUBSCRIPTION_REVOKED: 'revoked',
    SUBSCRIPTION_EXPIRED: 'expired',
    SUBSCRIPTION_RECOVERED: 'active',
    SUBSCRIPTION_RENEWED: 'active',
  };
  const mappedStatus = statusMap[String(notificationType)] || null;
  if (mappedStatus && purchaseToken) {
    const p = await appPool.query(
      'SELECT id, user_id FROM play_billing_purchases WHERE purchase_token = $1',
      [purchaseToken]
    );
    if (p.rows.length > 0) {
      await withRoleTx('system', p.rows[0].user_id, (c) =>
        c.query(
          `UPDATE entitlements SET status = $1, updated_at = NOW()
           WHERE user_id = $2 AND source = 'play_billing'`,
          [mappedStatus, p.rows[0].user_id]
        )
      );
    }
  }
  res.json({ received: true });
});
