import 'package:flutter/material.dart';

class BaqiColors {
  static const Color navy = Color(0xFF10263B);
  static const Color petrol = Color(0xFF087565);
  static const Color petrolBright = Color(0xFF12B89F);
  static const Color backgroundLight = Color(0xFFF5F7FA);
  static const Color surfaceLight = Color(0xFFFFFFFF);
  static const Color backgroundDark = Color(0xFF0B1926);
  static const Color surfaceDark = Color(0xFF132638);
  static const Color borderLight = Color(0xFFDCE4EE);
  static const Color borderDark = Color(0xFF233B54);
  static const Color textMutedLight = Color(0xFF56697A);
  static const Color textMutedDark = Color(0xFF9EB3C6);
  static const Color danger = Color(0xFFC83E3B);
  static const Color warning = Color(0xFFC88A1E);
  static const Color success = Color(0xFF087565);
}

class ShgadThemeOption {
  final String id;
  final String nameAr;
  final String nameEn;
  final Color primary;
  final Color accent;
  final bool isDark;

  const ShgadThemeOption({
    required this.id,
    required this.nameAr,
    required this.nameEn,
    required this.primary,
    required this.accent,
    required this.isDark,
  });
}

class AppTheme {
  static const List<ShgadThemeOption> options = [
    ShgadThemeOption(
      id: 'petrol',
      nameAr: 'البترولي الملكي',
      nameEn: 'Royal Petrol',
      primary: Color(0xFF10263B),
      accent: Color(0xFF087565),
      isDark: false,
    ),
    ShgadThemeOption(
      id: 'dark',
      nameAr: 'الليلي الفحمي',
      nameEn: 'OLED Dark',
      primary: Color(0xFF0B1926),
      accent: Color(0xFF14D4B8),
      isDark: true,
    ),
    ShgadThemeOption(
      id: 'emerald',
      nameAr: 'الزمردي الذهبي',
      nameEn: 'Iraqi Emerald Gold',
      primary: Color(0xFF0B3B2E),
      accent: Color(0xFFB4831D),
      isDark: false,
    ),
    ShgadThemeOption(
      id: 'sand',
      nameAr: 'الرملي الدافئ',
      nameEn: 'Warm Sand',
      primary: Color(0xFF3B2618),
      accent: Color(0xFFB85D3B),
      isDark: false,
    ),
    ShgadThemeOption(
      id: 'royal',
      nameAr: 'الأرجواني العصري',
      nameEn: 'Modern Royal',
      primary: Color(0xFF1E1B4B),
      accent: Color(0xFF6D28D9),
      isDark: false,
    ),
  ];

  static ThemeData forId(String themeId) {
    switch (themeId) {
      case 'dark':
        return dark();
      case 'emerald':
        return _buildLightPalette(
          appBarColor: const Color(0xFF0B3B2E),
          primaryColor: const Color(0xFFB4831D),
          scaffoldBg: const Color(0xFFF5F8F6),
          borderColor: const Color(0xFFD3E3DC),
        );
      case 'sand':
        return _buildLightPalette(
          appBarColor: const Color(0xFF3B2618),
          primaryColor: const Color(0xFFB85D3B),
          scaffoldBg: const Color(0xFFFAF6F0),
          borderColor: const Color(0xFFE7DACB),
        );
      case 'royal':
        return _buildLightPalette(
          appBarColor: const Color(0xFF1E1B4B),
          primaryColor: const Color(0xFF6D28D9),
          scaffoldBg: const Color(0xFFF6F5FC),
          borderColor: const Color(0xFFDDD6F3),
        );
      case 'petrol':
      default:
        return light();
    }
  }

  static ThemeData _buildLightPalette({
    required Color appBarColor,
    required Color primaryColor,
    required Color scaffoldBg,
    required Color borderColor,
  }) {
    final scheme = ColorScheme.fromSeed(
      seedColor: primaryColor,
      brightness: Brightness.light,
      primary: primaryColor,
      secondary: appBarColor,
      surface: Colors.white,
      error: BaqiColors.danger,
    );
    return ThemeData(
      useMaterial3: true,
      fontFamily: 'Tajawal',
      colorScheme: scheme,
      scaffoldBackgroundColor: scaffoldBg,
      appBarTheme: AppBarTheme(
        backgroundColor: appBarColor,
        foregroundColor: Colors.white,
        elevation: 0,
        centerTitle: false,
      ),
      cardTheme: CardThemeData(
        color: Colors.white,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: borderColor),
        ),
        margin: EdgeInsets.zero,
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          minimumSize: const Size(48, 48),
          backgroundColor: primaryColor,
          foregroundColor: Colors.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          textStyle: const TextStyle(fontFamily: 'Tajawal', fontWeight: FontWeight.w700, fontSize: 16),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(48, 48),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: borderColor),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      ),
    );
  }

  static ThemeData light() {
    return _buildLightPalette(
      appBarColor: BaqiColors.navy,
      primaryColor: BaqiColors.petrol,
      scaffoldBg: BaqiColors.backgroundLight,
      borderColor: BaqiColors.borderLight,
    );
  }

  static ThemeData dark() {
    final scheme = ColorScheme.fromSeed(
      seedColor: BaqiColors.petrolBright,
      brightness: Brightness.dark,
      primary: BaqiColors.petrolBright,
      secondary: BaqiColors.navy,
      surface: BaqiColors.surfaceDark,
      error: const Color(0xFFEF6B68),
    );
    return ThemeData(
      useMaterial3: true,
      fontFamily: 'Tajawal',
      colorScheme: scheme,
      scaffoldBackgroundColor: BaqiColors.backgroundDark,
      appBarTheme: const AppBarTheme(
        backgroundColor: BaqiColors.navy,
        foregroundColor: Colors.white,
        elevation: 0,
        centerTitle: false,
      ),
      cardTheme: CardThemeData(
        color: BaqiColors.surfaceDark,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: const BorderSide(color: BaqiColors.borderDark),
        ),
        margin: EdgeInsets.zero,
      ),
      elevatedButtonTheme: ElevatedButtonThemeData(
        style: ElevatedButton.styleFrom(
          minimumSize: const Size(48, 48),
          backgroundColor: BaqiColors.petrolBright,
          foregroundColor: BaqiColors.navy,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          textStyle: const TextStyle(fontFamily: 'Tajawal', fontWeight: FontWeight.w700, fontSize: 16),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(48, 48),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: BaqiColors.surfaceDark,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: const BorderSide(color: BaqiColors.borderDark),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      ),
    );
  }
}
