export interface CurrencyMeta {
  code: string;
  nameAr: string;
  nameEn: string;
  symbol: string;
  decimals: number;
  flag: string;
  defaultRatePerUsd: number;
}

export const WORLD_CURRENCIES: CurrencyMeta[] = [
  { code: 'IQD', nameAr: 'دينار عراقي', nameEn: 'Iraqi Dinar', symbol: 'د.ع', decimals: 0, flag: '🇮🇶', defaultRatePerUsd: 1500 },
  { code: 'USD', nameAr: 'دولار أمريكي', nameEn: 'US Dollar', symbol: '$', decimals: 2, flag: '🇺🇸', defaultRatePerUsd: 1 },
  { code: 'EUR', nameAr: 'يورو أوروبي', nameEn: 'Euro', symbol: '€', decimals: 2, flag: '🇪🇺', defaultRatePerUsd: 0.92 },
  { code: 'GBP', nameAr: 'جنيه إسترليني', nameEn: 'British Pound', symbol: '£', decimals: 2, flag: '🇬🇧', defaultRatePerUsd: 0.79 },
  { code: 'SAR', nameAr: 'ريال سعودي', nameEn: 'Saudi Riyal', symbol: 'ر.س', decimals: 2, flag: '🇸🇦', defaultRatePerUsd: 3.75 },
  { code: 'AED', nameAr: 'درهم إماراتي', nameEn: 'UAE Dirham', symbol: 'د.إ', decimals: 2, flag: '🇦🇪', defaultRatePerUsd: 3.67 },
  { code: 'KWD', nameAr: 'دينار كويتي', nameEn: 'Kuwaiti Dinar', symbol: 'د.ك', decimals: 3, flag: '🇰🇼', defaultRatePerUsd: 0.307 },
  { code: 'JOD', nameAr: 'دينار أردني', nameEn: 'Jordanian Dinar', symbol: 'د.أ', decimals: 3, flag: '🇯🇴', defaultRatePerUsd: 0.709 },
  { code: 'QAR', nameAr: 'ريال قطري', nameEn: 'Qatari Riyal', symbol: 'ر.ق', decimals: 2, flag: '🇶🇦', defaultRatePerUsd: 3.64 },
  { code: 'BHD', nameAr: 'دينار بحريني', nameEn: 'Bahraini Dinar', symbol: 'د.ب', decimals: 3, flag: '🇧🇭', defaultRatePerUsd: 0.376 },
  { code: 'OMR', nameAr: 'ريال عماني', nameEn: 'Omani Rial', symbol: 'ر.ع', decimals: 3, flag: '🇴🇲', defaultRatePerUsd: 0.385 },
  { code: 'TRY', nameAr: 'ليرة تركية', nameEn: 'Turkish Lira', symbol: '₺', decimals: 2, flag: '🇹🇷', defaultRatePerUsd: 35.5 },
  { code: 'EGP', nameAr: 'جنيه مصري', nameEn: 'Egyptian Pound', symbol: 'ج.م', decimals: 2, flag: '🇪🇬', defaultRatePerUsd: 50.5 },
  { code: 'LBP', nameAr: 'ليرة لبنانية', nameEn: 'Lebanese Pound', symbol: 'ل.ل', decimals: 0, flag: '🇱🇧', defaultRatePerUsd: 89500 },
  { code: 'SYP', nameAr: 'ليرة سورية', nameEn: 'Syrian Pound', symbol: 'ل.س', decimals: 0, flag: '🇸🇾', defaultRatePerUsd: 13000 },
  { code: 'IRR', nameAr: 'ريال إيراني', nameEn: 'Iranian Rial', symbol: '﷼', decimals: 0, flag: '🇮🇷', defaultRatePerUsd: 42000 },
  { code: 'CAD', nameAr: 'دولار كندي', nameEn: 'Canadian Dollar', symbol: 'C$', decimals: 2, flag: '🇨🇦', defaultRatePerUsd: 1.43 },
  { code: 'AUD', nameAr: 'دولار أسترالي', nameEn: 'Australian Dollar', symbol: 'A$', decimals: 2, flag: '🇦🇺', defaultRatePerUsd: 1.58 },
  { code: 'CHF', nameAr: 'فرنك سويسري', nameEn: 'Swiss Franc', symbol: 'CHF', decimals: 2, flag: '🇨🇭', defaultRatePerUsd: 0.89 },
  { code: 'JPY', nameAr: 'ين ياباني', nameEn: 'Japanese Yen', symbol: '¥', decimals: 0, flag: '🇯🇵', defaultRatePerUsd: 156 },
  { code: 'CNY', nameAr: 'يوان صيني', nameEn: 'Chinese Yuan', symbol: '¥', decimals: 2, flag: '🇨🇳', defaultRatePerUsd: 7.28 },
  { code: 'INR', nameAr: 'روبية هندية', nameEn: 'Indian Rupee', symbol: '₹', decimals: 2, flag: '🇮🇳', defaultRatePerUsd: 85.5 },
  { code: 'SEK', nameAr: 'كرونة سويدية', nameEn: 'Swedish Krona', symbol: 'kr', decimals: 2, flag: '🇸🇪', defaultRatePerUsd: 10.9 },
  { code: 'NOK', nameAr: 'كرونة نرويجية', nameEn: 'Norwegian Krone', symbol: 'kr', decimals: 2, flag: '🇳🇴', defaultRatePerUsd: 11.2 },
  { code: 'DKK', nameAr: 'كرونة دنماركية', nameEn: 'Danish Krone', symbol: 'kr', decimals: 2, flag: '🇩🇰', defaultRatePerUsd: 7.1 },
  { code: 'MYR', nameAr: 'رينغيت ماليزي', nameEn: 'Malaysian Ringgit', symbol: 'RM', decimals: 2, flag: '🇲🇾', defaultRatePerUsd: 4.46 },
  { code: 'SGD', nameAr: 'دولار سنغافوري', nameEn: 'Singapore Dollar', symbol: 'S$', decimals: 2, flag: '🇸🇬', defaultRatePerUsd: 1.35 },
  { code: 'MAD', nameAr: 'درهم مغربي', nameEn: 'Moroccan Dirham', symbol: 'د.م', decimals: 2, flag: '🇲🇦', defaultRatePerUsd: 10.0 },
  { code: 'TND', nameAr: 'دينار تونسي', nameEn: 'Tunisian Dinar', symbol: 'د.ت', decimals: 3, flag: '🇹🇳', defaultRatePerUsd: 3.16 },
  { code: 'DZD', nameAr: 'دينار جزائري', nameEn: 'Algerian Dinar', symbol: 'د.ج', decimals: 2, flag: '🇩🇿', defaultRatePerUsd: 135.0 },
];

