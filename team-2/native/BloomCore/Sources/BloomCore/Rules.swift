import Foundation

/// Bloom's built-in stand-in for the AI, the same rules as the web's suggest.ts. Used in the demo when the
/// network is down, and whenever the AI can't answer.
public struct Suggestion: Equatable, Sendable {
    public var step: String
    public var reminder: ReminderPreset
    public var reason: String
    public var source: SuggestedBy

    public init(step: String, reminder: ReminderPreset, reason: String, source: SuggestedBy) {
        self.step = step
        self.reminder = reminder
        self.reason = reason
        self.source = source
    }
}

private struct Rule {
    let words: [String]
    let step: String
    let reminder: ReminderPreset
    let reason: String
}

private let rules: [Rule] = [
    Rule(words: ["zine", "magazine", "booklet"], step: "Collect 5 photos or sketches for the first spread", reminder: .weekend, reason: "Gathering material is easier than starting a blank page"),
    Rule(words: ["write", "essay", "blog", "story", "poem", "novel", "newsletter"], step: "Write a messy one-page outline, 20 minutes", reminder: .tonight, reason: "An outline turns a big piece into parts"),
    Rule(words: ["draw", "paint", "sketch", "illustrat", "poster", "design", "logo"], step: "Make 3 thumbnail sketches, 20 minutes", reminder: .tonight, reason: "Small thumbnails make it safe to try ideas"),
    Rule(words: ["learn", "study", "course", "language", "certif", "class", "exam"], step: "Find one beginner lesson and do the first 30 minutes", reminder: .tomorrow, reason: "One lesson is enough to see if you like it"),
    Rule(words: ["app", "website", "site", "code", "prototype", "build", "game"], step: "Sketch the one screen it needs first", reminder: .weekend, reason: "One screen is a start you can finish in a sitting"),
    Rule(words: ["knit", "sew", "crochet", "embroider", "craft", "yarn", "quilt"], step: "Pick a pattern and check you have the yarn", reminder: .weekend, reason: "Having the materials ready removes the first barrier"),
    Rule(words: ["read", "book", "novel", "chapter"], step: "Read the first chapter", reminder: .tonight, reason: "A chapter fits in a tired evening"),
    Rule(words: ["cook", "bake", "recipe", "meal", "bread"], step: "Choose one recipe and list the ingredients", reminder: .tomorrow, reason: "A shopping list makes it real"),
    Rule(words: ["travel", "trip", "visit", "vacation", "hike"], step: "List 3 places and check one price", reminder: .weekend, reason: "One price check turns a dream into a plan"),
    Rule(words: ["run", "gym", "yoga", "workout", "exercise", "swim", "fitness"], step: "Do one 20-minute session", reminder: .tomorrow, reason: "Twenty minutes is enough to start"),
    Rule(words: ["gift", "birthday", "friend", "call", "email", "text", "mom", "dad"], step: "Send one message to get it started", reminder: .tonight, reason: "A single message takes two minutes"),
    Rule(words: ["organize", "organise", "clean", "declutter", "room", "closet", "desk"], step: "Clear one shelf, 15 minutes", reminder: .tonight, reason: "One shelf is a finish line you can see"),
    Rule(words: ["music", "song", "guitar", "piano", "sing", "beat"], step: "Play for 15 minutes and record a rough clip", reminder: .tonight, reason: "A rough clip is something to build on"),
    Rule(words: ["photo", "film", "video", "camera", "shoot"], step: "Take 10 test shots on your next walk", reminder: .tomorrow, reason: "Test shots teach you what you want"),
    Rule(words: ["garden", "plant", "flower", "grow"], step: "Buy one pot and one packet of seeds", reminder: .weekend, reason: "Starting small keeps it fun"),
]

private let fallback = Rule(words: [], step: "Spend 20 minutes writing what 'done' looks like", reminder: .tonight,
                            reason: "Knowing the finish line makes the first step clearer")

public func ruleSuggestion(_ text: String, existing: [String] = []) -> Suggestion {
    let lower = text.lowercased()
    let done = Set(existing.map { $0.lowercased() })
    let matches = rules.filter { $0.words.contains { lower.contains($0) } }
    let rule = matches.first { !done.contains($0.step.lowercased()) } ?? (done.contains(fallback.step.lowercased()) ? nil : fallback)

    var reminder = (rule ?? fallback).reminder
    if lower.range(of: #"\bweekend|saturday|sunday\b"#, options: .regularExpression) != nil { reminder = .weekend }
    else if lower.range(of: #"\btomorrow\b"#, options: .regularExpression) != nil { reminder = .tomorrow }
    else if lower.range(of: #"\btonight|today\b"#, options: .regularExpression) != nil { reminder = .tonight }

    guard let rule else {
        return Suggestion(step: "Do the next 20 minutes of the last step you finished", reminder: reminder,
                          reason: "Momentum from the last step makes the next one easier", source: .rules)
    }
    return Suggestion(step: rule.step, reminder: reminder, reason: rule.reason, source: .rules)
}

/// A few small steps in order, for "Break it into small steps" when the AI isn't available
public func rulePlan(_ text: String) -> [String] {
    let lower = text.lowercased()
    let first = (rules.first { $0.words.contains { lower.contains($0) } } ?? fallback).step
    return [first, "List what else it needs, in 3 bullet points", "Spend 30 minutes on the next piece", "Show it to one person and ask for one note"]
}
