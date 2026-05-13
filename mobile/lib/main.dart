import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'services/api_service.dart';
import 'services/auth_service.dart';
import 'screens/welcome_screen.dart';
import 'screens/dashboard_screen.dart';
import 'screens/register_device_screen.dart';
import 'screens/withdraw_screen.dart';
import 'screens/settings_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setPreferredOrientations([
    DeviceOrientation.portraitUp,
  ]);

  final apiService = ApiService();

  runApp(
    MultiProvider(
      providers: [
        ChangeNotifierProvider(
          create: (_) => AuthService(apiService: apiService),
        ),
        Provider.value(value: apiService),
      ],
      child: const DePINGatewayApp(),
    ),
  );
}

class DePINGatewayApp extends StatelessWidget {
  const DePINGatewayApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'DePIN Gateway',
      debugShowCheckedModeBanner: false,
      theme: ThemeData.dark().copyWith(
        colorScheme: ColorScheme.dark(
          primary: const Color(0xFF00D4AA),
          secondary: const Color(0xFF7C3AED),
        ),
        scaffoldBackgroundColor: const Color(0xFF1A1A2E),
      ),
      home: const AuthGate(),
      routes: {
        '/welcome': (_) => const WelcomeScreen(),
        '/dashboard': (_) => const DashboardScreen(),
        '/register-device': (_) => const RegisterDeviceScreen(),
        '/withdraw': (_) => const WithdrawScreen(),
        '/settings': (_) => const SettingsScreen(),
      },
    );
  }
}

class AuthGate extends StatefulWidget {
  const AuthGate({super.key});

  @override
  State<AuthGate> createState() => _AuthGateState();
}

class _AuthGateState extends State<AuthGate> {
  @override
  void initState() {
    super.initState();
    _checkAuth();
  }

  Future<void> _checkAuth() async {
    final auth = context.read<AuthService>();
    await auth.init();
    if (mounted) {
      Navigator.pushReplacementNamed(
        context,
        auth.isLoggedIn ? '/dashboard' : '/welcome',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(
        child: CircularProgressIndicator(
          color: Color(0xFF00D4AA),
        ),
      ),
    );
  }
}
