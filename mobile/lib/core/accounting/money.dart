import 'currencies.dart';

/// Strict integer minor-unit money parser and formatter.
/// NEVER uses floating-point arithmetic (`double`/`float`) for financial calculations.
class Money {
  static const Map<String, String> _arabicPersianDigits = {
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  };

  static const List<String> _arabicIndicDigits = [
    '٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩',
  ];

  static int decimalsForCurrency(String currencyCode) {
    final code = currencyCode.toUpperCase();
    final meta = ShgadCurrencies.byCode[code];
    if (meta != null) return meta.decimals;
    return code == 'IQD' ? 0 : 2;
  }

  /// Normalizes Arabic-Indic & Persian digits to ASCII digits.
  static String normalizeDigits(String input) {
    final buffer = StringBuffer();
    for (final ch in input.split('')) {
      buffer.write(_arabicPersianDigits[ch] ?? ch);
    }
    return buffer.toString();
  }

  /// Parses user money input strictly into integer minor units. Returns null if invalid.
  static int? parseToMinor(String rawInput, String currencyCode) {
    final normalized = normalizeDigits(rawInput).trim();
    if (normalized.isEmpty) return null;

    var cleaned = normalized
        .replaceAll('د.ع', '')
        .replaceAll('IQD', '')
        .replaceAll('USD', '')
        .replaceAll('\$', '')
        .replaceAll('€', '')
        .replaceAll('£', '')
        .replaceAll('₺', '')
        .replaceAll('٬', '')
        .replaceAll(',', '')
        .replaceAll(' ', '')
        .replaceAll('٫', '.');

    final isNegative = cleaned.startsWith('-');
    if (isNegative) {
      cleaned = cleaned.substring(1);
    }
    if (cleaned.isEmpty) return null;

    final decimals = decimalsForCurrency(currencyCode);
    final parts = cleaned.split('.');
    if (parts.length > 2) return null;

    final wholeStr = parts[0].isEmpty ? '0' : parts[0];
    if (!RegExp(r'^\d+$').hasMatch(wholeStr)) return null;
    final whole = int.tryParse(wholeStr);
    if (whole == null) return null;

    int frac = 0;
    if (parts.length == 2) {
      final fracStr = parts[1];
      if (fracStr.isNotEmpty && !RegExp(r'^\d+$').hasMatch(fracStr)) return null;
      if (decimals == 0) {
        if (fracStr.isNotEmpty && int.tryParse(fracStr) != 0) {
          return null;
        }
      } else {
        final padded = fracStr.padRight(decimals, '0').substring(0, decimals);
        frac = int.tryParse(padded) ?? 0;
      }
    }

    final multiplier = ShgadCurrencies.pow10(decimals);
    final minor = whole * multiplier + frac;
    return isNegative ? -minor : minor;
  }

  /// Formats integer minor units cleanly across all 30+ world currencies.
  /// Preserves exact legacy IQD (`1,250,000 د.ع`) and USD (`$12.50`) formatting.
  static String format(
    int minorUnits,
    String currencyCode, {
    bool useArabicIndic = false,
    bool hidden = false,
  }) {
    final code = currencyCode.toUpperCase();
    final meta = ShgadCurrencies.byCode[code];
    final symbol = meta?.symbol ?? code;
    if (hidden) {
      if (code == 'IQD') return '•••••• د.ع';
      if (code == 'USD') return '\$••••';
      return '•••• $symbol';
    }

    final isNeg = minorUnits < 0;
    final absVal = minorUnits.abs();
    final decimals = decimalsForCurrency(code);

    if (decimals == 0) {
      final grouped = _groupThousands(absVal.toString(), useArabicIndic ? '٬' : ',');
      final digits = useArabicIndic ? _toArabicDigits(grouped) : grouped;
      return '${isNeg ? '-' : ''}$digits $symbol';
    }

    final divisor = ShgadCurrencies.pow10(decimals);
    final whole = absVal ~/ divisor;
    final frac = (absVal % divisor).toString().padLeft(decimals, '0');
    final grouped = _groupThousands(whole.toString(), ',');
    if (code == 'USD') {
      return '${isNeg ? '-' : ''}\$$grouped.$frac';
    }
    return '${isNeg ? '-' : ''}$grouped.$frac $symbol';
  }

  /// Exact integer exchange conversion using rational rate (numerator / denominator).
  static int convertMinor({
    required int sourceMinor,
    required int rateNumerator,
    required int rateDenominator,
  }) {
    if (rateNumerator <= 0 || rateDenominator <= 0) {
      throw ArgumentError('Exchange rate must be strictly positive.');
    }
    return (sourceMinor * rateNumerator) ~/ rateDenominator;
  }

  static String _groupThousands(String digits, String sep) {
    final buffer = StringBuffer();
    final len = digits.length;
    for (int i = 0; i < len; i++) {
      if (i > 0 && (len - i) % 3 == 0) {
        buffer.write(sep);
      }
      buffer.write(digits[i]);
    }
    return buffer.toString();
  }

  static String _toArabicDigits(String input) {
    final buffer = StringBuffer();
    for (final ch in input.split('')) {
      final code = ch.codeUnitAt(0) - 48;
      if (code >= 0 && code <= 9) {
        buffer.write(_arabicIndicDigits[code]);
      } else {
        buffer.write(ch);
      }
    }
    return buffer.toString();
  }
}
