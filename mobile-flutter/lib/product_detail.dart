import 'dart:math' as math;

import 'package:flutter/material.dart';

import 'catalog_api.dart';
import 'external_link.dart';

const _purple = Color(0xFF4933FF);
Widget productImage(Product p, {double? height, double? width}) =>
    p.image.isEmpty
    ? SizedBox(
        height: height,
        width: width,
        child: const Icon(
          Icons.image_not_supported_outlined,
          color: Colors.grey,
        ),
      )
    : Image.network(
        p.image,
        // Public media can be displayed by <img> even when its origin does not
        // grant the byte access required by Flutter's web canvas renderer.
        webHtmlElementStrategy: WebHtmlElementStrategy.fallback,
        height: height,
        width: width,
        fit: BoxFit.contain,
        semanticLabel: p.name,
        errorBuilder: (_, _, _) => SizedBox(
          height: height,
          width: width,
          child: const Icon(
            Icons.image_not_supported_outlined,
            color: Colors.grey,
          ),
        ),
      );

class ProductDetailPage extends StatefulWidget {
  final CatalogApi api;
  final Product initial;
  final ValueChanged<Product> onCompare;
  const ProductDetailPage({
    super.key,
    required this.api,
    required this.initial,
    required this.onCompare,
  });
  @override
  State<ProductDetailPage> createState() => _ProductDetailPageState();
}

class _ProductDetailPageState extends State<ProductDetailPage> {
  late Future<ProductData> request;
  @override
  void initState() {
    super.initState();
    request = widget.api.detail(widget.initial.id);
  }

