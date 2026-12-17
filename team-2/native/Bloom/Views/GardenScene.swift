import BloomCore
import SwiftUI

/// The dreamy garden with the ideas you're growing as flowers, on Home and in Together. The sky takes the top
/// part; every flower stands on the plain below the horizon, never against the sky.
struct GardenScene: View {
    let ideas: [Idea]
    let state: (Idea) -> PlantState
    var height: CGFloat = 250
    /// The moon and sun; off by default, since these cards put a title over the sky
    var lights = false
    /// When true, the flowers come up out of the ground one after another (for a garden that's just been made)
    var growIn = false

    // Where each flower stands: across and down (both 0…1 of the planting bed) and its width.
    // Each row stands in the gaps of the row in front, so no flower hides another.
    private static let spots: [(x: CGFloat, y: CGFloat, w: CGFloat)] = [
        (0.20, 0.97, 96), (0.52, 0.99, 104), (0.84, 0.97, 96),
        (0.36, 0.79, 76), (0.68, 0.79, 76),
        (0.04, 0.80, 64), (0.96, 0.80, 64),
    ]

    var body: some View {
        GeometryReader { geo in
            let bed = CGRect(x: 34, y: 0, width: geo.size.width - 68, height: geo.size.height - 14)
            ZStack(alignment: .topLeading) {
                DreamBackdrop(horizon: height * 0.36, lights: lights)
                ForEach(Array(ideas.prefix(Self.spots.count).enumerated()), id: \.element.id) { index, idea in
                    let spot = Self.spots[index]
                    let plantHeight = spot.w * PlantView.box.height / PlantView.box.width
                    PlantView(idea: idea, state: state(idea), width: spot.w)
                        .gentleSway(seed: stableHash(idea.id))
                        .modifier(GrowIn(active: growIn, delay: 0.15 + Double(index) * 0.12))
                        .transition(.scale(scale: 0.05, anchor: .bottom).combined(with: .opacity))
                        .position(x: bed.minX + spot.x * bed.width,
                                  y: bed.minY + spot.y * bed.height - plantHeight / 2)
                        .zIndex(spot.y)
                }
            }
        }
        .frame(height: height)
        .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
    }
}

/// A page's title in Bloom's handwriting, with an optional line above it
struct PageTitle: View {
    let title: String
    var eyebrow: String? = nil
    var accent: String? = nil

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let eyebrow {
                Text(eyebrow)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(Color.muted)
            }
            (Text(title).foregroundStyle(Color.ink) + Text(accent.map { " \($0)" } ?? "").foregroundStyle(Color.cobalt))
                .font(BloomFont.hand(40))
                .lineLimit(4)
                .minimumScaleFactor(0.85)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .textCase(nil)
    }
}

/// Flowers stir in a breeze, each on its own slow rhythm. Off with Reduce Motion.
private struct GentleSway: ViewModifier {
    let seed: Int
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var swaying = false

    func body(content: Content) -> some View {
        content
            .rotationEffect(.degrees(swaying ? 1.6 : -1.6), anchor: .bottom)
            .onAppear {
                guard !reduceMotion else { return }
                let pace = 2.4 + Double(abs(seed) % 7) * 0.22
                withAnimation(.easeInOut(duration: pace).repeatForever(autoreverses: true).delay(Double(abs(seed) % 5) * 0.2)) {
                    swaying = true
                }
            }
    }
}

extension View {
    func gentleSway(seed: Int) -> some View { modifier(GentleSway(seed: seed)) }
}

/// Pushes a flower up out of the ground after a short delay, with a little spring
struct GrowIn: ViewModifier {
    let active: Bool
    let delay: Double
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown = false

    func body(content: Content) -> some View {
        let hidden = active && !shown && !reduceMotion
        content
            .scaleEffect(hidden ? 0.05 : 1, anchor: .bottom)
            .opacity(hidden ? 0 : 1)
            .onAppear {
                guard active, !reduceMotion else { return }
                withAnimation(.spring(response: 0.6, dampingFraction: 0.6).delay(delay)) { shown = true }
            }
    }
}
