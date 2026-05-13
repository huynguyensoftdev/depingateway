class Earning {
  final String id;
  final String deviceId;
  final String network;
  final String tokenSymbol;
  final double tokenAmount;
  final double usdcAmount;
  final double userShare;
  final double platformShare;
  final DateTime period;
  final String status;

  Earning({
    required this.id,
    required this.deviceId,
    required this.network,
    required this.tokenSymbol,
    required this.tokenAmount,
    required this.usdcAmount,
    required this.userShare,
    required this.platformShare,
    required this.period,
    required this.status,
  });

  factory Earning.fromJson(Map<String, dynamic> json) {
    return Earning(
      id: json['id'] ?? '',
      deviceId: json['deviceId'] ?? '',
      network: json['network'] ?? '',
      tokenSymbol: json['tokenSymbol'] ?? '',
      tokenAmount: (json['tokenAmount'] ?? 0).toDouble(),
      usdcAmount: (json['usdcAmount'] ?? 0).toDouble(),
      userShare: (json['userShare'] ?? 0).toDouble(),
      platformShare: (json['platformShare'] ?? 0).toDouble(),
      period: json['period'] != null
          ? DateTime.parse(json['period'])
          : DateTime.now(),
      status: json['status'] ?? 'PENDING',
    );
  }
}

class EarningSummary {
  final double totalUSD;
  final Map<String, double> byNetwork;
  final DateTime from;
  final DateTime to;

  EarningSummary({
    required this.totalUSD,
    required this.byNetwork,
    required this.from,
    required this.to,
  });

  factory EarningSummary.fromJson(Map<String, dynamic> json) {
    final raw = json['byNetwork'] as Map<String, dynamic>? ?? {};
    return EarningSummary(
      totalUSD: (json['totalUSD'] ?? 0).toDouble(),
      byNetwork: raw.map((k, v) => MapEntry(k, (v as num).toDouble())),
      from: json['from'] != null ? DateTime.parse(json['from']) : DateTime.now(),
      to: json['to'] != null ? DateTime.parse(json['to']) : DateTime.now(),
    );
  }
}
