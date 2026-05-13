import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';

class WithdrawScreen extends StatefulWidget {
  const WithdrawScreen({super.key});

  @override
  State<WithdrawScreen> createState() => _WithdrawScreenState();
}

class _WithdrawScreenState extends State<WithdrawScreen> {
  final _amountController = TextEditingController();
  bool _loading = false;
  bool _loadingBalance = true;
  double _balance = 0;
  double? _balanceError;

  String? _error;
  String? _success;

  @override
  void initState() {
    super.initState();
    _amountController.addListener(() => setState(() {}));
    _loadBalance();
  }

  @override
  void dispose() {
    _amountController.dispose();
    super.dispose();
  }

  Future<void> _loadBalance() async {
    try {
      final api = context.read<ApiService>();
      final auth = context.read<AuthService>();
      final data = await api.getEarnings(auth.userId!);
      final summary = data['summary'] as Map<String, dynamic>?;
      final totalUSD = (summary?['totalUSD'] as num?)?.toDouble() ?? 0;
      if (!mounted) return;
      setState(() {
        _balance = totalUSD;
        _loadingBalance = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loadingBalance = false);
    }
  }

  double? get _amount {
    final parsed = double.tryParse(_amountController.text);
    if (parsed == null || parsed <= 0) return null;
    return parsed;
  }

  String? _validate() {
    final amount = _amount;
    if (amount == null) return null;
    if (amount < 10) return 'Số tiền tối thiểu là \$10.00';
    if (amount > _balance) return 'Số dư không đủ (khả dụng: \$${_balance.toStringAsFixed(2)})';
    return null;
  }

  Future<void> _withdraw() async {
    final amount = _amount;
    if (amount == null) {
      setState(() => _error = 'Vui lòng nhập số tiền hợp lệ');
      return;
    }
    final validation = _validate();
    if (validation != null) {
      setState(() => _error = validation);
      return;
    }

    setState(() { _loading = true; _error = null; _success = null; });

    try {
      final api = context.read<ApiService>();
      final auth = context.read<AuthService>();
      await api.withdraw(
        userId: auth.userId!,
        amount: amount,
        toAddress: '',
      );
      setState(() {
        _success = 'Yêu cầu rút \$${amount.toStringAsFixed(2)} đã được ghi nhận!';
      });
      _loadBalance();
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final amount = _amount;
    final validation = _validate();

    return Scaffold(
      backgroundColor: const Color(0xFF1A1A2E),
      appBar: AppBar(
        backgroundColor: Colors.transparent,
        elevation: 0,
        title: const Text('Rút tiền', style: TextStyle(color: Colors.white)),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Balance card
            Container(
              width: double.infinity,
              padding: const EdgeInsets.all(20),
              decoration: BoxDecoration(
                gradient: const LinearGradient(
                  colors: [Color(0xFF16213E), Color(0xFF1A1A2E)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.circular(20),
                border: Border.all(color: const Color(0xFF00D4AA).withOpacity(0.3)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Số dư khả dụng', style: TextStyle(color: Colors.white54, fontSize: 14)),
                  const SizedBox(height: 8),
                  _loadingBalance
                      ? const SizedBox(
                          width: 20, height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Color(0xFF00D4AA)),
                        )
                      : Text(
                          '\$${_balance.toStringAsFixed(2)}',
                          style: const TextStyle(color: Colors.white, fontSize: 36, fontWeight: FontWeight.bold),
                        ),
                  const SizedBox(height: 4),
                  Text(
                    'Tối thiểu \$10.00 cho mỗi lần rút',
                    style: TextStyle(color: Colors.grey[500], fontSize: 12),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 24),

            const Text('Số tiền rút (USD)', style: TextStyle(color: Colors.white70, fontSize: 14)),
            const SizedBox(height: 8),
            TextField(
              controller: _amountController,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              style: const TextStyle(color: Colors.white, fontSize: 42, fontWeight: FontWeight.bold),
              decoration: InputDecoration(
                hintText: '0.00',
                hintStyle: TextStyle(color: Colors.grey[700], fontSize: 42),
                filled: true,
                fillColor: const Color(0xFF16213E),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(20),
                  borderSide: BorderSide.none,
                ),
                contentPadding: const EdgeInsets.symmetric(horizontal: 24, vertical: 24),
                prefixText: '\$ ',
                prefixStyle: const TextStyle(color: Colors.white, fontSize: 42, fontWeight: FontWeight.bold),
              ),
            ),

            // Live validation message
            if (amount != null && validation != null) ...[
              const SizedBox(height: 8),
              Row(
                children: [
                  Icon(Icons.warning_amber_rounded, color: Colors.orange[400], size: 16),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(validation, style: TextStyle(color: Colors.orange[400], fontSize: 12)),
                  ),
                ],
              ),
            ],

            const SizedBox(height: 12),
            Row(
              children: [
                if (_balance >= 10) ...[
                  _buildQuickAmount(10),
                  const SizedBox(width: 8),
                  _buildQuickAmount(25),
                  const SizedBox(width: 8),
                  _buildQuickAmount(50),
                  const SizedBox(width: 8),
                  _buildQuickAmount(100),
                ] else
                  Expanded(
                    child: Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.orange.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Text(
                        'Cần tối thiểu \$10 để rút',
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Colors.orange, fontSize: 13),
                      ),
                    ),
                  ),
              ],
            ),

            if (_error != null) ...[
              const SizedBox(height: 20),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.red.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.error_outline, color: Colors.red, size: 18),
                    const SizedBox(width: 8),
                    Expanded(child: Text(_error!, style: const TextStyle(color: Colors.red, fontSize: 13))),
                  ],
                ),
              ),
            ],

            if (_success != null) ...[
              const SizedBox(height: 20),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: const Color(0xFF00D4AA).withOpacity(0.1),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFF00D4AA).withOpacity(0.3)),
                ),
                child: Row(
                  children: [
                    const Icon(Icons.check_circle, color: Color(0xFF00D4AA)),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Text(_success!, style: const TextStyle(color: Colors.white70, fontSize: 14)),
                    ),
                  ],
                ),
              ),
            ],

            const SizedBox(height: 32),
            SizedBox(
              width: double.infinity,
              height: 56,
              child: ElevatedButton(
                onPressed: _loading || amount == null || validation != null ? null : _withdraw,
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFF00D4AA),
                  foregroundColor: Colors.white,
                  disabledBackgroundColor: const Color(0xFF00D4AA).withOpacity(0.3),
                  disabledForegroundColor: Colors.white38,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                ),
                child: _loading
                    ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Xác nhận rút tiền', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              ),
            ),

            const SizedBox(height: 16),
            Center(
              child: Text(
                'Thời gian xử lý: 1-3 ngày làm việc',
                style: TextStyle(color: Colors.grey[600], fontSize: 12),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildQuickAmount(double amount) {
    return Expanded(
      child: OutlinedButton(
        onPressed: () => _amountController.text = amount.toStringAsFixed(0),
        style: OutlinedButton.styleFrom(
          foregroundColor: Colors.white,
          side: const BorderSide(color: Colors.white12),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          padding: const EdgeInsets.symmetric(vertical: 12),
        ),
        child: Text('\$${amount.toInt()}', style: const TextStyle(fontWeight: FontWeight.w600)),
      ),
    );
  }
}
