import '../core/config/app_config.dart';

/// Optional Google Play Billing channel adapter (DISABLED BY DEFAULT).
/// Only active when compiled with `--dart-define=BAQI_CHANNEL=play_billing` AND
/// server `ENABLE_PLAY_BILLING=true` after owner verifies an eligible merchant account.
/// In the default `play_consumption` build, every method returns disabled immediately.
class PlayBillingAdapter {
  static bool get isCompiledAndEnabled => AppConfig.isPlayBillingChannel;

  static const Map<String, String> lifecycleStateMapping = {
    'PURCHASED': 'active',
    'PENDING': 'pending_no_grant', // Never grant entitlement for PENDING purchases!
    'GRACE_PERIOD': 'grace',
    'ON_HOLD': 'on_hold',
    'CANCELED': 'canceled_until_expiry',
    'EXPIRED': 'expired',
    'REVOKED': 'revoked',
  };

  Future<Map<String, dynamic>> queryStoreOffers() async {
    if (!isCompiledAndEnabled) {
      return {
        'enabled': false,
        'reason': 'Built in play_consumption mode; Play Billing is disabled.',
      };
    }
    // Prices and eligible offers come strictly from Google Play BillingClient queryProductDetails
    // mapped to server plan_product_id / base_plan_id / offer_id.
    return {
      'enabled': true,
      'products': const [],
      'note': 'Configure Play Console merchant account and product IDs before enabling.',
    };
  }
}
