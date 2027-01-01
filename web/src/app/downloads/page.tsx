import Link from 'next/link';
import { SiteFooter, SiteHeader } from '@/components/SiteHeader';

const DOWNLOADS = [
  {
    id: 'download-apk-btn',
    title: 'تطبيق شكد للأندرويد (APK للتجربة والتثبيت المباشر)',
    filename: 'shgad-v1.0.0-play-debug.apk',
    size: '174 MB',
    badge: 'جاهز للتثبيت الفوري',
    badgeClass: 'badge-petrol',
    description:
      'يعمل فوراً على هاتفك الأندرويد بدون إنترنت وبوضع تجربة محلي كامل (مع إمكانية ربط الخادم من الإعدادات).',
    sha256: '31a34d45762d2973b996a7d6695268a842c9d152fd9168420214454288b25a38',
    primary: true,
  },
  {
    id: 'download-aab-btn',
    title: 'حزمة متجر Google Play (AAB غير موقّع)',
    filename: 'shgad-v1.0.0-play-release-unsigned.aab',
    size: '66 MB',
    badge: 'للنشر بعد التوقيع الإنتاجي',
    badgeClass: 'badge-warning',
    description:
      'نسخة إصدار مضغوطة (R8) غير موقّعة عمداً حتى توقّعها بمفتاح الرفع الإنتاجي الخاص بك قبل الرفع إلى Google Play.',
    sha256: '60793f8d8e417d47c184801119bb1446867c5ca0e707fdb7e744601528d268b9',
    primary: false,
  },
  {
    id: 'download-source-btn',
    title: 'الكود المصدري الكامل والتصميم والأدلة (بدون أسرار)',
    filename: 'shgad-source-v1.0.0-no-secrets.tar.gz',
    size: '2.6 MB',
    badge: 'ملكية كاملة للمشروع',
    badgeClass: 'badge-navy',
    description:
      'يتضمن تطبيق Flutter، الخادم وقاعدة PostgreSQL، الموقع ولوحة الإدارة، الشعار SVG، خطوط Tajawal، والأدلة العربية.',
    sha256: '47858eddcecfaa4c41b1a4b27e9efc1e072c0cd03a7b1f6549c6c8c52bbf23b3',
    primary: false,
  },
];

export default function DownloadsPage() {
  return (
    <>
      <SiteHeader />
      <main className="container" style={{ paddingTop: 32 }}>
        <div style={{ marginBottom: 24 }}>
          <h1 style={{ fontSize: 30, fontWeight: 800, marginBottom: 8 }}>
            تحميل تطبيق «شكد» وحزم التسليم
          </h1>
          <p style={{ color: 'var(--muted)' }}>
            حمّل ملف الـ APK مباشرة لتجربة التطبيق على هاتفك الأندرويد، أو نزّل حزمة AAB وأرشيف الكود المصدري الكامل.
          </p>
        </div>

        <div style={{ display: 'grid', gap: 18 }}>
          {DOWNLOADS.map((item) => (
            <div
              key={item.filename}
              className="card"
              style={{
                borderColor: item.primary ? 'var(--petrol)' : 'var(--border)',
                borderWidth: item.primary ? 2 : 1,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 16,
              }}
            >
              <div style={{ flex: '1 1 380px' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
                  <h2 style={{ fontSize: 20, fontWeight: 800 }}>{item.title}</h2>
                  <span className={`badge ${item.badgeClass}`}>{item.badge}</span>
                </div>
                <p style={{ color: 'var(--muted)', fontSize: 14.5, marginBottom: 8 }}>
                  {item.description}
                </p>
                <div style={{ fontSize: 12.5, color: 'var(--muted)', wordBreak: 'break-all' }}>
                  <strong>الحجم:</strong> {item.size} • <strong>SHA-256:</strong>{' '}
                  <code>{item.sha256}</code>
                </div>
              </div>
              <a
                id={item.id}
                href={`/api/downloads/${item.filename}`}
                download={item.filename}
                className={`btn ${item.primary ? 'btn-primary' : 'btn-navy'}`}
              >
                تنزيل ({item.size}) ↓
              </a>
            </div>
          ))}
        </div>

        <section className="card" style={{ marginTop: 28 }}>
          <h2 style={{ fontSize: 20, fontWeight: 800, marginBottom: 10 }}>
            خطوات تثبيت ملف APK على هاتفك الأندرويد
          </h2>
          <ol style={{ paddingRight: 20, display: 'grid', gap: 8, fontSize: 14.5 }}>
            <li>اضغط زر <strong>تنزيل (174 MB)</strong> أعلاه لحفظ ملف <code>shgad-v1.0.0-play-debug.apk</code>.</li>
            <li>انقل الملف إلى هاتفك الأندرويد وافتحه من «مدير الملفات» (اسمح بالتثبيت من مصادر غير معروفة إذا طلب الهاتف).</li>
            <li>افتح تطبيق «شكد» وابدأ التجربة فوراً بدون إنترنت وبدون الحاجة لإنشاء حساب، ويمكنك تفعيل البيانات العراقية التجريبية من شاشة البدء.</li>
            <li>
              للدخول إلى لوحة الإدارة وتجربة العروض والمدفوعات، افتح{' '}
              <Link href="/admin" style={{ color: 'var(--petrol)', fontWeight: 800 }}>
                مركز إدارة المالك (/admin)
              </Link>.
            </li>
          </ol>
          <div style={{ marginTop: 14 }}>
            <a href="/api/downloads/SHA256SUMS.txt" download="SHA256SUMS.txt" className="btn btn-outline btn-sm">
              تنزيل ملف بصمات التحقق SHA256SUMS.txt
            </a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
