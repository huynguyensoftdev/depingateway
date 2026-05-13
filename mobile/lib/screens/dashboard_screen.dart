import 'dart:async';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';
import '../models/device.dart';
import '../widgets/earning_card.dart';
import '../widgets/network_row.dart';
import '../widgets/status_indicator.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  bool _isRunning = true;
  bool _loading = true;
  double _weekEarnings = 0;
  double _monthEarnings = 0;
  double _totalEarned = 0;
  double _availableBalance = 0;
  int _deviceCount = 0;
  bool _hasDevices = false;
  Map<String, double> _networkEarnings = {};
  List<Device> _devices = [];
  Timer? _heartbeatTimer;

  @override
  void initState() {
    super.initState();
    _loadData();
  }

  @override
  void dispose() {
    _heartbeatTimer?.cancel();
    super.dispose();
  }

  void _startHeartbeat() {
    _heartbeatTimer?.cancel();
    _heartbeatTimer = Timer.periodic(const Duration(minutes: 3), (_) {
      _sendHeartbeats();
    });
    _sendHeartbeats();
  }

  Future<void> _sendHeartbeats() async {
    final api = context.read<ApiService>();
    for (final device in _devices) {
      try {
        await api.sendHeartbeat(
          device.id,
          cpuCores: Platform.numberOfProcessors,
          ramGB: device.ramGB,
        );
      } catch (_) {}
    }
  }

  String? _loadError;

  Future<void> _loadData() async {
    final auth = context.read<AuthService>();
    final api = context.read<ApiService>();
    if (auth.userId == null) return;

    _loadError = null;

    try {
      final earningsData = await api.getEarnings(auth.userId!);
      final summary = earningsData['summary'] as Map<String, dynamic>?;

      final totalUSD = (summary?['totalUSD'] as num?)?.toDouble() ?? 0;
      final totalTokens = (summary?['totalTokens'] as num?)?.toDouble() ?? 0;
      final byNetwork = summary?['byNetwork'] as Map<String, dynamic>? ?? {};

      setState(() {
        _monthEarnings = totalUSD;
        _availableBalance = totalUSD;
        _weekEarnings = totalTokens;
        _networkEarnings = byNetwork.map((k, v) => MapEntry(k, (v as num).toDouble()));
      });
    } catch (e) {
      _loadError = 'Không thể tải thu nhập: $e';
    }

    try {
      final stats = await api.getStats();
      final totalStatEarnings = (stats['totalEarningsUSD'] as num?)?.toDouble() ?? 0;
      setState(() => _totalEarned = totalStatEarnings);
    } catch (e) {
      _loadError = (_loadError ?? '') + '\nKhông thể tải thống kê: $e';
    }

    try {
      final devices = await api.getUserDevices(auth.userId!);
      setState(() {
        _devices = devices;
        _deviceCount = devices.length;
        _hasDevices = devices.isNotEmpty;
      });
      if (devices.isNotEmpty) _startHeartbeat();
    } catch (e) {
      _loadError = (_loadError ?? '') + '\nKhông thể tải thiết bị: $e';
    }

    setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthService>();

    return Scaffold(
      backgroundColor: const Color(0xFF1A1A2E),
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'DePIN Gateway',
              style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold),
            ),
            Text(
              auth.displayName ?? '',
              style: TextStyle(color: Colors.grey[500], fontSize: 12),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(Icons.settings, color: Colors.white70),
            onPressed: () => Navigator.pushNamed(context, '/settings'),
          ),
          IconButton(
            icon: const Icon(Icons.logout, color: Colors.white70),
            onPressed: () => _logout(context, auth),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _loadData,
        color: const Color(0xFF00D4AA),
        child: SingleChildScrollView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(20),
          child: _loading
              ? const Center(
                  child: Padding(
                    padding: EdgeInsets.only(top: 80),
                    child: CircularProgressIndicator(color: Color(0xFF00D4AA)),
                  ),
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (_loadError != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 16),
                        child: Container(
                          width: double.infinity,
                          padding: const EdgeInsets.all(12),
                          decoration: BoxDecoration(
                            color: Colors.orange.withOpacity(0.1),
                            borderRadius: BorderRadius.circular(12),
                            border: Border.all(color: Colors.orange.withOpacity(0.3)),
                          ),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Icon(Icons.warning_amber_rounded, color: Colors.orange, size: 18),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  _loadError!,
                                  style: const TextStyle(color: Colors.orange, fontSize: 12),
                                ),
                              ),
                              GestureDetector(
                                onTap: () => setState(() => _loadError = null),
                                child: const Icon(Icons.close, color: Colors.orange, size: 16),
                              ),
                            ],
                          ),
                        ),
                      ),
                    _buildBalanceCard(),
                    const SizedBox(height: 20),
                    _buildStatusCard(),
                    const SizedBox(height: 20),
                    if (!_hasDevices) _buildRegisterPrompt(),
                    if (!_hasDevices) const SizedBox(height: 20),
                    _buildEarningsSection(),
                    const SizedBox(height: 20),
                    _buildNetworkBreakdown(),
                    const SizedBox(height: 20),
                    _buildWithdrawButton(),
                  ],
                ),
        ),
      ),
    );
  }

  Widget _buildRegisterPrompt() {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: const Color(0xFF7C3AED).withOpacity(0.15),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: const Color(0xFF7C3AED).withOpacity(0.3)),
      ),
      child: Column(
        children: [
          const Icon(Icons.phone_android, color: Color(0xFF7C3AED), size: 40),
          const SizedBox(height: 12),
          const Text(
            'Chưa có thiết bị nào được đăng ký',
            style: TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 4),
          Text(
            'Đăng ký thiết bị để bắt đầu kiếm tiền',
            style: TextStyle(color: Colors.grey[400], fontSize: 14),
          ),
          const SizedBox(height: 16),
          ElevatedButton.icon(
            onPressed: () => Navigator.pushNamed(context, '/register-device'),
            icon: const Icon(Icons.add_circle_outline, size: 18),
            label: const Text('Đăng ký ngay'),
            style: ElevatedButton.styleFrom(
              backgroundColor: const Color(0xFF7C3AED),
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildBalanceCard() {
    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [Color(0xFF00D4AA), Color(0xFF00A878)],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF00D4AA).withOpacity(0.3),
            blurRadius: 20,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Số dư khả dụng', style: TextStyle(color: Colors.white70, fontSize: 14)),
          const SizedBox(height: 8),
          Text(
            '\$${_availableBalance.toStringAsFixed(2)}',
            style: const TextStyle(color: Colors.white, fontSize: 42, fontWeight: FontWeight.bold),
          ),
          const SizedBox(height: 4),
          Text(
            '≈ ${(_availableBalance * 25500).toStringAsFixed(0)} VND',
            style: const TextStyle(color: Colors.white60, fontSize: 14),
          ),
          const SizedBox(height: 16),
          Wrap(
            spacing: 12,
            runSpacing: 8,
            children: [
              _buildBalanceBadge('Đã kiếm', '\$${_totalEarned.toStringAsFixed(2)}'),
              _buildBalanceBadge('Thiết bị', '$_deviceCount'),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildBalanceBadge(String label, String value) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
      decoration: BoxDecoration(
        color: Colors.white.withOpacity(0.15),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(label, style: const TextStyle(color: Colors.white70, fontSize: 12)),
          const SizedBox(width: 6),
          Text(value, style: const TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.bold)),
        ],
      ),
    );
  }

  Widget _buildStatusCard() {
    final hourlyRate = _monthEarnings > 0 ? _monthEarnings / (30 * 24) : 0;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(color: const Color(0xFF16213E), borderRadius: BorderRadius.circular(16)),
      child: Row(
        children: [
          StatusIndicator(
            isActive: _hasDevices,
            activeText: _hasDevices ? 'Đang kiếm tiền' : 'Chưa có thiết bị',
            subtitle: _hasDevices ? '${hourlyRate.toStringAsFixed(4)} USD/giờ' : null,
          ),
          const Spacer(),
          if (_hasDevices)
            Switch(
              value: _isRunning,
              onChanged: (v) {
                setState(() => _isRunning = v);
                if (v) { _startHeartbeat(); }
                else { _heartbeatTimer?.cancel(); }
              },
              activeColor: const Color(0xFF00D4AA),
            ),
        ],
      ),
    );
  }

  Widget _buildEarningsSection() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('Thu nhập', style: TextStyle(color: Colors.white70, fontSize: 14, fontWeight: FontWeight.w600)),
        const SizedBox(height: 12),
          Row(
            children: [
              EarningCard(label: 'Tuần này', amount: _monthEarnings / 4, color: const Color(0xFF7C3AED)),
              const SizedBox(width: 12),
              EarningCard(label: 'Tháng này', amount: _monthEarnings, color: const Color(0xFF00D4AA)),
            ],
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              EarningCard(label: 'Tổng cộng', amount: _totalEarned, color: Colors.orange),
              const SizedBox(width: 12),
              EarningCard(label: 'Hôm nay', amount: _monthEarnings / 30, color: Colors.amber),
            ],
          ),
      ],
    );
  }

  static const _networkInfo = {
    'ACURAST': {'name': 'Acurast', 'symbol': 'ACU', 'color': Color(0xFF00D4AA)},
    'GRASS': {'name': 'Grass', 'symbol': 'GRASS', 'color': Color(0xFF7C3AED)},
    'NODEPAY': {'name': 'Nodepay', 'symbol': 'NPAY', 'color': Color(0xFFF59E0B)},
    'FILECOIN': {'name': 'Filecoin', 'symbol': 'FIL', 'color': Color(0xFF0090FF)},
    'GAIA': {'name': 'GaiaNet', 'symbol': 'GAIA', 'color': Color(0xFF10B981)},
    'RENDER': {'name': 'Render', 'symbol': 'RNDR', 'color': Color(0xFFFF4500)},
  };

  Widget _buildNetworkBreakdown() {
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(color: const Color(0xFF16213E), borderRadius: BorderRadius.circular(16)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text('Mạng đang hoạt động', style: TextStyle(color: Colors.white70, fontSize: 14, fontWeight: FontWeight.w600)),
          const SizedBox(height: 16),
          if (_networkEarnings.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 20),
              child: Center(
                child: Text('Chưa có dữ liệu', style: TextStyle(color: Colors.grey[600], fontSize: 14)),
              ),
            )
          else
            ..._networkEarnings.entries.map((entry) {
              final info = _networkInfo[entry.key] ?? {'name': entry.key, 'symbol': entry.key.substring(0, 3), 'color': const Color(0xFF6366F1)};
              final total = _networkEarnings.values.fold(0.0, (a, b) => a + b);
              return Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: NetworkRow(
                  name: info['name'] as String,
                  symbol: info['symbol'] as String,
                  amount: '\$${entry.value.toStringAsFixed(2)}',
                  color: info['color'] as Color,
                  percent: entry.value,
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildWithdrawButton() {
    return SizedBox(
      width: double.infinity,
      height: 56,
      child: ElevatedButton.icon(
        onPressed: () => Navigator.pushNamed(context, '/withdraw'),
        icon: const Icon(Icons.account_balance_wallet),
        label: const Text('Rút tiền về ví', style: TextStyle(fontSize: 16)),
        style: ElevatedButton.styleFrom(
          backgroundColor: const Color(0xFF00D4AA),
          foregroundColor: Colors.white,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
          elevation: 0,
        ),
      ),
    );
  }

  Future<void> _logout(BuildContext context, AuthService auth) async {
    await auth.logout();
    if (context.mounted) {
      Navigator.pushReplacementNamed(context, '/welcome');
    }
  }
}
