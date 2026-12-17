import Foundation

// Growing together, as on the web's Community page. Team gardens are a prototype there too: there's no shared
// backend yet, so the teammates are samples (the page says so) and a team garden lives in this person's own
// garden, in settings.teamGarden. Cheers live in settings.cheered. Both keys are shared with the web.
// Several gardens at once: the first stays in settings.teamGarden (so the web and older builds still show it) and
// the rest go in settings.moreTeamGardens, the layout in native/COMMUNITY_MULTI_GARDEN.md. Each garden's id is
// "g" + the milliseconds of startedAt.

public struct TeamGarden: Equatable, Sendable {
    public var name: String
    public var startedAt: Date
    public var invited: [String]
    public var ideaIds: [String]
    /// Who runs the garden. "You" when it was started on this account; an older garden without one is yours too.
    public var host: String
    /// People who have joined the garden, with what they're growing here (saved as "people", apart from the web's
    /// "members" list of names)
    public var people: [GardenMember] = []
    /// People who opened the invite link and asked to join; the host approves or declines each one
    public var requests: [GardenMember] = []
    /// Fields this app doesn't know yet (the web's `members`, for one), written back unchanged so a save here never drops them
    var otherFields: [String: JSONValue] = [:]
    static let knownKeys: Set<String> = ["name", "startedAt", "invited", "ideaIds", "host", "people", "requests"]

    public init(name: String, startedAt: Date, invited: [String] = [], ideaIds: [String] = [], host: String = "You") {
        self.name = name
        // Whole milliseconds, as saved, so the id is the same before and after a save
        self.startedAt = Date(timeIntervalSince1970: (startedAt.timeIntervalSince1970 * 1000).rounded() / 1000)
        self.invited = invited
        self.ideaIds = ideaIds
        self.host = host
    }

    /// The host can rename the garden, remove people and close it; everyone else can only leave
    public var youHost: Bool { host == "You" }

    /// Stable while the garden exists: "g" + the milliseconds it was started, as the web's multi-garden layout uses
    public var id: String { "g\(Int64((startedAt.timeIntervalSince1970 * 1000).rounded()))" }

    init?(json: JSONValue?) {
        guard let name = json?["name"]?.string else { return nil }
        self.name = name
        startedAt = ISODate.parse(json?["startedAt"]) ?? .now
        invited = (json?["invited"]?.array ?? []).compactMap(\.string)
        ideaIds = (json?["ideaIds"]?.array ?? []).compactMap(\.string)
        host = json?["host"]?.string ?? "You"
        people = (json?["people"]?.array ?? []).compactMap { GardenMember(json: $0) }
        requests = (json?["requests"]?.array ?? []).compactMap { GardenMember(json: $0) }
        otherFields = (json?.object ?? [:]).filter { !Self.knownKeys.contains($0.key) }
    }

    var json: JSONValue {
        .object(otherFields.merging([
            "name": .string(name),
            "startedAt": .string(ISODate.string(startedAt)),
            "invited": .array(invited.map { .string($0) }),
            "ideaIds": .array(ideaIds.map { .string($0) }),
            "host": .string(host),
        ].merging(people.isEmpty ? [:] : ["people": .array(people.map(\.json))]) { a, _ in a }
         .merging(requests.isEmpty ? [:] : ["requests": .array(requests.map(\.json))]) { a, _ in a }) { _, known in known })
    }

    /// Whole days since the garden was started, counting the first day as day 1
    public func days(now: Date = .now) -> Int {
        BloomDates.daysSince(startedAt, now: now) + 1
    }
}

public extension GardenDocument {
    var teamGarden: TeamGarden? { TeamGarden(json: json["data"]?["settings"]?["teamGarden"]) }
    /// Every team garden: the first, then the rest. An older garden with only settings.teamGarden is a list of one.
    var teamGardens: [TeamGarden] {
        let more = (json["data"]?["settings"]?["moreTeamGardens"]?.array ?? []).compactMap { TeamGarden(json: $0) }
        var seen = Set<String>()
        return ([teamGarden].compactMap { $0 } + more).filter { seen.insert($0.id).inserted }
    }
    var cheered: [String] { (json["data"]?["settings"]?["cheered"]?.array ?? []).compactMap(\.string) }
}

extension GardenDocument {
    mutating func setTeamGarden(_ team: TeamGarden?) { setSetting("teamGarden", team?.json) }
    /// The first garden goes in teamGarden, the rest in moreTeamGardens; keys are removed when there's nothing to keep
    mutating func setTeamGardens(_ gardens: [TeamGarden]) {
        setSetting("teamGarden", gardens.first?.json)
        setSetting("moreTeamGardens", gardens.count > 1 ? .array(gardens.dropFirst().map(\.json)) : nil)
    }
    mutating func setCheered(_ ids: [String]) { setSetting("cheered", .array(ids.map { .string($0) })) }
}

