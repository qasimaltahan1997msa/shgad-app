import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';

export default function DownloadsPage() {
  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32 }}>
        <div style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: 30, fontWeight: 800, marginBottom: 8 }}>
            تحميل تطبيق «شكد» للأندرويد والدليل المصوّر (PDF)
          </h1>
          <p style={{ color: 'var(--muted)' }}>
            حمّل أحدث نسخة من تطبيق شكد للأندرويد (مع 30+ عملة عالمية، أسعار صرف حية ومخصّصة، 5 ثيمات فاخرة، ومحلل الصرف الذكي) + الدليل العربي الكامل بالصور والأمثلة العملية.
          </p>
        </div>

        <div style={{ display: 'grid', gap: 18 }}>
          <div
            className="card"
            style={{
              borderColor: 'var(--petrol)',
              borderWidth: 2,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 16,
            }}
          >
            <div style={{ flex: '1 1 380px' }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
                <h2 style={{ fontSize: 20, fontWeight: 800 }}>
                  📱 تطبيق شكد للأندرويد v1.1 (APK خفيف 64-bit)
                </h2>
                <span className="badge badge-petrol">جاهز للتثبيت الفوري ★</span>
              </div>
              <p style={{ color: 'var(--muted)', fontSize: 14.5, marginBottom: 8 }}>
                يتضمن 30+ عملة عالمية، تحديث أسعار الصرف الحي + سعر السوق العراقي المخصّص، 5 ثيمات فاخرة، حاسبة تقسيم الراتب، وزر الدعم السريع المدمج. يعمل 100% بدون إنترنت!
              </p>
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                <strong>المعرّف:</strong> <code>iq.shgad.app</code> • <strong>التوافق:</strong> أندرويد 8.0 فأحدث
              </div>
            </div>
            <a
              id="download-apk-btn"
              href="/api/downloads/shgad-v1.0.0-arm64.apk"
              download="shgad-v1.1.0-arm64.apk"
              className="btn btn-primary"
            >
              تنزيل التطبيق (APK) ↓
            </a>
          </div>

          <div
            className="card"
            style={{
              borderColor: 'var(--navy)',
              borderWidth: 2,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 16,
            }}
          >
            <div style={{ flex: '1 1 380px' }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
                <h2 style={{ fontSize: 20, fontWeight: 800 }}>
                  📄 دليل شكد الشامل المصوّر — الاستخدام والإدارة (PDF)
                </h2>
                <span className="badge badge-navy">شرح عملي + صور حقيقية + أمثلة عراقية</span>
              </div>
              <p style={{ color: 'var(--muted)', fontSize: 14.5, marginBottom: 8 }}>
                ملف PDF عربي كامل ومنسّق يشرح كل ميزات التطبيق والنسخة المدفوعة «شكد بلس»، أمثلة حسابية عراقية حقيقية، أسعار الصرف والعملات، ودليل المالك الكامل للوحة الإدارة (رادار المتصلين لايف، سوبركي 5408867991، العروض، الأمان).
              </p>
            </div>
            <a
              id="download-pdf-guide-btn"
              href="/api/downloads/Shgad-Complete-Guide-AR.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-navy"
            >
              فتح وتحميل الدليل (PDF) ↓
            </a>
          </div>
        </div>

        <section className="card" style={{ marginTop: 28 }}>
          <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 10 }}>
            خطوات التثبيت السريع على هاتفك الأندرويد
          </h2>
          <ol style={{ paddingRight: 20, display: 'grid', gap: 8, fontSize: 14.5 }}>
            <li>اضغط زر <strong>تنزيل التطبيق (APK)</strong> أعلاه لحفظ الملف على هاتفك.</li>
            <li>افتح الملف من الإشعارات أو «مدير الملفات» واسمح بالتثبيت من هذا المصدر.</li>
            <li>افتح تطبيق «شكد» وابدأ التجربة فوراً بدون إنترنت، وجرّب الثيمات الخمسة ومحول العملات من الإعدادات!</li>
            <li>
              للاشتراك في «شكد بلس» عبر سوبركي (<code>5408867991</code>) افتح{' '}
              <Link href="/plans" style={{ color: 'var(--petrol)', fontWeight: 800 }}>
                صفحة الخطط
              </Link>
              ، وللإدارة الحصرية افتح{' '}
              <Link href="/admin" style={{ color: 'var(--petrol)', fontWeight: 800 }}>
                لوحة المالك (/admin)
              </Link>
              .
            </li>
          </ol>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
