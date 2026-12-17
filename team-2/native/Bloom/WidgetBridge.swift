import BloomCore
import Foundation
import WidgetKit

/// Keeps the home-screen widgets in step with the garden: whenever it changes, writes what the widgets show into
/// the shared App Group folder and asks them to redraw. Quick bursts of edits are written once, half a second later.
/// Without an App Group (a build signed with a team that doesn't allow one) this does nothing and the widgets show
/// the sample garden.
@MainActor
enum WidgetBridge {
    private static var pending: Task<Void, Never>?
    private static var lastWritten: WidgetGarden?

    /// The garden changed; `nil` means no one is signed in, so the widgets go back to the sample garden
    static func gardenChanged(_ doc: GardenDocument?) {
        pending?.cancel()
        pending = Task {
            try? await Task.sleep(for: .milliseconds(500))
            guard !Task.isCancelled else { return }
            write(doc.map { WidgetGarden($0) })
        }
    }

    private static func write(_ garden: WidgetGarden?) {
        guard garden != lastWritten || garden == nil, let url = WidgetGarden.fileURL else { return }
        if let garden, let data = try? JSONEncoder().encode(garden) {
            try? data.write(to: url, options: .atomic)
        } else {
            try? FileManager.default.removeItem(at: url)
        }
        lastWritten = garden
        WidgetCenter.shared.reloadAllTimelines()
    }
}
