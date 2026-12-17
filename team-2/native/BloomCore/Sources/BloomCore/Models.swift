import Foundation

public enum PetalColor: String, CaseIterable, Sendable { case cobalt, blush, periwinkle, plum, butter }
public enum IdeaStatus: String, Sendable { case growing, bloomed, composted }
/// "bloom" = suggested by Bloom and accepted by the person; "you" = written by them
public enum StepSource: String, Sendable { case bloom, you }
/// For a suggested step: the AI (Gemini) or the built-in rules that stand in for it
public enum SuggestedBy: String, Sendable { case gemini, rules }
public enum ReminderPreset: String, CaseIterable, Sendable { case tonight, tomorrow, weekend }

/// Names are kept short enough to fit on a flower card. Matches the web app's IDEA_NAME_MAX.
public let ideaNameMax = 50

public func newID() -> String { UUID().uuidString.lowercased() }

/// An idea in the garden. It keeps the JSON it was read from, and each property reads and writes one field
/// of it, so saving never drops fields that the web app added.
public struct Idea: Identifiable, Equatable, Sendable {
    public var raw: [String: JSONValue]

    public init(raw: [String: JSONValue]) { self.raw = raw }

    public init(id: String = newID(), title: String, note: String, color: PetalColor, createdAt: Date) {
        raw = [
            "id": .string(id), "title": .string(title), "note": .string(note), "color": .string(color.rawValue),
            "status": .string(IdeaStatus.growing.rawValue),
            "createdAt": .string(ISODate.string(createdAt)), "lastWateredAt": .string(ISODate.string(createdAt)),
        ]
    }

    public var id: String { raw["id"]?.string ?? "" }
    public var title: String {
        get { raw["title"]?.string ?? "" }
        set { raw["title"] = .string(newValue) }
    }
    public var note: String { raw["note"]?.string ?? "" }
    /// An unknown colour shows as cobalt here but is written back unchanged
    public var color: PetalColor { PetalColor(rawValue: raw["color"]?.string ?? "") ?? .cobalt }
    public var status: IdeaStatus {
        get { IdeaStatus(rawValue: raw["status"]?.string ?? "") ?? .growing }
        set { raw["status"] = .string(newValue.rawValue) }
    }
    public var createdAt: Date { ISODate.parse(raw["createdAt"]) ?? .distantPast }
    public var lastWateredAt: Date {
        get { ISODate.parse(raw["lastWateredAt"]) ?? createdAt }
        set { raw["lastWateredAt"] = .string(ISODate.string(newValue)) }
    }
    public var finishedAt: Date? {
        get { ISODate.parse(raw["finishedAt"]) }
        set { raw["finishedAt"] = newValue.map { .string(ISODate.string($0)) } ?? .null }
    }
    public var finishNote: String? {
        get { raw["finishNote"]?.string }
        set { raw["finishNote"] = newValue.map { .string($0) } ?? .null }
    }
}

public struct Step: Identifiable, Equatable, Sendable {
    public var raw: [String: JSONValue]

    public init(raw: [String: JSONValue]) { self.raw = raw }

    public init(id: String = newID(), ideaId: String, text: String, source: StepSource, createdAt: Date,
                remindAt: Date? = nil, suggestedBy: SuggestedBy? = nil) {
        raw = [
            "id": .string(id), "ideaId": .string(ideaId), "text": .string(text), "source": .string(source.rawValue),
            "createdAt": .string(ISODate.string(createdAt)),
            "remindAt": remindAt.map { .string(ISODate.string($0)) } ?? .null,
            "doneAt": .null, "notifiedAt": .null,
        ]
        // Only a suggested step says who suggested it, as on the web
        if source == .bloom, let suggestedBy { raw["suggestedBy"] = .string(suggestedBy.rawValue) }
    }

    public var id: String { raw["id"]?.string ?? "" }
    public var ideaId: String { raw["ideaId"]?.string ?? "" }
    public var text: String {
        get { raw["text"]?.string ?? "" }
        set { raw["text"] = .string(newValue) }
    }
    public var source: StepSource {
        get { StepSource(rawValue: raw["source"]?.string ?? "") ?? .you }
        set { raw["source"] = .string(newValue.rawValue) }
    }
    public var suggestedBy: SuggestedBy? { SuggestedBy(rawValue: raw["suggestedBy"]?.string ?? "") }
    public var createdAt: Date { ISODate.parse(raw["createdAt"]) ?? .distantPast }
    public var remindAt: Date? {
        get { ISODate.parse(raw["remindAt"]) }
        set { raw["remindAt"] = newValue.map { .string(ISODate.string($0)) } ?? .null }
    }
    public var doneAt: Date? {
        get { ISODate.parse(raw["doneAt"]) }
        set { raw["doneAt"] = newValue.map { .string(ISODate.string($0)) } ?? .null }
    }
    public var isDone: Bool { doneAt != nil }
    public var notifiedAt: Date? {
        get { ISODate.parse(raw["notifiedAt"]) }
        set { raw["notifiedAt"] = newValue.map { .string(ISODate.string($0)) } ?? .null }
    }
    /// Set when the person drags steps into their own order
    public var order: Double? {
        get { raw["order"]?.number }
        set { if let newValue { raw["order"] = .number(newValue) } else { raw.removeValue(forKey: "order") } }
    }
}

/// First line of what they wrote, capitalised, then shortened at a word if it's long. Matches the web's titleFrom.
public func titleFrom(_ note: String) -> String {
    let first = note.trimmingCharacters(in: .whitespacesAndNewlines).components(separatedBy: "\n").first ?? ""
    let collapsed = first.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    return clampName(collapsed.prefix(1).uppercased() + collapsed.dropFirst())
}

public func clampName(_ name: String) -> String {
    let n = name.trimmingCharacters(in: .whitespacesAndNewlines)
    guard n.count > ideaNameMax else { return n }
    let cut = String(n.prefix(ideaNameMax - 1))
    let space = cut.lastIndex(of: " ").map { cut.distance(from: cut.startIndex, to: $0) } ?? -1
    let kept = space > 30 ? String(cut.prefix(space)) : cut
    return kept.trimmingCharacters(in: .whitespaces) + "…"
}
