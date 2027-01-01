# دليل الملكية، التكاليف التشغيلية التقديرية، والنشر والنسخ الاحتياطي

## 1. مبدأ الملكية الكاملة للمشروع

يجب أن تكون **جميع الحسابات والمفاتيح التالية باسمك الشخصي وتحت سيطرتك وحدك** (لا ترسل أي كلمات سر أو مفاتيح في الدردشة أبداً):

1. **النطاق (Domain):** مثل `baqi.iq` أو `baqi-app.com` مسجل بحسابك في Cloudflare Registrar أو Namecheap.
2. **مستودع الكود المصدري:** مستودع خاص (Private) في حسابك على GitHub.
3. **قاعدة البيانات (PostgreSQL / Supabase):** مشروع باسمك في Supabase أو مزود PostgreSQL مدار.
4. **استضافة الخادم والموقع:** حسابك في Railway أو Render أو VPS (مثل Hetzner / DigitalOcean) أو Cloud Run + Vercel.
5. **حساب مطوّر Google Play Console:** باسمك الشخصي كمالك للتطبيق.
6. **مفتاح توقيع Android للإنتاج (`upload-keystore.jks`):** يُولَّد على حاسوبك الخاص ويُحفظ في مدير أسرار (1Password / Bitwarden) + GitHub Actions Secrets، ولا يُرفع للمستودع أبداً.

---

## 2. التكاليف التشغيلية الشهرية التقديرية (مع الافتراضات)

> الأسعار تقديرية بالدولار الأمريكي (USD) وقابلة للتغير حسب المزود ومعدل الصرف اليومي.

| المرحلة | الافتراض (المستخدمون النشطون) | النطاق (شهرياً) | قاعدة البيانات (PostgreSQL/Supabase) | استضافة الويب + API | البريد (SMTP/Resend) | الإجمالي الشهري التقديري |
|---|---|---:|---:|---:|---:|---:|
| **تطوير محلي** | 0 (حاسوبك فقط) | \$0 | \$0 (محلي) | \$0 (محلي) | \$0 (صندوق اختبار) | **\$0 / شهر** |
| **إطلاق أولي** | حتى 2,000 مستخدم نشط | ~\$1 | \$0 – \$15 (Supabase Free/Nano أو VPS) | \$5 – \$12 (VPS 2GB أو Render/Railway) | \$0 (خطة مجانية 3,000 بريد) | **\$6 – \$28 / شهر** |
| **نمو متوسط** | 10,000 مستخدم نشط (مع مزامنة) | ~\$1 | \$25 (Supabase Pro مع نسخ يومية) | \$20 – \$35 (خادمان صغيران + CDN) | \$10 – \$20 | **\$56 – \$81 / شهر** |
| **توسع عالي** | 50,000+ مستخدم نشط | ~\$1 | \$75 – \$150 (قراءة موزعة + PITR) | \$60 – \$120 | \$25 – \$50 | **\$161 – \$321 / شهر** |

- **تكلفة Google Play Developer لمرة واحدة:** \$25 تُدفع مرة واحدة عند فتح حساب المطوّر.
- **ملاحظة مهمة:** لأن تطبيق «باقي» يعمل محلياً أولاً (Offline-First) للمستخدمين المجانيين بلا مزامنة، فإن تكلفة الخادم تبقى منخفضة جداً ولا تنمو إلا مع نمو مشتركي Plus الذين يفعّلون المزامنة السحابية!

---

## 3. خطوات تهيئة المالك الأول (لمرة واحدة فقط)

بعد إعداد قاعدة بيانات الإنتاج وتطبيق الترحيلات (`npm run migrate`):
```bash
OWNER_EMAIL="owner@yourdomain.com" OWNER_NAME="اسمك" npm run bootstrap-owner
```
سيطبع الأمر لمرة واحدة كلمة المرور العشوائية ورمز `TOTP Secret` ورابط `otpauth://` لإضافته فوراً إلى تطبيق المصادقة الثنائية (Google Authenticator).

---

## 4. خطوات توليد مفتاح التوقيع وبناء AAB موقّع للنشر

1. على حاسوبك الخاص (خارج مجلد المستودع):
```bash
keytool -genkey -v -keystore ~/secure-keys/baqi-upload-key.jks \
  -keyalg RSA -keysize 2048 -validity 10000 -alias baqi-upload
```
2. أنشئ ملف `mobile/android/keystore.properties` محلياً (مضاف إلى `.gitignore` ولن يُرفع):
```properties
storeFile=/absolute/path/to/baqi-upload-key.jks
storePassword=كلمة_مرور_المخزن
keyAlias=baqi-upload
keyPassword=كلمة_مرور_المفتاح
```
3. تحقق من الاسم ومعرّف الحزمة النهائي (`iq.baqi.app` أو غيره عبر `-PBAQI_APP_ID=...`) ثم ابنِ الإصدار الإنتاجي:
```bash
cd mobile
flutter build apk --release --dart-define=BAQI_CHANNEL=play_consumption --dart-define=BAQI_DEMO_OFFLINE=false --dart-define=BAQI_API_URL=https://api.yourdomain.com
flutter build appbundle --release --dart-define=BAQI_CHANNEL=play_consumption --dart-define=BAQI_DEMO_OFFLINE=false --dart-define=BAQI_API_URL=https://api.yourdomain.com
```
4. للتحقق من التوقيع قبل الرفع إلى Google Play:
```bash
jarsigner -verify -verbose -certs mobile/build/app/outputs/bundle/release/app-release.aab
```
5. كما يتوفر مسار CI جاهز في `.github/workflows/android-release.yml` يقرأ المفتاح من GitHub Secrets ويُخرج APK وAAB موقّعين كملفات قابلة للتنزيل.

---

## 5. النسخ الاحتياطي المشفّر، الاستعادة، التحديث، والرجوع للإصدار السابق

- **النسخ الاحتياطي المشفّر (AES-256-CBC):**
  شغّل `./scripts/backup.sh` يومياً عبر Cron؛ يُشفَّر ملف `pg_dump` ويُسجَّل حجمه وبصمته `SHA-256` في جدول `backup_logs`.
- **اختبار الاستعادة الدوري:**
  شغّل `./scripts/restore.sh backups/<file>.sql.enc` شهرياً ضد قاعدة اختبار للتأكد الفعلي من سلامة الاستعادة.
- **التحديث الآمن:**
  1) خذ نسخة احتياطية فورية (`./scripts/backup.sh`).
  2) فعّل **وضع الصيانة السحابية** من لوحة الإدارة (دون تعطيل عمل التطبيق محلياً).
  3) طبّق الترحيلات (`npm run migrate`) وابنِ الكود الجديد ثم أعد التشغيل.
  4) أوقف وضع الصيانة وتحقق من `/health`.
- **الرجوع للإصدار السابق (Rollback):**
  1) أعد نشر الوسم (Git Tag / Docker Image) السابق للخادم والويب.
  2) إن لزم تراجع قاعدة البيانات، استعد آخر نسخة احتياطية مشفرة قبل التحديث عبر `./scripts/restore.sh`.
  3) في Google Play Console، استخدم خيار Halt Rollout أو ترقية الإصدار السابق برقم `versionCode` جديد.
