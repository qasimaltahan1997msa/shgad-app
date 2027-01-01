'use client';

import { useState } from 'react';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { useFirebaseAuth } from '@/components/FirebaseProvider';
import {
  convertBetweenCurrencies,
  formatCurrencyAmount,
  WORLD_CURRENCIES,
} from '@/lib/currencies';
import { SHGAD_THEMES } from '@/lib/themes';

const FAQS = [
  {
    q: 'هل يعمل تطبيق شكد عند انقطاع الإنترنت؟',
    a: 'نعم 100% — كل مصروفاتك، محافظك، فواتير المولدة، وأسعار الصرف المحفوظة تعمل فوراً بدون إنترنت مع تشفير محلي كامل.',
  },
  {
    q: 'شلون أشترك بـ «شكد بلس» بالعراق بدون بطاقة فيزا؟',
    a: 'بكل سهولة من صفحة الخطط عبر التحويل لمحفظة سوبركي (5408867991) وإرسال رقم العملية — والتجديد يدوي 100% بدون أي سحب تلقائي.',
  },
  {
    q: 'هل يدعم التطبيق سعر الصرف الرسمي وسعر السوق الموازي؟',
    a: 'نعم! يجلب أسعار الصرف الحية لأكثر من 30 عملة من مصدر عالمي معتمد (ExchangeRate-API)، وبضغطة زر تكدر تعدّل سعر الدولار لسعر السوق العراقي (مثل 1,500 د.ع) أو أي سعر مخصّص.',
  },
  {
    q: 'شنو اللي يميّز النسخة المدفوعة «شكد بلس»؟',
    a: 'محافظ غير محدودة بـ 30+ عملة مع تحويل تلقائي للعملة الأساسية، 5 ثيمات فاخرة، محلل التبذير وتوقّع نفاذ الراتب، تقسيم الراتب الذكي، وتقارير PDF احترافية.',
  },
];