  Future<void> visit(Offer offer) async {
    try {
      if (!await openExternal(offer.url)) throw Exception();
    } catch (_) {
      if (mounted)
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Não foi possível abrir a loja. Tente novamente.'),
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Explore sua escolha'),
      backgroundColor: Colors.white,
    ),
    body: FutureBuilder<ProductData>(
      future: request,
      builder: (context, snapshot) {
        final p = snapshot.data?.product ?? widget.initial;
        return ListView(
          padding: const EdgeInsets.all(22),
          children: [
            productImage(p, height: 240),
            const SizedBox(height: 20),
            Text(
              p.name,
              style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 24),
            ),
            const SizedBox(height: 8),
            Text(p.details),
            const SizedBox(height: 16),
            Text(
              p.price,
              style: const TextStyle(
                fontSize: 30,
                fontWeight: FontWeight.w800,
                color: _purple,
              ),
            ),
            if (p.offers.isNotEmpty)
              const Text(
                'Menor preço cadastrado • Confirme frete e condições na loja.',
                style: TextStyle(fontSize: 12, color: Colors.grey),
              ),
            const SizedBox(height: 16),
            FilledButton.icon(
              onPressed: () {
                widget.onCompare(p);
                Navigator.pop(context);
              },
              icon: const Icon(Icons.compare_arrows),
              label: const Text('Adicionar à comparação'),
            ),
            if (snapshot.connectionState != ConnectionState.done)
              const Padding(
                padding: EdgeInsets.all(32),
                child: Center(child: CircularProgressIndicator()),
              ),
            if (snapshot.hasError) ...[
              const SizedBox(height: 24),
              Text(
                '${snapshot.error}'.replaceFirst('Exception: ', ''),
                style: const TextStyle(color: Colors.red),
              ),
              TextButton.icon(
                onPressed: () =>
                    setState(() => request = widget.api.detail(p.id)),
                icon: const Icon(Icons.refresh),
                label: const Text('Tentar novamente'),
              ),
            ],
            if (snapshot.hasData || widget.initial.specsComplete) ...[
              if (p.familyGrouped)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 16),
                  child: Text(
                    'Esta ficha reúne versões da mesma linha. Confira capacidade, cor e voltagem em cada oferta. O histórico pode reunir versões diferentes.',
                  ),
                ),
              heading('Compare as lojas'),
              if (p.offers.isEmpty)
                const Text('Sem ofertas disponíveis neste momento.'),
              ...p.offers.map(
                (o) => Card(
                  elevation: 0,
                  color: Colors.white,
                  margin: const EdgeInsets.only(bottom: 12),
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          o.store,
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 18,
                          ),
                        ),
                        if (o.variant.isNotEmpty)
                          Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: Text(
                              o.variant,
                              style: const TextStyle(fontSize: 12),
                            ),
                          ),
                        const SizedBox(height: 8),
                        Text(
                          money(o.price),
                          style: const TextStyle(
                            fontSize: 25,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        if (o.condition == 'pix')
                          const Text(
                            'Preço no Pix',
                            style: TextStyle(fontSize: 12),
                          ),
                        const SizedBox(height: 12),
                        SizedBox(
                          width: double.infinity,
                          child: FilledButton.icon(
                            style: FilledButton.styleFrom(
                              backgroundColor: const Color(0xFFD0FF58),
                              foregroundColor: const Color(0xFF171635),
                            ),
                            onPressed: () => visit(o),
                            icon: const Icon(Icons.open_in_new, size: 18),
                            label: const Text('Ver oferta na loja'),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const Text(
                'Podemos receber comissão pelos links de afiliados, sem custo extra para você. A compra e a entrega são de responsabilidade da loja.',
                style: TextStyle(fontSize: 12, color: Colors.grey),
              ),
              heading('Histórico de preços'),
              PriceHistoryChart(
                points: snapshot.data?.history ?? [],
                unavailable:
                    snapshot.hasError ||
                    (snapshot.data?.historyUnavailable ?? false),
              ),
              if (p.description.trim().isNotEmpty) ...[
                heading('Sobre o produto'),
                Text(p.description),
              ],
              heading('Ficha técnica'),
              if (p.specs.isEmpty)
                const Text('A ficha técnica ainda não foi cadastrada.'),
              ...specGroups(p),
            ],
            const SizedBox(height: 30),
          ],
        );
      },
    ),
  );
  Widget heading(String text) => Padding(
    padding: const EdgeInsets.only(top: 28, bottom: 16),
    child: Text(
      text,
      style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
    ),
  );
  List<Widget> specGroups(Product p) {
    final groups = <String, List<Map<String, dynamic>>>{};
    for (final spec in p.specs) {
      if ('${spec['display'] ?? ''}'.trim().isEmpty) continue;
      groups
          .putIfAbsent('${spec['group'] ?? 'Especificações'}', () => [])
          .add(spec);
    }
    return groups.entries
        .map(
          (entry) => Card(
            elevation: 0,
            color: Colors.white,
            child: ExpansionTile(
              initiallyExpanded: entry.key == groups.keys.first,
              title: Text(
                entry.key,
                style: const TextStyle(fontWeight: FontWeight.w800),
              ),
              children:
                  (entry.value..sort(
                        (a, b) => ((a['order'] as num?) ?? 0).compareTo(
                          (b['order'] as num?) ?? 0,
                        ),
                      ))
                      .map(
                        (spec) => Padding(
                          padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Text(
                                  '${spec['name'] ?? ''}',
                                  style: const TextStyle(color: Colors.grey),
                                ),
                              ),
                              const SizedBox(width: 16),
                              Expanded(
                                child: Text(
                                  '${spec['display']}',
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      )
                      .toList(),
            ),
          ),
        )
        .toList();
  }
}

class PriceHistoryChart extends StatefulWidget {
  final List<PricePoint> points;
  final bool unavailable;
  const PriceHistoryChart({
    super.key,
    required this.points,
    this.unavailable = false,
  });
  @override
  State<PriceHistoryChart> createState() => _PriceHistoryChartState();
}

class _PriceHistoryChartState extends State<PriceHistoryChart> {
  int days = 90, index = 0;
  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final points = widget.points
        .where(
          (p) =>
              days == 0 || !p.date.isBefore(now.subtract(Duration(days: days))),
        )
        .toList();
    final current = points.isEmpty
        ? null
        : points[index.clamp(0, points.length - 1)];
    final minimum = points.isEmpty
        ? null
        : points.map((p) => p.price).reduce(math.min);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          children: [30, 90, 180, 0]
              .map(
                (d) => ChoiceChip(
                  label: Text(d == 0 ? 'Tudo' : '${d}d'),
                  selected: days == d,
                  onSelected: (_) => setState(() {
                    days = d;
                    index = 0;
                  }),
                ),
              )
              .toList(),
        ),
        const SizedBox(height: 16),
        if (widget.unavailable)
          const Text('O histórico está temporariamente indisponível.'),
        if (!widget.unavailable && points.isEmpty)
          const Text('Sem preços registrados neste período.'),
        if (!widget.unavailable && points.isNotEmpty) ...[
          Text(
            'Menor preço observado: ${money(minimum)}',
            style: const TextStyle(fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 8),
          Text('${_date(current!.date)} • ${money(current.price)}'),
          const SizedBox(height: 16),
          Semantics(
            label: 'Gráfico dos menores preços registrados por dia. Use o controle abaixo para consultar cada observação.',
            child: Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(18),
              ),
              child: SizedBox(
                height: 170,
                width: double.infinity,
                child: CustomPaint(
                  painter: _HistoryPainter(
                    points,
                    index.clamp(0, points.length - 1),
                  ),
                ),
              ),
            ),
          ),
          if (points.length > 1)
            Slider(
              value: index.clamp(0, points.length - 1).toDouble(),
              min: 0,
              max: (points.length - 1).toDouble(),
              divisions: points.length - 1,
              semanticFormatterCallback: (v) =>
                  '${_date(points[v.round()].date)}, ${money(points[v.round()].price)}',
              onChanged: (value) => setState(() => index = value.round()),
            ),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(_date(points.first.date)),
              Text(_date(points.last.date)),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            '${points.length} dias observados. Os intervalos sem captura não representam preços confirmados.',
            style: const TextStyle(fontSize: 11, color: Colors.grey),
          ),
        ],
      ],
    );
  }

  String _date(DateTime d) =>
      '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
}

