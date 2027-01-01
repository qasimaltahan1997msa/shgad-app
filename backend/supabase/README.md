# التوافق مع Supabase السحابي

تستخدم قاعدة البيانات الترحيلات القياسية في `backend/migrations/`:
1. `001_core_schema.sql` — جميع الجداول، القيود، الفهارس، وحماية آخر مالك.
2. `002_rls_and_atomic_functions.sql` — سياسات عزل الصفوف (RLS) والدوال الذرية (`atomic_create_order_with_offer` و`atomic_approve_order_payment`).

لتطبيق الترحيلات على مشروع Supabase الخاص بك:
```bash
supabase link --project-ref <YOUR_PROJECT_REF>
psql "$SUPABASE_DB_URL" -f backend/migrations/001_core_schema.sql
psql "$SUPABASE_DB_URL" -f backend/migrations/002_rls_and_atomic_functions.sql
```
تأكد من استخدام دور تطبيق غير خارق (`NOBYPASSRLS`) ومن تفعيل TLS في الاتصال (`sslmode=require`).
