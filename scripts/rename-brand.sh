#!/usr/bin/env bash
# تبديل اسم التطبيق ومعرّف الحزمة مركزياً قبل أول نشر عام
# الاستخدام: ./scripts/rename-brand.sh "مضبوط" "Mazboot" "iq.mazboot.app"
set -euo pipefail
if [ $# -lt 3 ]; then
  echo "Usage: $0 <AR_NAME> <EN_NAME> <ANDROID_PACKAGE_ID>"
  echo "Example: $0 \"مضبوط\" \"Mazboot\" \"iq.mazboot.app\""
  exit 1
fi
AR_NAME="$1"
EN_NAME="$2"
PKG_ID="$3"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

python3 - "$ROOT_DIR" "$AR_NAME" "$EN_NAME" "$PKG_ID" << 'PY'
import json, pathlib, sys
root, ar, en, pkg = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]

# 1. brand.config.json
cfg_p = root / "brand.config.json"
cfg = json.loads(cfg_p.read_text(encoding="utf-8"))
cfg["appNameAr"] = ar
cfg["appFullTitleAr"] = f"{ar} — {cfg['appTaglineAr']}"
cfg["appNameEn"] = en
cfg["appFullTitleEn"] = f"{en} — {cfg['appTaglineEn']}"
cfg["androidPackageId"] = pkg
cfg_p.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

# 2. AndroidManifest.xml label & build.gradle.kts default applicationId
manifest_p = root / "mobile/android/app/src/main/AndroidManifest.xml"
manifest_p.write_text(
    manifest_p.read_text(encoding="utf-8").replace('android:label="باقي"', f'android:label="{ar}"'),
    encoding="utf-8",
)
gradle_p = root / "mobile/android/app/build.gradle.kts"
gradle_p.write_text(
    gradle_p.read_text(encoding="utf-8").replace('"iq.baqi.app"', f'"{pkg}"'),
    encoding="utf-8",
)

# 3. Flutter AppConfig
appcfg_p = root / "mobile/lib/core/config/app_config.dart"
txt = appcfg_p.read_text(encoding="utf-8")
txt = txt.replace("defaultValue: 'باقي'", f"defaultValue: '{ar}'")
txt = txt.replace("defaultValue: 'Baqi'", f"defaultValue: '{en}'")
appcfg_p.write_text(txt, encoding="utf-8")

print(f"✅ Updated brand centrally -> AR='{ar}', EN='{en}', PackageID='{pkg}'")
PY