export const CURRENCY_MAP: Record<string, CurrencyMeta> = Object.fromEntries(
  WORLD_CURRENCIES.map((c) => [c.code, c])
);

export function getDefaultRatesPerUsd(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of WORLD_CURRENCIES) {
    out[c.code] = c.defaultRatePerUsd;
  }
  return out;
}

export function convertBetweenCurrencies(
  amount: number,
  fromCode: string,
  toCode: string,
  ratesPerUsd: Record<string, number>,
  customOverrides: Record<string, number> = {}
): number {
  if (!Number.isFinite(amount)) return 0;
  if (fromCode === toCode) return amount;
  const fromRate = customOverrides[fromCode] ?? ratesPerUsd[fromCode] ?? CURRENCY_MAP[fromCode]?.defaultRatePerUsd ?? 1;
  const toRate = customOverrides[toCode] ?? ratesPerUsd[toCode] ?? CURRENCY_MAP[toCode]?.defaultRatePerUsd ?? 1;
  if (fromRate <= 0 || toRate <= 0) return amount;
  const usdValue = amount / fromRate;
  return usdValue * toRate;
}

export function formatCurrencyAmount(amount: number, code: string): string {
  const meta = CURRENCY_MAP[code];
  const decimals = meta ? meta.decimals : 2;
  const symbol = meta ? meta.symbol : code;
  const formatted = amount.toLocaleString('en-US', {
    minimumFractionDigits: decimals === 0 ? 0 : Math.min(2, decimals),
    maximumFractionDigits: decimals,
  });
  return `${formatted} ${symbol}`;
}
