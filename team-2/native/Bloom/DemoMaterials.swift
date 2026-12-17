import BloomCore
import SwiftUI
import UIKit

/// The shelf for the live demo (You → Developer tools → Load demo data): a few photos and a PDF drawn here on the
/// phone, plus notes, filed under the sample ideas. They go through the same `addMaterial` as anything you add,
/// so in the cloud the files are uploaded to your own storage. Fixed ids, so loading again doesn't add copies.
@MainActor
enum DemoMaterials {
    private struct Item {
        let id: String
        let ideaId: String?
        let name: String
        let daysAgo: Double
        let tags: [String]
        let kind: Kind
        enum Kind { case photo(AnyView), pdf([String]), note(String) }
    }

    /// Adds whatever isn't on the shelf yet, one at a time, oldest first
    static func load(into store: GardenStore) async {
        let have = Set(store.doc.materials.map(\.id))
        for item in items where !have.contains(item.id) {
            let created = Date.now.addingTimeInterval(-item.daysAgo * 86_400)
            switch item.kind {
            case .note(let text):
                var m = Material(id: item.id, ideaId: item.ideaId, name: noteName(text), type: "text/plain",
                                 size: text.utf8.count, createdAt: created, kind: .note, note: text)
                m.tags = item.tags
                try? await store.addMaterial(m, file: nil)
            case .photo(let view):
                guard let data = render(view)?.jpegData(compressionQuality: 0.85) else { continue }
                let file = FileManager.default.temporaryDirectory.appending(path: "\(item.id).jpg")
                guard (try? data.write(to: file)) != nil else { continue }
                var m = Material(id: item.id, ideaId: item.ideaId, name: item.name, type: "image/jpeg",
                                 size: data.count, createdAt: created, kind: .file)
                m.tags = item.tags
                try? await store.addMaterial(m, file: file)
            case .pdf(let pages):
                let data = pdf(pages)
                let file = FileManager.default.temporaryDirectory.appending(path: "\(item.id).pdf")
                guard (try? data.write(to: file)) != nil else { continue }
                var m = Material(id: item.id, ideaId: item.ideaId, name: item.name, type: "application/pdf",
                                 size: data.count, createdAt: created, kind: .file)
                m.tags = item.tags
                try? await store.addMaterial(m, file: file)
            }
        }
    }

    private static var items: [Item] {
        [
            Item(id: "demo-m-lake", ideaId: "s-zine", name: "Lake walk sketch.jpg", daysAgo: 8, tags: ["reference"],
                 kind: .photo(AnyView(LakeSketch()))),
            Item(id: "demo-m-zine-plan", ideaId: "s-zine", name: "Zine page plan.pdf", daysAgo: 6, tags: ["plan"],
                 kind: .pdf([
                    "Lake zine: page plan\n\n1. Cover: the pier at 7 am\n2. The heron that is always there\n3. Map of the loop, 4.2 km\n4. Things people left on the benches",
                    "5. Ice on the reeds\n6. A list of every dog I met\n7. Back cover: the lake at dusk\n\nPrint: two colours, blue and fluorescent pink, A6 folded.",
                 ])),
            Item(id: "demo-m-swatches", ideaId: "s-riso", name: "Riso ink swatches.jpg", daysAgo: 4, tags: ["colour"],
                 kind: .photo(AnyView(Swatches(title: "Riso inks", colours: [
                    (0x3255A4, "Blue"), (0xFF48B0, "Fluorescent pink"), (0xFFE800, "Yellow"),
                    (0x00838A, "Teal"), (0xFF6C2F, "Orange"), (0x000000, "Black"),
                 ])))),
            Item(id: "demo-m-studio", ideaId: "s-riso", name: "", daysAgo: 3.5, tags: ["info"],
                 kind: .note("Studio hours: Tue and Thu 6 to 9 pm, Sat 10 to 4. Ask about the two-colour workshop and whether I can bring my own paper.")),
            Item(id: "demo-m-cat", ideaId: "s-cat", name: "", daysAgo: 4.5, tags: ["ideas"],
                 kind: .note("Cat portraits: asleep on the windowsill, chasing the string, the morning stretch, grumpy at the vet. Gouache, 5 by 7 each.")),
            Item(id: "demo-m-flowers", ideaId: "s-cat", name: "Flower studies.jpg", daysAgo: 2, tags: ["reference"],
                 kind: .photo(AnyView(FlowerStudies()))),
            Item(id: "demo-m-yarn", ideaId: "s-knit", name: "Yarn colours for Mia.jpg", daysAgo: 12, tags: ["colour"],
                 kind: .photo(AnyView(Swatches(title: "Yarn for Mia", colours: [
                    (0xC8553D, "Rust"), (0xF2D0A4, "Oat"), (0x588B8B, "Sea green"), (0x8E5572, "Plum"),
                 ])))),
            Item(id: "demo-m-gift", ideaId: nil, name: "", daysAgo: 1, tags: ["ideas"],
                 kind: .note("Gift ideas for Mia: the scarf, a riso print of the lake, a loaf of sourdough.")),
            Item(id: "demo-m-portfolio", ideaId: "s-site", name: "", daysAgo: 2.5, tags: ["plan"],
                 kind: .note("Portfolio: three case studies at most. Lead with the Bloom study, then the poster series. One page about me.")),
            Item(id: "demo-m-starter", ideaId: "s-bread", name: "", daysAgo: 30, tags: ["recipe"],
                 kind: .note("Starter: 50 g flour and 50 g water every morning. Bake day: mix at 9, shape at 4, bake the next morning at 250 °C.")),
        ]
    }

