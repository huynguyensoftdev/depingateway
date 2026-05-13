import 'package:flutter/material.dart';

class NetworkRow extends StatelessWidget {
  final String name;
  final String symbol;
  final String amount;
  final Color color;
  final double percent;

  const NetworkRow({
    super.key,
    required this.name,
    required this.symbol,
    required this.amount,
    required this.color,
    required this.percent,
  });

  @override
  Widget build(BuildContext context) {
    final maxPercent = 6.0;
    return Column(
      children: [
        Row(
          children: [
            Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: color.withOpacity(0.15),
                borderRadius: BorderRadius.circular(10),
              ),
              child: Center(
                child: Text(symbol.isNotEmpty ? symbol[0] : '?',
                    style: TextStyle(color: color, fontWeight: FontWeight.bold, fontSize: 16)),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(name, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w500, fontSize: 14)),
                  Text(symbol, style: TextStyle(color: Colors.grey[600], fontSize: 11)),
                ],
              ),
            ),
            Text(amount, style: const TextStyle(color: Colors.white, fontSize: 16, fontWeight: FontWeight.bold)),
          ],
        ),
        const SizedBox(height: 8),
        ClipRRect(
          borderRadius: BorderRadius.circular(4),
          child: LinearProgressIndicator(
            value: percent / maxPercent,
            backgroundColor: Colors.white.withOpacity(0.05),
            valueColor: AlwaysStoppedAnimation(color),
            minHeight: 4,
          ),
        ),
      ],
    );
  }
}
