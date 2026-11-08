import 'package:web/web.dart' as web;

Future<bool> openExternal(String url) async {
  final uri = Uri.tryParse(url);
  if (uri == null ||
      !['http', 'https'].contains(uri.scheme) ||
      uri.host.isEmpty ||
      uri.userInfo.isNotEmpty)
    return false;
  web.window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}
