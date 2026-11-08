import Flutter
import UIKit

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
    let registrar = engineBridge.pluginRegistry.registrar(forPlugin: "ComparacelLinks")!
    let channel = FlutterMethodChannel(name: "br.com.comparacel/links", binaryMessenger: registrar.messenger())
    channel.setMethodCallHandler { call, result in
      guard call.method == "open" else { result(FlutterMethodNotImplemented); return }
      guard let value = call.arguments as? String,
            let url = URL(string: value),
            let scheme = url.scheme, ["https", "http"].contains(scheme),
            url.host != nil, url.user == nil, url.password == nil else { result(false); return }
      UIApplication.shared.open(url, options: [:]) { success in result(success) }
    }
  }
}
