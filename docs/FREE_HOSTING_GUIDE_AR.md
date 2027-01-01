# دليل الاستضافة المجانية 100% (\$0 شهرياً) لمشروع «شكد — Shgad»

هذه الخطة مجانية بالكامل كبداية بدون بطاقة بنكية، ومناسبة جداً لأول **300–500 مستخدم** وللتجربة الحية من هاتفك بالعراق قبل دفع أي اشتراك شهري.

---

## مكونات الخطة المجانية الموصى بها (\$0 / شهر)

| المكوّن | الخدمة المجانية الموصى بها | المزايا | الملاحظة الصريحة (حدود المجاني) |
|---|---|---|---|
| **1. قاعدة البيانات (PostgreSQL + RLS)** | **Supabase Free** (أو **Neon Free**) | 500 MB PostgreSQL حقيقي مع سياسات RLS جاهزة 100%. | Supabase Free يتوقف بعد 7 أيام خمول تام (أو استخدم Neon Free فلا ينطفئ). |
| **2. الموقع ولوحة الإدارة (`/admin`)** | **Vercel Free (Hobby)** | سريع جداً عالمياً، HTTPS مجاني تلقائي، رابط فوري مثل `shgad.vercel.app`. | للاستخدام الشخصي/التجريبي الأولي (للشركات الكبيرة لاحقاً تترقّى أو تنقل لـ VPS). |
| **3. الخادم الخلفي (Backend API)** | **Render Free** (جاهز بملف `render.yaml`) | نشر تلقائي من GitHub مع HTTPS مجاني وتوليد تلقائي لمفاتيح التشفير. | ينام بعد 15 دقيقة بلا طلبات ويأخذ ~30 ثانية للاستيقاظ عند أول طلب (لا يؤثر إطلاقاً على عمل التطبيق أوفلاين على الهاتف!). |
| **4. البريد الإلكتروني (تحقق واستعادة)** | **Resend Free** | 3,000 رسالة شهرياً مجاناً (جاهز بالكود عبر `RESEND_API_KEY`). | — |

> **متى تنتقل من المجاني إلى VPS بـ \$5 شهرياً؟**
> بمجرد ما يصير عندك **3 مشتركين سنويين فقط عبر سوبركي** (`3 × 25,000 = 75,000 د.ع`)، تغطي تكلفة VPS دائم يعمل 24/7 بلا نوم عبر ملف `deploy/docker-compose.prod.yml` الجاهز عندك!

---

## خطوات التشغيل المجاني في 15 دقيقة (كل الحسابات باسمك كمالك)

### الخطوة 1: ارفع الكود على حسابك الخاص في GitHub
أنشئ مستودعاً خاصاً (Private) باسم `shgad-app` وارفع محتويات المشروع (بدون `.env` أو `.local-credentials.txt`).

### الخطوة 2: أنشئ قاعدة البيانات المجانية (Neon أو Supabase)
1. افتح `neon.tech` (الأسهل والأسرع) أو `supabase.com` وأنشئ مشروعاً مجانياً باسم `shgad`.
2. انسخ رابط الاتصال `DATABASE_ADMIN_URL` وشغّل الترحيلات مرة واحدة:
   ```bash
   psql "$DATABASE_ADMIN_URL" -f backend/migrations/001_core_schema.sql
   psql "$DATABASE_ADMIN_URL" -f backend/migrations/002_rls_and_atomic_functions.sql
   ```
3. أنشئ حسابك كمالك رئيسي مرة واحدة:
   ```bash
   OWNER_EMAIL="بريدك@gmail.com" OWNER_NAME="اسمك" npm run bootstrap-owner
   ```
   *(احفظ كلمة المرور ومفتاح 2FA في Google Authenticator).*

### الخطوة 3: انشر الخادم الخلفي مجاناً على Render
1. افتح `render.com` ← **New → Blueprint** ← اربط مستودع `shgad-app`.
2. سيتعرّف تلقائياً على ملف `render.yaml` ويولّد جميع مفاتيح الأمان عشوائياً.
3. أدخل فقط `DATABASE_URL` و`DATABASE_ADMIN_URL` و`NEXT_PUBLIC_SITE_URL` واضغط **Apply**.
4. سيعطيك رابط API مجاني محمي مثل: `https://shgad-api.onrender.com`.

### الخطوة 4: انشر الموقع ولوحة الإدارة مجاناً على Vercel
1. افتح `vercel.com` ← **Add New Project** ← اختر `shgad-app` وحدّد **Root Directory = `web`**.
2. أضف متغيّر بيئة واحد فقط:
   - `INTERNAL_API_URL` = `https://shgad-api.onrender.com`
3. اضغط **Deploy** — خلال دقيقة واحدة سيفتح موقعك الحيّ ولوحة إدارتك على:
   - الموقع والخطط (مع محفظة سوبركي `5408867991`): `https://shgad.vercel.app`
   - لوحة إدارة المالك من هاتفك: `https://shgad.vercel.app/admin`
   - صفحة حذف الحساب (لمتجر Google Play): `https://shgad.vercel.app/delete-account`

### الخطوة 5: اربط التطبيق بالرابط الحيّ
عند بناء النسخة النهائية للتطبيق، مرّر رابط Render فقط:
```bash
flutter build appbundle --release --dart-define=BAQI_CHANNEL=play_consumption --dart-define=BAQI_DEMO_OFFLINE=false --dart-define=BAQI_API_URL=https://shgad-api.onrender.com
```
