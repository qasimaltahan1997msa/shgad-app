#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
echo "=== [1/4] تثبيت حزم الخادم الخلفي (Backend) ==="
(cd "$ROOT_DIR/backend" && npm install)
echo "=== [2/4] تطبيق ترحيلات PostgreSQL وبيانات التجربة العراقية ==="
(cd "$ROOT_DIR/backend" && npm run migrate && npm run seed)
echo "=== [3/4] تثبيت حزم الموقع ولوحة الإدارة (Web) ==="
(cd "$ROOT_DIR/web" && npm install)
echo "=== [4/4] تجهيز حزم تطبيق Android (Flutter) ==="
(cd "$ROOT_DIR/mobile" && flutter pub get)
echo "✅ اكتمل تجهيز بيئة مشروع باقي بنجاح!"
