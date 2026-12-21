import UIKit
import Capacitor
import WebKit

final class KiwiBridgeViewController: CAPBridgeViewController {
    var safeAreaInsetsDidChange: ((UIEdgeInsets) -> Void)?
    private var publishedSafeAreaInsets = UIEdgeInsets.zero

    /// Tells every page, from the very first one, what the host can draw
    /// natively. Pages built for an older host simply never see the flag.
    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instanceConfiguration)
        let caps = WKUserScript(source: "window.__kiwiHostCaps=Object.freeze({sheet:2,push:1,scan:1,review:1});", injectionTime: .atDocumentStart, forMainFrameOnly: true)
        configuration.userContentController.addUserScript(caps)
        return configuration
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        let launchGround = UIColor(red: 10 / 255, green: 22 / 255, blue: 18 / 255, alpha: 1)
        view.backgroundColor = launchGround
        webView?.isOpaque = false
        webView?.backgroundColor = launchGround
        webView?.scrollView.backgroundColor = launchGround
        // WebKit bug 215479: a non-opaque WKWebView can still flash white between
        // the splash and first paint. underPageBackgroundColor (iOS 15) fills the
        // area behind the page, rubber-band and not-yet-painted regions included.
        if #available(iOS 15.0, *) { webView?.underPageBackgroundColor = launchGround }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let insets = view.safeAreaInsets
        guard insets != publishedSafeAreaInsets else { return }
        publishedSafeAreaInsets = insets
        safeAreaInsetsDidChange?(insets)
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var nativeShell: KiwiNativeShellCoordinator?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        let bridgeViewController = KiwiBridgeViewController()
        window?.rootViewController = bridgeViewController
        window?.backgroundColor = UIColor(red: 10 / 255, green: 22 / 255, blue: 18 / 255, alpha: 1)

        // The embedded workspaces use real text fields (notes, customer search,
        // counts). Let a downward drag dismiss the keyboard progressively, like
        // a native form, instead of trapping the merchant behind a binary Done
        // button supplied by WKWebView.
        bridgeViewController.webView?.scrollView.keyboardDismissMode = .interactive

        let nativeShell = KiwiNativeShellCoordinator()
        bridgeViewController.safeAreaInsetsDidChange = { [weak nativeShell] in nativeShell?.updateSafeAreaInsets($0) }
        nativeShell.attach(to: bridgeViewController)
        nativeShell.updateSafeAreaInsets(bridgeViewController.view.safeAreaInsets)
        self.nativeShell = nativeShell
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
