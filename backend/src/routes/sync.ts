import { Router } from 'express';
import { z } from 'zod';
import { appPool, withUserTx } from '../db/pool.js';
import { authenticate } from '../middleware/auth.js';
import { getEffectiveEntitlement } from '../services/entitlements.js';

export const syncRouter = Router();

async function isCloudMaintenanceEnabled(): Promise<boolean> {
  const { rows } = await appPool.query(
    "SELECT value_en FROM cms_content WHERE key = 'cloud_maintenance_mode'"
  );
  return rows[0]?.value_en === 'true';
}

syncRouter.use(authenticate);

// Check sync status and signed 72-hour offline entitlement
syncRouter.get('/status', async (req, res) => {
  const maintenance = await isCloudMaintenanceEnabled();
  const entitlement = await getEffectiveEntitlement(req.auth!.userId);
  res.json({
    cloudMaintenance: maintenance,
    entitlement,
    serverTimeUtc: new Date().toISOString(),
  });
});

// Pull user's private financial snapshot (strictly enforced by PostgreSQL RLS via withUserTx)
syncRouter.get('/pull', async (req, res) => {
  if (await isCloudMaintenanceEnabled()) {
    res.status(503).json({
      error: 'CLOUD_MAINTENANCE',
      message: 'المزامنة السحابية في وضع الصيانة مؤقتاً. يمكنك الاستمرار في تسجيل مصروفاتك محلياً.',
    });
    return;
  }

  const since = req.query.since ? new Date(String(req.query.since)) : new Date(0);

  try {
    const data = await withUserTx(req.auth!.userId, async (client) => {
      const [accounts, categories, transactions, legs, obligations, goals, debts, budgets, cycles] =
        await Promise.all([
          client.query('SELECT * FROM accounts WHERE updated_at >= $1 ORDER BY sort_order', [since]),
          client.query('SELECT * FROM categories WHERE updated_at >= $1 ORDER BY sort_order', [since]),
          client.query('SELECT * FROM transactions WHERE updated_at >= $1 ORDER BY occurred_at DESC', [since]),
          client.query(
            `SELECT tl.* FROM transaction_legs tl
             JOIN transactions t ON t.id = tl.transaction_id
             WHERE t.updated_at >= $1`,
            [since]
          ),
          client.query('SELECT * FROM obligations WHERE updated_at >= $1 ORDER BY due_date', [since]),
          client.query('SELECT * FROM savings_goals WHERE updated_at >= $1', [since]),
          client.query('SELECT * FROM debts WHERE updated_at >= $1', [since]),
          client.query('SELECT * FROM budgets WHERE updated_at >= $1', [since]),
          client.query('SELECT * FROM salary_cycles WHERE updated_at >= $1', [since]),
        ]);

      return {
        accounts: accounts.rows,
        categories: categories.rows,
        transactions: transactions.rows,
        transactionLegs: legs.rows,
        obligations: obligations.rows,
        savingsGoals: goals.rows,
        debts: debts.rows,
        budgets: budgets.rows,
        salaryCycles: cycles.rows,
      };
    });

    const entitlement = await getEffectiveEntitlement(req.auth!.userId);
    res.json({
      serverTimeUtc: new Date().toISOString(),
      entitlement,
      data,
    });
  } catch (err) {
    console.error('[sync/pull]', err);
    res.status(500).json({ error: 'SYNC_PULL_FAILED' });
  }
});

// Direct per-resource endpoint to explicitly test RLS cross-user isolation
syncRouter.get('/accounts/:id', async (req, res) => {
  const rows = await withUserTx(req.auth!.userId, async (client) => {
    const r = await client.query('SELECT * FROM accounts WHERE id = $1', [req.params.id]);
    return r.rows;
  });
  if (rows.length === 0) {
    res.status(404).json({ error: 'NOT_FOUND' });
    return;
  }
  res.json({ account: rows[0] });
});

syncRouter.get('/transactions/:id', async (req, res) => {
  const rows = await withUserTx(req.auth!.userId, async (client) => {
    const r = await client.query('SELECT * FROM transactions WHERE id = $1', [req.params.id]);
    return r.rows;
  });
  if (rows.length === 0) {
    res.status(404).json({ error: 'NOT_FOUND' });
    return;
  }
  res.json({ transaction: rows[0] });
});

