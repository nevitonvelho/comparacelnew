import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:comparacel_mobile/main.dart';
import 'package:comparacel_mobile/catalog_api.dart';

import '../tool/check_api.dart' show fixture;

void main() {
  for (final width in [320.0, 390.0, 430.0]) {
    testWidgets('API catalog and navigation at $width pixels', (tester) async {
      tester.view.physicalSize = Size(width, 844);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final product = fixture('p0')..['imageUrl'] = '';
      final api = CatalogApi(
        client: MockClient(
          (request) async => http.Response(
            jsonEncode(
              request.url.path == '/api/catalog'
                  ? [product]
                  : {'product': product, 'history': []},
            ),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          ),
        ),
      );
      addTearDown(api.close);
      await tester.pumpWidget(ComparacelApp(api: api));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      expect(find.text('1 produto'), findsOneWidget);
      await tester.tap(find.text('Salvos').last);
      await tester.pumpAndSettle();
      expect(find.text('Seu próximo favorito está por aí.'), findsOneWidget);
      await tester.tap(find.text('Conta').last);
      await tester.pumpAndSettle();
      expect(find.text('Bem-vindo ao Comparacel'), findsOneWidget);
      await tester.tap(find.text('Comparar').last);
      await tester.pumpAndSettle();
      expect(find.text('Escolher produtos no catálogo'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });
  }
}
