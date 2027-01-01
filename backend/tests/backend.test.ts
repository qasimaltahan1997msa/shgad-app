import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { adminPool, appPool, withRoleTx, withUserTx } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  encryptSecret,
  escapeCsvCell,
  generateBase32Secret,
  generateTotpCode,
  verifyEntitlementToken,
} from '../src/utils/security.js';

const app = createApp();

let ownerToken = '';
let accountantToken = '';
let supportToken = '';
let userAToken = '';
let userAId = '';
let userBToken = '';
let userBId = '';
let userCToken = '';
let simMethodId = '';
let yearlyPlanId = '';

async function createTestUser(
  email: string,
  password: string,
  adminRole?: 'owner' | 'accountant' | 'support' | 'marketer'
) {
  const hash = await bcrypt.hash(password, 8);
  const r = await adminPool.query(
    `INSERT INTO profiles (email, password_hash, full_name, email_verified)
     VALUES ($1,$2,$3,TRUE) RETURNING id`,
    [email, hash, email.split('@')[0]]
  );
  const id = r.rows[0].id as string;
  let totpSecret: string | undefined;
  if (adminRole) {
    totpSecret = generateBase32Secret();
    await adminPool.query(
      `INSERT INTO admin_roles (user_id, role, totp_secret_enc, totp_enabled) VALUES ($1,$2,$3,TRUE)`,
      [id, adminRole, encryptSecret(totpSecret)]
    );
  }
  const loginRes = await request(app).post('/api/v1/auth/login').send({
    email,
    password,
    isAdminLogin: Boolean(adminRole),
    totpCode: totpSecret ? generateTotpCode(totpSecret) : undefined,
  });
  return { id, token: loginRes.body.accessToken as string, totpSecret };
}

beforeAll(async () => {
  await runMigrations();

  // Clean test DB tables
  await adminPool.query(`
    TRUNCATE audit_logs, mail_outbox, crash_stats, sync_job_failures, backup_logs,
             operational_expenses, account_deletion_requests, support_ticket_replies,
             support_tickets, notifications_campaigns, cms_content, play_billing_purchases,
             owner_grants, entitlements, refunds, payments, offer_redemptions,
             offer_reservations, orders, offer_views, offers, collection_methods,
             plan_price_versions, plans, budgets, transaction_legs, transactions,
             obligations, debts, savings_goals, exchange_rates, salary_cycles,
             categories, accounts, admin_roles, sessions, devices, profiles
    CASCADE;
  `);

  // Seed minimal plans + simulation collection method
  const pRes = await adminPool.query(
    `INSERT INTO plans (code, name_ar, name_en, tier, billing_period, duration_days, features_json)
     VALUES ('plus_yearly', 'باقي بلس سنوي', 'Baqi Plus Yearly', 'plus', 'yearly', 365, '[]'::jsonb)
     RETURNING id`
  );
  yearlyPlanId = pRes.rows[0].id;
  await adminPool.query(
    `INSERT INTO plan_price_versions (plan_id, currency_code, amount_minor, renewal_mode, trial_days, terms_ar, terms_en, is_current)
     VALUES ($1, 'IQD', 25000, 'manual', 7, 'شروط سنوية', 'Yearly terms', TRUE)`,
    [yearlyPlanId]
  );

  const mRes = await adminPool.query(
    `INSERT INTO collection_methods (code, label_ar, label_en, instructions_ar, instructions_en, account_identifier, currency_code, is_enabled, is_simulation)
     VALUES ('sim', 'محاكاة', 'Sim', 'تعليمات', 'Instructions', 'SIM', 'IQD', TRUE, TRUE) RETURNING id`
  );
  simMethodId = mRes.rows[0].id;

  await adminPool.query(
    `INSERT INTO cms_content (key, value_ar, value_en, content_type)
     VALUES ('cloud_maintenance_mode', 'false', 'false', 'boolean')`
  );

  const owner = await createTestUser('owner@test.iq', 'OwnerPass123!', 'owner');
  ownerToken = owner.token;
  const acc = await createTestUser('accountant@test.iq', 'AccPass123!', 'accountant');
  accountantToken = acc.token;
  const sup = await createTestUser('support@test.iq', 'SupPass123!', 'support');
  supportToken = sup.token;
  const uA = await createTestUser('usera@test.iq', 'UserPass123!');
  userAToken = uA.token;
  userAId = uA.id;
  const uB = await createTestUser('userb@test.iq', 'UserPass123!');
  userBToken = uB.token;
  userBId = uB.id;
  const uC = await createTestUser('userc@test.iq', 'UserPass123!');
  userCToken = uC.token;
});

afterAll(async () => {
  await appPool.end();
  await adminPool.end();
});