const pushSchema = z.object({
  isGuestMerge: z.boolean().optional().default(false),
  accounts: z
    .array(
      z.object({
        id: z.string().uuid(),
        name: z.string().min(1).max(120),
        type: z.enum(['cash', 'bank', 'wallet', 'savings', 'other']).default('cash'),
        currencyCode: z.enum(['IQD', 'USD']).default('IQD'),
        openingBalanceMinor: z.number().int(),
        isLiquid: z.boolean().default(true),
        includeInDailyCalc: z.boolean().default(true),
        isActive: z.boolean().default(true),
        version: z.number().int().min(1),
        deletedAt: z.string().nullable().optional(),
      })
    )
    .optional()
    .default([]),
  transactions: z
    .array(
      z.object({
        id: z.string().uuid(),
        idempotencyKey: z.string().min(4).max(120),
        kind: z.enum([
          'expense',
          'income',
          'transfer',
          'refund',
          'debt_give',
          'debt_take',
          'debt_repay',
          'debt_collect',
          'fee',
        ]),
        occurredAt: z.string(),
        localDate: z.string(),
        categoryId: z.string().uuid().nullable().optional(),
        parentTransactionId: z.string().uuid().nullable().optional(),
        obligationId: z.string().uuid().nullable().optional(),
        debtId: z.string().uuid().nullable().optional(),
        note: z.string().max(500).nullable().optional(),
        version: z.number().int().min(1),
        deletedAt: z.string().nullable().optional(),
        forceResolution: z.enum(['client_wins']).optional(),
        legs: z
          .array(
            z.object({
              accountId: z.string().uuid(),
              amountMinor: z.number().int().positive(),
              currencyCode: z.enum(['IQD', 'USD']),
              direction: z.enum(['debit', 'credit']),
              isFee: z.boolean().optional().default(false),
            })
          )
          .min(1),
      })
    )
    .optional()
    .default([]),
});

/**
 * Idempotent push with optimistic version conflict detection and tombstone protection.
 * - Never duplicates an item on reconnect (idempotency_key + UUID).
 * - Never resurrects a deleted tombstone.
 * - Returns both server & client versions on concurrent edit conflicts so user can choose.
 */
