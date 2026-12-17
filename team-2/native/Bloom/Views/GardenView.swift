import BloomCore
import SwiftUI

/// What the garden page shows: your growing ideas, the ones in bloom, or the garden you grow with friends
enum GardenSection: Hashable { case growing, bloomed, together }

/// The garden: one flower per idea, growing ones or the ones in bloom, and Together, grown with friends
struct GardenView: View {
    @Environment(GardenStore.self) private var store
    @State private var showing: GardenSection = .growing

    var body: some View {
        IdeaNavigationStack(tab: .garden) {
            GardenContent(showing: $showing)
        }
    }
}

private struct GardenContent: View {
    @Environment(GardenStore.self) private var store
    @Environment(Navigator.self) private var navigator
    @Environment(\.openIdea) private var openIdea
    @Binding var showing: GardenSection
    @State private var albumPath = false

    var body: some View {
            ScrollView {
              VStack(spacing: 18) {
                VStack(alignment: .leading, spacing: 22) {
                    HStack(alignment: .bottom, spacing: 12) {
                        PageTitle(title: "Garden", eyebrow: summary)
                        AlbumButton(found: Flowers.first.count + foundFlowers(store.ideas).count)
                    }

                    Picker("Show", selection: $showing) {
                        Text("Growing").tag(GardenSection.growing)
                        Text("Bloomed").tag(GardenSection.bloomed)
                        Text("Together").tag(GardenSection.together)
                    }
                    .pickerStyle(.segmented)
                }
                .padding(.horizontal, Layout.margin)

                if showing == .together {
                    TogetherView()
                        .padding(.horizontal, Layout.margin)
                        .padding(.bottom, 40)
                } else {
                let status: IdeaStatus = showing == .bloomed ? .bloomed : .growing
                let ideas = store.ideas.filter { $0.status == status }
                    .sorted { ($0.lastWateredAt ?? $0.createdAt) > ($1.lastWateredAt ?? $1.createdAt) }
                GardenGround(items: ideas,
                             empty: showing == .growing ? "Nothing growing yet. Tap + to plant an idea."
                                                        : "Nothing has bloomed yet. It blooms when you say it's done.") { idea in
                    let state = store.state(of: idea)
                    let steps = store.doc.steps(for: idea.id).count
                    NavigationLink(value: IdeaRoute(id: idea.id)) {
                        GardenPlant(idea: idea, state: state, caption: steps > 0 ? "\(state.label) · \(state.done) of \(steps)" : state.label)
                    }
                    .buttonStyle(.plain)
                }
                    .padding(.top, 4)
                }
              }
            }
            .background(Color.paper)
            .toolbarTitleDisplayMode(.inline)
            .animation(.snappy, value: showing)
            .onChange(of: navigator.gardenSection, initial: true) { _, section in
                guard let section else { return }
                showing = section
                navigator.gardenSection = nil
            }
            .navigationDestination(isPresented: $albumPath) { FlowersView() }
            .task(id: navigator.pendingAlbum) {
                guard navigator.pendingAlbum else { return }
                navigator.pendingAlbum = false
                // after the idea's own page has closed
                try? await Task.sleep(for: .milliseconds(450))
                albumPath = true
            }
            .task(id: navigator.pendingIdea) {
                guard let id = navigator.pendingIdea else { return }
                navigator.pendingIdea = nil
                if let idea = store.idea(id) { showing = idea.status == .bloomed ? .bloomed : .growing }
                openIdea?(id)
            }
    }

    private var summary: String {
        let growing = store.ideas.filter { $0.status == .growing }.count
        let bloomed = store.ideas.filter { $0.status == .bloomed }.count
        return "\(growing) growing · \(bloomed) bloomed"
    }
}

/// The way into the flower album, by the page title: how many kinds are found
private struct AlbumButton: View {
    let found: Int

    var body: some View {
        NavigationLink(value: FlowersRoute()) {
            HStack(spacing: 6) {
                FlowerArt(kind: "cosmos", width: 16)
                    .frame(height: 20)
                Text("Your flowers").fontWeight(.semibold)
                Text("\(found)/\(Flowers.all.count)").foregroundStyle(Color.muted).monospacedDigit()
            }
            .font(.subheadline)
        }
        .toolbarCapsule()
        .fixedSize()
        .padding(.bottom, 6)
        .accessibilityLabel("Your flowers, \(found) of \(Flowers.all.count) found")
    }
}

