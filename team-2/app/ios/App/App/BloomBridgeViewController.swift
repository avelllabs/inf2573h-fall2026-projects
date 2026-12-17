import UIKit
import Capacitor

// Capacitor's view controller, plus Bloom's own small native plugins (they live in the app target,
// not in an npm package, so they're registered here). See docs/ios-xcode-install.md.
class BloomBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(BloomCalendarPlugin())
        bridge?.registerPluginInstance(BloomRecorderPlugin())
    }
}
