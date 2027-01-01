#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
echo "تشغيل الخادم الخلفي (منفذ 4000) والموقع ولوحة الإدارة (منفذ 3000)..."
(cd "$ROOT_DIR/backend" && npm run dev) &
PID_BE=$!
(cd "$ROOT_DIR/web" && npm run dev) &
PID_WEB=$!
trap 'kill $PID_BE $PID_WEB 2>/dev/null || true' EXIT
echo "Backend API: http://localhost:4000/health"
echo "Website:     http://localhost:3000"
echo "Owner Admin: http://localhost:3000/admin"
wait
