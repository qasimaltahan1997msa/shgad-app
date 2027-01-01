export const SOLE_OWNER_EMAIL = 'qasimaltahan1997msa@gmail.com';
export const SUPERQI_DEFAULT_WALLET = '5408867991';

export interface ShgadPlan {
  id: string;
  code: string;
  nameAr: string;
  tier: 'free' | 'plus';
  billingPeriod: string;
  durationDays: number;
  features: string[];
  currencyCode: 'IQD' | 'USD';
  baseAmountMinor: number;
  termsAr: string;
  isActive: boolean;
  sortOrder: number;
}

export interface ShgadOffer {
  id: string;
  code: string;
  nameAr: string;
  descriptionAr: string;
  badgeAr: string;
  channel: 'web' | 'play_billing';
  status: 'draft' | 'active' | 'paused' | 'archived';
  audienceType: string;
  targetPlanCode: string;
  benefitType: 'percent_off' | 'fixed_off' | 'bonus_days';
  benefitValue: number;
  promoCode: string;
  maxTotalRedemptions: number;
  approvedRedemptions: number;
  startsAtMs: number;
  endsAtMs: number;
}

export interface ShgadCollectionMethod {
  id: string;
  code: string;
  labelAr: string;
  instructionsAr: string;
  accountIdentifier: string;
  isEnabled: boolean;
  isSimulation: boolean;
}

export const DEFAULT_PLANS: ShgadPlan[] = [
  {
    id: 'free',
    code: 'free',
    nameAr: 'شكد المجاني',
    tier: 'free',
    billingPeriod: 'lifetime',
    durationDays: 0,
    features: [
      'إدخال المصروفات والدخل بأقل من 10 ثوانٍ بدون إنترنت',
      'معادلة «شكد باقي لحد الراتب» والمتبقي اليومي بدقة',
      'تنظيم الالتزامات الأساسية (المولدة، الإيجار، الإنترنت)',
      'محفظتان + الثيم البترولي الملكي + تصدير CSV أساسي',
    ],
    currencyCode: 'IQD',
    baseAmountMinor: 0,
    termsAr: 'خطة مجانية دائماً للاستخدام المحلي على هاتفك بدون إعلانات مزعجة.',
    isActive: true,
    sortOrder: 1,
  },
  {
    id: 'plus_monthly',
    code: 'plus_monthly',
    nameAr: 'شكد بلس — شهري ★',
    tier: 'plus',
    billingPeriod: 'monthly',
    durationDays: 30,
    features: [
      'كل عملات العالم (30+ عملة) + تحديث حي تلقائي لأسعار الصرف + سعر السوق العراقي المخصّص',
      '5 ثيمات فاخرة كاملة (ليلي OLED، زمردي ذهبي، رملي دافئ، أرجواني عصري، بترولي)',
      'محافظ غير محدودة (نقد، كي كارد، سوبركي، زين كاش، دولار، يورو، ليرة تركية...)',
      'محلل الصرف الذكي + تنبيه «الراتب يخلص قبل موعده» + تقسيم الراتب التلقائي (50/30/20)',
      'تقارير PDF عربية فاخرة للطباعة والمشاركة + أهداف ادخار وديون غير محدودة',
      'تجديد يدوي عبر سوبركي (5408867991) بدون أي سحب تلقائي أبداً',
    ],
    currencyCode: 'IQD',
    baseAmountMinor: 3000,
    termsAr: 'اشتراك لمدة 30 يوماً بتجديد يدوي كامل عبر محفظة سوبركي. لا يوجد أي خصم تلقائي.',
    isActive: true,
    sortOrder: 2,
  },
  {
    id: 'plus_yearly',
    code: 'plus_yearly',
    nameAr: 'شكد بلس — سنوي (وفّر 31% ★)',
    tier: 'plus',
    billingPeriod: 'yearly',
    durationDays: 365,
    features: [
      'جميع مزايا شكد بلس لمدة 365 يوماً كاملة بأقل من 2,100 د.ع شهرياً!',
      '30+ عملة عالمية وتحويل تلقائي فوري حسب عملتك الأساسية + سعر سوق عراقي مخصّص',
      'جميع الثيمات الفاخرة (5 ثيمات) + تقارير PDF وExcel السنوية والمقارنات الشهرية',
      'محلل التبذير الذكي + حاسبة الأهداف والديون + تقسيم الراتب التلقائي',
      'أولوية الدعم الفني المباشر + كل التحديثات والميزات المستقبلية مجاناً',
      'عند انتهاء الاشتراك تبقى جميع بياناتك محفوظة وقابلة للتصدير للأبد',
    ],
    currencyCode: 'IQD',
    baseAmountMinor: 25000,
    termsAr: 'اشتراك لمدة 365 يوماً بتجديد يدوي كامل عبر محفظة سوبركي. لا يوجد أي خصم تلقائي.',
    isActive: true,
    sortOrder: 3,
  },
];

