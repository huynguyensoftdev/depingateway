import 'package:flutter/foundation.dart' show defaultTargetPlatform, TargetPlatform;

class AppConfig {
  static const String defaultApiUrl = 'http://localhost:3000';

  static String get defaultApiUrlForPlatform {
    if (defaultTargetPlatform == TargetPlatform.android) {
      return 'http://192.168.1.14:3000';
    }
    return defaultApiUrl;
  }
}
