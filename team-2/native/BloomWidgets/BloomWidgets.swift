import BloomCore
import CoreText
import SwiftUI
import WidgetKit

/// Bloom on the home screen: your garden, with a button to plant an idea.
@main
struct BloomWidgets: WidgetBundle {
    init() {
        // The handwriting, from the same font file as the app
        if let url = Bundle.main.url(forResource: "Gaegu-Bold", withExtension: "ttf") {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }

    var body: some Widget {
        GardenWidget()
    }
}

/// The garden card from Today: the dreamy sky and plain, the flowers you're growing, and a Plant button
struct GardenWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: WidgetKinds.garden, provider: GardenProvider()) { entry in
            GardenWidgetView(entry: entry)
        }
        .configurationDisplayName("Your garden")
        .description("The ideas you're growing, with a button to plant a new one.")
        .supportedFamilies([.systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

enum WidgetKinds {
    static let garden = "BloomGarden"
}

/// Where the widgets send you in the app
enum WidgetLinks {
    static let plant = URL(string: "bloom://plant")!
    static let garden = URL(string: "bloom://garden")!
}