// MARK: What Free includes for team gardens (dossier/bloom-pro-pricing.md). Pro has no limits.

/// Team gardens on Free: one at a time
public let freeTeamGardens = 1
/// People in one garden on Free, you included
public let freeTeamSize = 6

public extension TeamGarden {
    /// Everyone in the garden: you, the people who joined, and anyone invited who hasn't yet
    var size: Int { 1 + people.count + invited.count }
}

/// Whether one more garden can be started or joined: Pro always; Free while under its one garden
public func canAddTeamGarden(isPro: Bool, have count: Int) -> Bool { isPro || count < freeTeamGardens }

/// Whether one more person can be added to a garden: Pro always; Free while the garden is under six
public func canAddPerson(isPro: Bool, to team: TeamGarden) -> Bool { isPro || team.size < freeTeamSize }

/// Someone who has joined a team garden: who they are, when they joined, and what they're growing in it
public struct GardenMember: Identifiable, Equatable, Sendable {
    public var name: String
    public var email: String?
    public var joinedAt: Date
    public var flowers: [MemberFlower]
    public var stepsThisWeek: Int
    /// Their picture: a photo bundled with the app (an asset name), or a cartoon animal (an emoji) on their colour
    public var avatarImage: String?
    public var avatarEmoji: String?
    public var avatarColor: PetalColor?

    public var id: String { email ?? name }

    public init(name: String, email: String? = nil, joinedAt: Date, flowers: [MemberFlower] = [], stepsThisWeek: Int = 0,
                avatarEmoji: String? = nil, avatarImage: String? = nil, avatarColor: PetalColor? = nil) {
        self.name = name
        self.email = email
        self.avatarEmoji = avatarEmoji
        self.avatarImage = avatarImage
        self.avatarColor = avatarColor
        self.joinedAt = joinedAt
        self.flowers = flowers
        self.stepsThisWeek = stepsThisWeek
    }

    /// Whole days in the garden, counting the day they joined as day 1
    public func days(now: Date = .now) -> Int { BloomDates.daysSince(joinedAt, now: now) + 1 }

    init?(json: JSONValue) {
        guard let name = json["name"]?.string, !name.isEmpty else { return nil }
        self.name = name
        email = json["email"]?.string
        joinedAt = ISODate.parse(json["joinedAt"]) ?? .now
        flowers = (json["flowers"]?.array ?? []).compactMap { MemberFlower(json: $0) }
        stepsThisWeek = Int(json["stepsThisWeek"]?.number ?? 0)
        avatarEmoji = json["avatar"]?["emoji"]?.string
        avatarImage = json["avatar"]?["image"]?.string
        avatarColor = json["avatar"]?["color"]?.string.flatMap(PetalColor.init(rawValue:))
    }

    var json: JSONValue {
        var fields: [String: JSONValue] = [
            "name": .string(name), "joinedAt": .string(ISODate.string(joinedAt)),
            "flowers": .array(flowers.map(\.json)), "stepsThisWeek": .number(Double(stepsThisWeek)),
        ]
        if let email { fields["email"] = .string(email) }
        if avatarEmoji != nil || avatarImage != nil {
            var avatar: [String: JSONValue] = ["color": .string((avatarColor ?? .blush).rawValue)]
            if let avatarEmoji { avatar["emoji"] = .string(avatarEmoji) }
            if let avatarImage { avatar["image"] = .string(avatarImage) }
            fields["avatar"] = .object(avatar)
        }
        return .object(fields)
    }
}

/// One of a member's projects in the garden, drawn as a flower: how many steps it has and how many are done
public struct MemberFlower: Identifiable, Equatable, Sendable {
    public let id: String
    public var title: String
    public var color: PetalColor
    public var status: IdeaStatus
    public var steps: Int
    public var done: Int
    /// When they last worked on it, so a garden can list its recent activity; nil for older saved flowers
    public var activeAt: Date?
    /// What each step says, in order; the first `done` of them are done. Empty for older saved flowers.
    public var stepTexts: [String]
    /// Cheers from others in the garden, before yours
    public var cheers: Int

