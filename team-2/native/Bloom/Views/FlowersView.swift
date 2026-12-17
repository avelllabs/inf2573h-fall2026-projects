import BloomCore
import SwiftUI

/// Opens the album, from the Garden tab's "Your flowers" button
struct FlowersRoute: Hashable {}

/// The album: every kind of flower, each pressed on its own page with a strip of tape, the same as the web's
/// garden/flowers page. The first five are there from the start; each idea that blooms finds the next one (Flowers in
/// BloomCore). Ones still to find are a faint pencil ghost on a dashed page.
struct FlowersView: View {
    @Environment(GardenStore.self) private var store

    private struct Page: Identifiable {
        let kind: String
        var found: FoundFlower? = nil
        var start = false
        var toGo = 0
        var id: String { kind }
    }

    var body: some View {
        let found = foundFlowers(store.ideas)
        // The newest finds first, then the five from the start, then the ones still to find, in the order they come
        let pages = found.reversed().map { Page(kind: $0.kind, found: $0) }
            + Flowers.first.map { Page(kind: $0, start: true) }
            + Flowers.found.dropFirst(found.count).enumerated().map { Page(kind: $1, toGo: $0 + 1) }
        let next = found.count < Flowers.found.count ? Flowers.found[found.count] : nil

        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                PageTitle(title: "Your flowers", eyebrow: "\(Flowers.first.count + found.count) of \(Flowers.all.count) found")
                Text("Every idea you bring into bloom finds a new kind of flower. Each idea you plant grows one of your flowers, picked at random.")
                    .font(.subheadline)
                    .foregroundStyle(Color.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                NextFlower(next: next, closest: closest)
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)], spacing: 24) {
                    ForEach(Array(pages.enumerated()), id: \.element.id) { index, page in
                        sheet(page, index: index)
                    }
                }
                .padding(.top, 10)
            }
            .padding(.horizontal, Layout.margin)
            .padding(.bottom, 40)
        }
        .background(Color.paper)
        .toolbarTitleDisplayMode(.inline)
    }

    /// The growing idea nearest to blooming: the most of its steps done
    private var closest: (idea: Idea, done: Int, total: Int)? {
        store.ideas.filter { $0.status == .growing }
            .map { (idea: $0, done: store.state(of: $0).done, total: store.doc.steps(for: $0.id).count) }
            .filter { $0.total > 0 }
            .max { a, b in
                let fa = Double(a.done) / Double(a.total), fb = Double(b.done) / Double(b.total)
                return fa != fb ? fa < fb : a.done < b.done
            }
    }

    /// Strips of tape, a different colour and tilt on each page
    private static let tapes: [UInt32] = [0xf4c9d4, 0xc9d9c2, 0xcdd3f3, 0xf6dfb3, 0xdcd2f0]

    private func sheet(_ page: Page, index: Int) -> some View {
        let locked = page.toGo > 0
        let detail = page.found.map { "Found \($0.at.formatted(.dateTime.month(.abbreviated).day()))" }
            ?? (page.start ? "From the start" : page.toGo == 1 ? "Your next bloom" : "Bloom \(page.toGo) more ideas")
        return VStack(spacing: 4) {
            FlowerArt(kind: page.kind, width: 96, ghost: locked)
                .frame(height: 136, alignment: .bottom)
                .padding(.bottom, 4)
            Text(Flowers.name(page.kind))
                .font(BloomFont.hand(24, relativeTo: .title3))
                .foregroundStyle(locked ? Color.muted : Color.ink)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
            Text(detail)
                .font(.caption)
                .foregroundStyle(Color.ink2)
            if let by = page.found?.by {
                Text("when “\(by.title)” bloomed")
                    .font(.caption)
                    .foregroundStyle(Color.muted)
                    .multilineTextAlignment(.center)
                    .lineLimit(2)
            }
        }
        .padding(.top, 26)
        .padding(.horizontal, 12)
        .padding(.bottom, 14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .background {
            if locked {
                RoundedRectangle(cornerRadius: 8).strokeBorder(Color.line, style: StrokeStyle(lineWidth: 1.5, dash: [5, 4]))
            } else {
                RoundedRectangle(cornerRadius: 8).fill(Color.card)
                    .shadow(color: Color.ink.opacity(0.06), radius: 8, y: 4)
            }
        }
        .overlay(alignment: .top) {
            if !locked {
                RoundedRectangle(cornerRadius: 2)
                    .fill(Color(UIColor(hex: Self.tapes[index % Self.tapes.count])).opacity(0.7))
                    .frame(width: 58, height: 16)
                    .rotationEffect(.degrees(Double(index % 3) * 3 - 4))
                    .offset(y: -8)
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// What comes next: the flower the next bloom finds, and the idea closest to blooming, with a way to open it
private struct NextFlower: View {
    let next: String?
    let closest: (idea: Idea, done: Int, total: Int)?

    var body: some View {
        HStack(alignment: .center, spacing: 14) {
            if let next {
                // In its own colours, so it's easy to see what's coming
                FlowerArt(kind: next, width: 58)
                VStack(alignment: .leading, spacing: 4) {
                    Text("Next: \(Flowers.name(next))")
                        .font(.headline)
                        .foregroundStyle(Color.ink)
                    Text(closest.map { "Found when your next idea blooms. Closest: “\($0.idea.title)”, \($0.done) of \($0.total) steps done." }
                         ?? "Found when your next idea blooms. Plant one with + below.")
                        .font(.subheadline)
                        .foregroundStyle(Color.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                    if let closest {
                        NavigationLink(value: IdeaRoute(id: closest.idea.id)) { Text("Open this idea") }
                            .buttonStyle(.borderedProminent)
                            .buttonBorderShape(.capsule)
                            .padding(.top, 6)
                    }
                }
            } else {
                VStack(alignment: .leading, spacing: 4) {
                    Text("All \(Flowers.all.count) found")
                        .font(.headline)
                        .foregroundStyle(Color.ink)
                    Text("Every idea you plant grows one of them.")
                        .font(.subheadline)
                        .foregroundStyle(Color.ink2)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(16)
        .background(Color.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Color.line))
    }
}
