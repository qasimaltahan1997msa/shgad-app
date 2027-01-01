import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const ROOT = '/home/antigravity/baqi';
const OUT_PDF = path.join(ROOT, 'docs', 'Shgad-Complete-Guide-AR.pdf');
const WEB_PDF = path.join(ROOT, 'web', 'public-downloads', 'Shgad-Complete-Guide-AR.pdf');
const HTML_TMP = path.join(ROOT, 'docs', '_shgad_guide_render.html');

function dataUri(relPath, mime) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return '';
  return `data:${mime};base64,${fs.readFileSync(full).toString('base64')}`;
}

const fontReg = dataUri('design/fonts/Tajawal-Regular.ttf', 'font/ttf');
const fontBold = dataUri('design/fonts/Tajawal-Bold.ttf', 'font/ttf');
const fontExtra = dataUri('design/fonts/Tajawal-ExtraBold.ttf', 'font/ttf');
const logoSvg = dataUri('design/baqi-logo.svg', 'image/svg+xml');

const shotLanding =
  dataUri('docs/screenshots/live-01-home.png', 'image/png') ||
  dataUri('docs/screenshots/01-landing-desktop.png', 'image/png');
const shotConverter = dataUri('docs/screenshots/live-02-currencies-themes.png', 'image/png');
const shotPlans =
  dataUri('docs/screenshots/live-03-plans.png', 'image/png') ||
  dataUri('docs/screenshots/04-plans-ramadan-offer.png', 'image/png');
const shotAdminMobile = dataUri('docs/screenshots/02-owner-admin-mobile.png', 'image/png');
const shotOffersMobile = dataUri('docs/screenshots/03-owner-offers-mobile.png', 'image/png');
const shotFinance = dataUri('docs/screenshots/05-accountant-finance.png', 'image/png');
const shotPlusActive = dataUri('docs/screenshots/06-customer-plus-active.png', 'image/png');