export default function HomePage() {
  const {
    theme,
    setTheme,
    baseCurrency,
    setBaseCurrency,
    ratesPerUsd,
    customOverrides,
    setCustomOverride,
    ratesProvider,
    ratesLive,
    refreshLiveRates,
  } = useFirebaseAuth();

  const [amountInput, setAmountInput] = useState('100');
  const [fromCurr, setFromCurr] = useState('USD');
  const [toCurr, setToCurr] = useState('IQD');
  const [iqdCustom, setIqdCustom] = useState(String(customOverrides.IQD || 1500));
  const [refreshing, setRefreshing] = useState(false);

  const numericAmount = Number(amountInput.replace(/,/g, '')) || 0;
  const convertedVal = convertBetweenCurrencies(
    numericAmount,
    fromCurr,
    toCurr,
    ratesPerUsd,
    customOverrides
  );
  const salaryInBase = convertBetweenCurrencies(
    500000,
    'IQD',
    baseCurrency,
    ratesPerUsd,
    customOverrides
  );
  const dailyInBase = convertBetweenCurrencies(
    50000,
    'IQD',
    baseCurrency,
    ratesPerUsd,
    customOverrides
  );

  return (
    <>
      <SiteHeader />
      <main>
        {/* HERO */}
        <section className="hero">
          <div className="container hero-grid">
            <div>
              <span
                className="badge"
                style={{ background: 'rgba(18,184,159,0.22)', color: '#7CF2DE', marginBottom: 14 }}
              >
                🇮🇶 مصمم للعراق • 30+ عملة عالمية • 5 ثيمات فاخرة • يعمل بدون إنترنت
              </span>
              <h1>اعرف شكد باقي لحد الراتب.. بثوانٍ وبدون تعقيد</h1>
              <p>
                تطبيق المحاسبة الشخصية العراقي الأول: احسب المتبقي اليومي بدقة، نظّم المولدة والإيجار والديون،
                وتابع محافظك بـ 30+ عملة عالمية مع أسعار صرف حية وسعر السوق العراقي المخصّص.
              </p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <Link href="/downloads" className="btn btn-primary" id="hero-download-apk-cta">
                  تحميل تطبيق الأندرويد (46 MB) ↓
                </Link>
                <Link
                  href="/plans"
                  className="btn btn-outline"
                  style={{
                    background: 'rgba(255,255,255,0.14)',
                    color: '#fff',
                    borderColor: 'rgba(255,255,255,0.34)',
                  }}
                  id="hero-plans-cta"
                >
                  اكتشف شكد بلس (عبر سوبركي) ★
                </Link>
                <Link
                  href="/api/downloads/Shgad-Complete-Guide-AR.pdf"
                  className="btn btn-outline"
                  style={{
                    background: 'rgba(255,255,255,0.08)',
                    color: '#7CF2DE',
                    borderColor: 'rgba(124,242,222,0.35)',
                  }}
                >
                  دليل الاستخدام والإدارة (PDF) 📄
                </Link>
              </div>
            </div>

            <div className="phone-preview-card" aria-label="معاينة حية لمعادلة شكد باقي">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: 13.5, color: '#9AC2DF' }}>شكد باقي لحد الراتب؟</span>
                <select
                  aria-label="العملة الأساسية للمعاينة"
                  value={baseCurrency}
                  onChange={(e) => setBaseCurrency(e.target.value)}
                  style={{
                    background: 'rgba(255,255,255,0.14)',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.28)',
                    borderRadius: 8,
                    padding: '3px 8px',
                    fontSize: 12.5,
                    fontWeight: 700,
                  }}
                >
                  {WORLD_CURRENCIES.slice(0, 12).map((c) => (
                    <option key={c.code} value={c.code} style={{ color: '#10263B' }}>
                      {c.flag} {c.code}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ fontSize: 32, fontWeight: 800, marginBottom: 14 }}>
                {formatCurrencyAmount(salaryInBase, baseCurrency)}
              </div>
              <div
                style={{
                  background: 'rgba(18,184,159,0.28)',
                  border: '1px solid rgba(124,242,222,0.55)',
                  borderRadius: 14,
                  padding: 14,
                  marginBottom: 16,
                }}
              >
                <div style={{ fontSize: 12.5, color: '#D9F5EF' }}>المبلغ المقترح لليوم (10 أيام متبقية)</div>
                <div style={{ fontSize: 23, fontWeight: 800 }}>
                  {formatCurrencyAmount(dailyInBase, baseCurrency)} / يوم
                </div>
              </div>
              <div style={{ display: 'grid', gap: 8, fontSize: 13.5, color: '#D7E5F2' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>السيولة الحالية (نقد + بطاقة)</span>
                  <strong>900,000 د.ع</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>التزامات قبل الراتب (مولدة + فواتير)</span>
                  <strong>- 250,000 د.ع</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>ادخار محجوز للطوارئ</span>
                  <strong>- 150,000 د.ع</strong>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* LIVE MULTI-CURRENCY CONVERTER */}
        <section className="container" style={{ marginTop: 42 }}>
          <div className="card" style={{ borderColor: 'var(--petrol)', borderWidth: 2 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
                marginBottom: 16,
              }}
            >
              <div>
                <h2 style={{ fontSize: 22, fontWeight: 800 }}>
                  💱 محوّل العملات الحي (30+ عملة عالمية + سعر السوق العراقي)
                </h2>
                <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>
                  المصدر: <strong>{ratesProvider}</strong>{' '}
                  {ratesLive && <span className="badge badge-live">مباشر ✓</span>}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={refreshing}
                onClick={async () => {
                  setRefreshing(true);
                  await refreshLiveRates(true);
                  setRefreshing(false);
                }}
              >
                {refreshing ? 'جارٍ التحديث...' : 'تحديث أسعار الصرف من المصدر المعتمد ↻'}
              </button>
            </div>

            <div className="grid-4" style={{ alignItems: 'end' }}>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>المبلغ</label>
                <input
                  type="number"
                  className="input"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                />
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>من عملة</label>
                <select className="select" value={fromCurr} onChange={(e) => setFromCurr(e.target.value)}>
                  {WORLD_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.code} — {c.nameAr}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>إلى عملة</label>
                <select className="select" value={toCurr} onChange={(e) => setToCurr(e.target.value)}>
                  {WORLD_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.code} — {c.nameAr}
                    </option>
                  ))}
                </select>
              </div>
              <div className="card-alt" style={{ textAlign: 'center' }}>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>النتيجة الفورية</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--petrol)' }}>
                  {formatCurrencyAmount(convertedVal, toCurr)}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'center',
                flexWrap: 'wrap',
                marginTop: 16,
                paddingTop: 14,
                borderTop: '1px solid var(--border)',
                fontSize: 13.5,
              }}
            >
              <strong>سعر صرف الدولار المخصّص (السوق العراقي):</strong>
              <input
                type="number"
                className="input"
                style={{ width: 130, minHeight: 38 }}
                value={iqdCustom}
                onChange={(e) => setIqdCustom(e.target.value)}
              />
              <span>د.ع لكل 1$</span>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setCustomOverride('IQD', Number(iqdCustom) || 1500)}
              >
                تثبيت السعر المخصّص
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setCustomOverride('IQD', null);
                  setIqdCustom(String(Math.round(ratesPerUsd.IQD || 1310)));
                }}
              >
                استخدام السعر الرسمي الحي ({Math.round(ratesPerUsd.IQD || 1310)} د.ع)
              </button>
            </div>
          </div>
        </section>

        {/* 5 THEMES INTERACTIVE SHOWCASE */}
        <section className="container" style={{ marginTop: 42 }}>
          <div style={{ marginBottom: 16 }}>
            <h2 style={{ fontSize: 26, fontWeight: 800 }}>🎨 جرّب 5 ثيمات فاخرة بضغطة زر</h2>
            <p style={{ color: 'var(--muted)' }}>
              غيّر مظهر التطبيق والموقع حسب ذوقك ووقتك — متوفرة بالكامل في نسخة شكد بلس.
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
            {SHGAD_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className="card"
                onClick={() => setTheme(t.id)}
                style={{
                  textAlign: 'right',
                  cursor: 'pointer',
                  borderColor: theme === t.id ? 'var(--petrol)' : 'var(--border)',
                  borderWidth: theme === t.id ? 2 : 1,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <span style={{ width: 22, height: 22, borderRadius: 99, background: t.swatchPrimary, display: 'inline-block' }} />
                    <span style={{ width: 22, height: 22, borderRadius: 99, background: t.swatchAccent, display: 'inline-block' }} />
                  </div>
                  <span className={`badge ${t.isPlus ? 'badge-petrol' : 'badge-navy'}`}>
                    {theme === t.id ? 'مفعّل ✓' : t.isPlus ? 'بلس ★' : 'مجاني'}
                  </span>
                </div>
                <div style={{ fontWeight: 800, fontSize: 16 }}>{t.nameAr}</div>
                <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>{t.descAr}</div>
              </button>
            ))}
          </div>
        </section>

        {/* FREE VS PLUS COMPARISON — WHY PLUS IS WORTH IT */}
        <section className="container" style={{ marginTop: 48 }}>
          <div style={{ marginBottom: 18 }}>
            <h2 style={{ fontSize: 26, fontWeight: 800 }}>⭐ ليش نسخة «شكد بلس» تسوى كل دينار؟</h2>
            <p style={{ color: 'var(--muted)' }}>
              مقارنة صريحة وشفافة بين النسخة المجانية ونسخة شكد بلس (فقط 3,000 د.ع شهرياً أو 25,000 د.ع سنوياً عبر سوبركي).
            </p>
          </div>
          <div className="card table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>الميزة</th>
                  <th>شكد المجاني (0 د.ع)</th>
                  <th style={{ color: 'var(--petrol)' }}>شكد بلس ★ (3,000 د.ع/شهر)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong>إدخال المصاريف وحساب «شكد باقي للراتب» أوفلاين</strong></td>
                  <td>✓ كامل وبلا حدود</td>
                  <td>✓ كامل وبلا حدود</td>
                </tr>
                <tr>
                  <td><strong>عدد المحافظ (نقد، كي كارد، سوبركي، زين كاش، دولار...)</strong></td>
                  <td>محفظتان فقط</td>
                  <td><strong>غير محدود ∞</strong></td>
                </tr>
                <tr>
                  <td><strong>30+ عملة عالمية + أسعار صرف حية + سعر السوق العراقي المخصّص</strong></td>
                  <td>دينار ودولار فقط</td>
                  <td><strong>كل العملات + تحويل تلقائي للعملة الأساسية ★</strong></td>
                </tr>
                <tr>
                  <td><strong>ثيمات فاخرة (ليلي OLED، زمردي ذهبي، رملي، أرجواني)</strong></td>
                  <td>الثيم الافتراضي فقط</td>
                  <td><strong>5 ثيمات فاخرة كاملة ★</strong></td>
                </tr>
                <tr>
                  <td><strong>محلل الصرف الذكي + تنبيه نفاذ الراتب + تقسيم 50/30/20</strong></td>
                  <td>أساسي</td>
                  <td><strong>متقدّم مع توصيات توفير شخصية ★</strong></td>
                </tr>
                <tr>
                  <td><strong>تقارير PDF عربية فاخرة + Excel CSV + أهداف وديون بلا حدود</strong></td>
                  <td>CSV أساسي فقط</td>
                  <td><strong>PDF احترافي + أهداف وديون غير محدودة ★</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: 18, textAlign: 'center' }}>
            <Link href="/plans" className="btn btn-primary">
              اشترك الآن في شكد بلس عبر سوبركي (5408867991) ←
            </Link>
          </div>
        </section>

        {/* FAQS */}
        <section className="container" style={{ marginTop: 48 }}>
          <h2 style={{ fontSize: 26, fontWeight: 800, marginBottom: 20 }}>الأسئلة الشائعة</h2>
          <div className="grid-2">
            {FAQS.map((item, idx) => (
              <article key={idx} className="card">
                <h3 style={{ fontSize: 16.5, fontWeight: 800, marginBottom: 8 }}>{item.q}</h3>
                <p style={{ color: 'var(--muted)', fontSize: 14.5 }}>{item.a}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
