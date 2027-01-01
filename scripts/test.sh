#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
echo "=== [1/3] اختبارات الخادم وقاعدة البيانات وRLS والتزامن ==="
(cd "$ROOT_DIR/backend" && npm run build && NODE_ENV=test npm test)
echo "=== [2/3] فحص وبناء الموقع ولوحة الإدارة ==="
(cd "$ROOT_DIR/web" && npm run typecheck && npm run build)
echo "=== [3/3] فحص واختبار تطبيق Android (Flutter) ==="
(cd "$ROOT_DIR/mobile" && flutter analyze && flutter test)
echo "✅ نجحت جميع الاختبارات بنجاح!"
