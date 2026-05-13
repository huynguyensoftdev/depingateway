import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../config.dart';
import '../models/device.dart';

class ApiService {
  static const String _baseUrlKey = 'api_base_url';
  static const String _tokenKey = 'auth_token';
  final FlutterSecureStorage _storage;
  String? _baseUrl;

  ApiService({FlutterSecureStorage? storage})
      : _storage = storage ?? const FlutterSecureStorage();

  Future<void> setBaseUrl(String url) async {
    _baseUrl = url;
    await _storage.write(key: _baseUrlKey, value: url);
  }

  Future<String> getBaseUrl() async {
    if (_baseUrl != null) return _baseUrl!;
    _baseUrl = await _storage.read(key: _baseUrlKey) ?? AppConfig.defaultApiUrlForPlatform;
    return _baseUrl!;
  }

  Future<void> setToken(String token) async {
    await _storage.write(key: _tokenKey, value: token);
  }

  Future<String?> getToken() async {
    return _storage.read(key: _tokenKey);
  }

  Future<Map<String, String>> _headers() async {
    final token = await getToken();
    return {
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
  }

  Future<Map<String, dynamic>> registerDevice({
    required String userId,
    required String deviceHash,
    required String platform,
    required int cpuCores,
    required double ramGB,
    required double storageGB,
    bool hasGPU = false,
    String? gpuModel,
    String networkType = 'wifi',
  }) async {
    final url = '${await getBaseUrl()}/api/devices/register';
    final response = await http.post(
      Uri.parse(url),
      headers: await _headers(),
      body: jsonEncode({
        'userId': userId,
        'deviceHash': deviceHash,
        'platform': platform,
        'cpuCores': cpuCores,
        'ramGB': ramGB,
        'storageGB': storageGB,
        'hasGPU': hasGPU,
        'gpuModel': gpuModel,
        'networkType': networkType,
      }),
    );
    if (response.statusCode != 201) {
      final err = jsonDecode(response.body);
      throw Exception((err as Map)['error'] ?? 'Register failed');
    }
    return jsonDecode(response.body) as Map<String, dynamic>;
  }

  Future<List<Device>> getUserDevices(String userId) async {
    final url = '${await getBaseUrl()}/api/devices/user/$userId';
    final response = await http.get(Uri.parse(url), headers: await _headers());
    if (response.statusCode != 200) {
      final err = jsonDecode(response.body);
      throw Exception((err as Map)['error'] ?? 'Failed to get devices');
    }
    final List data = jsonDecode(response.body) as List;
    return data.map((d) => Device.fromJson(d as Map<String, dynamic>)).toList();
  }

  Future<Map<String, dynamic>> getEarnings(String userId, {int days = 30}) async {
    final url = '${await getBaseUrl()}/api/earnings/user/$userId?days=$days';
    final response = await http.get(Uri.parse(url), headers: await _headers());
    if (response.statusCode != 200) {
      final err = jsonDecode(response.body);
      throw Exception((err as Map)['error'] ?? 'Failed to get earnings');
    }
    return jsonDecode(response.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> withdraw({
    required String userId,
    required double amount,
    required String toAddress,
  }) async {
    final url = '${await getBaseUrl()}/api/withdraw';
    final response = await http.post(
      Uri.parse(url),
      headers: await _headers(),
      body: jsonEncode({
        'userId': userId,
        'amount': amount,
        'toAddress': toAddress,
      }),
    );
    if (response.statusCode != 201) {
      final err = jsonDecode(response.body);
      throw Exception((err as Map)['error'] ?? 'Withdrawal failed');
    }
    return jsonDecode(response.body) as Map<String, dynamic>;
  }

  Future<Map<String, dynamic>> getStats() async {
    final url = '${await getBaseUrl()}/api/earnings/stats';
    final response = await http.get(Uri.parse(url), headers: await _headers());
    if (response.statusCode != 200) {
      final err = jsonDecode(response.body);
      throw Exception((err as Map)['error'] ?? 'Failed to get stats');
    }
    return jsonDecode(response.body) as Map<String, dynamic>;
  }

  Future<void> sendHeartbeat(String deviceId, {int? cpuCores, double? ramGB}) async {
    final url = '${await getBaseUrl()}/api/devices/$deviceId/heartbeat';
    final response = await http.post(
      Uri.parse(url),
      headers: await _headers(),
      body: jsonEncode({
        if (cpuCores != null) 'cpuCores': cpuCores,
        if (ramGB != null) 'ramGB': ramGB,
      }),
    );
    if (response.statusCode != 200) {
      final err = jsonDecode(response.body);
      throw Exception((err as Map)['error'] ?? 'Heartbeat failed');
    }
  }
}
