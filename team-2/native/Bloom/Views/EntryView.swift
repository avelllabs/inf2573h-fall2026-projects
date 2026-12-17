import BloomCore
import SwiftUI

/// The first screen: what Bloom is, then sign in or look around the demo garden
struct EntryView: View {
    @Environment(GardenStore.self) private var store

    private struct Flower {
        let idea: Idea
        let state: PlantState
        let width: CGFloat
    }

    /// Fixed ids, so the same three flower shapes show every time
    private static let flowers: [Flower] = [("entry-a", PetalColor.blush, 84.0), ("entry-b", .butter, 112.0), ("entry-c", .periwinkle, 92.0)].map { id, color, width in
        var idea = Idea(id: id, title: "", note: "", color: color, createdAt: .now)
        idea.raw["status"] = .string(IdeaStatus.bloomed.rawValue)
        return Flower(idea: idea, state: plantState(idea, steps: []), width: width)
    }

    var body: some View {
        // Fits on one screen normally; scrolls only at the largest text sizes
        ViewThatFits(in: .vertical) {
            page
            ScrollView { page }.background(Color.cobalt.ignoresSafeArea(edges: .top))
        }
        .background(Color.paper)
        .environment(\.colorScheme, .light)
    }

    private var page: some View {
        VStack(spacing: 0) {
            // The cobalt reaches up under the status bar (RootView makes its clock and battery white here)
            // Caption above, flowers below, stacked so they never overlap at any text size
            VStack(spacing: 18) {
                Text("From someday\nto started.")
                    .font(BloomFont.hand(34, relativeTo: .title))
                    .multilineTextAlignment(.trailing)
                    .foregroundStyle(Color.onCobalt)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .trailing)
                    .padding(.top, 24)
                    .padding(.trailing, Layout.margin + 4)
                    .padding(.leading, Layout.margin)

                Spacer(minLength: 0)

                // Three of Bloom's own flowers in bloom, with room around them; none touches an edge
                HStack(alignment: .bottom, spacing: 18) {
                    ForEach(Self.flowers, id: \.idea.id) { flower in
                        PlantView(idea: flower.idea, state: flower.state, width: flower.width)
                    }
                }
                .padding(.bottom, 22)
                .accessibilityHidden(true)
            }
            .frame(minHeight: 300)
            .frame(maxHeight: .infinity)
            .background(Color.cobalt.ignoresSafeArea(edges: .top))

            VStack(alignment: .leading, spacing: 14) {
                Text("Bloom")
                    .font(BloomFont.hand(60))
                    .foregroundStyle(Color.ink)
                Text("A quiet place for unfinished ideas. Plant one, take a small step, watch it grow.")
                    .font(.title3)
                    .foregroundStyle(Color.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.bottom, 14)

                Button {
                    Task { await store.signInWithGoogle() }
                } label: {
                    HStack(spacing: 8) {
                        if store.signingIn { ProgressView().tint(Color.onCobalt) }
                        Text(store.signingIn ? "Signing in…" : "Continue with Google")
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(store.signingIn || !AppConfig.cloudConfigured)

                Button {
                    store.startDemo()
                } label: {
                    Text("Try the demo garden").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .controlSize(.large)

                if let error = store.signInError {
                    Text(error)
                        .font(.footnote)
                        .foregroundStyle(Color.due)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Text(AppConfig.cloudConfigured
                     ? "Your garden is the same one as on the web. The demo needs no account and isn't saved."
                     : "Google sign-in isn't set up in this build. The demo needs no account and isn't saved.")
                    .font(.footnote)
                    .foregroundStyle(Color.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, Layout.margin + 4)
            .padding(.top, 28)
            .padding(.bottom, 20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.paper)
        }
        .background(Color.paper)
    }
}
