import Capacitor
import Foundation
#if canImport(UIKit)
import UIKit
#endif

@objc(KiwiDynamicTypePlugin)
public class KiwiDynamicTypePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "KiwiDynamicTypePlugin"
    public let jsName = "KiwiDynamicType"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getDynamicTypeScale", returnType: CAPPluginReturnPromise)
    ]

    override public func load() {
        super.load()
        #if canImport(UIKit)
        NotificationCenter.default.addObserver(self, selector: #selector(contentSizeCategoryChanged), name: UIContentSizeCategory.didChangeNotification, object: nil)
        #endif
    }

    deinit {
        #if canImport(UIKit)
        NotificationCenter.default.removeObserver(self)
        #endif
    }

    #if canImport(UIKit)
    @objc private func contentSizeCategoryChanged() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            let category = UIApplication.shared.preferredContentSizeCategory
            /* The keyboard reports .unspecified while it is up: passing that on
               as 1.0 shrank every page on a phone set to larger text. */
            if category == .unspecified { return }
            let scale = Self.scaleForCategory(category)
            self.notifyListeners("dynamicTypeChange", data: [
                "scale": scale,
                "category": category.rawValue
            ])
        }
    }
    #endif

    @objc func getDynamicTypeScale(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            #if canImport(UIKit)
            var category = UIApplication.shared.preferredContentSizeCategory
            if category == .unspecified { category = UIScreen.main.traitCollection.preferredContentSizeCategory }
            let scale = Self.scaleForCategory(category)
            call.resolve([
                "scale": scale,
                "category": category.rawValue
            ])
            #else
            call.resolve([
                "scale": 1.0,
                "category": "unsupported"
            ])
            #endif
        }
    }

    #if canImport(UIKit)
    public static func scaleForCategory(_ category: UIContentSizeCategory) -> Double {
        switch category {
        case .extraSmall: return 0.85
        case .small: return 0.90
        case .medium: return 0.95
        case .large: return 1.00
        case .extraLarge: return 1.12
        case .extraExtraLarge: return 1.24
        case .extraExtraExtraLarge: return 1.35
        /* Accessibility sizes: body text is 28, 33, 40, 47 and 53 pt against
           17 pt at Large. The web side honours them up to 200 % on iPhone
           (native-runtime.js), so the plugin reports the true ratio, capped
           at 2.0 as Apple's guidance asks for. */
        case .accessibilityMedium: return 1.65
        case .accessibilityLarge: return 1.94
        case .accessibilityExtraLarge,
             .accessibilityExtraExtraLarge,
             .accessibilityExtraExtraExtraLarge:
            return 2.0
        default:
            return 1.00
        }
    }
    #endif
}
