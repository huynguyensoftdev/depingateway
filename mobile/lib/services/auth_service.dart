import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'api_service.dart';

class AuthService extends ChangeNotifier {
  final FlutterSecureStorage _storage;
  final ApiService _api;

  bool _isLoggedIn = false;
  String? _userId;
  String? _walletAddress;
  String? _token;

  AuthService({
    required ApiService apiService,
    FlutterSecureStorage? storage,
  })  : _api = apiService,
        _storage = storage ?? const FlutterSecureStorage();

  bool get isLoggedIn => _isLoggedIn;
  String? get userId => _userId;
  String? get walletAddress => _walletAddress;
  String? get displayName {
    if (_walletAddress != null && _walletAddress!.length >= 42) {
      return '${_walletAddress!.substring(0, 6)}...${_walletAddress!.substring(38)}';
    }
    return _walletAddress;
  }

  Future<void> init() async {
    final userId = await _storage.read(key: 'user_id');
    final wallet = await _storage.read(key: 'wallet_address');
    final token = await _storage.read(key: 'auth_token');
    if (userId != null && wallet != null && token != null) {
      _userId = userId;
      _walletAddress = wallet;
      _token = token;
      _isLoggedIn = true;
      await _api.setToken(token);
      notifyListeners();
    }
  }

  Future<String> requestNonce(String walletAddress) async {
    final baseUrl = await _api.getBaseUrl();
    final uri = Uri.parse('$baseUrl/api/auth/nonce/$walletAddress');
    final response = await http.get(uri);
    if (response.statusCode != 200) {
      throw Exception('Failed to get nonce: ${response.body}');
    }
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    return data['message'] as String;
  }

  Future<Map<String, dynamic>> loginWithWallet({
    required String walletAddress,
    required String signature,
  }) async {
    final baseUrl = await _api.getBaseUrl();
    final uri = Uri.parse('$baseUrl/api/auth/verify');
    final response = await http.post(
      uri,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'wallet': walletAddress,
        'signature': signature,
      }),
    );
    if (response.statusCode != 200) {
      final msg = jsonDecode(response.body)['error'] ?? 'Unknown error';
      throw Exception(msg);
    }
    return jsonDecode(response.body) as Map<String, dynamic>;
  }

  Future<void> completeLogin(Map<String, dynamic> data) async {
    _userId = data['user']['id'] as String;
    _walletAddress = data['user']['walletAddress'] as String;
    _token = data['token'] as String;

    await _storage.write(key: 'user_id', value: _userId);
    await _storage.write(key: 'wallet_address', value: _walletAddress);
    await _storage.write(key: 'auth_token', value: _token);
    await _api.setToken(_token!);

    _isLoggedIn = true;
    notifyListeners();
  }

  Future<void> loginWithEmail(String email) async {
    final baseUrl = await _api.getBaseUrl();
    final uri = Uri.parse('$baseUrl/api/auth/email');
    final response = await http.post(
      uri,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'email': email}),
    );
    if (response.statusCode != 200) {
      throw Exception('Login failed: ${response.body}');
    }
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    await completeLogin(data);
  }

  Future<void> loginWithGoogle(String email, String googleId) async {
    final baseUrl = await _api.getBaseUrl();
    final uri = Uri.parse('$baseUrl/api/auth/google');
    final response = await http.post(
      uri,
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'email': email, 'googleId': googleId}),
    );
    if (response.statusCode != 200) {
      throw Exception('Google login failed');
    }
    final data = jsonDecode(response.body) as Map<String, dynamic>;
    await completeLogin(data);
  }

  Future<void> logout() async {
    await _storage.deleteAll();
    _isLoggedIn = false;
    _userId = null;
    _walletAddress = null;
    _token = null;
    notifyListeners();
  }
}