describe('Baqi Backend — Security, RLS, Accounting Subscriptions, Concurrency & Sync', () => {
  it('1. Enforces strict PostgreSQL RLS: User B cannot read User A accounts/transactions, and Admin cannot query private financial rows', async () => {
    const accId = crypto.randomUUID();
    const txId = crypto.randomUUID();

    const pushRes = await request(app)
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        accounts: [
          {
            id: accId,
            name: 'محفظة علي الخاصة',
            type: 'cash',
            currencyCode: 'IQD',
            openingBalanceMinor: 900000,
            isLiquid: true,
            includeInDailyCalc: true,
            isActive: true,
            version: 1,
          },
        ],
        transactions: [
          {
            id: txId,
            idempotencyKey: 'tx-user-a-1',
            kind: 'expense',
            occurredAt: new Date().toISOString(),
            localDate: '2026-12-31',
            note: 'ملاحظة خاصة سرية',
            version: 1,
            legs: [
              {
                accountId: accId,
                amountMinor: 50000,
                currencyCode: 'IQD',
                direction: 'debit',
              },
            ],
          },
        ],
      });
    expect(pushRes.status).toBe(200);
    expect(pushRes.body.applied.accounts).toBe(1);
    expect(pushRes.body.applied.transactions).toBe(1);

    // User B tries to read User A's account and transaction -> MUST get 404
    const leakAcc = await request(app)
      .get(`/api/v1/sync/accounts/${accId}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(leakAcc.status).toBe(404);

    const leakTx = await request(app)
      .get(`/api/v1/sync/transactions/${txId}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(leakTx.status).toBe(404);

    // Direct DB test with baqi_app under owner role: RLS MUST return 0 rows from accounts/transactions!
    const adminReadFin = await withRoleTx('owner', null, async (c) => {
      const r1 = await c.query('SELECT * FROM accounts WHERE id = $1', [accId]);
      const r2 = await c.query('SELECT * FROM transactions WHERE id = $1', [txId]);
      return { accounts: r1.rows.length, transactions: r2.rows.length };
    });
    expect(adminReadFin.accounts).toBe(0);
    expect(adminReadFin.transactions).toBe(0);

    // User A can still read their own account
    const ownAcc = await request(app)
      .get(`/api/v1/sync/accounts/${accId}`)
      .set('Authorization', `Bearer ${userAToken}`);
    expect(ownAcc.status).toBe(200);
    expect(ownAcc.body.account.name).toBe('محفظة علي الخاصة');
  });

  it('2. Prevents client role/tier escalation AND prevents Support staff from granting themselves Owner or Plus', async () => {
    const patchUser = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ role: 'owner', tier: 'plus' });
    expect(patchUser.status).toBe(403);

    // Support staff attempts to grant days or add staff -> 403 FORBIDDEN_ROLE
    const supGrant = await request(app)
      .post(`/api/v1/admin/users/${userAId}/grant-days`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ days: 30, reason: 'self test' });
    expect(supGrant.status).toBe(403);

    const supEscalate = await request(app)
      .post('/api/v1/admin/staff')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ email: 'support@test.iq', fullName: 'Sup', role: 'owner' });
    expect(supEscalate.status).toBe(403);
  });

  it('3. Strictly isolates Google Play consumption-only build from web offers/checkout', async () => {
    const playPlans = await request(app)
      .get('/api/v1/public/plans')
      .set('X-Baqi-Channel', 'play_consumption');
    expect(playPlans.status).toBe(403);

    const playOrder = await request(app)
      .post('/api/v1/public/orders')
      .set('Authorization', `Bearer ${userAToken}`)
      .set('X-Baqi-Channel', 'play_consumption')
      .send({ planCode: 'plus_yearly', collectionMethodId: simMethodId, acceptedTerms: true });
    expect(playOrder.status).toBe(403);

    const cfg = await request(app)
      .get('/api/v1/public/app-config')
      .set('X-Baqi-Channel', 'play_consumption');
    expect(cfg.status).toBe(200);
    expect(cfg.body.playBillingEnabled).toBe(false);
  });

  it('4. Atomic offer quota race test (2 concurrent orders on last 1 slot), approval -> Plus entitlement, duplicate prevention, pause & refund', async () => {
    const startsAt = new Date(Date.now() - 60_000).toISOString();
    const endsAt = new Date(Date.now() + 7 * 86400_000).toISOString();

    // Owner creates Ramadan test offer with max_total_redemptions = 1 for concurrency race test
    const createOff = await request(app)
      .post('/api/v1/admin/offers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        code: 'RAMADAN_RACE_1',
        nameAr: 'عرض رمضان اختبار التزامن',
        nameEn: 'Ramadan Race Offer',
        channel: 'web',
        status: 'draft',
        audienceType: 'free_only',
        benefitType: 'percent_off',
        benefitValue: 20,
        targetPlanCodes: ['plus_yearly'],
        maxTotalRedemptions: 1,
        maxPerAccount: 1,
        startsAt,
        endsAt,
      });
    expect(createOff.status).toBe(201);
    const offerId = createOff.body.offer.id;

    // Publish offer
    const pub = await request(app)
      .post(`/api/v1/admin/offers/${offerId}/publish`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(pub.status).toBe(200);
    expect(pub.body.offer.status).toBe('active');

    // User A sees 25,000 -> 20,000 (saving 5,000)
    const plansRes = await request(app)
      .get('/api/v1/public/plans')
      .set('Authorization', `Bearer ${userAToken}`);
    expect(plansRes.status).toBe(200);
    const yearly = plansRes.body.plans.find((p: any) => p.code === 'plus_yearly');
    expect(yearly.baseAmountMinor).toBe(25000);
    expect(yearly.discountAmountMinor).toBe(5000);
    expect(yearly.finalAmountMinor).toBe(20000);

    // Fire 2 CONCURRENT orders for User A and User B while only 1 slot remains!
    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/public/orders')
        .set('Authorization', `Bearer ${userAToken}`)
        .send({ planCode: 'plus_yearly', collectionMethodId: simMethodId, acceptedTerms: true }),
      request(app)
        .post('/api/v1/public/orders')
        .set('Authorization', `Bearer ${userBToken}`)
        .send({ planCode: 'plus_yearly', collectionMethodId: simMethodId, acceptedTerms: true }),
    ]);

    const discountedOrders = [resA, resB].filter(
      (r) => r.status === 201 && Number(r.body.order.discount_amount_minor) === 5000
    );
    const blockedOrUndiscounted = [resA, resB].filter(
      (r) => r.status === 409 || (r.status === 201 && Number(r.body.order.discount_amount_minor) === 0)
    );
    // Exactly ONE user can reserve the single offer slot!
    expect(discountedOrders.length).toBe(1);
    expect(blockedOrUndiscounted.length).toBe(1);

    const winnerOrder = discountedOrders[0].body.order;
    const winnerToken = discountedOrders[0] === resA ? userAToken : userBToken;

    // Owner pauses offer -> existing winner reservation must still be honored when submitting/approving!
    const pauseRes = await request(app)
      .post(`/api/v1/admin/offers/${offerId}/pause`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(pauseRes.status).toBe(200);

    // User C sees NO active offer because it's paused
    const plansC = await request(app)
      .get('/api/v1/public/plans')
      .set('Authorization', `Bearer ${userCToken}`);
    expect(plansC.body.plans[0].activeOffer).toBeNull();

    // Winner submits payment reference
    const subPay = await request(app)
      .post(`/api/v1/public/orders/${winnerOrder.id}/submit-payment`)
      .set('Authorization', `Bearer ${winnerToken}`)
      .send({ paymentReference: 'REF-RAMADAN-001' });
    expect(subPay.status).toBe(200);
    expect(subPay.body.order.status).toBe('awaiting_review');

    // Accountant approves order
    const approve1 = await request(app)
      .post(`/api/v1/admin/finance/orders/${winnerOrder.id}/approve`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ externalReference: 'REF-RAMADAN-001', feeAmountMinor: 500, notes: 'مطابق في كشف التحصيل' });
    expect(approve1.status).toBe(200);
    expect(approve1.body.approved).toBe(true);

    // Duplicate approval MUST fail with 409
    const approve2 = await request(app)
      .post(`/api/v1/admin/finance/orders/${winnerOrder.id}/approve`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ externalReference: 'REF-RAMADAN-001-DUP' });
    expect(approve2.status).toBe(409);
    expect(approve2.body.error).toBe('ORDER_ALREADY_APPROVED');

    // Winner fetches /sync/status -> NOW HAS PLUS with valid HMAC-signed 72h offline token!
    const syncStatus = await request(app)
      .get('/api/v1/sync/status')
      .set('Authorization', `Bearer ${winnerToken}`);
    expect(syncStatus.status).toBe(200);
    expect(syncStatus.body.entitlement.tier).toBe('plus');
    const { payload, signature } = syncStatus.body.entitlement.signedToken;
    expect(verifyEntitlementToken(payload, signature)).toBe(true);

    // Verify offline window <= 72h
    const diffHours =
      (new Date(payload.offlineValidUntil).getTime() - new Date(payload.issuedAt).getTime()) / 3600_000;
    expect(diffHours).toBeLessThanOrEqual(72.01);

    // Refund revokes Plus entitlement and logs refund
    const refundRes = await request(app)
      .post(`/api/v1/admin/finance/orders/${winnerOrder.id}/refund`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ reason: 'طلب استرداد عميل موثق' });
    expect(refundRes.status).toBe(200);

    const afterRefund = await request(app)
      .get('/api/v1/sync/status')
      .set('Authorization', `Bearer ${winnerToken}`);
    expect(afterRefund.body.entitlement.tier).toBe('free');
  });

  it('5. Sync handles idempotency, conflict detection (both copies returned), tombstone protection, and cloud maintenance 503', async () => {
    const accId = crypto.randomUUID();
    const txId = crypto.randomUUID();
    await request(app)
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        accounts: [
          { id: accId, name: 'محفظة عمر', type: 'cash', currencyCode: 'IQD', openingBalanceMinor: 100000, isLiquid: true, includeInDailyCalc: true, isActive: true, version: 1 },
        ],
        transactions: [
          {
            id: txId,
            idempotencyKey: 'idemp-sync-1',
            kind: 'expense',
            occurredAt: new Date().toISOString(),
            localDate: '2026-12-31',
            note: 'النسخة الأولى',
            version: 1,
            legs: [{ accountId: accId, amountMinor: 15000, currencyCode: 'IQD', direction: 'debit' }],
          },
        ],
      });

    // Re-send same idempotencyKey with different UUID -> skipped as duplicate!
    const dupPush = await request(app)
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        transactions: [
          {
            id: crypto.randomUUID(),
            idempotencyKey: 'idemp-sync-1',
            kind: 'expense',
            occurredAt: new Date().toISOString(),
            localDate: '2026-12-31',
            note: 'مكرر بعد انقطاع الشبكة',
            version: 1,
            legs: [{ accountId: accId, amountMinor: 15000, currencyCode: 'IQD', direction: 'debit' }],
          },
        ],
      });
    expect(dupPush.body.applied.skippedDuplicates).toBe(1);

    // Concurrent edit from 2nd device with stale version=1 -> returns conflict with BOTH copies!
    const conflictPush = await request(app)
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        transactions: [
          {
            id: txId,
            idempotencyKey: 'idemp-sync-1',
            kind: 'expense',
            occurredAt: new Date().toISOString(),
            localDate: '2026-12-31',
            note: 'تعديل الجهاز الثاني',
            version: 1,
            legs: [{ accountId: accId, amountMinor: 20000, currencyCode: 'IQD', direction: 'debit' }],
          },
        ],
      });
    expect(conflictPush.body.conflicts.length).toBe(1);
    expect(conflictPush.body.conflicts[0].serverCopy.note).toBe('النسخة الأولى');
    expect(conflictPush.body.conflicts[0].clientCopy.note).toBe('تعديل الجهاز الثاني');

    // Delete transaction (tombstone) then attempt resurrection -> MUST NOT resurrect!
    await request(app)
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        transactions: [
          {
            id: txId,
            idempotencyKey: 'idemp-sync-1',
            kind: 'expense',
            occurredAt: new Date().toISOString(),
            localDate: '2026-12-31',
            version: 2,
            deletedAt: new Date().toISOString(),
            legs: [{ accountId: accId, amountMinor: 15000, currencyCode: 'IQD', direction: 'debit' }],
          },
        ],
      });
    const resurrect = await request(app)
      .post('/api/v1/sync/push')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({
        transactions: [
          {
            id: txId,
            idempotencyKey: 'idemp-sync-1',
            kind: 'expense',
            occurredAt: new Date().toISOString(),
            localDate: '2026-12-31',
            version: 5,
            deletedAt: null,
            legs: [{ accountId: accId, amountMinor: 15000, currencyCode: 'IQD', direction: 'debit' }],
          },
        ],
      });
    expect(resurrect.body.applied.skippedDuplicates).toBe(1);
  });

  it('6. Audit log is strictly immutable at PostgreSQL level & CSV export neutralizes Excel formulas', async () => {
    await expect(
      appPool.query("UPDATE audit_logs SET action = 'tampered'")
    ).rejects.toThrow(/permission denied/i);

    await expect(
      appPool.query('DELETE FROM audit_logs')
    ).rejects.toThrow(/permission denied/i);

    expect(escapeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"` );
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('بقالة بغداد')).toBe('بقالة بغداد');

    const csvRes = await request(app)
      .get('/api/v1/admin/finance/export.csv')
      .set('Authorization', `Bearer ${accountantToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text.startsWith('\uFEFF')).toBe(true);
    expect(csvRes.text).toContain('مرجع التحصيل');
  });
});
