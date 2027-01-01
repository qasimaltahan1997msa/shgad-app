#!/usr/bin/env bash
set -euo pipefail
if [ $# -lt 1 ]; then
  echo "Usage: $0 <path-to-encrypted-backup.sql.enc> [target_db_url]"
  exit 1
fi
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT_DIR/.env"
ENC_FILE="$1"
TARGET_URL="${2:-$TEST_DATABASE_ADMIN_URL}"
PASS="${BACKUP_PASSPHRASE:-$COOKIE_SECRET}"
TMP_SQL="/tmp/baqi_restore_test_$$.sql"

openssl enc -d -aes-256-cbc -pbkdf2 -in "$ENC_FILE" -out "$TMP_SQL" -pass "pass:${PASS}"
psql "$TARGET_URL" -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
psql "$TARGET_URL" -v ON_ERROR_STOP=1 -f "$TMP_SQL" >/dev/null
psql "$TARGET_URL" -v ON_ERROR_STOP=1 -c "GRANT USAGE ON SCHEMA public TO baqi_app; GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO baqi_app; GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO baqi_app; REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM baqi_app;"
rm -f "$TMP_SQL"
ROW_COUNT="$(psql "$TARGET_URL" -tAc "SELECT COUNT(*) FROM profiles;")"
psql "$DATABASE_ADMIN_URL" -c "UPDATE backup_logs SET restore_tested_at = NOW(), restore_test_result = 'PASSED (profiles=${ROW_COUNT})' WHERE backup_file = '$(basename "$ENC_FILE")';"
echo "✅ Restore test verified successfully! Restored profiles count: ${ROW_COUNT}"
