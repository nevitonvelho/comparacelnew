import 'package:flutter/services.dart';

Future<bool> openExternal(String url) async {
  final uri = Uri.tryParse(url);
  if (uri == null ||
      !['http', 'https'].contains(uri.scheme) ||
      uri.host.isEmpty ||
      uri.userInfo.isNotEmpty)
    return false;
  return await const MethodChannel('br.com.comparacel/links')
          .invokeMethod<bool>('open', url) ??
      false;
}