syncRouter.post('/push', async (req, res) => {
  if (await isCloudMaintenanceEnabled()) {
    res.status(503).json({
      error: 'CLOUD_MAINTENANCE',
      message: 'المزامنة السحابية في وضع الصيانة مؤقتاً. ستتم مزامنة بياناتك تلقائياً بعد انتهاء الصيانة.',
    });
    return;
  }

  const parsed = pushSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'VALIDATION_ERROR', details: parsed.error.flatten() });
    return;
  }

  const userId = req.auth!.userId;
  const conflicts: Array<{
    entity: string;
    id: string;
    serverCopy: Record<string, unknown>;
    clientCopy: Record<string, unknown>;
  }> = [];
  const applied = { accounts: 0, transactions: 0, skippedDuplicates: 0 };

  try {
    await withUserTx(userId, async (client) => {
      // 1. Sync Accounts
      for (const acc of parsed.data.accounts) {
        const existing = await client.query('SELECT * FROM accounts WHERE id = $1', [acc.id]);
        if (existing.rows.length === 0) {
          await client.query(
            `INSERT INTO accounts
               (id, user_id, name, type, currency_code, opening_balance_minor, is_liquid, include_in_daily_calc, is_active, version, deleted_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
            [
              acc.id,
              userId,
              acc.name,
              acc.type,
              acc.currencyCode,
              acc.openingBalanceMinor,
              acc.isLiquid,
              acc.includeInDailyCalc,
              acc.isActive,
              acc.version,
              acc.deletedAt || null,
            ]
          );
          applied.accounts++;
        } else {
          const srv = existing.rows[0];
          if (srv.deleted_at && !acc.deletedAt) {
            // Never resurrect deleted tombstone
            applied.skippedDuplicates++;
            continue;
          }
          if (acc.version < srv.version) {
            conflicts.push({ entity: 'account', id: acc.id, serverCopy: srv, clientCopy: acc });
            continue;
          }
          await client.query(
            `UPDATE accounts
             SET name = $1, type = $2, opening_balance_minor = $3, is_liquid = $4,
                 include_in_daily_calc = $5, is_active = $6, version = $7,
                 deleted_at = COALESCE($8, deleted_at), updated_at = NOW()
             WHERE id = $9`,
            [
              acc.name,
              acc.type,
              acc.openingBalanceMinor,
              acc.isLiquid,
              acc.includeInDailyCalc,
              acc.isActive,
              Math.max(srv.version + 1, acc.version),
              acc.deletedAt || null,
              acc.id,
            ]
          );
          applied.accounts++;
        }
      }

      // 2. Sync Transactions with idempotency, tombstone guard, and conflict detection
      for (const tx of parsed.data.transactions) {
        const byId = await client.query('SELECT * FROM transactions WHERE id = $1', [tx.id]);
        if (byId.rows.length === 0) {
          // Check idempotency key to prevent duplicate guest import or reconnect duplication
          const byIdemp = await client.query(
            'SELECT id FROM transactions WHERE idempotency_key = $1',
            [tx.idempotencyKey]
          );
          if (byIdemp.rows.length > 0) {
            applied.skippedDuplicates++;
            continue;
          }

          await client.query(
            `INSERT INTO transactions
               (id, user_id, idempotency_key, kind, occurred_at, local_date, category_id, parent_transaction_id, obligation_id, debt_id, note, version, deleted_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
            [
              tx.id,
              userId,
              tx.idempotencyKey,
              tx.kind,
              tx.occurredAt,
              tx.localDate,
              tx.categoryId || null,
              tx.parentTransactionId || null,
              tx.obligationId || null,
              tx.debtId || null,
              tx.note || null,
              tx.version,
              tx.deletedAt || null,
            ]
          );
          for (const leg of tx.legs) {
            await client.query(
              `INSERT INTO transaction_legs (transaction_id, user_id, account_id, amount_minor, currency_code, direction, is_fee)
               VALUES ($1,$2,$3,$4,$5,$6,$7)`,
              [tx.id, userId, leg.accountId, leg.amountMinor, leg.currencyCode, leg.direction, leg.isFee]
            );
          }
          applied.transactions++;
        } else {
          const srv = byId.rows[0];
          // Tombstone guard: never resurrect a deleted transaction
          if (srv.deleted_at && !tx.deletedAt) {
            applied.skippedDuplicates++;
            continue;
          }
          // Optimistic version conflict detection (two devices edited same transaction)
          if (tx.version <= srv.version && tx.forceResolution !== 'client_wins') {
            const srvLegs = await client.query(
              'SELECT * FROM transaction_legs WHERE transaction_id = $1',
              [tx.id]
            );
            conflicts.push({
              entity: 'transaction',
              id: tx.id,
              serverCopy: { ...srv, legs: srvLegs.rows },
              clientCopy: tx,
            });
            continue;
          }
          await client.query(
            `UPDATE transactions
             SET kind = $1, occurred_at = $2, local_date = $3, category_id = $4,
                 note = $5, version = $6, deleted_at = COALESCE($7, deleted_at), updated_at = NOW()
             WHERE id = $8`,
            [
              tx.kind,
              tx.occurredAt,
              tx.localDate,
              tx.categoryId || null,
              tx.note || null,
              srv.version + 1,
              tx.deletedAt || null,
              tx.id,
            ]
          );
          await client.query('DELETE FROM transaction_legs WHERE transaction_id = $1', [tx.id]);
          for (const leg of tx.legs) {
            await client.query(
              `INSERT INTO transaction_legs (transaction_id, user_id, account_id, amount_minor, currency_code, direction, is_fee)
               VALUES ($1,$2,$3,$4,$5,$6,$7)`,
              [tx.id, userId, leg.accountId, leg.amountMinor, leg.currencyCode, leg.direction, leg.isFee]
            );
          }
          applied.transactions++;
        }
      }
    });

    res.json({
      applied,
      conflicts,
      serverTimeUtc: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[sync/push]', err);
    res.status(500).json({ error: 'SYNC_PUSH_FAILED' });
  }
});
