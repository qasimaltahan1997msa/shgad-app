import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { adminPool, withUserTx } from './pool.js';
import { runMigrations } from './migrate.js';
import { encryptSecret, generateBase32Secret } from '../utils/security.js';
import { env } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function seedDatabase(options?: { writeCredentialsFile?: boolean }) {
  if (env.appEnv === 'production') {
    throw new Error('REFUSING_TO_SEED_PRODUCTION_DATABASE');
  }

  await runMigrations();

  const client = await adminPool.connect();
  const credentialsReport: Array<{
    role: string;
    email: string;
    password: string;
    totpSecret?: string;
    note: string;
  }> = [];

  try {
    // 1. Seed Plans & Price Versions (Free + Plus Monthly 3,000 IQD + Plus Yearly 25,000 IQD)
    const plansData = [
      {
        code: 'free',
        nameAr: 'الباقة المجانية',
        nameEn: 'Free Plan',
        tier: 'free',
        period: 'none',
        days: 0,
        maxWallets: 2,
        amount: 0,
        trialDays: 0,
        features: [
          'إدخال غير محدود للحركات محلياً بدون إنترنت',
          'محفظتان نشطتان (دينار عراقي أو دولار)',
          'ميزانية شهرية ودورة راتب ومعادلة شكد باقي',
          'تقارير أساسية وقفل الجهاز بالبصمة أو الرمز',
          'تصدير كامل لبياناتك وحق حذف الحساب',
        ],
        termsAr: 'مجانية بالكامل بلا قيود زمنية.',
        termsEn: 'Completely free with no time limit.',
      },
      {
        code: 'plus_monthly',
        nameAr: 'شكد بلس — شهري',
        nameEn: 'Shgad Plus — Monthly',
        tier: 'plus',
        period: 'monthly',
        days: 30,
        maxWallets: null,
        amount: 3000,
        trialDays: 7,
        features: [
          'محافظ وحسابات غير محدودة (دينار ودولار)',
          'مزامنة مشفرة بين أجهزتك',
          'تقارير مقارنة الدورات وتصدير PDF عربي وCSV',
          'ميزانيات فئوية متقدمة وجدولة التزامات متكررة',
          'أهداف ادخار متعددة ومتابعة الديون',
        ],
        termsAr: 'اشتراك محدد المدة لـ 30 يوماً بتجديد يدوي. لا يتم أي خصم تلقائي عند انتهاء الفترة، وتبقى بياناتك محفوظة وقابلة للتصدير.',
        termsEn: 'Fixed 30-day manual-renewal subscription. No auto-charge on expiry; your records remain readable and exportable.',
      },
      {
        code: 'plus_yearly',
        nameAr: 'شكد بلس — سنوي',
        nameEn: 'Shgad Plus — Yearly',
        tier: 'plus',
        period: 'yearly',
        days: 365,
        maxWallets: null,
        amount: 25000,
        trialDays: 7,
        features: [
          'جميع مزايا شكد بلس لمدة سنة كاملة (365 يوماً)',
          'توفير 11,000 د.ع مقارنة بالاشتراك الشهري',
          'مزامنة مشفرة بين أجهزتك + تقارير PDF عربية',
          'تجديد يدوي بدون أي سحب تلقائي',
        ],
        termsAr: 'اشتراك محدد المدة لـ 365 يوماً بتجديد يدوي. لا يتم أي خصم تلقائي. السعر والشروط مثبتة لهذا الطلب ولا يتأثر بتعديلات الأسعار اللاحقة.',
        termsEn: 'Fixed 365-day manual-renewal subscription. No auto-charge. Price and terms are locked for this purchased period.',
      },
    ];

    for (const p of plansData) {
      const pRes = await client.query(
        `INSERT INTO plans (code, name_ar, name_en, tier, billing_period, duration_days, max_wallets, features_json)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (code) DO UPDATE SET name_ar = EXCLUDED.name_ar, features_json = EXCLUDED.features_json
         RETURNING id`,
        [p.code, p.nameAr, p.nameEn, p.tier, p.period, p.days, p.maxWallets, JSON.stringify(p.features)]
      );
      const planId = pRes.rows[0].id;
      const pvCheck = await client.query(
        'SELECT id FROM plan_price_versions WHERE plan_id = $1 AND is_current = TRUE',
        [planId]
      );
      if (pvCheck.rows.length === 0) {
        await client.query(
          `INSERT INTO plan_price_versions
             (plan_id, currency_code, amount_minor, renewal_mode, trial_days, terms_ar, terms_en, is_current)
           VALUES ($1, 'IQD', $2, 'manual', $3, $4, $5, TRUE)`,
          [planId, p.amount, p.trialDays, p.termsAr, p.termsEn]
        );
      }
    }

    // 2. Collection Methods:
    // - SuperQi Wallet Transfer (configured per Owner request, editable/toggleable from /admin)
    // - Separate Simulation method for local sandbox testing ONLY.
    const superQiNumber = process.env.SUPERQI_WALLET_NUMBER || '5408867991';
    await client.query(
      `INSERT INTO collection_methods
         (code, label_ar, label_en, instructions_ar, instructions_en, account_identifier, currency_code, is_enabled, is_verified_by_owner, is_simulation)
       VALUES
         ('superqi_transfer', 'الدفع عبر محفظة سوبركي (SuperQi)', 'SuperQi Wallet Transfer',
          '1) افتح تطبيق سوبركي (SuperQi) وحوّل المبلغ النهائي للطلب بالضبط إلى رقم المحفظة: ' || $1 || '. 2) اكتب رقم الطلب (BQ-...) في ملاحظة التحويل إن أمكن. 3) أدخل رقم عملية/مرجع التحويل من إشعار سوبركي بالأسفل ليطابقه المالك مع كشف الحساب ويفعّل اشتراكك.',
          '1) Open SuperQi app and transfer the exact final IQD amount to wallet: ' || $1 || '. 2) Include your order number (BQ-...) in the note if available. 3) Submit the SuperQi transaction reference below for verification and activation.',
          $1, 'IQD', TRUE, TRUE, FALSE),
         ('local_simulation', 'محاكاة دفع تجريبية (للاختبار المحلي فقط)', 'Test Payment Simulation (Local Sandbox)',
          'هذه وسيلة محاكاة منفصلة لاختبار دورة الطلب والمراجعة المالية في البيئة المحلية. أدخل أي رقم مرجع تجريبي مثل SIM-1001 ثم اعتمد الطلب من لوحة المحاسب.',
          'Separate local test simulation channel. Submit any test reference like SIM-1001 and review it in the Accountant dashboard.',
          'LOCAL-SANDBOX-ONLY', 'IQD', TRUE, FALSE, TRUE)
       ON CONFLICT (code) DO UPDATE
         SET label_ar = EXCLUDED.label_ar,
             instructions_ar = EXCLUDED.instructions_ar,
             account_identifier = EXCLUDED.account_identifier,
             is_enabled = EXCLUDED.is_enabled,
             is_verified_by_owner = EXCLUDED.is_verified_by_owner`,
      [superQiNumber]
    );

    // 3. CMS Default Content (Arabic & English)
    const cmsDefaults: Array<[string, string, string, string]> = [
      ['brand_name', 'شكد — مصاريفي وميزانيتي', 'Shgad — My Expenses & Budget', 'text'],
      ['hero_title', 'اعرف شكد باقي لحد الراتب.. بثوانٍ وبدون تعقيد', 'Know how much is left until payday — in seconds', 'text'],
      ['hero_subtitle', 'تطبيق محاسبة شخصية عراقي يعمل حتى عند انقطاع الإنترنت. احسب المتبقي اليومي بدقة، واضبط التزامات المولدة والإيجار والديون بدون ربط حسابك المصرفي.', 'An offline-first personal finance app tailored for Iraq. Track your daily safe-to-spend, bills, generator, rent, and debts with zero bank logins.', 'text'],
      ['cloud_maintenance_mode', 'false', 'false', 'boolean'],
      ['maintenance_message', 'المزامنة السحابية تحت الصيانة حالياً؛ يمكنك تسجيل مصروفاتك محلياً بشكل طبيعي.', 'Cloud sync is under maintenance; local offline entry continues working normally.', 'text'],
      ['min_supported_version', '1.0.0', '1.0.0', 'text'],
      ['support_email', 'support@shgad.app', 'support@shgad.app', 'text'],
      [
        'faq_json',
        JSON.stringify([
          { q: 'هل يعمل تطبيق شكد بدون إنترنت؟', a: 'نعم بالكامل. تُحفظ جميع حركاتك في قاعدة بيانات مشفرة على جهازك وتستطيع التسجيل والمراجعة والتصدير دون اتصال.' },
          { q: 'هل يطلب التطبيق كلمة سر المصرف أو صلاحية الرسائل؟', a: 'إطلاقاً. الإدخال يدوي وسريع (أقل من 10 ثوانٍ) ولا نطلب أي صلاحية للرسائل النصية أو جهات الاتصال أو حسابات المصارف.' },
          { q: 'ماذا يحدث إذا انتهى اشتراك بلس؟', a: 'لا تُحذف أي حركة من سجلك أبداً. يمكنك الاستمرار بالقراءة والتصدير واختيار محفظتين نشطتين ضمن الباقة المجانية.' },
          { q: 'هل يتم التجديد تلقائياً وسحب مبلغ دون علمي؟', a: 'لا. اشتراك الموقع محدد المدة بتجديد يدوي فقط ولا يوجد أي خصم تلقائي.' },
        ]),
        JSON.stringify([
          { q: 'Does Baqi work completely offline?', a: 'Yes. All records are stored in an encrypted SQLite database on your phone.' },
          { q: 'Does Baqi ask for bank logins or SMS permissions?', a: 'Never. Fast manual entry under 10 seconds with zero invasive permissions.' },
          { q: 'What happens when Plus expires?', a: 'All your history stays intact and exportable; you keep 2 active wallets on the Free plan.' },
          { q: 'Is there any automatic renewal charge?', a: 'No. Website subscriptions are fixed-term manual renewal only.' },
        ]),
        'json',
      ],
    ];
    for (const [key, valAr, valEn, type] of cmsDefaults) {
      await client.query(
        `INSERT INTO cms_content (key, value_ar, value_en, content_type)
         VALUES ($1,$2,$3,$4) ON CONFLICT (key) DO NOTHING`,
        [key, valAr, valEn, type]
      );
    }

    // Helper to create or fetch seeded users with locally generated secure passwords
    async function ensureUser(
      email: string,
      fullName: string,
      roleNote: string,
      adminRole?: 'owner' | 'support' | 'marketer' | 'accountant',
      fixedPass?: string
    ): Promise<string> {
      const existing = await client.query('SELECT id FROM profiles WHERE email = $1', [email]);
      let userId: string;
      const password = fixedPass || `Bq!${crypto.randomBytes(6).toString('base64url')}9`;
      if (existing.rows.length > 0) {
        userId = existing.rows[0].id;
      } else {
        const hash = await bcrypt.hash(password, 10);
        const r = await client.query(
          `INSERT INTO profiles (email, password_hash, full_name, locale, default_currency, salary_day, email_verified, marketing_consent)
           VALUES ($1,$2,$3,'ar','IQD',25,TRUE,TRUE) RETURNING id`,
          [email, hash, fullName]
        );
        userId = r.rows[0].id;
      }

      let totpSecret: string | undefined;
      if (adminRole) {
        const arCheck = await client.query('SELECT totp_secret_enc FROM admin_roles WHERE user_id = $1', [userId]);
        if (arCheck.rows.length === 0) {
          totpSecret = generateBase32Secret();
          await client.query(
            `INSERT INTO admin_roles (user_id, role, totp_secret_enc, totp_enabled)
             VALUES ($1,$2,$3,TRUE)`,
            [userId, adminRole, encryptSecret(totpSecret)]
          );
        }
      }

      if (existing.rows.length === 0) {
        credentialsReport.push({ role: adminRole || 'user', email, password, totpSecret, note: roleNote });
      }
      return userId;
    }

    // 4. Staff Accounts (Owner, Support, Marketer, Accountant)
    const ownerId = await ensureUser('owner@baqi.local', 'المالك الرئيسي (المحاسب)', 'المالك الوحيد للنظام', 'owner');
    await ensureUser('support@baqi.local', 'موظف الدعم الفني', 'تذاكر الدعم وحالة الحساب فقط', 'support');
    await ensureUser('marketer@baqi.local', 'مسوّق الحملات', 'العروض والإحصاءات المجمعة فقط', 'marketer');
    await ensureUser('accountant@baqi.local', 'المحاسب المالي', 'المطابقة والتحصيل والتقارير', 'accountant');

    // 5. Demo Customer Accounts (Free, Active Plus, Expired Plus)
    const freeUserId = await ensureUser('ali.free@baqi.local', 'علي حسن (مجاني)', 'حساب مجاني مؤهل للعروض');
    const plusUserId = await ensureUser('sara.plus@baqi.local', 'سارة كريم (بلس نشط)', 'حساب Plus نشط ببيانات 3 أشهر');
    const expiredUserId = await ensureUser('omar.expired@baqi.local', 'عمر فاضل (منتهي)', 'حساب Plus منتهي الصلاحية');

    // Give sara.plus active Plus entitlement (if not present)
    const saraEnt = await client.query("SELECT id FROM entitlements WHERE user_id = $1 AND tier = 'plus'", [plusUserId]);
    if (saraEnt.rows.length === 0) {
      await client.query(
        `INSERT INTO entitlements (user_id, tier, source, starts_at, expires_at, status, auto_renew)
         VALUES ($1, 'plus', 'owner_grant', NOW() - INTERVAL '30 days', NOW() + INTERVAL '335 days', 'active', FALSE)`,
        [plusUserId]
      );
    }

    // Give omar.expired an expired Plus entitlement
    const omarEnt = await client.query("SELECT id FROM entitlements WHERE user_id = $1 AND tier = 'plus'", [expiredUserId]);
    if (omarEnt.rows.length === 0) {
      await client.query(
        `INSERT INTO entitlements (user_id, tier, source, starts_at, expires_at, status, auto_renew)
         VALUES ($1, 'plus', 'web_order', NOW() - INTERVAL '60 days', NOW() - INTERVAL '5 days', 'expired', FALSE)`,
        [expiredUserId]
      );
    }

    // 6. Seed Pre-configured DRAFT Test Offer: «عرض رمضان»
    // 20% off Annual (25,000 -> 20,000 IQD, saving 5,000 IQD), first 100 free accounts, 1/account, 7 days, DRAFT ONLY!
    const ramadanStart = new Date();
    const ramadanEnd = new Date(ramadanStart.getTime() + 7 * 24 * 60 * 60 * 1000);
    await client.query(
      `INSERT INTO offers (
         code, name_ar, name_en, description_ar, description_en,
         channel, status, audience_type, benefit_type, benefit_value,
         target_plan_codes, promo_code, priority, max_total_redemptions,
         max_per_account, reservation_ttl_minutes, starts_at, ends_at,
         badge_ar, badge_en, created_by
       ) VALUES (
         'RAMADAN20', 'عرض رمضان', 'Ramadan Offer',
         'خصم 20% على الاشتراك السنوي لأول 100 حساب مجاني (25,000 د.ع تصبح 20,000 د.ع — توفير 5,000 د.ع). مسودة تجريبية.',
         '20% off the yearly plan for the first 100 free accounts (25,000 -> 20,000 IQD, saving 5,000 IQD). Draft test offer.',
         'web', 'draft', 'free_only', 'percent_off', 20,
         ARRAY['plus_yearly'], NULL, 10, 100,
         1, 30, $1, $2,
         'خصم 20% — وفر 5,000 د.ع', '20% OFF — Save 5,000 IQD', $3
       ) ON CONFLICT (code) DO NOTHING`,
      [ramadanStart.toISOString(), ramadanEnd.toISOString(), ownerId]
    );

    // 7. Seed 3 Months of Realistic Iraqi Financial Data for sara.plus (using user RLS transaction!)
    await withUserTx(plusUserId, async (uc) => {
      const existingAcc = await uc.query('SELECT id FROM accounts');
      if (existingAcc.rows.length > 0) return;

      const accCash = (
        await uc.query(
          `INSERT INTO accounts (user_id, name, type, currency_code, opening_balance_minor, is_liquid, include_in_daily_calc, sort_order)
           VALUES ($1, 'النقدي (دينار عراقي)', 'cash', 'IQD', 450000, TRUE, TRUE, 1) RETURNING id`,
          [plusUserId]
        )
      ).rows[0].id;

      const accBank = (
        await uc.query(
          `INSERT INTO accounts (user_id, name, type, currency_code, opening_balance_minor, is_liquid, include_in_daily_calc, sort_order)
           VALUES ($1, 'بطاقة الراتب (كي كارد)', 'bank', 'IQD', 500000, TRUE, TRUE, 2) RETURNING id`,
          [plusUserId]
        )
      ).rows[0].id;

      await uc.query(
        `INSERT INTO accounts (user_id, name, type, currency_code, opening_balance_minor, is_liquid, include_in_daily_calc, sort_order)
         VALUES ($1, 'ادخار الدولار', 'savings', 'USD', 35000, FALSE, FALSE, 3)`,
        [plusUserId]
      );

      const iraqiCategories: Array<[string, string, string, string, string, boolean]> = [
        ['المولدة والكهرباء', 'Generator & Electricity', 'expense', 'bolt', '#D97706', false],
        ['الإيجار', 'Rent', 'expense', 'home', '#10263B', false],
        ['البقالة والسوق', 'Groceries', 'expense', 'shopping_basket', '#087565', true],
        ['النقل والوقود', 'Transport & Fuel', 'expense', 'directions_car', '#2563EB', true],
        ['الإنترنت والاتصالات', 'Internet & Telecom', 'expense', 'wifi', '#0D9488', false],
        ['العلاج والصيدلية', 'Healthcare', 'expense', 'medical_services', '#DC2626', true],
        ['المناسبات والضيافة', 'Occasions & Hospitality', 'expense', 'celebration', '#B45309', true],
        ['الراتب الشهري', 'Monthly Salary', 'income', 'payments', '#087565', false],
      ];

      const catIds: Record<string, string> = {};
      for (let i = 0; i < iraqiCategories.length; i++) {
        const [ar, en, kind, icon, color, disc] = iraqiCategories[i];
        const r = await uc.query(
          `INSERT INTO categories (user_id, name_ar, name_en, kind, icon, color_hex, is_discretionary, is_default_iraqi, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,TRUE,$8) RETURNING id`,
          [plusUserId, ar, en, kind, icon, color, disc, i + 1]
        );
        catIds[en] = r.rows[0].id;
      }

      // Generate 3 months of Iraqi salary & expenses
      const now = new Date();
      for (let m = 2; m >= 0; m--) {
        const baseMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 25));
        const txSamples: Array<[string, string, number, number, string, string]> = [
          ['income', 'Monthly Salary', 1250000, 0, accBank, 'راتب الشهر'],
          ['expense', 'Rent', 350000, 2, accBank, 'إيجار الشقة'],
          ['expense', 'Generator & Electricity', 85000, 3, accCash, 'أمبيرات المولدة الأهلية'],
          ['expense', 'Internet & Telecom', 35000, 4, accCash, 'اشتراك الإنترنت الشهري'],
          ['expense', 'Groceries', 120000, 6, accCash, 'مسواك الأسبوع الأول'],
          ['expense', 'Transport & Fuel', 45000, 9, accCash, 'بانزين وتنقلات'],
          ['expense', 'Healthcare', 30000, 12, accCash, 'صيدلية وفحص'],
          ['expense', 'Groceries', 95000, 15, accCash, 'سوبرماركت وخضار'],
          ['expense', 'Occasions & Hospitality', 50000, 18, accCash, 'واجب ومناسبة عائلية'],
        ];

        for (let idx = 0; idx < txSamples.length; idx++) {
          const [kind, catEn, amount, dayOffset, accId, note] = txSamples[idx];
          const dt = new Date(baseMonth.getTime() + dayOffset * 86400_000);
          if (dt > now) continue;
          const dateStr = dt.toISOString().slice(0, 10);
          const idemp = `seed-m${m}-i${idx}`;
          const txR = await uc.query(
            `INSERT INTO transactions (user_id, idempotency_key, kind, occurred_at, local_date, category_id, note)
             VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
            [plusUserId, idemp, kind, dt.toISOString(), dateStr, catIds[catEn], note]
          );
          await uc.query(
            `INSERT INTO transaction_legs (transaction_id, user_id, account_id, amount_minor, currency_code, direction)
             VALUES ($1,$2,$3,$4,'IQD',$5)`,
            [txR.rows[0].id, plusUserId, accId, amount, kind === 'income' ? 'credit' : 'debit']
          );
        }
      }

      // Upcoming Iraqi Obligations
      const cycleKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      const dueIn5Days = new Date(now.getTime() + 5 * 86400_000).toISOString().slice(0, 10);
      await uc.query(
        `INSERT INTO obligations (user_id, title, category_id, account_id, amount_minor, paid_minor, currency_code, due_date, recurrence, cycle_key, status)
         VALUES
           ($1, 'أمبيرات المولدة', $2, $3, 90000, 0, 'IQD', $4, 'monthly', $5, 'pending'),
           ($1, 'اشتراك الإنترنت', $6, $3, 35000, 0, 'IQD', $4, 'monthly', $5, 'pending')`,
        [plusUserId, catIds['Generator & Electricity'], accCash, dueIn5Days, cycleKey, catIds['Internet & Telecom']]
      );

      // Savings Goal reserved in liquid cash
      await uc.query(
        `INSERT INTO savings_goals (user_id, name, target_minor, current_minor, currency_code, linked_account_id, is_reserved_in_liquid)
         VALUES ($1, 'صندوق الطوارئ العائلي', 1000000, 150000, 'IQD', $2, TRUE)`,
        [plusUserId, accBank]
      );

      // Debt sample
      await uc.query(
        `INSERT INTO debts (user_id, counterparty_name, direction, principal_minor, remaining_minor, cost_minor, currency_code, notes)
         VALUES ($1, 'مصطفى (زميل العمل)', 'owed_to_me', 100000, 60000, 0, 'IQD', 'سلفة متفق على إرجاعها نهاية الشهر')`,
        [plusUserId]
      );
    });

    // 8. Seed a sample support ticket and operational expense
    await client.query(
      `INSERT INTO support_tickets (ticket_number, user_id, email, subject, category, message, status)
       VALUES ('TK-DEMO01', $1, 'ali.free@baqi.local', 'استفسار عن تصدير تقرير PDF', 'general', 'كيف أصدر تقرير المصروفات الشهري بصيغة PDF بالعربية؟', 'open')
       ON CONFLICT (ticket_number) DO NOTHING`,
      [freeUserId]
    );

    const opexCount = await client.query('SELECT COUNT(*)::int AS cnt FROM operational_expenses');
    if (Number(opexCount.rows[0].cnt) === 0) {
      await client.query(
        `INSERT INTO operational_expenses (title, category, currency_code, amount_minor, incurred_date, notes, recorded_by)
         VALUES ('خادم قواعد البيانات التجريبي', 'hosting', 'USD', 2000, CURRENT_DATE, '20.00 دولار شهرياً', $1)`,
        [ownerId]
      );
    }

    if (options?.writeCredentialsFile !== false && credentialsReport.length > 0) {
      const credPath = path.resolve(__dirname, '../../../.local-credentials.txt');
      const lines = [
        '# بيانات الدخول المحلية المولّدة تلقائياً — لا ترفع هذا الملف للمستودع (مضاف إلى .gitignore)',
        `# تاريخ التوليد: ${new Date().toISOString()}`,
        '',
        ...credentialsReport.map(
          (c) =>
            `[${c.role.toUpperCase()}] ${c.email} | Password: ${c.password}${c.totpSecret ? ` | TOTP_SECRET: ${c.totpSecret}` : ''} | ${c.note}`
        ),
      ];
      fs.writeFileSync(credPath, lines.join('\n') + '\n', { mode: 0o600 });
      console.log(`[seed] Local credentials saved securely to ${credPath}`);
    }
  } finally {
    client.release();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seedDatabase()
    .then(() => {
      console.log('[seed] Local Iraqi demo data and staff accounts seeded successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[seed] failed:', err);
      process.exit(1);
    });
}
