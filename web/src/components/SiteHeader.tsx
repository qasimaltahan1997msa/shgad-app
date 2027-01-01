'use client';

import Link from 'next/link';
import { useFirebaseAuth } from './FirebaseProvider';

export function SiteHeader() {
  const { user, isOwner } = useFirebaseAuth();

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link href="/" className="brand-link">
          <img src="/images/baqi-logo.svg" alt="شعار شكد" width={38} height={38} />
          <span>شكد — مصاريفي وميزانيتي</span>
        </Link>
        <nav className="nav-links" aria-label="التنقل الرئيسي">
          <Link href="/">الرئيسية</Link>
          <Link href="/downloads" style={{ color: '#7CF2DE' }}>
            تحميل التطبيق (APK)
          </Link>
          <Link href="/plans">الخطط والعروض</Link>
          <Link href="/account">{user ? 'حسابي ✓' : 'تسجيل الدخول'}</Link>
          <Link href="/support">الدعم</Link>
          <Link href="/admin" style={{ color: isOwner ? '#7CF2DE' : '#12B89F' }}>
            لوحة المالك
          </Link>
        </nav>
      </div>
    </header>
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
              تطبيق محاسبة شخصية عراقي يعمل بدون إنترنت وبخصوصية كاملة. لا نطلب بيانات دخول المصارف أو صلاحيات الرسائل وجهات الاتصال.
            </p>
          </div>
          <div>
            <h4 style={{ color: '#fff', marginBottom: 10 }}>روابط مهمة</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
              <Link href="/downloads">تحميل التطبيق (APK)</Link>
              <Link href="/plans">الخطط والاشتراكات عبر سوبركي</Link>
              <Link href="/account">حساب العميل وسجل الطلبات</Link>
              <Link href="/support">الدعم الفني والأسئلة الشائعة</Link>
              <Link href="/delete-account">طلب حذف الحساب والبيانات</Link>
            </div>
          </div>
          <div>
            <h4 style={{ color: '#fff', marginBottom: 10 }}>الخصوصية والشفافية</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
              <Link href="/legal#privacy">سياسة الخصوصية</Link>
              <Link href="/legal#terms">الشروط والأحكام</Link>
              <Link href="/legal#data-safety">ملخص أمان البيانات (Data Safety)</Link>
              <Link href="/admin">مركز إدارة المالك (للمالك فقط)</Link>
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
          © {new Date().getFullYear()} شكد — مصاريفي وميزانيتي. جميع الحقوق والملكية الحصرية محفوظة للمالك الرئيسي.
        </div>
      </div>
    </footer>
  );
}
