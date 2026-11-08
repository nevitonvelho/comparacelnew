import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:intl/intl.dart';

const categoryLabels = {
  'celulares': 'Celulares',
  'notebooks': 'Notebooks',
  'televisoes': 'TVs',
  'geladeiras': 'Geladeiras',
  'ar-condicionado': 'Climatização',
  'maquinas-de-lavar': 'Lavadoras',
  'fogoes': 'Fogões',
  'micro-ondas': 'Micro-ondas',
  'fones-de-ouvido': 'Áudio',
  'aspirador-de-po': 'Aspiradores',
  'cafeteiras': 'Cafeteiras',
};
String money(num? value) => value == null
    ? 'Consultar preço'
    : NumberFormat.currency(locale: 'pt_BR', symbol: 'R\$').format(value);
double? positiveNumber(dynamic value) {
  final number = value is num ? value.toDouble() : double.tryParse('$value');
  return number != null && number.isFinite && number > 0 ? number : null;
}

List<Map<String, dynamic>> objects(dynamic value) => value is List
    ? value.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
    : [];

class Offer {
  final String store, url, variant, condition;
  final double price;
  const Offer(this.store, this.url, this.price, this.variant, this.condition);
  static Offer? parse(Map<String, dynamic> json) {
    final price = positiveNumber(json['price']);
    final url = '${json['url'] ?? ''}';
    final uri = Uri.tryParse(url);
    if (json['available'] != true ||
        price == null ||
        uri == null ||
        !['https', 'http'].contains(uri.scheme) ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty)
      return null;
    return Offer(
      '${json['store'] ?? 'Loja'}',
      url,
      price,
      '${json['variantName'] ?? ''}',
      '${json['priceCondition'] ?? ''}',
    );
  }
}

class Product {
  final String id, name, brand, categoryId, image, description;
  final List<Offer> offers;
  final List<Map<String, dynamic>> specs;
  final bool familyGrouped;
  final bool specsComplete;
  const Product({
    required this.id,
    required this.name,
    required this.brand,
    required this.categoryId,
    required this.image,
    this.description = '',
    this.offers = const [],
    this.specs = const [],
    this.familyGrouped = false,
    this.specsComplete = true,
  });
  factory Product.fromJson(Map<String, dynamic> json, Uri base) {
    final offers =
        json['identityReviewRequired'] == true
              ? <Offer>[]
              : objects(json['offers'])
                    .map(Offer.parse)
                    .whereType<Offer>()
                    .toList()
          ..sort((a, b) => a.price.compareTo(b.price));
    final rawImage = '${json['imageUrl'] ?? ''}'.trim();
    final imageUri = rawImage.isEmpty ? null : base.resolve(rawImage);
    return Product(
      id: '${json['id'] ?? ''}',
      name: '${json['name'] ?? 'Produto'}',
      brand: '${json['brand'] ?? ''}',
      categoryId: '${json['category'] ?? ''}',
      image: imageUri != null && ['http', 'https'].contains(imageUri.scheme)
          ? imageUri.toString()
          : '',
      description: '${json['description'] ?? ''}',
      offers: offers,
      specs: objects(json['specs']),
      familyGrouped: json['familyGrouped'] == true,
      specsComplete:
          json['specCount'] is! num ||
          (json['specCount'] as num) <= objects(json['specs']).length,
    );
  }
  String get category => categoryLabels[categoryId] ?? categoryId;
  String get details => '$brand • $category';
  double? get amount => offers.isEmpty ? null : offers.first.price;
  String get price => money(amount);
  @override
  bool operator ==(Object other) => other is Product && id == other.id;
  @override
  int get hashCode => id.hashCode;
}

class PricePoint {
  final DateTime date;
  final double price;
  const PricePoint(this.date, this.price);
}

class ProductData {
  final Product product;
  final List<PricePoint> history;
  final bool historyUnavailable;
  const ProductData(this.product, this.history, this.historyUnavailable);
}

class CatalogApi {
  final Map<String, Product> _catalog = {};
  final http.Client client;
  final Uri base;
  CatalogApi({http.Client? client, String? baseUrl})
    : client = client ?? http.Client(),
      base = Uri.parse(
        baseUrl ??
            const String.fromEnvironment(
              'API_BASE_URL',
              defaultValue: 'https://comparacel.com.br',
            ),
      );
  Future<dynamic> _get(String path, [Map<String, String>? query]) async {
    final response = await client
        .get(
          base.resolve(path).replace(queryParameters: query),
          headers: {'Accept': 'application/json'},
        )
        .timeout(const Duration(seconds: 30));
    if (response.statusCode != 200)
      throw Exception(
        response.statusCode == 404
            ? 'Produto indisponível.'
            : 'Não foi possível consultar o Comparacel (${response.statusCode}).',
      );
    try {
      return jsonDecode(utf8.decode(response.bodyBytes));
    } catch (_) {
      throw Exception('A API retornou uma resposta inválida.');
    }
  }

  Future<List<Product>> catalog() async {
    final data = await _get('/api/catalog');
    if (data is! List)
      throw Exception('O catálogo retornou um formato inválido.');
    final seen = <String>{};
    final products = objects(data)
        .where((j) => j['identityReviewRequired'] != true)
        .map((j) => Product.fromJson(j, base))
        .where((p) => p.id.isNotEmpty && seen.add(p.id))
        .toList();
    _catalog
      ..clear()
      ..addEntries(products.map((p) => MapEntry(p.id, p)));
    return products;
  }

  Future<ProductData> detail(String id) async {
    final data = await _get('/api/mobile', {'product': id});
    if (data is! Map) throw Exception('A API retornou detalhes inválidos.');
    final product = data['product'] is Map
        ? Product.fromJson(Map<String, dynamic>.from(data['product']), base)
        : _catalog[id];
    if (product == null || !product.specsComplete)
      throw Exception('A API de detalhes precisa ser atualizada no servidor.');
    if (product.id != id) throw Exception('A API retornou outro produto.');
    final daily = <String, PricePoint>{};
    for (final row in objects(data['history'])) {
      final date = DateTime.tryParse('${row['date']}');
      final price = positiveNumber(row['price']);
      if (date == null || price == null || date.isAfter(DateTime.now()))
        continue;
      final day = date.toUtc().toIso8601String().substring(0, 10);
      if (!daily.containsKey(day) || price < daily[day]!.price)
        daily[day] = PricePoint(date.toUtc(), price);
    }
    final points = daily.values.toList()
      ..sort((a, b) => a.date.compareTo(b.date));
    return ProductData(product, points, data['historyUnavailable'] == true);
  }

  void close() => client.close();
}
