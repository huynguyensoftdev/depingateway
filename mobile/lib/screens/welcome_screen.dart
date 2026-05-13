import 'dart:async';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:google_sign_in/google_sign_in.dart';
import '../services/api_service.dart';
import '../services/auth_service.dart';

class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({super.key});

  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen> {
  bool _loading = false;
  bool _googleReady = false;
  String? _loginError;

  @override
  void initState() {
    super.initState();
    _initGoogleSignIn();
  }

  Future<void> _initGoogleSignIn() async {
    try {
      await GoogleSignIn.instance.initialize(
        clientId: _googleClientId,
        serverClientId: _googleClientId,
      );
      if (mounted) setState(() { _googleReady = true; });
    } catch (e) {
      debugPrint('GoogleSignIn init error: $e');
      if (mounted) setState(() { _googleReady = true; });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Container(
        decoration: const BoxDecoration(
          gradient: LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color(0xFF1A1A2E), Color(0xFF16213E)],
          ),
        ),
        child: SafeArea(
          child: Stack(
            children: [
              Positioned(
                top: 8,
                right: 8,
                child: IconButton(
                  icon: const Icon(Icons.dns_outlined, color: Colors.white38, size: 20),
                  tooltip: 'Cấu hình server',
                  onPressed: () => _showServerConfig(context),
                ),
              ),
              Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 32),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Container(
                    width: 100,
                    height: 100,
                    decoration: BoxDecoration(
                      color: const Color(0xFF00D4AA).withOpacity(0.1),
                      borderRadius: BorderRadius.circular(24),
                    ),
                    child: const Icon(Icons.wallet_outlined, size: 56, color: Color(0xFF00D4AA)),
                  ),
                  const SizedBox(height: 32),
                  const Text(
                    'DePIN Gateway',
                    style: TextStyle(fontSize: 32, fontWeight: FontWeight.bold, color: Colors.white),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    'Kiếm tiền thụ động từ thiết bị cũ',
                    style: TextStyle(fontSize: 16, color: Colors.grey[400]),
                  ),
                  const SizedBox(height: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    decoration: BoxDecoration(
                      color: const Color(0xFF00D4AA).withOpacity(0.1),
                      borderRadius: BorderRadius.circular(20),
                    ),
                    child: const Text(
                      'Ước tính \$8–66/tháng',
                      style: TextStyle(fontSize: 14, color: Color(0xFF00D4AA), fontWeight: FontWeight.w600),
                    ),
                  ),
                  const SizedBox(height: 48),

                  if (_loginError != null)
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: Colors.red.withOpacity(0.1),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: Colors.red.withOpacity(0.3)),
                      ),
                      child: Row(
                        children: [
                          const Icon(Icons.error_outline, color: Colors.red, size: 20),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Text(_loginError!, style: const TextStyle(color: Colors.red, fontSize: 13)),
                          ),
                        ],
                      ),
                    ),
                  _buildGoogleButton(),
                  const SizedBox(height: 48),

                  _buildFeatureRow(Icons.phonelink, 'Tự động chạy nền, không ảnh hưởng'),
                  const SizedBox(height: 8),
                  _buildFeatureRow(Icons.trending_up, 'Xem thu nhập bằng USD, rút dễ dàng'),
                  const SizedBox(height: 8),
                  _buildFeatureRow(Icons.security, 'Ví được tạo tự động, an toàn'),
                ],
              ),
            ),
          ),
          ],
        ),
      ),
    ),
  );
  }

  Widget _buildGoogleButton() {
    return SizedBox(
      width: double.infinity,
      height: 56,
      child: OutlinedButton.icon(
        onPressed: _loading ? null : () => _loginWithGoogle(context),
        icon: _loading
            ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
            : Image.network(
          'https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg',
          height: 24,
          errorBuilder: (_, __, ___) => const Icon(Icons.g_mobiledata, color: Colors.white, size: 28),
        ),
        label: const Text('Đăng nhập bằng Google', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
        style: OutlinedButton.styleFrom(
          foregroundColor: Colors.white,
          side: const BorderSide(color: Colors.white24),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        ),
      ),
    );
  }

  Widget _buildFeatureRow(IconData icon, String text) {
    return Row(
      children: [
        Icon(icon, color: const Color(0xFF00D4AA), size: 18),
        const SizedBox(width: 10),
        Text(text, style: TextStyle(color: Colors.grey[400], fontSize: 14)),
      ],
    );
  }

  static const String _googleClientId =
      '634016315294-rt36f9k65tc7tjjbjlidpn0jtled5127.apps.googleusercontent.com';

  Future<void> _showServerConfig(BuildContext context) async {
    final api = context.read<ApiService>();
    final currentUrl = await api.getBaseUrl();
    final controller = TextEditingController(text: currentUrl);
    final newUrl = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: const Color(0xFF16213E),
        title: const Text('Cấu hình Server', style: TextStyle(color: Colors.white)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Nhập địa chỉ server backend:', style: TextStyle(color: Colors.white70, fontSize: 14)),
            const SizedBox(height: 12),
            TextField(
              controller: controller,
              style: const TextStyle(color: Colors.white),
              decoration: InputDecoration(
                hintText: 'http://10.0.2.2:3000',
                hintStyle: TextStyle(color: Colors.grey[600]),
                filled: true,
                fillColor: const Color(0xFF1A1A2E),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Hủy')),
          TextButton(
            onPressed: () => Navigator.pop(ctx, controller.text),
            child: const Text('Lưu', style: TextStyle(color: Color(0xFF00D4AA))),
          ),
        ],
      ),
    );
    if (newUrl != null && newUrl.isNotEmpty && newUrl != currentUrl) {
      await api.setBaseUrl(newUrl);
    }
  }

  Future<void> _loginWithGoogle(BuildContext context) async {
    if (_loading) return;
    setState(() { _loading = true; _loginError = null; });

    try {
      if (!_googleReady) {
        await Future.delayed(const Duration(milliseconds: 500));
        if (!_googleReady && mounted) {
          setState(() { _loginError = 'Đang khởi tạo Google Sign-In... Vui lòng thử lại.'; _loading = false; });
          return;
        }
      }
      final gAccount = await GoogleSignIn.instance.authenticate();

      if (gAccount == null) {
        if (mounted) setState(() { _loading = false; });
        return;
      }

      final auth = context.read<AuthService>();
      await auth.loginWithGoogle(gAccount.email, gAccount.id)
          .timeout(const Duration(seconds: 15));
      if (mounted) Navigator.pushReplacementNamed(context, '/dashboard');
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled) {
        debugPrint('Google sign-in canceled by user');
      } else if (mounted) {
        setState(() { _loginError = 'Google sign-in error: ${e.code}'; });
      }
    } on TimeoutException {
      if (mounted) setState(() { _loginError = 'Không thể kết nối server. Vui lòng kiểm tra lại.'; });
    } catch (e) {
      final msg = e.toString();
      if (mounted) {
        if (msg.contains('SocketException') || msg.contains('Connection refused')) {
          setState(() { _loginError = 'Không thể kết nối server.\nVui lòng kiểm tra server backend hoặc cấu hình server (icon ⚙ góc trên).'; });
        } else {
          setState(() { _loginError = msg.contains('token') || msg.contains('user') ? 'Lỗi xác thực. Vui lòng thử lại.' : 'Lỗi: $msg'; });
        }
      }
    } finally {
      if (mounted) setState(() { _loading = false; });
    }
  }
}
