import Foundation

/// How a plant looks: a seed until it has a step, a first bud once it has one, growing after a finished step,
/// and in bloom when the person says it's done. Matches plantState in the web app's Plant.tsx.
public enum Stage: String, Sendable { case seed, sprout, bud, bloom }

/// Seven days without a finished step and a growing idea rests. No guilt, it just droops a little.
public let wiltDays = 7

public struct PlantState: Equatable, Sendable {
    public let stage: Stage
    public let done: Int
    public let resting: Bool

    public init(stage: Stage, done: Int, resting: Bool) {
        self.stage = stage
        self.done = done
        self.resting = resting
    }

    public var label: String {
        if resting { return "Resting" }
        switch stage {
        case .seed: return "Seed"
        case .sprout: return "First bud"
        case .bud: return "Growing"
        case .bloom: return "In bloom"
        }
    }
}

public func plantState(_ idea: Idea, steps: [Step], now: Date = .now) -> PlantState {
    let mine = steps.filter { $0.ideaId == idea.id }
    let done = mine.filter(\.isDone).count
    let stage: Stage
    if idea.status == .bloomed { stage = .bloom }
    else if done >= 1 { stage = .bud }
    else if !mine.isEmpty { stage = .sprout }
    else { stage = .seed }
    let resting = idea.status == .growing && BloomDates.daysSince(idea.lastWateredAt, now: now) >= wiltDays
    return PlantState(stage: stage, done: done, resting: resting)
}

/// Steps the person ordered by hand come first, in their order; the rest keep their place
public func byOrder(_ a: Step, _ b: Step) -> Bool? {
    let x = a.order ?? .infinity, y = b.order ?? .infinity
    return x == y ? nil : x < y
}

/// Today's lists, as on the web (today.ts): due today or late, done today, waiting with no date, and coming up
public struct TodaySteps: Equatable, Sendable {
    public var due: [Step] = []
    public var doneToday: [Step] = []
    public var open: [Step] = []
    public var upcoming: [Step] = []
}

public func todaysSteps(ideas: [Idea], steps: [Step], now: Date = .now) -> TodaySteps {
    let today = BloomDates.dayKey(now)
    let live = Set(ideas.filter { $0.status == .growing }.map(\.id))
    let mine = steps.filter { live.contains($0.ideaId) }
    var result = TodaySteps()
    result.due = mine.filter { !$0.isDone && $0.remindAt.map { BloomDates.dayKey($0) <= today } == true }
        .sorted { byOrder($0, $1) ?? (($0.remindAt ?? .distantFuture) < ($1.remindAt ?? .distantFuture)) }
    result.doneToday = mine.filter { $0.doneAt.map { BloomDates.dayKey($0) == today } == true }
    result.open = mine.filter { !$0.isDone && $0.remindAt == nil }.sorted { byOrder($0, $1) ?? false }
    result.upcoming = mine.filter { !$0.isDone && $0.remindAt.map { BloomDates.dayKey($0) > today } == true }
        .sorted { ($0.remindAt ?? .distantFuture) < ($1.remindAt ?? .distantFuture) }
    return result
}

/// What happened on one day, for the week strip: steps planned for it and steps finished on it
public struct DayActivity: Equatable, Sendable {
    public var planned: [Step] = []
    public var done: [Step] = []
    public var isEmpty: Bool { planned.isEmpty && done.isEmpty }
    /// Share of the day's steps that are done, 0…1
    public var progress: Double {
        let total = planned.count + done.count
        return total == 0 ? 0 : Double(done.count) / Double(total)
    }
}

/// Every day that has something, keyed by dayKey. Let-go ideas don't count, as in the web calendar.
public func activityByDay(ideas: [Idea], steps: [Step]) -> [String: DayActivity] {
    let gone = Set(ideas.filter { $0.status == .composted }.map(\.id))
    var map: [String: DayActivity] = [:]
    for step in steps where !gone.contains(step.ideaId) {
        if let done = step.doneAt { map[BloomDates.dayKey(done), default: DayActivity()].done.append(step) }
        else if let at = step.remindAt { map[BloomDates.dayKey(at), default: DayActivity()].planned.append(step) }
    }
    return map
}

/// Growing ideas nobody has watered for a week
public func restingIdeas(_ ideas: [Idea], steps: [Step], now: Date = .now) -> [Idea] {
    ideas.filter { plantState($0, steps: steps, now: now).resting }
}

/// Gentle lines for the morning note, one a day, so it never reads like the same check-in. The same list as the
/// web's MORNING_LINES in today.ts.
public let morningLines = [
    "Just one is enough to help something grow.",
    "Pick the easiest one. It still counts.",
    "A few minutes is plenty for today.",
    "Your ideas are ready whenever you are.",
    "Start small. Your garden will notice.",
    "One small step today is enough.",
    "No rush. Water just one idea today.",
]

/// The line for the day `now` falls on: the same all day, a different one tomorrow, the same as the web
public func morningLine(_ now: Date) -> String {
    let c = BloomDates.calendar.dateComponents([.year, .month, .day], from: now)
    let day = (c.year ?? 0) * 372 + (c.month ?? 1) * 31 + (c.day ?? 1)
    return morningLines[day % morningLines.count]
}

/// The steps the morning note is about: today's, or the open ones if nothing is set for today, at most three
public func morningSteps(ideas: [Idea], steps: [Step], now: Date) -> [Step] {
    let t = todaysSteps(ideas: ideas, steps: steps, now: now)
    return Array((t.due.isEmpty ? t.open : t.due).prefix(3))
}

/// How many steps the morning note says are waiting: all of today's, or the open ones it lists if none are set for today
public func morningCount(ideas: [Idea], steps: [Step], now: Date) -> Int {
    let t = todaysSteps(ideas: ideas, steps: steps, now: now)
    return t.due.isEmpty ? morningSteps(ideas: ideas, steps: steps, now: now).count : t.due.count
}

/// The morning note as it arrives on the lock screen, matching morningDigestFor on the web. It's encouraging and
/// private: it says how many steps are waiting but not what they are, since anyone can see a lock screen. Tapping
/// it opens the full note in Bloom (MorningNoteSheet).
public func morningDigest(ideas: [Idea], steps: [Step], now: Date) -> (title: String, body: String) {
    let title = "Good morning 🌱"
    let n = morningCount(ideas: ideas, steps: steps, now: now)
    if n == 0 { return (title, "Your garden is resting today. Plant an idea whenever one comes to you.") }
    let waiting = n == 1 ? "1 small step is waiting in your garden." : "\(n) small steps are waiting in your garden."
    return (title, "\(waiting) \(morningLine(now))")
}

/// A stable number per id, matching the web's hash() in WaterPlant.tsx, so a flower has the same shape everywhere
public func stableHash(_ id: String) -> Int {
    var h: Int32 = 0
    for unit in id.utf16 { h = h &* 31 &+ Int32(unit) }
    return Int(h.magnitude)
}
