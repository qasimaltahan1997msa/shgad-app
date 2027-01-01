# سجل التقدم والأوامر الفعلية — مشروع «باقي» (STATUS.md)

## حالة المراحل (مكتمل محلياً بالكامل)

| المرحلة | الوصف | الحالة | الملاحظات |
|---|---|---|---|
| 1 | فحص البيئة وتأسيس المستودع والهوية | ✅ مكتمل | Flutter 3.50.0، Dart 3.14.0، Android SDK 35/36، NDK r28c، JDK 21، Node 22، PostgreSQL 16.16، خط Tajawal + OFL، الشعار SVG والأيقونات التكيفية |
| 2 | قاعدة البيانات PostgreSQL + RLS + الخادم الخلفي | ✅ مكتمل | ترحيلات `001` و`002`، عزل RLS صارم، الدوال الذرية، بيانات تجريبية عراقية لـ 3 أشهر + مسودة «عرض رمضان»، 6/6 اختبارات تكامل وأمان ناجحة |
| 3 | تطبيق Android (Flutter & Dart) | ✅ مكتمل | المحرك المحاسبي بالأعداد الصحيحة، SQLCipher + Keystore، 4 تبويبات + إدخال سريع، تقارير + PDF عربي وCSV، قناة `play_consumption` افتراضياً، `flutter analyze` بصفر أخطاء، 8/8 اختبارات ناجحة |
| 4 | الموقع الإلكتروني ولوحة إدارة المالك (Next.js 15) | ✅ مكتمل | الموقع العام، الخطط والعروض، حساب العميل، صفحة حذف الحساب العامة، ولوحة `/admin` المتجاوبة للهاتف مع 2FA TOTP وRBAC |
| 5 | الاختبارات والقبول الحي وبناء APK / AAB | ✅ مكتمل | اختبار قبول حي مصوّر بـ Chrome CDP (6 صور حقيقية)، اختبار النسخ الاحتياطي المشفر والاستعادة، وبناء `APK` و`AAB` فعليين |
| 6 | الأدلة العربية المصورة والتسليم في `dist/` | ✅ مكتمل | دليل «كيف أدير باقي من هاتفي؟» المصوّر + الأدلة التقنية والتكاليف والمتجر + `dist/SHA256SUMS.txt` وأرشيف المصدر الخالي من الأسرار |

## سجل الأوامر الفعلية المنفذة ونتائجها

- `flutter doctor -v` → نجاح (Android toolchain + SDK 35/36 + OpenJDK 21).
- `cd backend && npm run build && npm run migrate && npm run seed && NODE_ENV=test npm test` → نجاح (6/6 اختبارات).
- `cd mobile && flutter analyze && flutter test` → نجاح (0 أخطاء تحليل، 8/8 اختبارات محاسبية وواجهات).
- `cd web && npm run typecheck && npm run build` → نجاح (7 صفحات إنتاجية).
- `./scripts/backup.sh && ./scripts/restore.sh <latest>` → نجاح (تشفير AES-256 واستعادة 7 ملفات شخصية).
- `node scripts/run-acceptance-e2e.mjs` → نجاح 100% + التقاط 6 صور في `docs/screenshots/`.
- `cd mobile && flutter build apk --debug --dart-define=BAQI_CHANNEL=play_consumption --dart-define=BAQI_DEMO_OFFLINE=true` → نجاح (`174 MB`).
- `cd mobile && flutter build appbundle --release --dart-define=BAQI_CHANNEL=play_consumption --dart-define=BAQI_DEMO_OFFLINE=false` → نجاح (`66 MB` غير موقّع جاهز لمفتاح الإنتاج).

## بصمات التسليم الفعلية في `dist/`

| الملف | الحجم | SHA-256 |
|---|---|---|
| `dist/baqi-v1.0.0-play-debug.apk` | 174 MB | `31a34d45762d2973b996a7d6695268a842c9d152fd9168420214454288b25a38` |
| `dist/baqi-v1.0.0-play-release-unsigned.aab` | 66 MB | `60793f8d8e417d47c184801119bb1446867c5ca0e707fdb7e744601528d268b9` |
| `dist/baqi-source-v1.0.0-no-secrets.tar.gz` | 2.6 MB | `47858eddcecfaa4c41b1a4b27e9efc1e072c0cd03a7b1f6549c6c8c52bbf23b3` |
