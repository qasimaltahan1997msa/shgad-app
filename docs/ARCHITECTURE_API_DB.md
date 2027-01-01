# البنية التقنية، مخطط قاعدة البيانات، وواجهات API

## 1. هيكل المستودع الواحد (Monorepo)

- `brand.config.json`: الإعداد المركزي للاسم (`باقي`) ومعرّف الحزمة (`iq.baqi.app`) والألوان (`#10263B`, `#087565`, `#F5F7FA`).
- `backend/`: خادم Node.js + TypeScript + Express + PostgreSQL 16 + ترحيلات SQL وسياسات RLS ودوال ذرية + توافق Supabase.
- `mobile/`: تطبيق Android بـ Flutter 3.50 / Dart 3.14 مع محرك محاسبي صحيح (`int`) وSQLCipher وAndroid Keystore.
- `web/`: موقع مستقل ولوحة إدارة المالك (`/admin`) بـ Next.js 15 + TypeScript + Vanilla CSS.
- `design/`: الشعار الأصلي SVG والأيقونة الأحادية والتكيفية وشاشة البدء وخطوط `Tajawal` مع رخصة `OFL.txt`.
- `scripts/`: سكريبتات التجهيز والتشغيل والاختبار والبناء والنسخ الاحتياطي المشفر والاستعادة.
- `dist/`: حزم التسليم الفعلية مع بصمات `SHA-256`.

---

## 2. مخطط قاعدة البيانات PostgreSQL (ترحيلات `backend/migrations/`)

### الجداول الأساسية (001_core_schema.sql)
1. **المستخدمون والجلسات والأدوار:** `profiles`, `devices`, `sessions`, `admin_roles` (مع trigger `prevent_removing_last_owner`).
2. **الدفتر المحاسبي الخاص بالمستخدم (أعداد صحيحة `BIGINT` حصراً):**
   `accounts`, `categories`, `salary_cycles`, `exchange_rates` (كسر نسبي `numerator/denominator`), `transactions`, `transaction_legs`, `budgets`, `savings_goals`, `debts`, `obligations`.
3. **الاشتراكات والعروض والمالية:**
   `plans`, `plan_price_versions`, `collection_methods`, `offers`, `offer_views`, `orders`, `offer_reservations`, `offer_redemptions`, `payments`, `refunds`, `entitlements`, `owner_grants`, `play_billing_purchases`.
4. **المحتوى والدعم والتشغيل والتدقيق:**
   `cms_content`, `notifications_campaigns`, `support_tickets`, `support_ticket_replies`, `account_deletion_requests`, `operational_expenses`, `backup_logs`, `sync_job_failures`, `crash_stats`, `mail_outbox`, `audit_logs`.

### سياسات العزل والدوال الذرية (002_rls_and_atomic_functions.sql)
- **RLS صارم (`FORCE ROW LEVEL SECURITY`)** على جميع الجداول المالية العشرة عبر دور التطبيق غير الخارق `baqi_app` (`NOBYPASSRLS`): لا يقرأ المستخدم إلا صفوفه (`user_id = app_current_user_id()`)، وحتى أدوار الإدارة محجوبة على مستوى قاعدة البيانات عن قراءة الأرصدة أو الحركات أو الملاحظات!
- **عدم قابلية تعديل سجل التدقيق:** تم سحب `UPDATE, DELETE, TRUNCATE` على `audit_logs` من دور `baqi_app`.
- **`atomic_create_order_with_offer(...)`**: يقفل صف العرض (`FOR UPDATE`)، يزيل الحجوزات المنتهية، يتحقق من الفترة والسقف والحد لكل حساب، ويحجز الحصة ذرياً لمنع تجاوز السقف في الطلبات المتزامنة.
- **`atomic_approve_order_payment(...)`**: يقفل الطلب (`FOR UPDATE`)، يمنع الاعتماد المزدوج وتكرار رقم المرجع، يسجل الدفعة، ويحسب الصلاحية من `GREATEST(NOW(), active_expires_at)`.

---

## 3. ملخص واجهات API الرئيسية (`/api/v1`)

