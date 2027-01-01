import 'dart:convert';
import 'package:http/http.dart' as http;
import '../core/config/app_config.dart';

class SyncEntitlementState {
  final String tier; // 'free' | 'plus'
  final String source;
  final DateTime? expiresAt;
  final DateTime? offlineValidUntil;
  final String? signature;

  const SyncEntitlementState({
    this.tier = 'free',
    this.source = 'default_free',
    this.expiresAt,
    this.offlineValidUntil,
    this.signature,
  });

  /// Effective tier honoring the 72-hour offline cache cap & expiry date.
  bool get isPlusActiveOffline {
    if (tier != 'plus') return false;
    final now = DateTime.now().toUtc();
    if (expiresAt != null && now.isAfter(expiresAt!)) return false;
    if (offlineValidUntil != null && now.isAfter(offlineValidUntil!)) return false;
    return true;
  }

  Map<String, dynamic> toJson() => {
        'tier': tier,
        'source': source,
        'expiresAt': expiresAt?.toIso8601String(),
        'offlineValidUntil': offlineValidUntil?.toIso8601String(),
        'signature': signature,
      };

  static SyncEntitlementState fromJson(Map<String, dynamic> json) {
    return SyncEntitlementState(
      tier: json['tier'] as String? ?? 'free',
      source: json['source'] as String? ?? 'default_free',
      expiresAt: json['expiresAt'] != null ? DateTime.tryParse(json['expiresAt'] as String) : null,
      offlineValidUntil: json['offlineValidUntil'] != null
          ? DateTime.tryParse(json['offlineValidUntil'] as String)
          : null,
      signature: json['signature'] as String?,
    );
  }
}

class SyncApiClient {
  String baseUrl;
  String? accessToken;

  SyncApiClient({String? baseUrl, this.accessToken})
      : baseUrl = baseUrl ?? AppConfig.defaultApiBaseUrl;

  Map<String, String> _headers() => {
        'Content-Type': 'application/json',
        'X-Baqi-Channel': AppConfig.channel,
        if (accessToken != null) 'Authorization': 'Bearer $accessToken',
      };

  Future<Map<String, dynamic>> login(String email, String password) async {
    final res = await http
        .post(
          Uri.parse('$baseUrl/api/v1/auth/login'),
          headers: _headers(),
          body: jsonEncode({
            'email': email,
            'password': password,
            'deviceName': 'Android Phone',
            'channel': AppConfig.channel,
          }),
        )
        .timeout(const Duration(seconds: 12));
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw Exception(body['message'] ?? body['error'] ?? 'Login failed');
    }
    return body;
  }

  Future<Map<String, dynamic>> register(String email, String password, String fullName) async {
    final res = await http
        .post(
          Uri.parse('$baseUrl/api/v1/auth/register'),
          headers: _headers(),
          body: jsonEncode({
            'email': email,
            'password': password,
            'fullName': fullName,
            'deviceName': 'Android Phone',
            'channel': AppConfig.channel,
          }),
        )
        .timeout(const Duration(seconds: 12));
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw Exception(body['message'] ?? body['error'] ?? 'Register failed');
    }
    return body;
  }

  Future<Map<String, dynamic>> fetchSyncStatus() async {
    final res = await http
        .get(Uri.parse('$baseUrl/api/v1/sync/status'), headers: _headers())
        .timeout(const Duration(seconds: 12));
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw Exception(body['message'] ?? body['error'] ?? 'Status failed');
    }
    return body;
  }

  Future<Map<String, dynamic>> pushSnapshot(Map<String, dynamic> payload) async {
    final res = await http
        .post(
          Uri.parse('$baseUrl/api/v1/sync/push'),
          headers: _headers(),
          body: jsonEncode(payload),
        )
        .timeout(const Duration(seconds: 15));
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw Exception(body['message'] ?? body['error'] ?? 'Sync push failed');
    }
    return body;
  }

  Future<Map<String, dynamic>> requestDeletion(String email, String reason) async {
    final res = await http
        .post(
          Uri.parse('$baseUrl/api/v1/auth/deletion-request'),
          headers: _headers(),
          body: jsonEncode({
            'email': email,
            'reason': reason,
            'requestedVia': 'mobile_app',
            'retentionAcknowledged': true,
          }),
        )
        .timeout(const Duration(seconds: 12));
    final body = jsonDecode(res.body) as Map<String, dynamic>;
    if (res.statusCode >= 400) {
      throw Exception(body['message'] ?? body['error'] ?? 'Deletion request failed');
    }
    return body;
  }
}
