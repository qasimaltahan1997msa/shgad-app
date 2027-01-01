import 'dart:convert';
import 'package:http/http.dart' as http;

class CurrencyMeta {
  final String code;
  final String nameAr;
  final String nameEn;
  final String symbol;
  final int decimals;
  final String flag;
  /// Exchange rate per 1 USD scaled by 1,000,000 (strict integer representation).
  final int defaultRatePerUsdMicros;

  const CurrencyMeta({
    required this.code,
    required this.nameAr,
    required this.nameEn,
    required this.symbol,
    required this.decimals,
    required this.flag,
    required this.defaultRatePerUsdMicros,
  });
}

class ShgadCurrencies {
  static const int scale = 1000000;

  static const List<CurrencyMeta> all = [
    CurrencyMeta(code: 'IQD', nameAr: 'دينار عراقي', nameEn: 'Iraqi Dinar', symbol: 'د.ع', decimals: 0, flag: '🇮🇶', defaultRatePerUsdMicros: 1500000000),
    CurrencyMeta(code: 'USD', nameAr: 'دولار أمريكي', nameEn: 'US Dollar', symbol: '\$', decimals: 2, flag: '🇺🇸', defaultRatePerUsdMicros: 1000000),
    CurrencyMeta(code: 'EUR', nameAr: 'يورو أوروبي', nameEn: 'Euro', symbol: '€', decimals: 2, flag: '🇪🇺', defaultRatePerUsdMicros: 920000),
    CurrencyMeta(code: 'GBP', nameAr: 'جنيه إسترليني', nameEn: 'British Pound', symbol: '£', decimals: 2, flag: '🇬🇧', defaultRatePerUsdMicros: 790000),
    CurrencyMeta(code: 'SAR', nameAr: 'ريال سعودي', nameEn: 'Saudi Riyal', symbol: 'ر.س', decimals: 2, flag: '🇸🇦', defaultRatePerUsdMicros: 3750000),
    CurrencyMeta(code: 'AED', nameAr: 'درهم إماراتي', nameEn: 'UAE Dirham', symbol: 'د.إ', decimals: 2, flag: '🇦🇪', defaultRatePerUsdMicros: 3672500),
    CurrencyMeta(code: 'KWD', nameAr: 'دينار كويتي', nameEn: 'Kuwaiti Dinar', symbol: 'د.ك', decimals: 3, flag: '🇰🇼', defaultRatePerUsdMicros: 307000),
    CurrencyMeta(code: 'JOD', nameAr: 'دينار أردني', nameEn: 'Jordanian Dinar', symbol: 'د.أ', decimals: 3, flag: '🇯🇴', defaultRatePerUsdMicros: 709000),
    CurrencyMeta(code: 'QAR', nameAr: 'ريال قطري', nameEn: 'Qatari Riyal', symbol: 'ر.ق', decimals: 2, flag: '🇶🇦', defaultRatePerUsdMicros: 3640000),
    CurrencyMeta(code: 'BHD', nameAr: 'دينار بحريني', nameEn: 'Bahraini Dinar', symbol: 'د.ب', decimals: 3, flag: '🇧🇭', defaultRatePerUsdMicros: 376000),
    CurrencyMeta(code: 'OMR', nameAr: 'ريال عماني', nameEn: 'Omani Rial', symbol: 'ر.ع', decimals: 3, flag: '🇴🇲', defaultRatePerUsdMicros: 385000),
    CurrencyMeta(code: 'TRY', nameAr: 'ليرة تركية', nameEn: 'Turkish Lira', symbol: '₺', decimals: 2, flag: '🇹🇷', defaultRatePerUsdMicros: 35500000),
    CurrencyMeta(code: 'EGP', nameAr: 'جنيه مصري', nameEn: 'Egyptian Pound', symbol: 'ج.م', decimals: 2, flag: '🇪🇬', defaultRatePerUsdMicros: 50500000),
    CurrencyMeta(code: 'LBP', nameAr: 'ليرة لبنانية', nameEn: 'Lebanese Pound', symbol: 'ل.ل', decimals: 0, flag: '🇱🇧', defaultRatePerUsdMicros: 89500000000),
    CurrencyMeta(code: 'SYP', nameAr: 'ليرة سورية', nameEn: 'Syrian Pound', symbol: 'ل.س', decimals: 0, flag: '🇸🇾', defaultRatePerUsdMicros: 13000000000),
    CurrencyMeta(code: 'IRR', nameAr: 'ريال إيراني', nameEn: 'Iranian Rial', symbol: '﷼', decimals: 0, flag: '🇮🇷', defaultRatePerUsdMicros: 42000000000),
    CurrencyMeta(code: 'CAD', nameAr: 'دولار كندي', nameEn: 'Canadian Dollar', symbol: 'C\$', decimals: 2, flag: '🇨🇦', defaultRatePerUsdMicros: 1430000),
    CurrencyMeta(code: 'AUD', nameAr: 'دولار أسترالي', nameEn: 'Australian Dollar', symbol: 'A\$', decimals: 2, flag: '🇦🇺', defaultRatePerUsdMicros: 1580000),
    CurrencyMeta(code: 'CHF', nameAr: 'فرنك سويسري', nameEn: 'Swiss Franc', symbol: 'CHF', decimals: 2, flag: '🇨🇭', defaultRatePerUsdMicros: 890000),
    CurrencyMeta(code: 'JPY', nameAr: 'ين ياباني', nameEn: 'Japanese Yen', symbol: '¥', decimals: 0, flag: '🇯🇵', defaultRatePerUsdMicros: 156000000),
    CurrencyMeta(code: 'CNY', nameAr: 'يوان صيني', nameEn: 'Chinese Yuan', symbol: '¥', decimals: 2, flag: '🇨🇳', defaultRatePerUsdMicros: 7280000),
    CurrencyMeta(code: 'INR', nameAr: 'روبية هندية', nameEn: 'Indian Rupee', symbol: '₹', decimals: 2, flag: '🇮🇳', defaultRatePerUsdMicros: 85500000),
    CurrencyMeta(code: 'SEK', nameAr: 'كرونة سويدية', nameEn: 'Swedish Krona', symbol: 'kr', decimals: 2, flag: '🇸🇪', defaultRatePerUsdMicros: 10900000),
    CurrencyMeta(code: 'NOK', nameAr: 'كرونة نرويجية', nameEn: 'Norwegian Krone', symbol: 'kr', decimals: 2, flag: '🇳🇴', defaultRatePerUsdMicros: 11200000),
    CurrencyMeta(code: 'DKK', nameAr: 'كرونة دنماركية', nameEn: 'Danish Krone', symbol: 'kr', decimals: 2, flag: '🇩🇰', defaultRatePerUsdMicros: 7100000),
    CurrencyMeta(code: 'MYR', nameAr: 'رينغيت ماليزي', nameEn: 'Malaysian Ringgit', symbol: 'RM', decimals: 2, flag: '🇲🇾', defaultRatePerUsdMicros: 4460000),
    CurrencyMeta(code: 'SGD', nameAr: 'دولار سنغافوري', nameEn: 'Singapore Dollar', symbol: 'S\$', decimals: 2, flag: '🇸🇬', defaultRatePerUsdMicros: 1350000),
    CurrencyMeta(code: 'MAD', nameAr: 'درهم مغربي', nameEn: 'Moroccan Dirham', symbol: 'د.م', decimals: 2, flag: '🇲🇦', defaultRatePerUsdMicros: 10000000),
    CurrencyMeta(code: 'TND', nameAr: 'دينار تونسي', nameEn: 'Tunisian Dinar', symbol: 'د.ت', decimals: 3, flag: '🇹🇳', defaultRatePerUsdMicros: 3160000),
    CurrencyMeta(code: 'DZD', nameAr: 'دينار جزائري', nameEn: 'Algerian Dinar', symbol: 'د.ج', decimals: 2, flag: '🇩🇿', defaultRatePerUsdMicros: 135000000),
  ];

