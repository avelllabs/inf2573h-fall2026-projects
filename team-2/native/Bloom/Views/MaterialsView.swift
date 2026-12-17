import BloomCore
import SwiftUI

/// Opens the Materials shelf from inside a tab, like an idea's page
struct MaterialsRoute: Hashable {}

/// The Materials shelf, as on the web: everything saved, newest first, with buttons to add more, then the kinds
/// (Photos, Videos, Text, Audio) and an idea and tag filter. It's the same shelf as the web's, so a photo taken
/// here shows up on the computer and the other way round.
struct MaterialsView: View {
    @Environment(GardenStore.self) private var store
    @State private var kind: MediaKind?
    @State private var ideaFilter: IdeaFilter = .all
    @State private var tag: String?
    @State private var viewing: MaterialRef?

    enum IdeaFilter: Hashable {
        case all, loose
        case idea(String)
    }

    var body: some View {
        let all = store.materials
        let narrowed = all.filter { m in
            switch ideaFilter {
            case .all: return true
            case .loose: return m.ideaId == nil
            case .idea(let id): return m.ideaId == id
            }
        }
        .filter { m in tag.map { m.tags.contains($0) } ?? true }
        let shown = kind.map { k in narrowed.filter { $0.mediaKind == k } } ?? narrowed
        let titles = Dictionary(store.ideas.map { ($0.id, $0.title) }, uniquingKeysWith: { a, _ in a })

        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                VStack(alignment: .leading, spacing: 8) {
                    PageTitle(title: "Materials", eyebrow: "\(all.count) saved")
                    Text("A shelf for good finds: photos, videos, notes, PDFs and voice memos. Keep them loose or file them under an idea.")
                        .foregroundStyle(Color.ink2)
                        .fixedSize(horizontal: false, vertical: true)
                    if store.isCloud {
                        Label("The same shelf as on the web", systemImage: "laptopcomputer.and.iphone")
                            .font(.footnote).foregroundStyle(Color.muted)
                    }
                }

                MaterialAddBar(ideaId: nil, style: .shelf)

                if !all.isEmpty {
                    filters(all: all, narrowed: narrowed)
                }

                if !shown.isEmpty {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 100), spacing: 12)], spacing: 18) {
                        ForEach(shown) { m in
                            Button { viewing = MaterialRef(id: m.id) } label: {
                                MaterialGridItem(material: m, ideaTitle: m.ideaId.flatMap { titles[$0] })
                            }
                            .buttonStyle(.plain)
                        }
                    }
                } else {
                    Text(emptyText(hasAny: !all.isEmpty))
                        .foregroundStyle(Color.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(20)
                        .card()
                }
            }
            .padding(.horizontal, Layout.margin)
            .padding(.top, 4)
            .padding(.bottom, 40)
            .animation(.snappy, value: shown.map(\.id))
        }
        .background(Color.paper)
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await store.refreshFromCloud() }
        .sheet(item: $viewing) { MaterialViewer(materialId: $0.id) }
    }

    private var narrowing: Bool { ideaFilter != .all || tag != nil }

    private func emptyText(hasAny: Bool) -> String {
        if narrowing { return "Nothing here with these filters. Clear them to see everything." }
        switch kind {
        case .photo: return "No photos yet. Add some with Photos & files."
        case .video: return "No videos yet. Add one with Photos & files."
        case .text: return "No notes or PDFs yet. Write a note, or add a PDF."
        case .audio: return "No audio yet. Record a voice memo, or add a sound file."
        case nil: return hasAny ? "Nothing here yet." : "Your shelf is empty. Add a photo, a voice memo or a note above."
        }
    }

    // MARK: Filters

    @ViewBuilder
    private func filters(all: [Material], narrowed: [Material]) -> some View {
        let count = { (k: MediaKind?) in k.map { k in narrowed.filter { $0.mediaKind == k }.count } ?? narrowed.count }
        let filed = store.ideas.filter { idea in all.contains { $0.ideaId == idea.id } }
        let tags = store.doc.materialTags

        VStack(alignment: .leading, spacing: 12) {
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    pill("All", count(nil), on: kind == nil) { kind = nil }
                    pill("Photos", count(.photo), on: kind == .photo) { kind = .photo }
                    pill("Videos", count(.video), on: kind == .video) { kind = .video }
                    pill("Text", count(.text), on: kind == .text) { kind = .text }
                    pill("Audio", count(.audio), on: kind == .audio) { kind = .audio }
                }
                .padding(.vertical, 2)
            }
            .scrollIndicators(.hidden)
            .contentMargins(.horizontal, Layout.margin, for: .scrollContent)
            .padding(.horizontal, -Layout.margin)

            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    Menu {
                        Picker("Idea", selection: $ideaFilter) {
                            Text("All ideas").tag(IdeaFilter.all)
                            Text("Not filed").tag(IdeaFilter.loose)
                            ForEach(filed) { Text($0.title).tag(IdeaFilter.idea($0.id)) }
                        }
                    } label: {
                        HStack(spacing: 4) {
                            Text(ideaLabel(filed))
                            Image(systemName: "chevron.down").font(.caption2.weight(.bold))
                        }
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(ideaFilter == .all ? Color.ink : Color.onCobalt)
                        .padding(.horizontal, 14).padding(.vertical, 8)
                        .background(ideaFilter == .all ? Color.card : Color.cobalt, in: Capsule())
                    }
                    .accessibilityLabel("Idea: \(ideaLabel(filed))")

                    ForEach(tags, id: \.self) { t in
                        Button { tag = tag == t ? nil : t } label: {
                            Text("#\(t)")
                                .font(.subheadline)
                                .foregroundStyle(tag == t ? Color.onCobalt : Color.ink2)
                                .padding(.horizontal, 12).padding(.vertical, 8)
                                .background(tag == t ? Color.cobalt : Color.card, in: Capsule())
                                .tapArea(4)
                        }
                        .buttonStyle(.plain)
                        .accessibilityAddTraits(tag == t ? .isSelected : [])
                    }

                    if narrowing {
                        Button { ideaFilter = .all; tag = nil } label: {
                            Label("Clear", systemImage: "xmark").font(.subheadline.weight(.medium))
                        }
                        .buttonStyle(.bordered)
                        .tint(Color.ink2)
                    }
                }
                .padding(.vertical, 2)
            }
            .scrollIndicators(.hidden)
            .contentMargins(.horizontal, Layout.margin, for: .scrollContent)
            .padding(.horizontal, -Layout.margin)
        }
    }

    private func ideaLabel(_ filed: [Idea]) -> String {
        switch ideaFilter {
        case .all: return "All ideas"
        case .loose: return "Not filed"
        case .idea(let id): return filed.first { $0.id == id }?.title ?? store.idea(id)?.title ?? "An idea"
        }
    }

    private func pill(_ label: String, _ n: Int, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Text(label)
                Text("\(n)").foregroundStyle(on ? Color.onCobalt.opacity(0.8) : Color.muted)
            }
            .font(.subheadline.weight(on ? .semibold : .regular))
            .foregroundStyle(on ? Color.onCobalt : (n == 0 ? Color.muted : Color.ink))
            .padding(.horizontal, 14).padding(.vertical, 8)
            .background(on ? Color.cobalt : Color.card, in: Capsule())
            .tapArea(4)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// An idea's own materials: what's filed under it, and a button to add more
struct IdeaMaterialsSection: View {
    @Environment(GardenStore.self) private var store
    let ideaId: String
    @State private var viewing: MaterialRef?

    var body: some View {
        let mine = store.materials.filter { $0.ideaId == ideaId }
        VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "Materials", detail: mine.isEmpty ? nil : "\(mine.count)")
            VStack(alignment: .leading, spacing: 16) {
                if mine.isEmpty {
                    Text("Photos, PDFs, voice memos and notes for this idea.")
                        .foregroundStyle(Color.muted)
                } else {
                    ScrollView(.horizontal) {
                        HStack(spacing: 10) {
                            ForEach(mine) { m in
                                Button { viewing = MaterialRef(id: m.id) } label: {
                                    MaterialTile(material: m).frame(width: 96, height: 96)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                    .scrollIndicators(.hidden)
                    .contentMargins(.horizontal, 18, for: .scrollContent)
                    .padding(.horizontal, -18)
                }
                MaterialAddBar(ideaId: ideaId, style: .idea)
            }
            .padding(18)
            .card()
        }
        .sheet(item: $viewing) { MaterialViewer(materialId: $0.id) }
    }
}