| المسار | الطريقة | الصلاحية | الوصف | أمثلة النجاح / الفشل |
|---|---|---|---|---|
| `/health` | GET | عام | فحص صحة الخادم والقاعدة | `200 {status:"ok"}` / `503` |
| `/auth/register` | POST | عام | إنشاء حساب للمزامنة أو الموقع | `201 {user, accessToken}` / `409 EMAIL_EXISTS` |
| `/auth/login` | POST | عام | دخول عميل أو إداري (مع `totpCode`) | `200 {accessToken}` / `401 INVALID_TOTP` |
| `/auth/me` | GET / PATCH | مستخدم | بيانات الملف وحالة الصلاحية (يمنع تعديل الدور/الخطة) | `200` / `403 FORBIDDEN_FIELD` |
| `/auth/deletion-request` | POST | عام / تطبيق | طلب حذف الحساب مع إرسال رمز تحقق | `201 {requestId}` / `400` |
| `/sync/status` | GET | مستخدم | حالة الصيانة السحابية + صلاحية Plus موقّعة صالحة 72 ساعة دون إنترنت | `200 {entitlement}` |
| `/sync/push` & `/sync/pull` | POST / GET | مستخدم (RLS) | مزامنة بالـ UUID ومنع التكرار وكشف التعارض وإرجاع النسختين | `200 {applied, conflicts}` / `503 CLOUD_MAINTENANCE` |
| `/public/app-config` | GET | عام / Play | إعدادات محايدة لتطبيق Play (خالية من الشراء) | `200 {playBillingEnabled:false}` |
| `/public/plans` | GET | ويب فقط | الخطط والعروض المؤهلة (محجوب عن `play_consumption`) | `200 {plans}` / `403 CHANNEL_RESTRICTED` |
| `/public/orders` | POST | مستخدم ويب | إنشاء طلب اشتراك وحجز حصة العرض ذرياً | `201 {order}` / `409 OFFER_QUOTA_EXHAUSTED` |
| `/public/orders/:id/submit-payment` | POST | مستخدم ويب | إرسال رقم مرجع الدفع للمطابقة | `200 {order}` / `409 DUPLICATE_PAYMENT_REFERENCE` |
| `/admin/dashboard` | GET | إداري (2FA) | مؤشرات الفترة ومعدل التحول | `200` / `403 FORBIDDEN_ROLE` |
| `/admin/offers` | GET / POST | owner, marketer | عرض وإنشاء ونشر وإيقاف العروض | `201 {offer}` / `409 DUPLICATE_OFFER_CODE` |
| `/admin/finance/orders/:id/approve` | POST | owner, accountant + reauth | مطابقة واعتماد دفعة ذرياً | `200 {approved:true}` / `409 ORDER_ALREADY_APPROVED` |
| `/admin/finance/export.csv` | GET | owner, accountant | تصدير CSV عربي محمي من حقن الصيغ | `200 text/csv` |
| `/admin/users/:id/grant-days` | POST | owner + reauth | منح أيام مجانية بسبب موثق | `201 {grant}` / `403` |
| `/admin/audit-logs` | GET | owner, accountant | استعراض سجل التدقيق غير القابل للتعديل | `200 {logs}` |

---

## 4. التشغيل على Linux و Windows

### على Linux / macOS:
```bash
cp .env.example .env   # ثم اضبط DATABASE_URL ومفاتيح عشوائية
./scripts/setup.sh     # التثبيت والترحيل وبيانات التجربة العراقية
./scripts/dev.sh       # تشغيل الخادم (4000) والموقع والإدارة (3000)
./scripts/test.sh      # تشغيل جميع الاختبارات (Backend + Web + Flutter)
./scripts/build.sh     # بناء APK وAAB وتوليد SHA-256
```

### على Windows (PowerShell):
1. ثبّت: Node.js 22 LTS، PostgreSQL 16، OpenJDK 21، Flutter SDK، Android Studio (SDK 35/36).
2. انسخ `.env.example` إلى `.env` وحدد بيانات PostgreSQL ومفاتيح التشفير.
3. شغّل من PowerShell:
```powershell
cd backend; npm install; npm run migrate; npm run seed; Start-Process npm -ArgumentList "run dev"
cd ..\web; npm install; npm run dev
cd ..\mobile; flutter pub get; flutter test; flutter build apk --debug --dart-define=BAQI_CHANNEL=play_consumption --dart-define=BAQI_DEMO_OFFLINE=true
```
