#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$ROOT_DIR/.env"
BACKUP_DIR="$ROOT_DIR/backups"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RAW_FILE="$BACKUP_DIR/baqi_${STAMP}.sql"
ENC_FILE="${RAW_FILE}.enc"

pg_dump "$DATABASE_ADMIN_URL" --no-owner --no-acl -f "$RAW_FILE"
# Encrypt backup with AES-256-CBC using COOKIE_SECRET or BACKUP_PASSPHRASE
PASS="${BACKUP_PASSPHRASE:-$COOKIE_SECRET}"
openssl enc -aes-256-cbc -pbkdf2 -salt -in "$RAW_FILE" -out "$ENC_FILE" -pass "pass:${PASS}"
rm -f "$RAW_FILE"
SHA="$(sha256sum "$ENC_FILE" | awk '{print $1}')"
SIZE="$(stat -c%s "$ENC_FILE")"

psql "$DATABASE_ADMIN_URL" -c "INSERT INTO backup_logs (backup_file, size_bytes, sha256, status) VALUES ('$(basename "$ENC_FILE")', ${SIZE}, '${SHA}', 'success');"
echo "✅ Encrypted backup created: $ENC_FILE (size=${SIZE}B, sha256=${SHA})"
