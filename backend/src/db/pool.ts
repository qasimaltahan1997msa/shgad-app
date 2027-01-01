import { Pool, PoolClient } from 'pg';
import { env } from '../config/env.js';

export const appPool = new Pool({
  connectionString: env.databaseUrl,
  max: 20,
});

export const adminPool = new Pool({
  connectionString: env.databaseAdminUrl || env.databaseUrl,
  max: 5,
});

/**
 * Executes a callback inside a PostgreSQL transaction where RLS session variables
 * (app.user_id, app.role) are strictly pinned to the authenticated user using SET LOCAL.
 * Uses baqi_app (NOSUPERUSER, NOBYPASSRLS) so PostgreSQL enforces strict row isolation.
 */
export async function withUserTx<T>(
  userId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await appPool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    await client.query("SELECT set_config('app.role', 'user', true)");
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Executes a callback inside a PostgreSQL transaction scoped to an admin role or system context.
 * Note: RLS still DENIES admin roles from reading private user financial tables!
 */
export async function withRoleTx<T>(
  role: 'owner' | 'support' | 'marketer' | 'accountant' | 'system' | 'anonymous',
  actorId: string | null,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await appPool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.user_id', $1, true)", [actorId || '']);
    await client.query("SELECT set_config('app.role', $1, true)", [role]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
