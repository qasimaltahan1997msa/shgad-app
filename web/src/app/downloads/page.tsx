import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';

const DOWNLOADS = [
  {
    id: 'download-apk-btn',
    title: 'تطبيق شكد للأندرويد (APK خفيف وسريع للتثبيت المباشر — 64-bit)',
    filename: 'shgad-v1.0.0-arm64.apk',
    size: '46 MB',
    badge: 'جاهز للتثبيت الفوري ★',
    badgeClass: 'badge-petrol',
    description:
      'يعمل فوراً على جميع هواتف الأندرويد الحديثة بدون إنترنت وبوضع تجربة عراقي كامل (راتب، مولدة، إيجار، ديون، وتصدير PDF وCSV).',
    sha256: '2870ac52646d59371d8ab8b59eb3c232350175a726971f011b211b04482bdd6d',
    primary: true,
  },
];

export default function DownloadsPage() {
  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32 }}>
        <div style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: 30, fontWeight: 800, marginBottom: 8 }}>
            تحميل تطبيق «شكد — مصاريفي وميزانيتي» للأندرويد
          </h1>
          <p style={{ color: 'var(--muted)' }}>
            حمّل ملف الـ APK الخفيف مباشرة على هاتفك الأندرويد (46 MB فقط) وجرّب كل الميزات بدون إنترنت وبخصوصية كاملة.
          </p>
        </div>

        <div style={{ display: 'grid', gap: 18 }}>
          {DOWNLOADS.map((item) => (
            <div
              key={item.filename}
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
                <div
                  style={{
                    display: 'flex',
                    gap: 10,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    marginBottom: 8,
                  }}
                >
                  <h2 style={{ fontSize: 20, fontWeight: 800 }}>{item.title}</h2>
                  <span className={`badge ${item.badgeClass}`}>{item.badge}</span>
                </div>
                <p style={{ color: 'var(--muted)', fontSize: 14.5, marginBottom: 8 }}>
                  {item.description}
                </p>
                <div style={{ fontSize: 12.5, color: 'var(--muted)', wordBreak: 'break-all' }}>
                  <strong>الحجم:</strong> {item.size} • <strong>المعرّف:</strong>{' '}
                  <code>iq.shgad.app</code> • <strong>SHA-256:</strong>{' '}
                  <code>{item.sha256}</code>
                </div>
              </div>
              <a
                id={item.id}
                href={`/api/downloads/${item.filename}`}
                download={item.filename}
                className="btn btn-primary"
              >
                تنزيل التطبيق ({item.size}) ↓
              </a>
            </div>
          ))}
        </div>

        <section className="card" style={{ marginTop: 28 }}>
          <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 10 }}>
            خطوات تثبيت تطبيق «شكد» على هاتفك الأندرويد
          </h2>
          <ol style={{ paddingRight: 20, display: 'grid', gap: 8, fontSize: 14.5 }}>
            <li>
              اضغط زر <strong>تنزيل التطبيق (46 MB)</strong> أعلاه لحفظ ملف{' '}
              <code>shgad-v1.0.0-arm64.apk</code> مباشرة على هاتفك.
            </li>
            <li>
              افتح الملف من الإشعارات أو «مدير الملفات» واسمح بالتثبيت من هذا المصدر (التطبيق آمن تماماً ومبني مباشرة من الكود المصدري الخاص بك).
            </li>
            <li>
              افتح تطبيق «شكد» وابدأ التجربة فوراً بدون إنترنت وبدون الحاجة لإنشاء حساب، ويمكنك تفعيل البيانات العراقية التجريبية بضغطة واحدة.
            </li>
            <li>
              للاشتراك في «شكد بلس» عبر محفظة سوبركي (<code>5408867991</code>) افتح{' '}
              <Link href="/plans" style={{ color: 'var(--petrol)', fontWeight: 800 }}>
                صفحة الخطط والعروض
              </Link>
              ، وللدخول الحصري كمالك افتح{' '}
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
