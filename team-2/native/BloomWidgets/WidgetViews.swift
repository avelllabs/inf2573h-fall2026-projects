import BloomCore
import SwiftUI
import WidgetKit

/// Bloom's default "riso" colours (Theme.swift), light and dark
enum WPalette {
    static let paper = dynamic(0xF5EFE4, 0x15151F)
    static let ink = dynamic(0x1E2A5A, 0xECEBF7)
    static let ink2 = dynamic(0x4A5280, 0xC3C2D6)
    static let cobalt = Color(hex: 0x3155C9)
    static let cream = Color(hex: 0xF5EFE4)
    /// The night layer the app lays over the pastel garden in dark mode (Contrast.darkScrim)
    static let night = Color(hex: 0x15151F)

    private static func dynamic(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) })
    }
}

extension Color {
    init(hex: UInt32) { self.init(UIColor(hex: hex)) }
}

extension UIColor {
    convenience init(hex: UInt32) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
                  blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

private func hand(_ size: CGFloat) -> Font { .custom("Gaegu-Bold", size: size) }

// MARK: Your garden

struct GardenWidgetView: View {
    let entry: GardenEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme

    /// Where each flower stands, as in the app's GardenScene: across and down the planting bed (0…1) and its width
    /// at the app's 250-point card. Each row stands in the gaps of the row in front, so no flower hides another.
    private static let spots: [(x: CGFloat, y: CGFloat, w: CGFloat)] = [
        (0.20, 0.97, 96), (0.52, 0.99, 104), (0.84, 0.97, 96),
        (0.36, 0.79, 76), (0.68, 0.79, 76),
    ]
    /// The flower drawings' box (PlantView.box): 92 × 124, meeting the ground at y = 150
    private static let box = CGSize(width: 92, height: 124)
    private static let groundY: CGFloat = (150 - 32) / 124

    private var horizonShare: CGFloat { family == .systemLarge ? 0.36 : 0.40 }
    private var garden: WidgetGarden { entry.garden }

    var body: some View {
        GeometryReader { geo in
            let size = geo.size
            let scale = min(1.15, size.height / 250)
            let bed = CGRect(x: 34 * scale, y: 0, width: size.width - 68 * scale, height: size.height - 14 * scale)
            ZStack(alignment: .topLeading) {
                ForEach(Array(garden.flowers.prefix(Self.spots.count).enumerated()), id: \.element.id) { index, flower in
                    let spot = Self.spots[index]
                    let width = spot.w * scale
                    let height = width * Self.box.height / Self.box.width
                    plant(flower, width: width, height: height)
                        .position(x: bed.minX + spot.x * bed.width, y: bed.minY + spot.y * bed.height - height / 2)
                        .zIndex(spot.y)
                }
                if garden.flowers.isEmpty {
                    Text("Your first seed is waiting.")
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(WPalette.ink2)
                        .frame(width: size.width)
                        .position(x: size.width / 2, y: size.height * (horizonShare + 1) / 2)
                }
                header
                    .padding(.leading, 16)
                    .padding(.top, 14)
                    .zIndex(10)
                plantButton
                    .frame(width: size.width, alignment: .trailing)
                    .padding(.top, 14)
                    .offset(x: -14)
                    .zIndex(10)
            }
        }
        .containerBackground(for: .widget) { backdrop }
        .widgetURL(WidgetLinks.garden)
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("Your garden").font(hand(family == .systemLarge ? 30 : 23)).foregroundStyle(WPalette.ink)
            Text("\(garden.growing) growing · \(garden.bloomed) bloomed")
                .font(.system(size: family == .systemLarge ? 14 : 12))
                .foregroundStyle(WPalette.ink2)
        }
        .accessibilityElement(children: .combine)
    }

    private var plantButton: some View {
        Link(destination: WidgetLinks.plant) {
            HStack(spacing: 4) {
                Image(systemName: "plus").font(.system(size: 12, weight: .bold))
                Text("Plant").font(.system(size: 13, weight: .semibold))
            }
            .foregroundStyle(WPalette.cream)
            .padding(.horizontal, 12)
            .frame(height: 30)
            .background(Capsule().fill(WPalette.cobalt))
        }
        .accessibilityLabel("Plant an idea")
    }

    private func plant(_ flower: WidgetGarden.Flower, width: CGFloat, height: CGFloat) -> some View {
        Image(flower.image)
            .resizable()
            .interpolation(.high)
            .frame(width: width, height: height)
            // A resting plant leans over a little and fades, as in the app
            .rotationEffect(.degrees(flower.resting ? 8 : 0), anchor: UnitPoint(x: 0.5, y: Self.groundY))
            .saturation(flower.resting ? 0.45 : 1)
            .opacity(flower.resting ? 0.8 : 1)
            .accessibilityLabel(flower.title)
    }

    /// The dreamy garden picture (DreamBackdrop): sky down to the horizon, the plain below
    private var backdrop: some View {
        GeometryReader { geo in
            let horizon = geo.size.height * horizonShare
            // Filled and cropped, never stretched, so the watercolour keeps its true proportions: the sky shows
            // its band nearest the horizon, the plain its top
            VStack(spacing: 0) {
                Image("dream-sky").resizable().scaledToFill()
                    .frame(width: geo.size.width, height: horizon, alignment: .bottom).clipped()
                Image("dream-plain").resizable().scaledToFill()
                    .frame(width: geo.size.width, height: geo.size.height - horizon, alignment: .top).clipped()
            }
            .overlay { if scheme == .dark { WPalette.night.opacity(Contrast.darkScrim) } }
        }
    }
}

#Preview(as: .systemMedium) {
    GardenWidget()
} timeline: {
    GardenEntry(date: .now, garden: WidgetGarden(sampleGarden(now: .now)))
}