    private static func render(_ view: AnyView) -> UIImage? {
        let renderer = ImageRenderer(content: view.frame(width: 600, height: 450).environment(\.colorScheme, .light))
        renderer.scale = 2
        return renderer.uiImage
    }

    /// A simple A5 PDF, one block of text per page
    private static func pdf(_ pages: [String]) -> Data {
        let bounds = CGRect(x: 0, y: 0, width: 420, height: 595)
        return UIGraphicsPDFRenderer(bounds: bounds).pdfData { context in
            for text in pages {
                context.beginPage()
                let style = NSMutableParagraphStyle()
                style.lineSpacing = 6
                (text as NSString).draw(in: bounds.insetBy(dx: 40, dy: 50), withAttributes: [
                    .font: UIFont.systemFont(ofSize: 15),
                    .foregroundColor: UIColor(red: 0.12, green: 0.16, blue: 0.35, alpha: 1),
                    .paragraphStyle: style,
                ])
            }
        }
    }
}

private extension Color {
    init(rgb: UInt32) {
        self.init(red: Double(rgb >> 16 & 255) / 255, green: Double(rgb >> 8 & 255) / 255, blue: Double(rgb & 255) / 255)
    }
}

/// A lake at morning: sky, sun, hills and water, in soft flat colour
private struct LakeSketch: View {
    var body: some View {
        ZStack(alignment: .bottom) {
            LinearGradient(colors: [Color(rgb: 0xF6D6C8), Color(rgb: 0xDCE4F7)], startPoint: .top, endPoint: .bottom)
            Circle().fill(Color(rgb: 0xF7B267)).frame(width: 90).offset(x: 140, y: -250)
            Ellipse().fill(Color(rgb: 0x9DB8A0)).frame(width: 520, height: 220).offset(x: -150, y: -120)
            Ellipse().fill(Color(rgb: 0x7FA287)).frame(width: 480, height: 200).offset(x: 180, y: -110)
            Rectangle().fill(LinearGradient(colors: [Color(rgb: 0x7C9CD8), Color(rgb: 0x4F6FB5)], startPoint: .top, endPoint: .bottom))
                .frame(height: 170)
            VStack(spacing: 14) {
                ForEach(0..<4) { i in
                    Capsule().fill(.white.opacity(0.45)).frame(width: CGFloat(120 + i * 40), height: 3)
                        .offset(x: CGFloat(i % 2 == 0 ? -60 : 70))
                }
            }
            .padding(.bottom, 50)
        }
    }
}

/// Colour swatches with their names, like a page of ink or yarn samples
private struct Swatches: View {
    let title: String
    let colours: [(UInt32, String)]

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text(title).font(.system(size: 30, weight: .bold)).foregroundStyle(Color(rgb: 0x1E2A5A))
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 16), count: 3), spacing: 16) {
                ForEach(colours, id: \.1) { colour in
                    VStack(alignment: .leading, spacing: 6) {
                        RoundedRectangle(cornerRadius: 14).fill(Color(rgb: colour.0)).frame(height: 110)
                        Text(colour.1).font(.system(size: 16, weight: .medium)).foregroundStyle(Color(rgb: 0x4A5280))
                    }
                }
            }
            Spacer(minLength: 0)
        }
        .padding(32)
        .background(Color(rgb: 0xFBF8F2))
    }
}

/// A page of flower studies, from the app's own flower drawings
private struct FlowerStudies: View {
    var body: some View {
        HStack(alignment: .bottom, spacing: 20) {
            ForEach(["cosmos", "aster", "bellflower", "dandelion"], id: \.self) { kind in
                FlowerArt(kind: kind, width: 115)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(rgb: 0xF5EFE4))
    }
}