class _HistoryPainter extends CustomPainter {
  final List<PricePoint> points;
  final int index;
  _HistoryPainter(this.points, this.index);
  @override
  void paint(Canvas canvas, Size size) {
    final low = points.map((p) => p.price).reduce(math.min);
    final high = points.map((p) => p.price).reduce(math.max);
    final span = math.max(high - low, math.max(high * .02, 1));
    final start = points.first.date.millisecondsSinceEpoch;
    final duration = math.max(
      1,
      points.last.date.millisecondsSinceEpoch - start,
    );
    final positions = points
        .map(
          (p) => Offset(
            points.length == 1
                ? size.width / 2
                : (p.date.millisecondsSinceEpoch - start) /
                      duration *
                      size.width,
            size.height - 12 - (p.price - low) / span * (size.height - 24),
          ),
        )
        .toList();
    for (var i = 0; i < 4; i++) {
      final y = 12 + i * (size.height - 24) / 3;
      canvas.drawLine(
        Offset(0, y),
        Offset(size.width, y),
        Paint()..color = const Color(0xFFEAE7F8),
      );
    }
    final path = Path()..moveTo(positions.first.dx, positions.first.dy);
    for (final p in positions.skip(1)) {
      path.lineTo(p.dx, p.dy);
    }
    canvas.drawPath(
      path,
      Paint()
        ..color = _purple
        ..strokeWidth = 2.5
        ..style = PaintingStyle.stroke,
    );
    for (final p in positions) {
      canvas.drawCircle(p, 3, Paint()..color = _purple);
    }
    canvas.drawCircle(
      positions[index],
      6,
      Paint()..color = const Color(0xFFD0FF58),
    );
    canvas.drawCircle(positions[index], 3, Paint()..color = _purple);
  }

  @override
  bool shouldRepaint(covariant _HistoryPainter old) =>
      old.points != points || old.index != index;
}
