package br.com.comparacel.comparacel_mobile

import android.content.Intent
import android.net.Uri
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "br.com.comparacel/links")
            .setMethodCallHandler { call, result ->
                if (call.method != "open") { result.notImplemented(); return@setMethodCallHandler }
                val uri = (call.arguments as? String)?.let { Uri.parse(it) }
                if (uri == null || uri.scheme !in listOf("https", "http") || uri.host.isNullOrEmpty() || uri.userInfo != null) {
                    result.success(false)
                    return@setMethodCallHandler
                }
                try { startActivity(Intent(Intent.ACTION_VIEW, uri)); result.success(true) }
                catch (_: Exception) { result.success(false) }
            }
    }
}
