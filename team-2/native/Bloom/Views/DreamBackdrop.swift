import BloomCore
import SwiftUI

/// The dreamy garden, the same picture as the web's (app/src/lib/garden-art/dream.ts): a pastel sky down to the
/// horizon, the sun or moon where it is at this time of day, and a pale plain the flowers grow on. The sky and plain
/// stretch to fit; the sun and moon keep their shape. Callers keep their flowers below `horizon`, so none stands
/// against the sky. Images in Assets.xcassets/Garden.
struct DreamBackdrop: View {
    /// Where the sky meets the plain, from the top
    var horizon: CGFloat
    /// The sun and moon; small cards with a title over the sky leave them out
    var lights = true
    /// Show the sky at this time instead of now, e.g. 08:00 for the morning note
    var at: Date? = nil
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .top) {
                Image("dream-plain")
                    .resizable()
                    .frame(width: geo.size.width, height: max(0, geo.size.height - horizon))
                    .offset(y: horizon)
                Image("dream-sky")
                    .resizable()
                    .frame(width: geo.size.width, height: horizon)
                if lights { SkyLights(width: geo.size.width, height: horizon, at: at) }
            }
            .frame(width: geo.size.width, height: geo.size.height, alignment: .top)
        }
        // In dark mode a night layer covers the pastel picture, strong enough that light text on it stays at
        // 4.5:1 or more (Contrast.darkScrim, tested in BloomCore). Fading the picture to half left text illegible.
        .overlay {
            if scheme == .dark { Color.paper.opacity(Contrast.darkScrim) }
        }
        .accessibilityHidden(true)
    }
}

/// The sun by day and the moon by night, rising on the left and setting on the right (skyLights in BloomCore).
/// They move on every minute, or stay where they are at a fixed time.
private struct SkyLights: View {
    let width: CGFloat
    let height: CGFloat
    var at: Date? = nil

    var body: some View {
        TimelineView(.everyMinute) { context in
            let now = skyLights(at: at ?? context.date)
            ZStack(alignment: .topLeading) {
                if let sun = now.sun { light("dream-sun", size: 60, at: sun) }
                if let moon = now.moon { light("dream-moon", size: 80, at: moon) }
            }
            .frame(width: width, height: height, alignment: .topLeading)
        }
    }

    private func light(_ image: String, size: CGFloat, at spot: SkyLight) -> some View {
        Image(image)
            .resizable()
            .frame(width: size, height: size)
            .position(x: width * spot.x, y: height * spot.y)
            .opacity(spot.opacity)
    }
}
