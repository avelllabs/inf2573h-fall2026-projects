import BloomCore
import SwiftUI

/// "Your idea buds": the moment after planting. A seed drops into the soil with a soft thud (and a tap you can
/// feel), the plant pushes up out of it, a little ring of petals scatters, then the words and Done fade in.
/// With Reduce Motion on, it simply shows the plant and the words.
struct BudMoment: View {
    @Environment(GardenStore.self) private var store
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let idea: Idea
    let message: String
    let onDone: () -> Void

    /// 0 nothing yet · 1 the seed falls · 2 the plant grows · 3 the words
    @State private var phase = 0
    @State private var burst = 0

    var body: some View {
        VStack(spacing: 22) {
            Spacer()
            ZStack(alignment: .bottom) {
                Ellipse()
                    .fill(Color(Palette.soil))
                    .frame(width: 170, height: 28)
                    .scaleEffect(x: phase >= 1 ? 1 : 0.6, y: 1)
                    .opacity(phase >= 1 ? 1 : 0)

                if phase == 1 {
                    Capsule()
                        .fill(Color(Palette.seed))
                        .frame(width: 13, height: 18)
                        .padding(.bottom, 10)
                        .transition(.asymmetric(insertion: .offset(y: -260).combined(with: .opacity), removal: .opacity))
                }

                if phase >= 2 {
                    PlantView(idea: idea, state: store.state(of: idea), width: 160)
                        .padding(.bottom, 4)
                        .transition(.scale(scale: 0.05, anchor: .bottom).combined(with: .opacity))
                }

                PetalBurst(color: Color(Palette.petal(idea.color)), trigger: burst)
                    .padding(.bottom, 150)
            }
            .frame(height: 260)
            .accessibilityHidden(true)

            VStack(spacing: 12) {
                Text("Your idea buds")
                    .font(BloomFont.hand(38, relativeTo: .title))
                    .foregroundStyle(Color.ink)
                    .accessibilityAddTraits(.isHeader)
                Text(message)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(Color.ink2)
                    .padding(.horizontal, Layout.margin)
            }
            .opacity(phase >= 3 ? 1 : 0)
            .offset(y: phase >= 3 ? 0 : 14)

            Spacer()
            Button(action: onDone) { Text("Done").frame(maxWidth: .infinity) }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .padding(.horizontal, Layout.margin)
                .padding(.bottom, 24)
                .opacity(phase >= 3 ? 1 : 0)
        }
        .frame(maxWidth: .infinity)
        .sensoryFeedback(.impact(weight: .light), trigger: phase == 2)
        .sensoryFeedback(.success, trigger: burst)
        .task { await run() }
    }

    private func run() async {
        let sound = !store.doc.soundOff
        if reduceMotion {
            phase = 3
            SoundEffects.play(.plant, enabled: sound)
            return
        }
        try? await Task.sleep(for: .milliseconds(200))
        withAnimation(.easeIn(duration: 0.5)) { phase = 1 }
        try? await Task.sleep(for: .milliseconds(520))
        // The seed lands
        SoundEffects.play(.plant, enabled: sound)
        try? await Task.sleep(for: .milliseconds(180))
        withAnimation(.spring(response: 0.7, dampingFraction: 0.62)) { phase = 2 }
        try? await Task.sleep(for: .milliseconds(450))
        burst += 1
        try? await Task.sleep(for: .milliseconds(350))
        withAnimation(.easeOut(duration: 0.45)) { phase = 3 }
    }
}

/// Ten little petals flying out from where the flower opens, then fading
struct PetalBurst: View {
    let color: Color
    let trigger: Int

    private struct Flight { var distance: CGFloat = 0; var opacity: Double = 0 }

    var body: some View {
        ZStack {
            ForEach(0..<10, id: \.self) { i in
                let angle = Double(i) / 10 * 2 * .pi - .pi / 2
                Ellipse()
                    .fill(i.isMultiple(of: 2) ? color : Color.blushDeep)
                    .frame(width: 8, height: 12)
                    .rotationEffect(.radians(angle + .pi / 2))
                    .keyframeAnimator(initialValue: Flight(), trigger: trigger) { view, flight in
                        view
                            .offset(x: cos(angle) * flight.distance, y: sin(angle) * flight.distance)
                            .opacity(flight.opacity)
                    } keyframes: { _ in
                        KeyframeTrack(\.distance) {
                            CubicKeyframe(10, duration: 0.01)
                            CubicKeyframe(84, duration: 0.8)
                        }
                        KeyframeTrack(\.opacity) {
                            LinearKeyframe(1, duration: 0.05)
                            LinearKeyframe(1, duration: 0.35)
                            LinearKeyframe(0, duration: 0.45)
                        }
                    }
            }
        }
    }
}