    public init(id: String, title: String, color: PetalColor, status: IdeaStatus = .growing, steps: Int, done: Int,
                activeAt: Date? = nil, cheers: Int = 0, stepTexts: [String] = []) {
        self.activeAt = activeAt
        self.stepTexts = stepTexts
        self.cheers = cheers
        self.id = id
        self.title = title
        self.color = color
        self.status = status
        self.steps = steps
        self.done = done
    }

    init?(json: JSONValue) {
        guard let id = json["id"]?.string, let title = json["title"]?.string else { return nil }
        self.id = id
        self.title = title
        color = PetalColor(rawValue: json["color"]?.string ?? "") ?? .periwinkle
        status = IdeaStatus(rawValue: json["status"]?.string ?? "") ?? .growing
        steps = Int(json["steps"]?.number ?? 0)
        done = Int(json["done"]?.number ?? 0)
        activeAt = ISODate.parse(json["activeAt"])
        stepTexts = (json["stepTexts"]?.array ?? []).compactMap(\.string)
        cheers = Int(json["cheers"]?.number ?? 0)
    }

    var json: JSONValue {
        .object(["id": .string(id), "title": .string(title), "color": .string(color.rawValue), "status": .string(status.rawValue),
                 "steps": .number(Double(steps)), "done": .number(Double(done)),
                 "activeAt": activeAt.map { .string(ISODate.string($0)) } ?? .null,
                 "stepTexts": .array(stepTexts.map { .string($0) }), "cheers": .number(Double(cheers))])
    }

    /// A drawable plant for the flower, like a sample's: watered far ahead so it never looks like it's resting
    public var plant: (idea: Idea, steps: [Step]) {
        drawablePlant(id: id, title: title, color: color, status: status, steps: steps, done: done)
    }
}

/// Earlier demo teammates, replaced when the demo teammates are added again
public let retiredDemoTeammateIDs: Set<String> = ["blithe@example.test"]

/// Sylvia, Nora, Wendy and Esther, the INF2573 teammates, for the live demo: added on this account only, from You → Your garden.
/// Shared gardens aren't connected yet, so this is what a garden with them in it will look like.
public func demoTeammates(now: Date = .now) -> [GardenMember] {
    let cal = BloomDates.calendar
    let ago = { (days: Int) in cal.date(byAdding: .day, value: -days, to: now) ?? now }
    let hours = { (h: Double) in now.addingTimeInterval(-h * 3600) }
    return [
        GardenMember(name: "Sylvia", email: "sylvia@example.test", joinedAt: ago(12), flowers: [
            MemberFlower(id: "m-sylvia-art", title: "Paint the garden flowers in watercolour", color: .blush, steps: 5, done: 4, activeAt: hours(1.5), cheers: 3,
            stepTexts: [
                "Pick five flowers from the garden to paint",
                "Buy a small watercolour set",
                "Sketch the tulip in pencil",
                "Paint the tulip and the daisy",
                "Paint the last three and frame my favourite",
            ]),
            MemberFlower(id: "m-sylvia-swift", title: "Learn SwiftUI animations", color: .plum, steps: 6, done: 2, activeAt: hours(30), cheers: 2,
            stepTexts: [
                "Watch the WWDC animation session",
                "Make a button that bounces",
                "Animate a list as items appear",
                "Try a matched geometry transition",
                "Build a tiny animated card",
                "Share it with the team",
            ]),
            MemberFlower(id: "m-sylvia-zine", title: "Make a recipe zine for my roommates", color: .butter, status: .bloomed, steps: 4, done: 4, activeAt: hours(96), cheers: 5,
            stepTexts: [
                "Collect six recipes from my roommates",
                "Photograph each dish",
                "Lay out the pages",
                "Print and fold the zine",
            ]),
        ], stepsThisWeek: 6, avatarImage: "avatar-sylvia", avatarColor: .blush),
        GardenMember(name: "Nora", email: "nora@example.test", joinedAt: ago(9), flowers: [
            MemberFlower(id: "m-nora-study", title: "Run five usability test sessions", color: .cobalt, steps: 5, done: 3, activeAt: hours(3), cheers: 4,
            stepTexts: [
                "Write the session script",
                "Recruit five participants",
                "Run sessions one and two",
                "Run sessions three and four",
                "Run the last session",
            ]),
            MemberFlower(id: "m-nora-report", title: "Write up the study findings", color: .periwinkle, steps: 4, done: 1, activeAt: hours(50), cheers: 1,
            stepTexts: [
                "Collect all the session notes",
                "Group the findings by theme",
                "Write the summary",
                "Make three slides of highlights",
            ]),
        ], stepsThisWeek: 4, avatarImage: "avatar-nora", avatarColor: .periwinkle),
        GardenMember(name: "Wendy", email: "wendy@example.test", joinedAt: ago(7), flowers: [
            MemberFlower(id: "m-wendy-labels", title: "Label 20 AI answers for our calibration", color: .butter, status: .bloomed, steps: 3, done: 3, activeAt: hours(6), cheers: 6,
            stepTexts: [
                "Read the labelling guide",
                "Label the first ten answers",
                "Label the last ten and send them in",
            ]),
            MemberFlower(id: "m-wendy-pitch", title: "Rehearse the final pitch twice", color: .cobalt, steps: 4, done: 1, activeAt: hours(20), cheers: 2,
            stepTexts: [
                "Write out the talking points",
                "Rehearse once alone",
                "Rehearse with a timer",
                "Rehearse in front of the team",
            ]),
        ], stepsThisWeek: 5, avatarImage: "avatar-wendy", avatarColor: .butter),
        GardenMember(name: "Esther", email: "esther@example.test", joinedAt: ago(5), flowers: [
            MemberFlower(id: "m-esther-guitar", title: "Learn three songs on guitar", color: .plum, steps: 5, done: 2, activeAt: hours(9), cheers: 3,
            stepTexts: [
                "Tune the guitar",
                "Learn the chords for the first song",
                "Play the first song all the way through",
                "Learn the second song",
                "Learn the third song",
            ]),
            MemberFlower(id: "m-esther-plants", title: "Repot my balcony plants", color: .blush, steps: 3, done: 1, activeAt: hours(70), cheers: 1,
            stepTexts: [
                "Buy potting soil and two bigger pots",
                "Repot the basil and the mint",
                "Water them and find a sunny spot",
            ]),
        ], stepsThisWeek: 3, avatarImage: "avatar-esther", avatarColor: .butter),
    ]
}

