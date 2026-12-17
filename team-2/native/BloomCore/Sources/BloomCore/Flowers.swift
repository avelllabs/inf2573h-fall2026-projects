import Foundation

/// Which kind of flower each idea grows, and the new kinds a garden finds as its ideas bloom. The same rules as the
/// web app's app/src/lib/flower-kinds.ts, so a flower is the same kind everywhere.
public enum Flowers {
    /// Every garden starts with these five, in the order older ideas were given them by id
    public static let first = ["cosmos", "dandelion", "tulip", "bellflower", "aster"]
    /// Each idea that blooms finds the next of these, in this order
    public static let found = ["lotus", "plum", "orchid", "iris", "chrysanthemum", "poppy", "morning-glory"]
    public static let all = first + found

    public static let names: [String: String] = [
        "cosmos": "Cosmos", "dandelion": "Dandelion", "tulip": "Tulip", "bellflower": "Bellflower", "aster": "Aster",
        "lotus": "Lotus", "plum": "Plum blossom", "orchid": "Orchid", "iris": "Iris", "chrysanthemum": "Chrysanthemum",
        "poppy": "Poppy", "morning-glory": "Morning glory",
    ]
    public static func name(_ kind: String) -> String { names[kind] ?? kind.capitalized }
}

/// A kind of flower a garden has found: which, when, and the idea whose bloom found it
public struct FoundFlower: Equatable, Sendable {
    public let kind: String
    public let at: Date
    public let by: Idea
}

extension Idea {
    /// The kind of flower it grows, picked when it was planted. Older ideas don't have one.
    public var flower: String? {
        get { raw["flower"]?.string }
        set { raw["flower"] = newValue.map { .string($0) } ?? .null }
    }
}

/// The kind an idea grows. New ideas keep the kind they were given when planted; ideas planted before there was a
/// choice get one of the first five from their id, as they always have, so no flower ever changes.
public func flowerOf(_ idea: Idea) -> String {
    if let kind = idea.flower, Flowers.all.contains(kind) { return kind }
    return Flowers.first[stableHash(idea.id) % Flowers.first.count]
}

/// The image for an idea's plant at a stage, e.g. "flower-tulip-bloom-blush-2": the name of its drawing in the app's
/// Assets.xcassets/Flowers. Buds and blooms come in two versions, picked by id, so neighbours of one kind differ.
/// Shared by the app's PlantView and the home-screen widgets, so a flower looks the same in both.
public func flowerImageName(_ idea: Idea, stage: Stage) -> String {
    let hash = stableHash(idea.id), kind = flowerOf(idea), color = idea.color
    let version = (hash / Flowers.first.count) % 2 + 1
    switch stage {
    case .seed: return "flower-\(kind)-seed"
    case .sprout: return "flower-\(kind)-sprout"
    case .bud: return "flower-\(kind)-bud-\(color.rawValue)-\(version)"
    case .bloom: return "flower-\(kind)-bloom-\(color.rawValue)-\(version)"
    }
}

private func bloomedAt(_ idea: Idea) -> Date { idea.finishedAt ?? idea.lastWateredAt }
/// Ordered by the saved text, like the web app, so both always agree on which bloom came first
private func bloomedKey(_ idea: Idea) -> String { idea.raw["finishedAt"]?.string ?? idea.raw["lastWateredAt"]?.string ?? "" }

/// The kinds this garden has found: one for each idea that bloomed, oldest bloom first
public func foundFlowers(_ ideas: [Idea]) -> [FoundFlower] {
    let bloomed = ideas.filter { $0.status == .bloomed }.sorted {
        let a = bloomedKey($0), b = bloomedKey($1)
        return a != b ? a < b : $0.id < $1.id
    }
    return zip(Flowers.found, bloomed).map { FoundFlower(kind: $0, at: bloomedAt($1), by: $1) }
}

/// Every kind a new idea could grow now
public func flowersToPlant(_ ideas: [Idea]) -> [String] {
    Flowers.first + foundFlowers(ideas).map(\.kind)
}

/// The kind for an idea being planted now: any of the garden's flowers, picked at random
public func pickFlower(_ ideas: [Idea], random: () -> Double = { Double.random(in: 0..<1) }) -> String {
    let kinds = flowersToPlant(ideas)
    return kinds[min(kinds.count - 1, Int(random() * Double(kinds.count)))]
}

/// The flower found when this idea bloomed, if it found one
public func foundBy(_ ideas: [Idea], ideaId: String) -> FoundFlower? {
    foundFlowers(ideas).first { $0.by.id == ideaId }
}

/// Where the sun and moon are at a time of day, as fractions of the sky: x across from the left, y down from the
/// top to the horizon. The sun is up from 5:30 am to 6:30 pm and the moon from 5:30 pm to 6:30 am, so around dusk
/// and dawn both are in the sky and it's never empty. Each rises low on the left, is highest at noon or midnight and
/// sets low on the right, fading in and out over the half hour nearest the horizon. The same as skyLights() in the
/// web app's lib/garden-art/dream.ts.
public struct SkyLight: Equatable, Sendable {
    public let x: Double
    public let y: Double
    public let opacity: Double
}

public func skyLights(at date: Date, calendar: Calendar = .current) -> (sun: SkyLight?, moon: SkyLight?) {
    let parts = calendar.dateComponents([.hour, .minute], from: date)
    let hour = Double(parts.hour ?? 0) + Double(parts.minute ?? 0) / 60
    let upHours = 13.0 // each is up for thirteen hours, overlapping the other by an hour at each end
    func arc(_ t: Double) -> SkyLight? {
        guard t > 0, t < 1 else { return nil }
        func r(_ n: Double) -> Double { (n * 1000).rounded() / 1000 }
        let fade = min(t, 1 - t) * upHours * 2 // 1 once it's half an hour above the horizon
        return SkyLight(x: r(0.1 + 0.8 * t), y: r(0.72 - 0.42 * sin(.pi * t)), opacity: r(min(1, fade)))
    }
    let moonHour = (hour - 17.5).truncatingRemainder(dividingBy: 24)
    return (arc((hour - 5.5) / upHours), arc((moonHour < 0 ? moonHour + 24 : moonHour) / upHours))
}
