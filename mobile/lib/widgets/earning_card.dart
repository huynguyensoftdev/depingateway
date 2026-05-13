import 'package:flutter/material.dart';

class EarningCard extends StatelessWidget {
  final String label;
  final double amount;
  final Color color;
  final String? suffix;

  const EarningCard({
    super.key,
    required this.label,
    required this.amount,
    required this.color,
    this.suffix,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: const Color(0xFF16213E),
          borderRadius: BorderRadius.circular(12),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: TextStyle(color: Colors.grey[500], fontSize: 12)),
            const SizedBox(height: 8),
            Text(
              '\$${amount.toStringAsFixed(2)}',
              style: TextStyle(color: color, fontSize: 24, fontWeight: FontWeight.bold),
            ),
            if (suffix != null) ...[
              const SizedBox(height: 2),
              Text(suffix!, style: TextStyle(color: Colors.grey[600], fontSize: 11)),
            ],
          ],
        ),
      ),
    );
  }
}
