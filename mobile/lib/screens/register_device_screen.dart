import 'dart:io';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:device_info_plus/device_info_plus.dart';
import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';

class RegisterDeviceScreen extends StatefulWidget {
  const RegisterDeviceScreen({super.key});

  @override
  State<RegisterDeviceScreen> createState() => _RegisterDeviceScreenState();
}

class _RegisterDeviceScreenState extends State<RegisterDeviceScreen> {
  bool _loading = false;
  String? _deviceId;
  String? _error;
  Map<String, dynamic>? _result;
  Map<String, dynamic> _deviceInfo = {};

  @override
  void initState() {
    super.initState();
    _loadDeviceInfo();
  }

  Future<void> _loadDeviceInfo() async {
    final info = await _getDeviceInfo();
    if (mounted) setState(() => _deviceInfo = info);
  }

  Future<void> _register() async {
    setState(() { _loading = true; _error = null; });

    try {
      final api = context.read<ApiService>();
      final auth = context.read<AuthService>();

      final info = await _getDeviceInfo();
      final result = await api.registerDevice(
        userId: auth.userId!,
        deviceHash: info['hash'],
        platform: info['platform'],
        cpuCores: info['cpuCores'],
        ramGB: info['ramGB'],
        storageGB: info['storageGB'],
        hasGPU: info['hasGPU'],
        gpuModel: info['gpuModel'],
        networkType: info['networkType'],
      );

      setState(() {
        _result = result;
        _deviceId = result['deviceId'] as String?;
      });
    } catch (e) {
      setState(() => _error = e.toString());
    } finally {
      setState(() => _loading = false);
    }
  }

  Future<Map<String, dynamic>> _getDeviceInfo() async {
    final deviceInfoPlugin = DeviceInfoPlugin();
    final storage = const FlutterSecureStorage();
    final connectivity = Connectivity();
    String _platform = 'web';
    int cpuCores = Platform.numberOfProcessors;
    int totalRamGB = 4;
    int totalStorageGB = 64;
    bool hasGPU = true;
    String gpuModel = '';
    String networkType = 'wifi';

    // Platform detection
    if (Platform.isAndroid) {
      _platform = 'android';
      final android = await deviceInfoPlugin.androidInfo;
      final manu = (android.manufacturer ?? '').toLowerCase();
      final modelStr = (android.model ?? '').toLowerCase();

      // RAM estimation based on brand/model
      if (android.isLowRamDevice) {
        totalRamGB = 2;
      } else if (modelStr.contains('ultra') || modelStr.contains('pro') || modelStr.contains('max') || modelStr.contains('plus')) {
        totalRamGB = 8;
      } else if (manu.contains('samsung') || manu.contains('xiaomi') || manu.contains('oneplus')) {
        totalRamGB = 6;
      } else if (manu.contains('google')) {
        totalRamGB = 8;
      } else {
        totalRamGB = 4;
      }

      // GPU detection via hardware/board
      final board = (android.board ?? '').toLowerCase();
      final hardware = (android.hardware ?? '').toLowerCase();
      hasGPU = !(board.contains('sdm425') || board.contains('msm8917') || hardware.contains('mt6739'));
      gpuModel = hardware.isNotEmpty ? hardware : board;

      // Storage estimation from model name
      const knownStorage = <String, int>{
        '256': 256, '128': 128, '64': 64, '512': 512,
        '1tb': 1024, '2tb': 2048,
      };
      totalStorageGB = 128;
      for (final e in knownStorage.entries) {
        if (modelStr.contains(e.key)) { totalStorageGB = e.value; break; }
      }
    } else if (Platform.isIOS) {
      _platform = 'ios';
      final ios = await deviceInfoPlugin.iosInfo;
      final modelStr = (ios.modelName ?? ios.model ?? '').toLowerCase();
      hasGPU = true;
      gpuModel = 'apple_${ios.utsname.machine ?? 'gpu'}';

      if (modelStr.contains('pro') || modelStr.contains('max') || modelStr.contains('ultra')) {
        totalRamGB = 8;
      } else if (modelStr.contains('iphone') || modelStr.contains('ipad')) {
        final ver = int.tryParse(modelStr.replaceAll(RegExp(r'[^0-9]'), ''));
        totalRamGB = (ver != null && ver >= 13) ? 6 : 4;
      } else {
        totalRamGB = 4;
      }

      if (modelStr.contains('256') || modelStr.contains('512') || modelStr.contains('1tb')) {
        totalStorageGB = 256;
      }
    }

    // Network type
    final conn = await connectivity.checkConnectivity();
    if (conn.contains(ConnectivityResult.wifi)) {
      networkType = 'wifi';
    } else if (conn.contains(ConnectivityResult.mobile)) {
      networkType = '5g';
    } else if (conn.contains(ConnectivityResult.ethernet)) {
      networkType = 'wifi';
    }

    // Stable device hash
    String deviceHash = await storage.read(key: 'device_hash') ?? '';
    if (deviceHash.isEmpty) {
      final uuid = await _getDeviceId(deviceInfoPlugin);
      deviceHash = 'depin-${uuid}-${DateTime.now().millisecondsSinceEpoch}';
      await storage.write(key: 'device_hash', value: deviceHash);
    }

    return {
      'hash': deviceHash,
      'platform': _platform,
      'cpuCores': cpuCores,
      'ramGB': totalRamGB.toDouble(),
      'storageGB': totalStorageGB.toDouble(),
      'hasGPU': hasGPU,
      'gpuModel': gpuModel,
      'networkType': networkType,
    };
  }

