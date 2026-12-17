import BloomCore
import WidgetKit

struct GardenEntry: TimelineEntry {
    let date: Date
    let garden: WidgetGarden
}

/// Reads the garden the app last saved for the widgets. With nothing saved yet (or no App Group in this build),
/// it shows the sample garden, so the widget is never an empty box.
struct GardenProvider: TimelineProvider {
    func placeholder(in context: Context) -> GardenEntry { entry(sampleOnly: true) }

    func getSnapshot(in context: Context, completion: @escaping (GardenEntry) -> Void) {
        // The widget gallery shows the sample garden, which always looks full
        completion(entry(sampleOnly: context.isPreview))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<GardenEntry>) -> Void) {
        // The app asks for a reload whenever the garden changes; this hourly one keeps resting plants honest
        let next = Calendar.current.date(byAdding: .hour, value: 1, to: .now) ?? .now.addingTimeInterval(3600)
        completion(Timeline(entries: [entry(sampleOnly: false)], policy: .after(next)))
    }

    private func entry(sampleOnly: Bool) -> GardenEntry {
        let saved = sampleOnly ? nil : WidgetGarden.load()
        return GardenEntry(date: .now, garden: saved ?? WidgetGarden(sampleGarden(now: .now)))
    }
}
