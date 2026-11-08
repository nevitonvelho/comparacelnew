import 'package:flutter/material.dart';

import 'catalog_api.dart';

class ComparisonSpecs extends StatefulWidget {
  final CatalogApi api;
  final List<Product> products;
  const ComparisonSpecs({super.key, required this.api, required this.products});
  @override
  State<ComparisonSpecs> createState() => _ComparisonSpecsState();
}

class _ComparisonSpecsState extends State<ComparisonSpecs> {
  late Future<List<ProductData>> request;
  void load() {
    request = Future.wait(widget.products.map((p) => widget.api.detail(p.id)));
  }

  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void didUpdateWidget(ComparisonSpecs old) {
    super.didUpdateWidget(old);
    if (old.products.map((p) => p.id).join('|') !=
        widget.products.map((p) => p.id).join('|'))
      load();
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<List<ProductData>>(
    future: request,
    builder: (context, snapshot) {
      if (snapshot.hasError)
        return Column(
          children: [
            const Text('Não foi possível carregar as fichas para comparar.'),
            TextButton(
              onPressed: () => setState(load),
              child: const Text('Tentar novamente'),
            ),
          ],
        );
      if (!snapshot.hasData)
        return const Padding(
          padding: EdgeInsets.all(24),
          child: Center(child: CircularProgressIndicator()),
        );
      final a = snapshot.data![0].product, b = snapshot.data![1].product;
      String key(Map<String, dynamic> s) =>
          '${s['slug'] ?? s['key'] ?? s['name']}';
      final rows = <String, Map<String, dynamic>>{};
      for (final s in [...a.specs, ...b.specs]) {
        rows.putIfAbsent(key(s), () => s);
      }
      String value(Product p, String id) {
        final matches = p.specs.where((s) => key(s) == id).toList();
        return matches.length == 1
            ? '${matches.single['display'] ?? '—'}'
            : '—';
      }

      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Fichas lado a lado',
              style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 8),
            const Text(
              'A coluna da esquerda corresponde ao primeiro produto selecionado.',
            ),
            const SizedBox(height: 16),
            if (rows.isEmpty)
              const Text(
                'As fichas destes produtos ainda não foram cadastradas.',
              ),
            ...rows.entries.map(
              (e) => Container(
                padding: const EdgeInsets.all(14),
                margin: const EdgeInsets.only(bottom: 8),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${e.value['group'] ?? ''} • ${e.value['name'] ?? ''}',
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(child: Text(value(a, e.key))),
                        const SizedBox(width: 16),
                        Expanded(child: Text(value(b, e.key))),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      );
    },
  );
}
