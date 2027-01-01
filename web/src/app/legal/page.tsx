import { SiteFooter, SiteHeader } from '@/components/SiteHeader';

export default function LegalPage() {
  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32, display: 'grid', gap: 20 }}>
        <section id="privacy" className="card">
          <h1 style={{ fontSize: 26, fontWeight: 800, marginBottom: 10 }}>سياسة الخصوصية — شكد</h1>
          <p>
            يعمل تطبيق شكد بشكل محلي أولاً (Offline-First) باستخدام قاعدة بيانات SQLite مشفرة (SQLCipher) بمفتاح محمي في Android Keystore.
            لا نجمع بيانات دخول المصارف، ولا نطلب صلاحيات الرسائل النصية أو جهات الاتصال أو الموقع الجغرافي، ولا نستخدم أي أدوات تتبع إعلاني.
            عند اختيارك المزامنة السحابية، تُعزل بياناتك بسياسات Row Level Security في PostgreSQL بحيث لا يمكن لأي مستخدم آخر أو حتى موظفي الإدارة الاطلاع على أرصدتك أو حركاتك أو ملاحظاتك.
          </p>
        </section>

        <section id="terms" className="card">
          <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 10 }}>الشروط والأحكام</h2>
          <p>
            تُقدَّم الباقة المجانية بلا حد زمني. اشتراكات Plus عبر الموقع محددة المدة بتجديد يدوي دون سحب تلقائي، ويُثبّت السعر والشروط في كل طلب عند إنشائه ولا تؤثر تعديلات الأسعار اللاحقة على فترة مشتراة.
            عند انتهاء الاشتراك لا تُحذف بياناتك مطلقاً وتبقى متاحة للقراءة والتصدير مع اختيار محفظتين نشطتين.
          </p>
        </section>

        <section id="data-safety" className="card">
          <h2 style={{ fontSize: 22, fontWeight: 800, marginBottom: 10 }}>مسودة إفصاح أمان البيانات (Google Play Data Safety)</h2>
          <ul style={{ paddingRight: 20, display: 'grid', gap: 6 }}>
            <li><strong>البيانات الاختيارية عند إنشاء حساب مزامنة:</strong> البريد الإلكتروني والاسم، وسجل حركاتك المالية المشفر أثناء النقل (TLS).</li>
            <li><strong>المشاركة مع أطراف ثالثة:</strong> لا نشارك ولا نبيع أي بيانات شخصية أو مالية لأي طرف إعلاني.</li>
            <li><strong>التتبع الإعلاني:</strong> لا توجد أي مكتبات إعلانات أو تحليلات تسجّل المبالغ أو الملاحظات.</li>
            <li><strong>الحذف:</strong> متاح من داخل التطبيق ومن صفحة الويب العامة <code>/delete-account</code>.</li>
          </ul>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
