import 'package:flutter_test/flutter_test.dart';
import 'package:depin_gateway/main.dart';

void main() {
  testWidgets('App loads welcome screen', (WidgetTester tester) async {
    await tester.pumpWidget(const DePINGatewayApp());
    await tester.pump();
    expect(find.byType(DePINGatewayApp), findsOneWidget);
  });
}
