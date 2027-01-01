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
      'إدخال المصروفات والدخل بسرعة أقل من 10 ثوانٍ بدون إنترنت',
      'حساب «شكد باقي لحد الراتب» والمتبقي اليومي تلقائياً',
      'تنظيم الالتزامات العراقية (المولدة، الإيجار، الإنترنت، الديون)',
      'محفظة واحدة + تصدير CSV وPDF الأساسي مجاناً بالكامل',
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
    nameAr: 'شكد بلس — شهري',
    tier: 'plus',
    billingPeriod: 'monthly',
    durationDays: 30,
    features: [
      'عدد غير محدود من المحافظ (نقد، ماستر/كي كارد، زين كاش، سوبركي، دولار)',
      'تصدير تقارير PDF وExcel CSV مفصّلة لكل دورة راتب',
      'الأهداف الادخارية المتقدمة + تتبع الديون والدفعات الجزئية',
      'دعم فني مباشر + تجديد يدوي بدون أي سحب تلقائي',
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
    nameAr: 'شكد بلس — سنوي (الأكثر توفيراً)',
    tier: 'plus',
    billingPeriod: 'yearly',
    durationDays: 365,
    features: [
      'جميع مزايا شكد بلس لمدة 365 يوماً كاملة بتوفير يزيد عن 30%',
      'محافظ غير محدودة بدينار ودولار + تقارير مقارنة شهرية متقدمة',
      'أولوية في الميزات الجديدة والدعم الفني السريع',
      'عند انتهاء الاشتراك تبقى جميع بياناتك محفوظة وقابلة للتصدير دائماً',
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

  // Pick best discount for user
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
