'use client';

import Link from 'next/link';
import { useFirebaseAuth } from './FirebaseProvider';
import { SHGAD_THEMES } from '@/lib/themes';

export function SiteHeader() {
  const { user, isOwner, theme, setTheme, broadcast } = useFirebaseAuth();

  return (
    <>
      {broadcast?.enabled && broadcast.titleAr && (
        <div className={`broadcast-bar ${broadcast.tone || 'promo'}`}>
          <span>📣 {broadcast.titleAr}</span>
          {broadcast.bodyAr && <span style={{ fontWeight: 500 }}>{broadcast.bodyAr}</span>}
          {broadcast.ctaLabelAr &&
            broadcast.ctaHref &&
            broadcast.ctaHref.startsWith('/') &&
            !broadcast.ctaHref.startsWith('//') && (
            <Link
              href={broadcast.ctaHref}
              style={{
                background: 'rgba(255,255,255,0.2)',
                padding: '3px 12px',
                borderRadius: 999,
                textDecoration: 'none',
              }}
            >
              {broadcast.ctaLabelAr} ←
            </Link>
          )}
        </div>
      )}
      <header className="site-header">
        <div className="container header-inner">
          <Link href="/" className="brand-link">
            <img src="/images/baqi-logo.svg" alt="شعار شكد" width={36} height={36} />
            <span>شكد — مصاريفي وميزانيتي</span>
          </Link>
          <nav className="nav-links" aria-label="التنقل الرئيسي">
            <Link href="/">الرئيسية</Link>
            <Link href="/downloads" style={{ color: '#7CF2DE' }}>
              تحميل APK + دليل PDF
            </Link>
            <Link href="/plans">شكد بلس وسوبركي</Link>
            <Link href="/account">{user ? 'حسابي ✓' : 'دخول'}</Link>
            <Link href="/support">الدعم</Link>
            <Link href="/admin" style={{ color: isOwner ? '#7CF2DE' : '#12B89F' }}>
              لوحة المالك
            </Link>
            <div className="theme-dots" title="تغيير ثيم الموقع">
              {SHGAD_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-label={`ثيم ${t.nameAr}`}
                  title={t.nameAr}
                  className={`theme-dot ${theme === t.id ? 'active' : ''}`}
                  style={{
                    background: `linear-gradient(135deg, ${t.swatchPrimary} 50%, ${t.swatchAccent} 50%)`,
                  }}
                  onClick={() => setTheme(t.id)}
                />
              ))}
            </div>
          </nav>
        </div>
      </header>
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="grid-3">
          <div>
            <div className="brand-link" style={{ color: '#fff', marginBottom: 10 }}>
              <img src="/images/baqi-logo.svg" alt="شكد" width={32} height={32} />
              <span>شكد — مصاريفي وميزانيتي</span>
            </div>
            <p style={{ fontSize: 14 }}>
              تطبيق محاسبة شخصية عراقي يدعم 30+ عملة عالمية، أسعار صرف حية ومخصّصة، 5 ثيمات فاخرة، ويعمل بدون إنترنت وبخصوصية مطلقة.
            </p>
          </div>
          <div>
            <h4 style={{ color: '#fff', marginBottom: 10 }}>روابط مهمة</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
              <Link href="/downloads">تحميل التطبيق (APK) + دليل PDF الشامل</Link>
              <Link href="/plans">الخطط والاشتراكات عبر سوبركي</Link>
              <Link href="/account">حساب العميل وسجل الطلبات</Link>
              <Link href="/support">الدعم الفني والأسئلة الشائعة</Link>
              <Link href="/delete-account">طلب حذف الحساب والبيانات</Link>
            </div>
          </div>
          <div>
            <h4 style={{ color: '#fff', marginBottom: 10 }}>الخصوصية والملكية</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
              <Link href="/legal#privacy">سياسة الخصوصية</Link>
              <Link href="/legal#terms">الشروط والأحكام</Link>
              <Link href="/legal#data-safety">ملخص أمان البيانات (Data Safety)</Link>
              <Link href="/admin">مركز إدارة المالك (حصري للمالك)</Link>
            </div>
          </div>
        </div>
        <div
          style={{
            borderTop: '1px solid rgba(255,255,255,0.12)',
            marginTop: 28,
            paddingTop: 18,
            fontSize: 13,
          }}
        >
          © {new Date().getFullYear()} شكد — مصاريفي وميزانيتي (shgad-iq.cloud.run). جميع الحقوق والملكية الحصرية محفوظة للمالك الرئيسي.
        </div>
      </div>
    </footer>
  );
}
