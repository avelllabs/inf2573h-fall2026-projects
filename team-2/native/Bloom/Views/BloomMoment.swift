import BloomCore
import SwiftUI

/// The moment an idea is marked bloomed: the flower opens full screen with a few drifting petals and a success
/// haptic, then "See it in your garden" or "Stay here". When the bloom finds a new kind of flower, a note says which,
/// with "See your flowers". With Reduce Motion it's a still, calm frame.
struct BloomMoment: View {
    @Environment(GardenStore.self) private var store
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let idea: Idea
    let onGarden: () -> Void
    var onFlowers: () -> Void = {}
    let onStay: () -> Void

    @State private var open = false
    /// The bud has opened into the flower
    @State private var opened = false
    @State private var burst = 0

    var body: some View {
        ZStack {
            Color.paper.ignoresSafeArea()
            if !reduceMotion { Petals(color: Color(Palette.petal(idea.color)), falling: opened) }

            // Each bloom finds a new kind of flower, until all of them are found
            let found = foundBy(store.ideas, ideaId: idea.id)
            VStack(spacing: found == nil ? 26 : 18) {
                Spacer()
                let full = store.state(of: idea)
                ZStack {
                    PlantView(idea: idea, state: opened || reduceMotion ? full : PlantState(stage: .bud, done: full.done, resting: false), width: found == nil ? 190 : 150)
                        .id(opened || reduceMotion)
                        .transition(.scale(scale: 0.86, anchor: .bottom).combined(with: .opacity))
                    PetalBurst(color: Color(Palette.petal(idea.color)), trigger: burst)
                        .offset(y: -40)
                }
                .scaleEffect(open || reduceMotion ? 1 : 0.55, anchor: .bottom)
                .opacity(open || reduceMotion ? 1 : 0)
                .padding(30)
                VStack(spacing: 10) {
                    Text("In bloom")
                        .font(BloomFont.hand(46, relativeTo: .largeTitle))
                        .foregroundStyle(Color.cobalt)
                    Text(idea.title)
                        .font(.title3.weight(.semibold))
                        .foregroundStyle(Color.ink)
                        .multilineTextAlignment(.center)
                    Text("You took it from someday to started, and all the way to done.")
                        .foregroundStyle(Color.ink2)
                        .multilineTextAlignment(.center)
                }
                .padding(.horizontal, Layout.margin + 8)
                .opacity(opened || reduceMotion ? 1 : 0)
                .offset(y: opened || reduceMotion ? 0 : 12)
                if let found {
                    HStack(spacing: 12) {
                        FlowerArt(kind: found.kind, width: 40)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("New flower found: \(Flowers.name(found.kind))")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(Color.ink)
                            Text("It’s pressed in your album, and it can grow from the next ideas you plant.")
                                .font(.footnote)
                                .foregroundStyle(Color.ink2)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(14)
                    .background(Color.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .padding(.horizontal, Layout.margin)
                    .opacity(opened || reduceMotion ? 1 : 0)
                    .accessibilityElement(children: .combine)
                }
                Spacer()
                VStack(spacing: 12) {
                    Button(action: onGarden) { Text("See it in your garden").frame(maxWidth: .infinity) }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.large)
                    if found != nil {
                        Button(action: onFlowers) { Text("See your flowers").frame(maxWidth: .infinity) }
                            .buttonStyle(.bordered)
                            .controlSize(.large)
                    }
                    Button(action: onStay) { Text("Stay here").frame(maxWidth: .infinity) }
                        .buttonStyle(.bordered)
                        .controlSize(.large)
                }
                .padding(.horizontal, Layout.margin)
                .padding(.bottom, 20)
            }
        }
        .sensoryFeedback(.success, trigger: burst)
        .task {
            SoundEffects.play(.bloom, enabled: !store.doc.soundOff)
            if reduceMotion { open = true; opened = true; return }
            // The bud rises with the swell, and opens on the first note of the chime
            withAnimation(.spring(duration: 0.8, bounce: 0.3)) { open = true }
            try? await Task.sleep(for: .milliseconds(620))
            withAnimation(.spring(duration: 0.7, bounce: 0.45)) { opened = true }
            burst += 1
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("\(idea.title) is in bloom")
    }
}

/// A handful of petals drifting down, in the flower's own colour
private struct Petals: View {
    let color: Color
    let falling: Bool

    var body: some View {
        GeometryReader { geo in
            ForEach(0..<14, id: \.self) { i in
                let x = geo.size.width * CGFloat((i * 37 % 100)) / 100
                Ellipse()
                    .fill(color.opacity(0.75))
                    .frame(width: 12, height: 20)
                    .rotationEffect(.degrees(Double(i * 47 % 360) + (falling ? 120 : 0)))
                    .position(x: x, y: falling ? geo.size.height * (0.55 + CGFloat(i % 5) * 0.09) : -60)
                    .opacity(falling ? 1 : 0)
                    .animation(.easeOut(duration: 2.4).delay(Double(i) * 0.08), value: falling)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
