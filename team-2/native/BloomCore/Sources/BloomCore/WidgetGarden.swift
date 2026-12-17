import Foundation

/// What the home-screen widgets show of a garden: the counts and the first few growing flowers.
/// The app writes it into the shared App Group folder whenever the garden changes; the widget reads it.
/// The widget draws the sample garden when there's nothing to read (no App Group, or no one signed in yet).
public struct WidgetGarden: Codable, Equatable, Sendable {
    public struct Flower: Codable, Equatable, Sendable {
        public let id: String
        public let title: String
        /// The bloomed drawing's name in Assets.xcassets/Flowers, from flowerImageName
        public let image: String
        public let resting: Bool
    }

    public let growing: Int
    public let bloomed: Int
    /// Growing ideas, oldest first (as on Today), at most `maxFlowers`
    public let flowers: [Flower]

    /// The most the widget's planting bed has room for
    public static let maxFlowers = 5
    /// The App Group the app and the widget share
    public static let appGroup = "group.ca.inf2573.bloom.native"
    public static let fileName = "widget-garden.json"

    public init(growing: Int, bloomed: Int, flowers: [Flower]) {
        self.growing = growing
        self.bloomed = bloomed
        self.flowers = flowers
    }

    /// The widget's view of a garden document, as it looks at `now`
    public init(_ doc: GardenDocument, now: Date = .now) {
        let growing = doc.ideas.filter { $0.status == .growing }.sorted { $0.createdAt < $1.createdAt }
        self.growing = growing.count
        bloomed = doc.ideas.filter { $0.status == .bloomed }.count
        flowers = growing.prefix(Self.maxFlowers).map { idea in
            let state = plantState(idea, steps: doc.steps, now: now)
            // The widget always shows each idea's flower in full bloom, the drawing from Bloom's design
            return Flower(id: idea.id, title: idea.title, image: flowerImageName(idea, stage: .bloom), resting: state.resting)
        }
    }

    /// The shared file, or nil when this build has no App Group (e.g. signed with a team that doesn't allow one)
    public static var fileURL: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?.appendingPathComponent(fileName)
    }

    /// The garden the app last wrote, if any
    public static func load() -> WidgetGarden? {
        guard let url = fileURL, let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(WidgetGarden.self, from: data)
    }
}
