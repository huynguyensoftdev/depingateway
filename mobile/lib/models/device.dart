class Device {
  final String id;
  final String userId;
  final String? deviceName;
  final String platform;
  final int cpuCores;
  final double ramGB;
  final double storageGB;
  final String status;
  final double uptimeScore;
  final DateTime? lastHeartbeat;
  final List<NetworkAssignment> assignments;

  Device({
    required this.id,
    required this.userId,
    this.deviceName,
    required this.platform,
    required this.cpuCores,
    required this.ramGB,
    required this.storageGB,
    required this.status,
    this.uptimeScore = 0,
    this.lastHeartbeat,
    this.assignments = const [],
  });

  factory Device.fromJson(Map<String, dynamic> json) {
    return Device(
      id: json['id'] ?? '',
      userId: json['userId'] ?? '',
      deviceName: json['deviceName'],
      platform: json['platform'] ?? '',
      cpuCores: json['cpuCores'] ?? 0,
      ramGB: (json['ramGB'] ?? 0).toDouble(),
      storageGB: (json['storageGB'] ?? 0).toDouble(),
      status: json['status'] ?? 'OFFLINE',
      uptimeScore: (json['uptimeScore'] ?? 0).toDouble(),
      lastHeartbeat: json['lastHeartbeat'] != null
          ? DateTime.parse(json['lastHeartbeat'])
          : null,
      assignments: (json['assignments'] as List? ?? [])
          .map((a) => NetworkAssignment.fromJson(a))
          .toList(),
    );
  }
}

class NetworkAssignment {
  final String id;
  final String network;
  final String status;

  NetworkAssignment({
    required this.id,
    required this.network,
    required this.status,
  });

  factory NetworkAssignment.fromJson(Map<String, dynamic> json) {
    return NetworkAssignment(
      id: json['id'] ?? '',
      network: json['network'] ?? '',
      status: json['status'] ?? '',
    );
  }
}
