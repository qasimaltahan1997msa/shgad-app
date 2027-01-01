#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$ROOT_DIR/dist"
mkdir -p "$DIST_DIR"

echo "=== بناء APK تجريبي للتثبيت على الهاتف ==="
(cd "$ROOT_DIR/mobile" && flutter build apk --debug \
  --dart-define=BAQI_CHANNEL=play_consumption \
  --dart-define=BAQI_DEMO_OFFLINE=true)
cp "$ROOT_DIR/mobile/build/app/outputs/flutter-apk/app-debug.apk" "$DIST_DIR/shgad-v1.0.0-play-debug.apk"

echo "=== بناء AAB (إصدار الإنتاج — موقّع عند وجود keystore.properties وإلا غير موقّع) ==="
(cd "$ROOT_DIR/mobile" && flutter build appbundle --release \
  --dart-define=BAQI_CHANNEL=play_consumption \
  --dart-define=BAQI_DEMO_OFFLINE=false)
if [ -f "$ROOT_DIR/mobile/android/keystore.properties" ]; then
  cp "$ROOT_DIR/mobile/build/app/outputs/bundle/release/app-release.aab" "$DIST_DIR/shgad-v1.0.0-play-release-signed.aab"
else
  cp "$ROOT_DIR/mobile/build/app/outputs/bundle/release/app-release.aab" "$DIST_DIR/shgad-v1.0.0-play-release-unsigned.aab"
fi

echo "=== توليد بصمات SHA-256 ==="
(cd "$DIST_DIR" && sha256sum *.apk *.aab 2>/dev/null > SHA256SUMS.txt || true)
cat "$DIST_DIR/SHA256SUMS.txt"