/// The garden as a landscape: the dreamy sky behind, and the ideas planted in rows of three and two on the plain,
/// the most recently watered first. Every flower is the same size, with its name in dark ink underneath so it
/// reads clearly on the grass. Tapping one opens the idea and its journey.
/// The items come in the order to plant them; each cell is a flower (`GardenPlant`) and what tapping it does.
/// Your own garden and a team garden both use it.
struct GardenGround<Item: Identifiable, Cell: View>: View {
    let items: [Item]
    let empty: String
    @ViewBuilder let cell: (Item) -> Cell
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    /// Rows of three, then two in the gaps, in the order given
    private var rows: [[Item]] {
        let wide = dynamicTypeSize.isAccessibilitySize ? 2 : 3
        let front = items
        var chunks: [[Item]] = [], i = 0, row = 0
        while i < front.count {
            let room = row % 2 == 0 ? wide : max(1, wide - 1)
            chunks.append(Array(front[i..<min(i + room, front.count)]))
            i += room
            row += 1
        }
        return chunks
    }

    var body: some View {
        Group {
            if items.isEmpty {
                Text(empty)
                    .font(.subheadline)
                    .foregroundStyle(Color.ink2)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 32)
                    .padding(.top, 70)
            } else {
                VStack(spacing: 14) {
                    ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                        HStack(alignment: .top, spacing: 0) {
                            ForEach(row) { item in
                                cell(item)
                                    .containerRelativeFrame(.horizontal, count: 6, span: 2, spacing: 0)
                            }
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
            }
        }
        .padding(.top, 104)
        .padding(.bottom, 110)
        .frame(maxWidth: .infinity, minHeight: 480, alignment: .top)
        // The horizon sits above the first row, so every flower stands on the plain, never against the sky
        .background(alignment: .top) { DreamBackdrop(horizon: 112) }
        .clipShape(UnevenRoundedRectangle(topLeadingRadius: 32, topTrailingRadius: 32, style: .continuous))
    }
}

/// One idea in the garden: its flower, its name in dark ink underneath (no box),
/// then how far along it is. Both lines are ink colours, never green on green, so they pass contrast checks.
struct GardenPlant: View {
    let idea: Idea
    let state: PlantState
    /// How far along it is, under the name
    let caption: String
    /// Whose flower it is, in a team garden
    var who: String? = nil

    private let width: CGFloat = 100

    var body: some View {
        VStack(spacing: 6) {
            PlantView(idea: idea, state: state, width: width)
                .gentleSway(seed: stableHash(idea.id))
                .frame(height: width * PlantView.box.height / PlantView.box.width, alignment: .bottom)
            VStack(spacing: 2) {
                Text(idea.title)
                    .font(.footnote.weight(.medium))
                    .foregroundStyle(Color.ink)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                if let who {
                    Text(who).font(.caption.weight(.semibold)).foregroundStyle(Color.cobalt)
                }
                Text(caption)
                    .font(.caption)
                    .foregroundStyle(Color.ink2)
            }
        }
        .padding(.horizontal, 10)
        .padding(.bottom, 10)
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint("Opens the idea and its journey")
    }
}

extension View {
    /// The same capsule as a toolbar button (Today's Materials): Liquid Glass with the app's accent colour on iOS 26,
    /// and a light capsule with a hairline edge before that, so buttons beside a page title match the toolbar's
    @ViewBuilder
    func toolbarCapsule() -> some View {
        if #available(iOS 26.0, *) {
            buttonStyle(.glass).buttonBorderShape(.capsule)
        } else {
            buttonStyle(.plain)
                .foregroundStyle(Color.accentColor)
                .padding(.horizontal, 14)
                .padding(.vertical, 8)
                .background(Color.card, in: Capsule())
                .overlay(Capsule().stroke(Color.line, lineWidth: 0.5))
        }
    }
}
