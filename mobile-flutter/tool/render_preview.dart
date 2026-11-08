// Capture the actual Flutter layout without a browser or device connection.
import 'dart:io';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'check_api.dart' show fixture;

import 'package:comparacel_mobile/catalog_api.dart';
import 'package:comparacel_mobile/product_detail.dart';

import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:comparacel_mobile/main.dart';

final previewWidth = double.parse(
  Platform.environment['CAPTURE_WIDTH'] ?? '390',
);

class PreviewBinding extends WidgetsFlutterBinding {
  @override
  ViewConfiguration createViewConfigurationFor(RenderView renderView) =>
      ViewConfiguration(
        logicalConstraints: BoxConstraints.tightFor(
          width: previewWidth,
          height: 844,
        ),
        physicalConstraints: BoxConstraints.tightFor(
          width: previewWidth,
          height: 844,
        ),
        devicePixelRatio: 1,
      );
}

Future<void> main() async {
  PreviewBinding();
  final boundary = GlobalKey();
  var hasError = false;
  FlutterError.onError = (details) {
    hasError = true;
    stderr.writeln(details);
  };
  // This utility deliberately uses simulated responses; the app uses the live API.
  final first = fixture('p0')..['imageUrl'] = '';
  final second = fixture('p1')..['imageUrl'] = '';
  final api = CatalogApi(
    client: MockClient((request) async {
      final now = DateTime.now().toUtc();
      final body = request.url.path == '/api/catalog'
          ? [first, second]
          : {
              'product': request.url.queryParameters['product'] == 'p1'
                  ? second
                  : first,
              'history': List.generate(
                12,
                (i) => {
                  'date': now
                      .subtract(Duration(days: (12 - i) * 3))
                      .toIso8601String(),
                  'price': 200 - i * 3 + (i % 3) * 8,
                },
              ),
            };
      return http.Response(
        jsonEncode(body),
        200,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );
    }),
  );
  runApp(
    RepaintBoundary(
      key: boundary,
      child: ComparacelApp(api: api),
    ),
  );
  await Future<void>.delayed(const Duration(seconds: 3));
  final page = Platform.environment['CAPTURE_PAGE'] ?? 'inicio';
  if (page == 'produto' || page == 'ficha') {
    NavigatorState? navigator;
    void visit(Element element) {
      if (element is StatefulElement && element.state is NavigatorState)
        navigator = element.state as NavigatorState;
      element.visitChildren(visit);
    }

    WidgetsBinding.instance.rootElement!.visitChildren(visit);
    navigator!.push(
      MaterialPageRoute<void>(
        builder: (_) => ProductDetailPage(
          api: api,
          initial: Product.fromJson(first, api.base),
          onCompare: (_) {},
        ),
      ),
    );
    await Future<void>.delayed(const Duration(seconds: 2));
    final scrolls = <ScrollableState>[];
    void findScrolls(Element element) {
      if (element is StatefulElement && element.state is ScrollableState)
        scrolls.add(element.state as ScrollableState);
      element.visitChildren(findScrolls);
    }

    WidgetsBinding.instance.rootElement!.visitChildren(findScrolls);
    if (scrolls.isNotEmpty)
      scrolls.last.position.jumpTo(
        page == 'ficha' ? scrolls.last.position.maxScrollExtent : 650,
      );
    await Future<void>.delayed(const Duration(seconds: 1));
  }
  WidgetsBinding.instance.scheduleFrame();
  await WidgetsBinding.instance.endOfFrame;
  final render =
      boundary.currentContext!.findRenderObject()! as RenderRepaintBoundary;
  final image = await render.toImage(pixelRatio: 2);
  final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
  File('previews/api-$page-${previewWidth.toInt()}.png')
      .writeAsBytesSync(bytes!.buffer.asUint8List());
  stdout.writeln('Preview captured. Flutter rendering errors: $hasError');
  exit(hasError ? 1 : 0);
}
