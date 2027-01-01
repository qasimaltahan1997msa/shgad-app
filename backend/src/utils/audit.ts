import { PoolClient } from 'pg';
import { appPool } from '../db/pool.js';
import { redactSecrets } from './security.js';

export interface AuditEntry {
  actorId: string | null;
  actorRole: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  reason?: string | null;
  result: 'success' | 'denied' | 'failed';
  diff?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function writeAuditLog(
  entry: AuditEntry,
  client?: PoolClient
): Promise<void> {
  const runner = client || appPool;
  await runner.query(
    `INSERT INTO audit_logs
       (actor_id, actor_role, action, target_type, target_id, reason, result, diff_json, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      entry.actorId,
      entry.actorRole,
      entry.action,
      entry.targetType,
      entry.targetId || null,
      entry.reason || null,
      entry.result,
      JSON.stringify(redactSecrets(entry.diff || {})),
      entry.ipAddress || null,
    ]
  );
}
