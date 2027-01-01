/// Centralized brand and channel configuration for Baqi.
/// Name ("باقي") and package ID are provisional and configurable here before public release.
class AppConfig {
  static const String appNameAr = String.fromEnvironment('BAQI_NAME_AR', defaultValue: 'شكد');
  static const String appTaglineAr = String.fromEnvironment('BAQI_TAGLINE_AR', defaultValue: 'مصاريفي وميزانيتي');
  static const String appNameEn = String.fromEnvironment('BAQI_NAME_EN', defaultValue: 'Shgad');
  static const String appTaglineEn = String.fromEnvironment('BAQI_TAGLINE_EN', defaultValue: 'My Expenses & Budget');

  /// Channel separation:
  /// - `play_consumption` (DEFAULT): Free + login + externally purchased Plus entitlement.
  ///   Strictly NO in-app purchase buttons, NO external payment links, NO promo codes, NO upgrade CTAs.
  /// - `play_billing`: Optional scaffolded Google Play Billing channel (disabled by default).
  static const String channel = String.fromEnvironment(
    'BAQI_CHANNEL',
    defaultValue: 'play_consumption',
  );

  static const bool demoOfflineDefault = bool.fromEnvironment(
    'BAQI_DEMO_OFFLINE',
    defaultValue: true,
  );

  static const String defaultApiBaseUrl = String.fromEnvironment(
    'BAQI_API_URL',
    defaultValue: 'http://10.0.2.2:4000',
  );

  static const String supportEmail = 'support@shgad.app';
  static const String defaultTimezone = 'Asia/Baghdad';
  static const String appVersion = '1.0.0+1';

  static bool get isPlayConsumptionOnly => channel == 'play_consumption';
  static bool get isPlayBillingChannel => channel == 'play_billing';
}