/// Blithe, who opened the invite link and is waiting for the host to let her in, for the live demo
public func demoJoinRequests(now: Date = .now) -> [GardenMember] {
    [GardenMember(name: "Blithe", email: "blithe@example.test", joinedAt: now.addingTimeInterval(-40 * 60), flowers: [],
                  stepsThisWeek: 0, avatarImage: "avatar-blithe", avatarColor: .periwinkle)]
}

/// A sample teammate's flower. Never shown as if it were a real person: the page labels each one "Sample".
public struct SampleFlower: Identifiable, Equatable, Sendable {
    public let id: String
    public let author: String
    public let title: String
    public let steps: Int
    public let done: Int
    public let status: IdeaStatus
    public let color: PetalColor
    public let cheers: Int
    public let stepsThisWeek: Int
    /// How long ago they planted it, in days
    public let daysGrowing: Int
}

/// The same three sample teammates as the web
public let sampleTeammates: [SampleFlower] = [
    SampleFlower(id: "c-pod", author: "Noor", title: "Start a podcast with my sister", steps: 7, done: 7, status: .bloomed,
                 color: .cobalt, cheers: 4, stepsThisWeek: 4, daysGrowing: 41),
    SampleFlower(id: "c-bike", author: "Theo", title: "Fix up the old road bike", steps: 5, done: 3, status: .growing,
                 color: .butter, cheers: 2, stepsThisWeek: 2, daysGrowing: 12),
    SampleFlower(id: "c-site", author: "Ana", title: "Put my design work online", steps: 8, done: 5, status: .growing,
                 color: .plum, cheers: 3, stepsThisWeek: 3, daysGrowing: 23),
]

private let friendColors: [PetalColor] = [.periwinkle, .blush, .butter, .plum, .cobalt]

/// A sample teammate wears their flower's colour; anyone else always gets the same colour, picked from their name
public func personColor(_ name: String) -> PetalColor {
    if let sample = sampleTeammates.first(where: { $0.author == name }) { return sample.color }
    let sum = name.unicodeScalars.reduce(0) { $0 + Int($1.value) }
    return friendColors[sum % friendColors.count]
}

/// A drawable plant for a sample flower, as the web's samplePlant: watered far in the future so it never rests
public func samplePlant(_ flower: SampleFlower) -> (idea: Idea, steps: [Step]) {
    drawablePlant(id: flower.id, title: flower.title, color: flower.color, status: flower.status, steps: flower.steps, done: flower.done)
}

func drawablePlant(id: String, title: String, color: PetalColor, status: IdeaStatus, steps count: Int, done: Int) -> (idea: Idea, steps: [Step]) {
    let later = ISODate.parse(.string("2999-01-01T00:00:00.000Z"))!
    var idea = Idea(id: id, title: title, note: "", color: color, createdAt: later)
    idea.status = status
    idea.lastWateredAt = later
    let steps = (0..<count).map { i -> Step in
        var step = Step(id: "\(id)-\(i)", ideaId: id, text: "", source: .you, createdAt: later)
        if i < done { step.doneAt = later }
        return step
    }
    return (idea, steps)
}