  static final Map<String, CurrencyMeta> byCode = {
    for (final c in all) c.code: c,
  };

  static CurrencyMeta metaFor(String code) {
    return byCode[code.toUpperCase()] ?? all[1]; // Default USD-like 2 decimals
  }

  static Map<String, int> defaultRatesMicros() {
    return {for (final c in all) c.code: c.defaultRatePerUsdMicros};
  }

  static int pow10(int exp) {
    int r = 1;
    for (int i = 0; i < exp; i++) {
      r *= 10;
    }
    return r;
  }

  /// Exact integer BigInt conversion between any two currencies using micro-scaled USD rates.
  static int convertMinor({
    required int sourceMinor,
    required String fromCode,
    required String toCode,
    required Map<String, int> ratesMicros,
    Map<String, int> customOverridesMicros = const {},
  }) {
    final f = fromCode.toUpperCase();
    final t = toCode.toUpperCase();
    if (f == t || sourceMinor == 0) return sourceMinor;

    final fromMeta = metaFor(f);
    final toMeta = metaFor(t);
    final fromRate = customOverridesMicros[f] ?? ratesMicros[f] ?? fromMeta.defaultRatePerUsdMicros;
    final toRate = customOverridesMicros[t] ?? ratesMicros[t] ?? toMeta.defaultRatePerUsdMicros;
    if (fromRate <= 0 || toRate <= 0) return sourceMinor;

    // targetMinor = sourceMinor * (toRate / fromRate) * (10^toDec / 10^fromDec)
    final num = BigInt.from(sourceMinor) * BigInt.from(toRate) * BigInt.from(pow10(toMeta.decimals));
    final den = BigInt.from(fromRate) * BigInt.from(pow10(fromMeta.decimals));
    return (num ~/ den).toInt();
  }

  /// Fetches live rates from trusted ExchangeRate-API open feed (open.er-api.com).
  static Future<Map<String, int>?> fetchLiveRatesMicros() async {
    try {
      final res = await http
          .get(Uri.parse('https://open.er-api.com/v6/latest/USD'))
          .timeout(const Duration(seconds: 8));
      if (res.statusCode != 200) return null;
      final decoded = jsonDecode(res.body) as Map<String, dynamic>;
      if (decoded['result'] != 'success' || decoded['rates'] is! Map) return null;
      final rawRates = decoded['rates'] as Map<String, dynamic>;
      final out = defaultRatesMicros();
      for (final c in all) {
        final v = rawRates[c.code];
        if (v is num && v > 0) {
          out[c.code] = (v * scale).round();
        }
      }
      return out;
    } catch (_) {
      return null;
    }
  }
}
