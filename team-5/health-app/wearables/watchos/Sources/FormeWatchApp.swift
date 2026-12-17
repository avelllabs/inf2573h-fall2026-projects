import SwiftUI
import WatchKit

@main
struct FormeWatchApp: App {
    @WKApplicationDelegateAdaptor(FormeWatchDelegate.self) private var delegate
    @StateObject private var store = WorkoutStore()
    var body: some Scene {
        WindowGroup {
            WorkoutView(store: store).onAppear { delegate.store = store }
        }
        .backgroundTask(.watchConnectivity) {
            await store.handleConnectivityBackground()
        }
    }
}

@MainActor
final class FormeWatchDelegate: NSObject, WKApplicationDelegate {
    weak var store: WorkoutStore?
    func handleActiveWorkoutRecovery() {
        // Store initialization also calls recovery, covering a callback before the view appears.
        guard let store else { return }
        store.heartRate.recover(with: store.archive.draft)
    }
}
