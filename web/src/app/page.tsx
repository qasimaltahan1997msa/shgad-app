'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';
import { apiFetch } from '@/lib/api';

interface FaqItem {
  q: string;
  a: string;
}

export default function HomePage() {
  const [heroTitle, setHeroTitle] = useState('اعرف شكد باقي لحد الراتب.. بثوانٍ وبدون تعقيد');
  const [heroSub, setHeroSub] = useState(
    'تطبيق محاسبة شخصية عراقي يعمل حتى عند انقطاع الإنترنت. احسب المتبقي اليومي بدقة، واضبط التزامات المولدة والإيجار والديون بدون ربط حسابك المصرفي.'
  );
  const [faqs, setFaqs] = useState<FaqItem[]>([]);

  useEffect(() => {
    apiFetch<{ content: Record<string, { ar: string }> }>('/api/v1/public/cms')
      .then((res) => {
        if (res.content?.hero_title?.ar) setHeroTitle(res.content.hero_title.ar);
        if (res.content?.hero_subtitle?.ar) setHeroSub(res.content.hero_subtitle.ar);
        if (res.content?.faq_json?.ar) {
          try {
            setFaqs(JSON.parse(res.content.faq_json.ar));
          } catch {}
        }
      })
      .catch(() => {});
  }, []);

  return (
    <>
      <SiteHeader />
      <main>
        <section className="hero">
          <div className="container hero-grid">
            <div>
              <span className="badge" style={{ background: 'rgba(18,184,159,0.2)', color: '#7CF2DE', marginBottom: 14 }}>
                يعمل بدون إنترنت • مصمم للسوق العراقي (د.ع + USD)
              </span>
              <h1>{heroTitle}</h1>
              <p>{heroSub}</p>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <Link href="/downloads" className="btn btn-primary" id="hero-download-apk-cta">
                  تحميل تطبيق الأندرويد (APK) ↓
                </Link>
                <Link href="/plans" className="btn btn-outline" style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', borderColor: 'rgba(255,255,255,0.32)' }} id="hero-plans-cta">
                  استعرض الخطط والعروض
                </Link>
                <Link href="/admin" className="btn btn-outline" style={{ background: 'rgba(255,255,255,0.08)', color: '#7CF2DE', borderColor: 'rgba(124,242,222,0.35)' }}>
                  دخول لوحة المالك
                </Link>
              </div>
            </div>

            <div className="phone-preview-card" aria-label="معاينة حية لمعادلة شكد باقي">
              <div style={{ fontSize: 13.5, color: '#9AC2DF', marginBottom: 4 }}>شكد باقي لحد الراتب؟</div>
              <div style={{ fontSize: 34, fontWeight: 800, marginBottom: 14 }}>500,000 د.ع</div>
              <div style={{ background: 'rgba(8,117,101,0.35)', border: '1px solid #12B89F', borderRadius: 14, padding: 14, marginBottom: 16 }}>
                <div style={{ fontSize: 12.5, color: '#D9F5EF' }}>المبلغ المقترح لليوم (10 أيام متبقية)</div>
                <div style={{ fontSize: 24, fontWeight: 800 }}>50,000 د.ع / يوم</div>
              </div>
              <div style={{ display: 'grid', gap: 8, fontSize: 13.5, color: '#D7E5F2' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>السيولة الحالية</span>
                  <strong>900,000 د.ع</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>التزامات قبل الراتب (مولدة + فواتير)</span>
                  <strong>- 250,000 د.ع</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>ادخار محجوز داخل السائل</span>
                  <strong>- 150,000 د.ع</strong>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="container" style={{ marginTop: 48 }}>
          <h2 style={{ fontSize: 26, fontWeight: 800, marginBottom: 20 }}>لماذا يثق العراقيون بتطبيق شكد؟</h2>
          <div className="grid-3">
            <article className="card">
              <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>دقة محاسبية بلا أخطاء كسور</h3>
              <p style={{ color: 'var(--muted)', fontSize: 14.5 }}>
                جميع الحسابات محفوظة بأصغر وحدة صحيحة (بدون أرقام عشرية عائمة). يفصل الدينار العراقي عن الدولار ولا يخلطهما دون سعر صرف موثق وتاريخي.
              </p>
            </article>
            <article className="card">
              <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>تسجيل مصروفك بأقل من 10 ثوانٍ</h3>
              <p style={{ color: 'var(--muted)', fontSize: 14.5 }}>
                لوحة أرقام مباشرة مع اختصار «000» للدينار وتصنيفات عراقية جاهزة مثل المولدة والإيجار والمسواك والإنترنت والمناسبات والديون.
              </p>
            </article>
            <article className="card">
              <h3 style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>خصوصية مطلقة وتشفير محلي</h3>
              <p style={{ color: 'var(--muted)', fontSize: 14.5 }}>
                لا نطلب دخول المصرف ولا صلاحية الرسائل النصية. قاعدة بياناتك مشفرة على جهازك، وحتى إدارة النظام لا يمكنها الاطلاع على أرصدتك أو حركاتك.
              </p>
            </article>
          </div>
        </section>

        <section className="container" style={{ marginTop: 48 }}>
          <h2 style={{ fontSize: 26, fontWeight: 800, marginBottom: 20 }}>الأسئلة الشائعة</h2>
          <div className="grid-2">
            {faqs.map((item, idx) => (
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