// MARK: The weekly review, worked out from what actually happened. Weeks run Monday to Sunday, as on the web.

public struct WeeklyReport: Equatable, Sendable {
    public struct Day: Equatable, Sendable { public let date: Date; public let steps: Int }
    public let start: Date
    public let days: [Day]
    public let stepsDone: Int
    public let lastWeekSteps: Int
    /// Ideas watered this week, most steps first
    public let projects: [(ideaId: String, steps: Int)]
    public let blooms: Int

    public static func == (a: WeeklyReport, b: WeeklyReport) -> Bool {
        a.start == b.start && a.days == b.days && a.stepsDone == b.stepsDone && a.lastWeekSteps == b.lastWeekSteps
            && a.blooms == b.blooms && a.projects.map(\.ideaId) == b.projects.map(\.ideaId)
    }

    public var busiest: Day? { days.filter { $0.steps > 0 }.max { $0.steps < $1.steps } }
}

public func mondayWeekStart(_ now: Date = .now, weeksAgo: Int = 0) -> Date {
    let cal = BloomDates.calendar
    let today = cal.startOfDay(for: now)
    let sinceMonday = (cal.component(.weekday, from: today) + 5) % 7
    return cal.date(byAdding: .day, value: -sinceMonday - 7 * weeksAgo, to: today) ?? today
}

public func weeklyReport(ideas: [Idea], steps: [Step], start: Date) -> WeeklyReport {
    let cal = BloomDates.calendar
    let end = cal.date(byAdding: .day, value: 7, to: start)!
    let lastStart = cal.date(byAdding: .day, value: -7, to: start)!
    let done = steps.filter { $0.doneAt.map { $0 >= start && $0 < end } ?? false }
    let days = (0..<7).map { i -> WeeklyReport.Day in
        let date = cal.date(byAdding: .day, value: i, to: start)!
        return .init(date: date, steps: done.filter { cal.isDate($0.doneAt!, inSameDayAs: date) }.count)
    }
    let projects = ideas.map { idea in (ideaId: idea.id, steps: done.filter { $0.ideaId == idea.id }.count) }
        .filter { $0.steps > 0 }
        .sorted { $0.steps > $1.steps }
    return WeeklyReport(
        start: start, days: days, stepsDone: done.count,
        lastWeekSteps: steps.filter { $0.doneAt.map { $0 >= lastStart && $0 < start } ?? false }.count,
        projects: projects,
        blooms: ideas.filter { $0.status == .bloomed && ($0.finishedAt.map { $0 >= start && $0 < end } ?? false) }.count
    )
}

private func plural(_ n: Int, _ word: String) -> String { "\(n) \(word)\(n == 1 ? "" : "s")" }

/// Written to stay gentle, as on the web: a slower week is never compared with a better one
public func weeklySummary(_ r: WeeklyReport) -> String {
    guard r.stepsDone > 0 else { return "A quiet week. Ideas rest when you do, and they'll be here when you're ready." }
    let more = r.stepsDone - r.lastWeekSteps
    var parts = ["You finished \(plural(r.stepsDone, "step")) across \(plural(r.projects.count, "project"))"
        + (more > 0 && r.lastWeekSteps > 0 ? ", \(more) more than the week before." : ".")]
    if let busiest = r.busiest, busiest.steps > 1 {
        let f = DateFormatter()
        f.locale = BloomDates.locale
        f.dateFormat = "EEEE"
        parts.append("\(f.string(from: busiest.date)) was your busiest day.")
    }
    if r.blooms > 0 { parts.append("\(plural(r.blooms, "project")) bloomed.") }
    return parts.joined(separator: " ")
}

/// "Nov 9 – 15", or "Nov 30 – Dec 6"
public func weekLabel(_ start: Date) -> String {
    let cal = BloomDates.calendar
    let end = cal.date(byAdding: .day, value: 6, to: start)!
    let month = DateFormatter()
    month.locale = BloomDates.locale
    month.dateFormat = "MMM"
    let d = { cal.component(.day, from: $0) }
    return cal.isDate(start, equalTo: end, toGranularity: .month)
        ? "\(month.string(from: start)) \(d(start)) – \(d(end))"
        : "\(month.string(from: start)) \(d(start)) – \(month.string(from: end)) \(d(end))"
}
