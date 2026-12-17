import Foundation

/// The blocks on Today, in the person's order. Shared with the web (settings.home), so a change on one shows on the other.
public enum HomeModuleID: String, CaseIterable, Sendable {
    case garden, steps, calendar, upcoming, resting, morning

    public var name: String {
        switch self {
        case .garden: return "Your garden"
        case .steps: return "Today's steps"
        case .calendar: return "Calendar"
        case .upcoming: return "Coming up"
        case .resting: return "Resting ideas"
        case .morning: return "Morning note"
        }
    }

    public var blurb: String {
        switch self {
        case .garden: return "The ideas you're growing, as flowers."
        case .steps: return "What's due today."
        case .calendar: return "This week, with the steps of the day you pick."
        case .upcoming: return "The next few reminders."
        case .resting: return "Ideas you haven't touched for a week."
        case .morning: return "When your daily list arrives, with a preview."
        }
    }
}

public struct HomeModule: Equatable, Sendable {
    public var id: HomeModuleID
    public var on: Bool
    public init(id: HomeModuleID, on: Bool) { self.id = id; self.on = on }
}

/// Same defaults as the web's DEFAULT_HOME: everything on except the separate step list
public let defaultHome: [HomeModule] = HomeModuleID.allCases.map { HomeModule(id: $0, on: $0 != .steps) }

/// Keeps the saved order, drops unknown blocks and adds new ones at the end, as the web's normalizeHome does
public func normalizeHome(_ saved: [HomeModule]) -> [HomeModule] {
    var seen = Set<HomeModuleID>()
    let kept = saved.filter { seen.insert($0.id).inserted }
    guard !kept.isEmpty else { return defaultHome }
    return kept + defaultHome.filter { d in !kept.contains { $0.id == d.id } }
}

/// The free plan's monthly AI breakdowns, the same rule as the web's credits.ts
public let freeMonthlyBreakdowns = 14

public func monthKey(_ date: Date) -> String {
    let c = BloomDates.calendar.dateComponents([.year, .month], from: date)
    return String(format: "%04d-%02d", c.year ?? 0, c.month ?? 0)
}

public extension GardenDocument {
    private var settingsObject: [String: JSONValue] { json["data"]?["settings"]?.object ?? [:] }

    var home: [HomeModule] {
        let saved = (settingsObject["home"]?.array ?? []).compactMap { item -> HomeModule? in
            guard let id = item["id"]?.string.flatMap(HomeModuleID.init(rawValue:)) else { return nil }
            return HomeModule(id: id, on: item["on"]?.bool ?? true)
        }
        return normalizeHome(saved)
    }

    /// The blocks the iPhone app offers on Today: everything but the separate "Today's steps" list, which the
    /// calendar's day already shows. It stays in settings.home so the web keeps its own choice.
    var homeShown: [HomeModule] { home.filter { $0.id != .steps } }

    var soundOff: Bool { settingsObject["soundOff"]?.bool ?? false }

    func breakdownsLeft(now: Date = .now) -> Int {
        let credits = settingsObject["aiCredits"]
        let used = credits?["month"]?.string == monthKey(now) ? Int(credits?["used"]?.number ?? 0) : 0
        return max(0, freeMonthlyBreakdowns - used)
    }

    var materialCount: Int { json["data"]?["materials"]?.array?.count ?? 0 }
    var avatar: String? { json["data"]?["account"]?["avatar"]?.string }
    var joinedAt: Date? { ISODate.parse(json["data"]?["account"]?["joinedAt"]) }
}

/// One moment in an idea's life, for its timeline
public struct TimelineEvent: Identifiable, Equatable, Sendable {
    public enum Kind: Sendable { case planted, step, bloomed }
    public let id: String
    public let kind: Kind
    public let text: String
    public let at: Date
    public let source: StepSource?
}

/// Planted, every finished step, then bloomed, oldest first
public func timeline(of idea: Idea, steps: [Step]) -> [TimelineEvent] {
    var events = [TimelineEvent(id: "planted-\(idea.id)", kind: .planted, text: "Planted", at: idea.createdAt, source: nil)]
    events += steps.filter { $0.ideaId == idea.id }.compactMap { step in
        step.doneAt.map { TimelineEvent(id: step.id, kind: .step, text: step.text, at: $0, source: step.source) }
    }
    if idea.status == .bloomed, let at = idea.finishedAt {
        events.append(TimelineEvent(id: "bloomed-\(idea.id)", kind: .bloomed, text: "Bloomed", at: at, source: nil))
    }
    return events.sorted { $0.at < $1.at }
}
