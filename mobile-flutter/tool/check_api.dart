import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:comparacel_mobile/catalog_api.dart';

void check(bool condition, String label) {
  if (!condition) throw StateError(label);
}

Map<String, dynamic> fixture(String id) => {
  'id': id,
  'name': 'Celular $id',
  'brand': 'Marca',
  'category': 'celulares',
  'imageUrl': '/image.webp',
  'specs': [
    {
      'key': 'ram',
      'slug': 'ram',
      'name': 'RAM',
      'display': '8 GB',
      'group': 'Memória',
      'order': 1,
    },
  ],
  'offers': [
    {
      'store': 'Loja A',
      'available': true,
      'price': 200,
      'url': 'https://loja.example/p?tag=afiliado-20&x=%2F',
    },
    {
      'store': 'Loja B',
      'available': true,
      'price': 150,
      'url': 'https://outra.example/p?affiliate=123',
    },
    {
      'store': 'Sem estoque',
      'available': false,
      'price': 10,
      'url': 'https://loja.example/p',
    },
    {
      'store': 'Inválida',
      'available': true,
      'price': 1,
      'url': 'javascript:alert(1)',
    },
    {
      'store': 'Sem preço',
      'available': true,
      'price': null,
      'url': 'https://loja.example/p',
    },
  ],
};
Future<void> main() async {
  var legacy = false, summary = false;
  final api = CatalogApi(
    baseUrl: 'https://comparacel.example',
    client: MockClient((request) async {
      if (request.url.path == '/api/catalog') {
        final rows = List.generate(1300, (i) => fixture('p$i'));
        if (summary) {
          rows.first['specs'] = [];
          rows.first['specCount'] = 1;
        }
        return http.Response(
          jsonEncode(rows),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }
      check(
        request.url.queryParameters['product'] == 'p0',
        'product id must be transmitted',
      );
      return http.Response(
        jsonEncode({
          if (!legacy) 'product': fixture('p0'),
          'history': [
            {'date': '2026-01-01T12:00:00Z', 'price': 200},
            {'date': '2026-01-01T13:00:00Z', 'price': 120},
            {'date': '2026-01-03T12:00:00Z', 'price': 180},
            {'date': '2099-01-01T12:00:00Z', 'price': 1},
            {'date': 'bad', 'price': 1},
            {'date': '2026-01-02', 'price': 0},
          ],
          'historyUnavailable': false,
        }),
        200,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );
    }),
  );
  final products = await api.catalog();
  check(
    products.length == 1300,
    'catalog must not have an offline or 244-product limit',
  );
  check(
    products.first.offers.length == 2,
    'invalid, unavailable and unpriced offers must be excluded',
  );
  check(products.first.amount == 150, 'offers must be sorted by price');
  check(
    products.first.offers.last.url ==
        'https://loja.example/p?tag=afiliado-20&x=%2F',
    'affiliate URL must be preserved exactly',
  );
  check(
    products.first.image == 'https://comparacel.example/image.webp',
    'relative product images must resolve',
  );
  final detail = await api.detail('p0');
  check(
    detail.product.specs.single['display'] == '8 GB',
    'technical specifications must be preserved',
  );
  check(
    detail.history.length == 2 && detail.history.first.price == 120,
    'history must take daily minima and reject invalid/future data',
  );
  legacy = true;
  check(
    (await api.detail('p0')).product.specs.length == 1,
    'existing mobile API can use full catalog specs',
  );
  summary = true;
  await api.catalog();
  var rejected = false;
  try {
    await api.detail('p0');
  } catch (_) {
    rejected = true;
  }
  check(
    rejected,
    'summary-only catalogs must not silently show incomplete specs',
  );
  api.close();
  final unavailable = CatalogApi(
    client: MockClient((_) async => http.Response('unavailable', 503)),
  );
  rejected = false;
  try {
    await unavailable.catalog();
  } catch (_) {
    rejected = true;
  }
  check(
    rejected,
    'network failure must not silently fall back to historical products',
  );
  unavailable.close();
  print(
    'API checks passed: 1300 products, complete specs, exact affiliate URLs, daily history and failure handling.',
  );
}