export const DEFAULT_COLLECTION_METHODS: ShgadCollectionMethod[] = [
  {
    id: 'superqi_owner',
    code: 'superqi_owner',
    labelAr: 'التحويل المباشر لمحفظة سوبركي (SuperQi)',
    instructionsAr:
      'افتح تطبيق سوبركي (SuperQi) ← اختر تحويل إلى محفظة ← أدخل الرقم 5408867991 والمبلغ الظاهر بالضبط ← اكتب رقم الطلب في الملاحظات ← انسخ رقم العملية (المرجع) وأرسله هنا ليطابقه المالك ويفعّل اشتراكك.',
    accountIdentifier: SUPERQI_DEFAULT_WALLET,
    isEnabled: true,
    isSimulation: false,
  },
];

export function formatIqd(minor: number, currency: string = 'IQD'): string {
  const num = Number(minor || 0);
  if (currency === 'USD') {
    return `$${(num / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${Math.round(num).toLocaleString('en-US')} د.ع`;
}

export function computeOfferForPlan(plan: ShgadPlan, offers: ShgadOffer[], promoCodeInput: string) {
  const now = Date.now();
  const normalizedPromo = promoCodeInput.trim().toLowerCase();
  const eligible = offers.filter((o) => {
    if (o.status !== 'active') return false;
    if (o.channel !== 'web') return false;
    if (o.targetPlanCode !== plan.code) return false;
    if (now < o.startsAtMs || now >= o.endsAtMs) return false;
    if (o.maxTotalRedemptions > 0 && o.approvedRedemptions >= o.maxTotalRedemptions) return false;
    if (o.promoCode && o.promoCode.trim().length > 0) {
      return normalizedPromo === o.promoCode.trim().toLowerCase();
    }
    return true;
  });

  if (eligible.length === 0) {
    return {
      offer: null as ShgadOffer | null,
      discountAmountMinor: 0,
      finalAmountMinor: plan.baseAmountMinor,
      bonusDays: 0,
    };
  }

  let best = eligible[0];
  let bestDiscount = 0;
  let bestBonus = 0;
  for (const o of eligible) {
    const d =
      o.benefitType === 'percent_off'
        ? Math.floor((plan.baseAmountMinor * o.benefitValue) / 100)
        : o.benefitType === 'fixed_off'
        ? Math.min(plan.baseAmountMinor, o.benefitValue)
        : 0;
    const b = o.benefitType === 'bonus_days' ? o.benefitValue : 0;
    if (d > bestDiscount || (d === bestDiscount && b > bestBonus)) {
      best = o;
      bestDiscount = d;
      bestBonus = b;
    }
  }

  return {
    offer: best,
    discountAmountMinor: bestDiscount,
    finalAmountMinor: Math.max(0, plan.baseAmountMinor - bestDiscount),
    bonusDays: bestBonus,
  };
}