  Future<String> _getDeviceId(DeviceInfoPlugin plugin) async {
    try {
      if (Platform.isAndroid) {
        final android = await plugin.androidInfo;
        return '${android.manufacturer}-${android.model}-${android.device}-${android.fingerprint}';
      } else if (Platform.isIOS) {
        final ios = await plugin.iosInfo;
        return ios.identifierForVendor ?? ios.utsname.machine ?? 'ios-unknown';
      }
    } catch (_) {}
    return '${DateTime.now().millisecondsSinceEpoch}';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: const Color(0xFF1A1A2E),
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: const Text('Đăng ký thiết bị', style: TextStyle(color: Colors.white)),
      ),
      body: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Bắt đầu kiếm tiền',
              style: TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            Text(
              'Đăng ký thiết bị này để bắt đầu đóng góp tài nguyên và nhận thưởng.',
              style: TextStyle(color: Colors.grey[400], fontSize: 14),
            ),
            const SizedBox(height: 32),
            _buildInfoRow(Icons.phone_android, 'Thiết bị', '${_deviceInfo['platform'] == 'android' ? "Android" : "iOS"}'),
            const SizedBox(height: 12),
            _buildInfoRow(Icons.memory, 'CPU', '${_deviceInfo['cpuCores'] ?? '?'} nhân'),
            const SizedBox(height: 12),
            _buildInfoRow(Icons.storage, 'RAM', '${_deviceInfo['ramGB'] ?? '?'} GB'),
            const SizedBox(height: 12),
            _buildInfoRow(Icons.wifi, 'Mạng', '${_deviceInfo['networkType'] ?? '?'}'),
            const SizedBox(height: 12),
            _buildInfoRow(Icons.sd_storage, 'Bộ nhớ', '${_deviceInfo['storageGB'] ?? '?'} GB'),
            const SizedBox(height: 12),
            _buildInfoRow(Icons.videogame_asset, 'GPU', _deviceInfo['hasGPU'] == true ? 'Có' : 'Không'),
            const SizedBox(height: 32),

            if (_error != null)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                margin: const EdgeInsets.only(bottom: 16),
                decoration: BoxDecoration(
                  color: Colors.red.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(_error!, style: const TextStyle(color: Colors.red, fontSize: 13)),
              ),

            if (_result != null) _buildResultCard(),

            if (_deviceId == null)
              SizedBox(
                width: double.infinity,
                height: 56,
                child: ElevatedButton.icon(
                  onPressed: _loading ? null : _register,
                  icon: _loading
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : const Icon(Icons.add_circle_outline),
                  label: Text(_loading ? 'Đang đăng ký...' : 'Đăng ký thiết bị này'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFF00D4AA),
                    foregroundColor: Colors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildInfoRow(IconData icon, String label, String value) {
    return Row(
      children: [
        Icon(icon, color: const Color(0xFF00D4AA), size: 20),
        const SizedBox(width: 12),
        Text(label, style: TextStyle(color: Colors.grey[400], fontSize: 14)),
        const Spacer(),
        Text(value, style: const TextStyle(color: Colors.white, fontSize: 14)),
      ],
    );
  }

  Widget _buildResultCard() {
    final networks = (_result!['assignedNetworks'] as List?)?.join(', ') ?? '';
    final estimated = _result!['estimatedEarnings'] as Map<String, dynamic>?;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: const Color(0xFF00D4AA).withOpacity(0.1),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF00D4AA).withOpacity(0.3)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.check_circle, color: Color(0xFF00D4AA), size: 20),
              SizedBox(width: 8),
              Text('Đăng ký thành công!', style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
            ],
          ),
          const SizedBox(height: 16),
          Text('Mạng đã gán: $networks', style: const TextStyle(color: Colors.white70, fontSize: 14)),
          if (estimated != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                'Thu nhập ước tính: \$${(estimated['totalMonthly'] as num?)?.toStringAsFixed(2) ?? '0'}/tháng',
                style: const TextStyle(color: Color(0xFF00D4AA), fontSize: 16, fontWeight: FontWeight.bold),
              ),
            ),
          const SizedBox(height: 16),
          SizedBox(
            width: double.infinity,
            child: ElevatedButton(
              onPressed: () => Navigator.pushReplacementNamed(context, '/dashboard'),
              style: ElevatedButton.styleFrom(
                backgroundColor: const Color(0xFF00D4AA),
                foregroundColor: Colors.white,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              ),
              child: const Text('Đi đến Dashboard'),
            ),
          ),
        ],
      ),
    );
  }
}