const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<title>دليل شكد الشامل — الاستخدام والإدارة</title>
<style>
  @font-face { font-family: 'Tajawal'; src: url('${fontReg}') format('truetype'); font-weight: 400; }
  @font-face { font-family: 'Tajawal'; src: url('${fontBold}') format('truetype'); font-weight: 700; }
  @font-face { font-family: 'Tajawal'; src: url('${fontExtra}') format('truetype'); font-weight: 800; }

  @page { size: A4; margin: 14mm 14mm 16mm 14mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Tajawal', sans-serif;
    color: #10263B;
    background: #FFFFFF;
    line-height: 1.65;
    font-size: 13px;
  }

  .cover {
    background: linear-gradient(135deg, #0B1926 0%, #10263B 55%, #087565 100%);
    color: #FFFFFF;
    border-radius: 20px;
    padding: 40px 34px;
    min-height: 256mm;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    page-break-after: always;
  }

  .cover-badge {
    display: inline-block;
    background: rgba(18, 184, 159, 0.22);
    border: 1px solid rgba(124, 242, 222, 0.45);
    color: #7CF2DE;
    padding: 6px 14px;
    border-radius: 999px;
    font-weight: 700;
    font-size: 12.5px;
    margin-bottom: 18px;
  }

  .cover h1 { font-size: 36px; font-weight: 800; line-height: 1.25; margin-bottom: 12px; }
  .cover p { font-size: 15.5px; color: #D7E8F5; max-width: 540px; }

  .cover-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    margin-top: 28px;
  }

  .cover-box {
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 14px;
    padding: 14px 16px;
  }
  .cover-box .k { font-size: 11.5px; color: #9AC2DF; margin-bottom: 4px; }
  .cover-box .v { font-size: 13.5px; font-weight: 800; color: #FFFFFF; word-break: break-all; }

  .section { page-break-after: always; }
  .section:last-child { page-break-after: auto; }

  .sec-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 3px solid #087565;
    padding-bottom: 8px;
    margin-bottom: 16px;
  }
  .sec-num {
    background: #10263B;
    color: #7CF2DE;
    padding: 4px 12px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 800;
  }
  h2 { font-size: 21px; font-weight: 800; color: #10263B; }
  h3 { font-size: 15px; font-weight: 800; color: #087565; margin: 12px 0 6px; }

  .card {
    background: #F8FAFC;
    border: 1px solid #DCE4EE;
    border-radius: 14px;
    padding: 14px 16px;
    margin-bottom: 12px;
  }
  .card-highlight {
    background: #EBF5F3;
    border: 1.5px solid #087565;
    border-radius: 14px;
    padding: 14px 16px;
    margin-bottom: 12px;
  }
  .card-navy {
    background: #10263B;
    color: #FFFFFF;
    border-radius: 14px;
    padding: 14px 16px;
    margin-bottom: 12px;
  }

  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .grid-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; }

  table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; font-size: 12px; }
  th, td { border: 1px solid #DCE4EE; padding: 7px 9px; text-align: right; }
  th { background: #10263B; color: #FFFFFF; font-weight: 700; }
  tr:nth-child(even) td { background: #F8FAFC; }

  ul, ol { padding-right: 18px; margin-bottom: 8px; }
  li { margin-bottom: 5px; }

  .shot-wrap {
    border: 1px solid #DCE4EE;
    border-radius: 12px;
    overflow: hidden;
    background: #FFFFFF;
    margin-bottom: 12px;
    text-align: center;
  }
  .shot-wrap img {
    width: 100%;
    max-height: 92mm;
    object-fit: contain;
    display: block;
    background: #F4F7FB;
  }
  .shot-cap {
    background: #F1F5F9;
    padding: 6px 10px;
    font-size: 11.5px;
    font-weight: 700;
    color: #475569;
    border-top: 1px solid #DCE4EE;
  }

  .mobile-shots {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 12px;
  }
  .mobile-shots img {
    max-height: 96mm;
  }

  .swatch-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
  .swatch-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border: 1px solid #DCE4EE;
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 11.5px;
    font-weight: 700;
    background: #fff;
  }
  .dot { width: 12px; height: 12px; border-radius: 99px; display: inline-block; }

  code {
    background: rgba(16, 38, 59, 0.08);
    padding: 1px 6px;
    border-radius: 5px;
    font-family: monospace;
    font-size: 11.5px;
  }
  .card-navy code { background: rgba(255,255,255,0.16); color: #7CF2DE; }
</style>
</head>
<body>

<!-- PAGE 1: COVER -->
<section class="cover">
  <div>
    <div style="display:flex; align-items:center; gap:14px; margin-bottom:28px;">
      ${logoSvg ? `<img src="${logoSvg}" width="64" height="64" alt="شعار شكد" />` : ''}
      <div>
        <div style="font-size:24px; font-weight:800;">شكد — مصاريفي وميزانيتي</div>
        <div style="font-size:13px; color:#9AC2DF;">Shgad Iraqi Personal Finance & Owner Command Suite v1.1</div>
      </div>
    </div>

    <div class="cover-badge">الدليل الشامل المصوّر — الاستخدام والإدارة والأمثلة العملية</div>
    <h1>كل ما تحتاجه لتشغيل، استخدام، وإدارة مشروع «شكد» بالكامل</h1>
    <p>
      ملف مرجعي عملي باللغة العربية يشرح تطبيق الأندرويد (مع أمثلة عراقية حقيقية للراتب والمولدة)،
      نظام الـ 30+ عملة عالمية وأسعار الصرف الحية والمخصّصة، الثيمات الخمسة، الاشتراك عبر محفظة سوبركي،
      ودليل المالك الكامل للوحة الإدارة الحصرية ورادار المتصلين لايف.
    </p>

    <div class="cover-grid">
      <div class="cover-box">
        <div class="k">الموقع الرسمي المباشر (الرابط القصير المجاني)</div>
        <div class="v">https://shgad-iq.cloud.run</div>
      </div>
      <div class="cover-box">
        <div class="k">رابط تحميل التطبيق (APK) + هذا الدليل</div>
        <div class="v">https://shgad-iq.cloud.run/downloads</div>
      </div>
      <div class="cover-box">
        <div class="k">لوحة تحكم المالك الحصرية</div>
        <div class="v">https://shgad-iq.cloud.run/admin</div>
      </div>
      <div class="cover-box">
        <div class="k">المالك الوحيد المعتمد في قواعد الأمان (5/5)</div>
        <div class="v">qasimaltahan1997msa@gmail.com</div>
      </div>
      <div class="cover-box">
        <div class="k">محفظة سوبركي لاستلام الاشتراكات</div>
        <div class="v">5408867991 (قابلة للتعديل من لوحة المالك)</div>
      </div>
      <div class="cover-box">
        <div class="k">مستودع الكود المصدري الكامل (GitHub)</div>
        <div class="v">github.com/qasimaltahan1997msa/shgad-app</div>
      </div>
    </div>
  </div>

  <div style="border-top:1px solid rgba(255,255,255,0.18); padding-top:14px; display:flex; justify-content:space-between; font-size:12px; color:#9AC2DF;">
    <span>الإصدار v1.1 • حزمة الأندرويد: iq.shgad.app</span>
    <span>استضافة مجانية 24/7 على Google Cloud Run + Firestore Enterprise</span>
  </div>
</section>

<!-- PAGE 2: APP OVERVIEW & REAL IRAQI SALARY EXAMPLE -->
<section class="section">
  <div class="sec-header">
    <h2>1. كيف يعمل تطبيق «شكد»؟ (مع مثال عراقي عملي كامل)</h2>
    <span class="sec-num">الفصل الأول</span>
  </div>

  <p style="margin-bottom:10px;">
    صُمّم تطبيق <strong>شكد</strong> خصيصاً لطبيعة الصرف والراتب في العراق: يعمل 100% بدون إنترنت،
    يحسب بدقة رقمية صحيحة بلا أخطاء كسور (بدون Float)، ويُجيبك في ثانية واحدة على أهم سؤال يومي:
    <strong>«شكد باقي لي لحد الراتب، وشكد أكدر أصرف اليوم بأمان؟»</strong>
  </p>

  <div class="card-highlight">
    <h3 style="margin-top:0;">مثال عراقي حقيقي (محسوب تلقائياً ومُختبر برمجياً):</h3>
    <p>افترض أن راتبك القادم بعد <strong>10 أيام</strong> ولديك حالياً:</p>
    <div class="grid-2" style="margin-top:8px;">
      <ul>
        <li>السيولة المتوفرة (نقد + بطاقة الراتب كي كارد): <strong>900,000 د.ع</strong></li>
        <li>التزامات قبل الراتب (مولدة 100,000 + إنترنت وماء 150,000): <strong>250,000 د.ع</strong></li>
        <li>مبلغ محجوز لصندوق الطوارئ داخل السيولة: <strong>150,000 د.ع</strong></li>
      </ul>
      <div class="card" style="margin:0; background:#fff;">
        <div>المتاح الحقيقي للصرف حتى الراتب:</div>
        <div style="font-size:20px; font-weight:800; color:#087565;">500,000 د.ع</div>
        <div style="margin-top:4px;">المبلغ المقترح لليوم الواحد (÷ 10 أيام):</div>
        <div style="font-size:18px; font-weight:800; color:#10263B;">50,000 د.ع / يوم</div>
      </div>
    </div>
    <p style="margin-top:8px; font-size:12px;">
      <strong>لاحظ الذكاء المحاسبي:</strong> عندما تدفع فاتورة المولدة (100,000 د.ع) من التطبيق، ينقص رصيدك إلى 800,000 د.ع وتنقص الالتزامات المتبقية إلى 150,000 د.ع — فيبقى المتاح للصرف <strong>500,000 د.ع</strong> والمصروف اليومي ثابتاً <strong>50,000 د.ع/يوم</strong> بدون أي ارتباك!
    </p>
  </div>

  <div class="card">
    <h3 style="margin-top:0;">مثال 2 — حاسبة تقسيم الراتب الذكي (50 / 30 / 20) داخل التطبيق:</h3>
    <p>عند إدخال راتب شهري قدره <strong>1,000,000 د.ع</strong> في شاشة العملات والمحوّل، يقترح التطبيق فوراً:</p>
    <div class="grid-3" style="margin-top:8px;">
      <div style="background:#fff; border:1px solid #DCE4EE; border-radius:10px; padding:10px; text-align:center;">
        <div style="font-size:11.5px; color:#56697A;">50% التزامات وفواتير</div>
        <strong style="font-size:16px; color:#10263B;">500,000 د.ع</strong>
      </div>
      <div style="background:#fff; border:1px solid #DCE4EE; border-radius:10px; padding:10px; text-align:center;">
        <div style="font-size:11.5px; color:#56697A;">30% مصروف يومي ونقل</div>
        <strong style="font-size:16px; color:#10263B;">300,000 د.ع</strong>
      </div>
      <div style="background:#EBF5F3; border:1px solid #087565; border-radius:10px; padding:10px; text-align:center;">
        <div style="font-size:11.5px; color:#087565;">20% ادخار وطوارئ وديون</div>
        <strong style="font-size:16px; color:#087565;">200,000 د.ع</strong>
      </div>
    </div>
  </div>

  ${shotLanding ? `
  <div class="shot-wrap">
    <img src="${shotLanding}" alt="واجهة موقع شكد ومعاينة معادلة شكد باقي" />
    <div class="shot-cap">صورة عملية حقيقية: الواجهة الرئيسية لموقع «شكد» ومعادلة «شكد باقي لحد الراتب» وزر الدعم العائم</div>
  </div>` : ''}
</section>

<!-- PAGE 3: CURRENCIES, EXCHANGE RATES, THEMES & SHGAD PLUS VALUE -->
<section class="section">
  <div class="sec-header">
    <h2>2. العملات (30+ عملة)، أسعار الصرف، الثيمات، ومزايا شكد بلس ★</h2>
    <span class="sec-num">الفصل الثاني</span>
  </div>

  <div class="grid-2">
    <div class="card">
      <h3 style="margin-top:0;">💱 30+ عملة عالمية + سعر السوق العراقي</h3>
      <ul>
        <li>يدعم الدينار العراقي، الدولار، اليورو، الباوند، الليرة التركية، الريال السعودي، الدرهم الإماراتي، الدينار الكويتي والأردني، وأكثر من 20 عملة أخرى.</li>
        <li><strong>مصدر معتمد تلقائي:</strong> يجلب الأسعار الحية من <code>open.er-api.com</code> بضغطة واحدة.</li>
        <li><strong>تثبيت سعر السوق الموازي العراقي:</strong> تكدر تعدّل سعر الدولار لسعر السوق (مثل <code>1$ = 1,500 د.ع</code>) أو أي عملة أخرى، فيتحول كل شيء تلقائياً حسب عملتك الأساسية.</li>
      </ul>
    </div>
    <div class="card">
      <h3 style="margin-top:0;">🎨 5 ثيمات فاخرة + 💬 زر الدعم العائم</h3>
      <p>يمكن للمستخدم تبديل مظهر الموقع والتطبيق فوراً بين 5 ثيمات مرتبة ومريحة للعين:</p>
      <div class="swatch-row">
        <span class="swatch-pill"><span class="dot" style="background:#087565;"></span>البترولي الملكي</span>
        <span class="swatch-pill"><span class="dot" style="background:#0D1824;"></span>الليلي الفحمي OLED</span>
        <span class="swatch-pill"><span class="dot" style="background:#B4831D;"></span>الزمردي الذهبي</span>
        <span class="swatch-pill"><span class="dot" style="background:#B85D3B;"></span>الرملي الدافئ</span>
        <span class="swatch-pill"><span class="dot" style="background:#6D28D9;"></span>الأرجواني العصري</span>
      </div>
      <p style="margin-top:8px; font-size:12px;">
        <strong>زر الدعم العائم («دعم شكد»):</strong> يظهر بأناقة أسفل يسار الموقع وبشريط التطبيق العلوي لإرسال تذكرة سريعة تصل مباشرة للوحة المالك!
      </p>
    </div>
  </div>

  <h3>مقارنة شاملة: ليش نسخة «شكد بلس» المدفوعة تسوى كل دينار؟</h3>
  <table>
    <thead>
      <tr>
        <th>الميزة</th>
        <th>شكد المجاني (0 د.ع)</th>
        <th>شكد بلس ★ (3,000 د.ع/شهر أو 25,000 د.ع/سنة)</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>المصروفات والدخل ومعادلة الراتب أوفلاين</td><td>كامل ومجاني</td><td>كامل وبلا حدود</td></tr>
      <tr><td>عدد المحافظ (نقد، كي كارد، سوبركي، زين كاش، دولار...)</td><td>محفظتان فقط</td><td><strong>غير محدود ∞</strong></td></tr>
      <tr><td>30+ عملة + أسعار صرف حية + سعر السوق العراقي المخصّص</td><td>دينار ودولار فقط</td><td><strong>جميع العملات + تحويل تلقائي للعملة الأساسية ★</strong></td></tr>
      <tr><td>الثيمات الفاخرة (ليلي، زمردي، رملي، أرجواني)</td><td>الثيم الافتراضي فقط</td><td><strong>جميع الثيمات الخمسة ★</strong></td></tr>
      <tr><td>تقسيم الراتب الذكي + أهداف الادخار والديون</td><td>محدود</td><td><strong>كامل وغير محدود + تقارير PDF فاخرة ★</strong></td></tr>
      <tr><td>الدعم الفني والتحديثات الجديدة</td><td>قياسي</td><td><strong>أولوية مباشرة + تجديد يدوي بلا سحب تلقائي ★</strong></td></tr>
    </tbody>
  </table>

  ${shotConverter ? `
  <div class="shot-wrap">
    <img src="${shotConverter}" alt="محول العملات الحي والثيمات الخمسة" />
    <div class="shot-cap">صورة عملية حقيقية: محوّل العملات الحي (30+ عملة + سعر السوق العراقي) ومنتقي الثيمات الخمسة</div>
  </div>` : ''}
</section>

<!-- PAGE 4: SUPERQI SUBSCRIPTION FLOW -->
<section class="section">
  <div class="sec-header">
    <h2>3. رحلة الاشتراك عبر محفظتك بسوبركي (5408867991)</h2>
    <span class="sec-num">الفصل الثالث</span>
  </div>

  <div class="card-navy">
    <h3 style="color:#7CF2DE; margin-top:0;">كيف يدفع المشترك بالعراق بدون بطاقة عالمية؟</h3>
    <ol style="margin-top:6px;">
      <li>يدخل الزبون إلى <code>https://shgad-iq.cloud.run/plans</code> ويسجّل الدخول بضغطة واحدة بحساب Google.</li>
      <li>يختار الخطة (<strong>شهري 3,000 د.ع</strong> أو <strong>سنوي 25,000 د.ع</strong>) ويوافق على شروط التجديد اليدوي.</li>
      <li>تظهر له بطاقة التحويل الكحلية وبها رقم محفظتك بسوبركي <code>5408867991</code> (مع زر نسخ فوري) والمبلغ الدقيق ورقم الطلب الفريد مثل <code>SHG-2027-482190</code>.</li>
      <li>يحوّل الزبون المبلغ من تطبيق سوبركي ويدخل رقم عملية التحويل (المرجع) في الموقع.</li>
      <li>يصلك الطلب فوراً في <strong>لوحة المالك ← سوبركي والمالية</strong>؛ تطابقه مع كشف سوبركي وتضغط <strong>«مطابقة واعتماد»</strong> فيتفعّل اشتراك <strong>شكد بلس</strong> للزبون فوراً وتُوثّق العملية في سجل التدقيق غير القابل للتعديل!</li>
    </ol>
  </div>

  ${shotPlans ? `
  <div class="shot-wrap">
    <img src="${shotPlans}" alt="صفحة الخطط والاشتراك عبر سوبركي" />
    <div class="shot-cap">صورة عملية: صفحة الخطط والعروض وبطاقة التحويل عبر محفظة سوبركي</div>
  </div>` : ''}

  ${shotPlusActive ? `
  <div class="shot-wrap">
    <img src="${shotPlusActive}" alt="تفعيل شكد بلس بحساب العميل" />
    <div class="shot-cap">صورة عملية: ظهور شارة «شكد بلس» وتاريخ الانتهاء وسجل الطلبات في حساب العميل فور اعتمادك</div>
  </div>` : ''}
</section>

<!-- PAGE 5: OWNER ADMIN COMMAND CENTER -->
<section class="section">
  <div class="sec-header">
    <h2>4. دليل المالك الكامل لمركز الإدارة الحصري (/admin)</h2>
    <span class="sec-num">الفصل الرابع</span>
  </div>

  <p style="margin-bottom:10px;">
    لوحة الإدارة (<code>https://shgad-iq.cloud.run/admin</code>) مصمّمة لتعمل بسلاسة من <strong>موبايلك</strong> ومن <strong>الكمبيوتر</strong>،
    ومقفولة برمجياً وأمنياً على حسابك الوحيد فقط: <code>qasimaltahan1997msa@gmail.com</code>.
  </p>

  <table>
    <thead>
      <tr>
        <th style="width:26%;">التبويب في لوحة المالك</th>
        <th>الصلاحيات والميزات الإدارية العملية</th>
      </tr>
    </thead>
    <tbody>
      <tr><td><strong>1. الرئيسية والملخص</strong></td><td>بطاقات حية لعدد المتصلين الآن لايف، إجمالي المستخدمين ومشتركي بلس، صافي الإيراد المعتمد مقابل المصاريف، وطلبات سوبركي المعلّقة.</td></tr>
      <tr><td><strong>2. 🟢 رادار المتصلين لايف</strong></td><td>تحديث لحظي تلقائي (Real-time) يعرض لك منو شغّال على الموقع الآن (🟢 لايف / ⚪ أوفلاين)، بريده، الصفحة التي يتصفحها، نوع جهازه (موبايل/كمبيوتر)، وآخر نشاط!</td></tr>
      <tr><td><strong>3. 💳 سوبركي والمالية</strong></td><td>تعديل رقم محفظة سوبركي (<code>5408867991</code>) أو إيقافها، إضافة وسائل دفع عراقية جديدة (زين كاش، FIB، فاست باي)، مطابقة واعتماد/رفض/استرداد الطلبات، تسجيل مصاريف تشغيلية، وتصدير CSV لـ Excel.</td></tr>
      <tr><td><strong>4. 🏷️ الخطط والعروض</strong></td><td>تعديل أسعار الخطط مباشرة لايف + معالج 4 خطوات لإنشاء عروض خصم (نسبة %، مبلغ ثابت، أيام هدية، كود خصم، سقف حصص) ونشرها أو إيقافها بضغطة زر.</td></tr>
      <tr><td><strong>5. 💱 العملات وأسعار الصرف</strong></td><td>جلب أحدث أسعار الصرف العالمية من <code>open.er-api.com</code>، تحديد سعر السوق العراقي المخصّص (مثل 1,500 د.ع) أو تعديل أي عملة من الـ 30 عملة، ونشرها للجميع بضغطة واحدة.</td></tr>
      <tr><td><strong>6. 👥 المستخدمون (تحكم كامل)</strong></td><td>رؤية حالة الاتصال (لايف/أوفلاين)، منح أيام بلس مجانية مع سبب موثّق، إلغاء اشتراك بلس، تعليق/فك تعليق الحساب، حفظ <strong>ملاحظات مالك سرية</strong> لا يراها المستخدم أبداً، وتصدير قائمة المستخدمين CSV.</td></tr>
      <tr><td><strong>7. 📣 الإعلانات والثيمات</strong></td><td>نشر أو إخفاء شريط إعلاني حي يظهر أعلى كل صفحات الموقع (مثلاً: «خصم العيد 20% عبر سوبركي») + تبديل الثيمات الخمسة + زر الصيانة السحابية.</td></tr>
      <tr><td><strong>8. 🎫 الدعم والتدقيق</strong></td><td>استلام رسائل زر الدعم العائم والرد عليها وإغلاقها + متابعة طلبات حذف الحساب + سجل تدقيق غير قابل للتعديل أو الحذف (<code>audit_logs</code>).</td></tr>
      <tr><td><strong>9. 🔒 الملكية الحصرية</strong></td><td>ملخص قفل الأمان الذي يمنع أي شخص آخر في العالم من الاستحواذ على لوحتك أو قاعدة بياناتك.</td></tr>
    </tbody>
  </table>

  <div class="mobile-shots">
    ${shotAdminMobile ? `
    <div class="shot-wrap">
      <img src="${shotAdminMobile}" alt="لوحة المالك من الموبايل" />
      <div class="shot-cap">إدارة المالك السريعة من شاشة الموبايل</div>
    </div>` : ''}
    ${shotOffersMobile ? `
    <div class="shot-wrap">
      <img src="${shotOffersMobile}" alt="إدارة العروض من الموبايل" />
      <div class="shot-cap">إنشاء ونشر وإيقاف العروض الترويجية من الموبايل</div>
    </div>` : ''}
  </div>
</section>

<!-- PAGE 6: SECURITY, SOLE OWNERSHIP, COSTS & QUICK CHECKLIST -->
<section class="section">
  <div class="sec-header">
    <h2>5. الأمان والملكية الحصرية والتكاليف التشغيلية</h2>
    <span class="sec-num">الفصل الخامس</span>
  </div>

  ${shotFinance ? `
  <div class="shot-wrap">
    <img src="${shotFinance}" alt="شاشة المطابقة المالية والتصدير" />
    <div class="shot-cap">صورة عملية: شاشة المطابقة المالية وتصدير تقارير Excel CSV الآمنة</div>
  </div>` : ''}

  <div class="card-highlight">
    <h3 style="margin-top:0;">🔒 كيف نضمن أن الملكية لك وحدك بنسبة 100%؟</h3>
    <ul>
      <li><strong>قواعد أمان Firestore بتقييم مستقل 5/5:</strong> دالة <code>isAdmin()</code> مقفولة حصرياً على بريدك الموثّق <code>qasimaltahan1997msa@gmail.com</code> — بلا أي حساب بديل أو كلمة مرور ثابتة.</li>
      <li><strong>منع التلاعب بالأسعار والمدد:</strong> يتحقق خادم Firestore عند إنشاء كل طلب من السعر والمدة والخصم ورقم محفظة سوبركي مقابل القيم الرسمية المحفوظة.</li>
      <li><strong>عزل الخصوصية:</strong> رادار المتصلين (<code>presence</code>) وملاحظات المالك السرية (<code>user_admin_notes</code>) وبريد المستخدمين (<code>users_private</code>) لا يمكن سردها إلا لك وحدك.</li>
      <li><strong>حماية الحسابات المالية:</strong> سجلات الطلبات (<code>orders</code>) وسجل التدقيق (<code>audit_logs</code>) ممنوعة من الحذف تماماً.</li>
    </ul>
  </div>

  <div class="grid-2">
    <div class="card">
      <h3 style="margin-top:0;">💰 التكاليف التشغيلية الحالية</h3>
      <ul>
        <li><strong>الاستضافة (Google Cloud Run Starter):</strong> <strong>$0 مجاناً</strong></li>
        <li><strong>قاعدة البيانات (Firestore Enterprise Free Tier):</strong> <strong>$0 مجاناً</strong></li>
        <li><strong>الرابط القصير (shgad-iq.cloud.run):</strong> <strong>$0 مجاناً</strong></li>
        <li><strong>تسجيل الدخول بـ Google (Firebase Auth):</strong> <strong>$0 مجاناً</strong></li>
        <li><strong>أسعار الصرف الحية (open.er-api.com):</strong> <strong>$0 مجاناً</strong></li>
        <li><strong>مستودع GitHub للكود المصدري:</strong> <strong>$0 مجاناً</strong></li>
      </ul>
    </div>
    <div class="card">
      <h3 style="margin-top:0;">✅ قائمة الإطلاق السريع لك اليوم</h3>
      <ol>
        <li>افتح <code>https://shgad-iq.cloud.run/downloads</code> وحمّل ملف APK على موبايلك الأندرويد.</li>
        <li>افتح <code>https://shgad-iq.cloud.run/admin</code> وسجّل الدخول ببريدك <code>qasimaltahan1997msa@gmail.com</code>.</li>
        <li>جرّب رادار المتصلين لايف، انشر إعلاناً ترحيبياً، وحدّث أسعار الصرف بضغطة زر.</li>
        <li>عندما تقرر مستقبلاً النشر على Google Play: الحزمة المخصّصة <code>AAB</code> جاهزة ومتوافقة تماماً!</li>
      </ol>
    </div>
  </div>
</section>

</body>
</html>`;

fs.writeFileSync(HTML_TMP, html, 'utf8');

execFileSync(
  '/usr/bin/google-chrome',
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--print-to-pdf-no-header',
    `--print-to-pdf=${OUT_PDF}`,
    `file://${HTML_TMP}`,
  ],
  { stdio: 'inherit' }
);

fs.mkdirSync(path.dirname(WEB_PDF), { recursive: true });
fs.copyFileSync(OUT_PDF, WEB_PDF);
fs.unlinkSync(HTML_TMP);

const stat = fs.statSync(OUT_PDF);
console.log(`Generated PDF successfully: ${OUT_PDF} (${(stat.size / 1024).toFixed(1)} KB)`);
