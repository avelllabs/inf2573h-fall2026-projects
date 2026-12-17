import Foundation

// Materials: photos, videos, PDFs, voice memos and notes, kept loose or filed under an idea. The list lives in
// the garden document (data.materials), shared with the web; each file's bytes live in Supabase Storage at
// bloom-materials/<user id>/<material id>. A note has no file: its text is the material.

public enum MaterialKind: String, Sendable {
    /// An uploaded photo, video, PDF or sound file
    case file
    /// A memo recorded in Bloom; its transcript is the note
    case voice
    /// Text only, nothing in file storage
    case note
}

/// Sorted the way a photo library sorts, as on the web's Materials page
public enum MediaKind: String, CaseIterable, Sendable {
    case photo, video, text, audio
}

/// A material keeps the JSON it was read from, so saving never drops fields the web added
public struct Material: Identifiable, Equatable, Sendable {
    public var raw: [String: JSONValue]

    public init(raw: [String: JSONValue]) { self.raw = raw }

    public init(id: String = newID(), ideaId: String?, name: String, type: String, size: Int, createdAt: Date,
                kind: MaterialKind, note: String? = nil, duration: Double? = nil) {
        raw = [
            "id": .string(id), "ideaId": ideaId.map { .string($0) } ?? .null, "name": .string(name),
            "type": .string(type), "size": .number(Double(size)), "createdAt": .string(ISODate.string(createdAt)),
            "kind": .string(kind.rawValue),
        ]
        if let note { raw["note"] = .string(note) }
        if let duration { raw["duration"] = .number(duration.rounded()) }
    }

    public var id: String { raw["id"]?.string ?? "" }
    public var ideaId: String? {
        get { raw["ideaId"]?.string }
        set { raw["ideaId"] = newValue.map { .string($0) } ?? .null }
    }
    public var name: String {
        get { raw["name"]?.string ?? "" }
        set { raw["name"] = .string(newValue) }
    }
    /// The MIME type, e.g. image/jpeg, application/pdf or audio/mp4
    public var type: String { raw["type"]?.string ?? "application/octet-stream" }
    public var size: Int { Int(raw["size"]?.number ?? 0) }
    public var createdAt: Date { ISODate.parse(raw["createdAt"]) ?? .distantPast }
    /// Older materials have no kind: they're files
    public var kind: MaterialKind { MaterialKind(rawValue: raw["kind"]?.string ?? "") ?? .file }
    public var note: String? {
        get { raw["note"]?.string }
        set { raw["note"] = newValue.map { .string($0) } ?? .null }
    }
    public var tags: [String] {
        get { (raw["tags"]?.array ?? []).compactMap(\.string) }
        set { raw["tags"] = .array(newValue.map { .string($0) }) }
    }
    /// Seconds, for voice memos, sound files and videos
    public var duration: Double? { raw["duration"]?.number }

    /// Whether there's a file in storage behind it (everything but a note)
    public var hasFile: Bool { kind != .note }

    public var isNote: Bool { kind == .note }
    public var isAudio: Bool { kind == .voice || type.hasPrefix("audio/") }
    public var isVideo: Bool { type.hasPrefix("video/") }
    public var isImage: Bool { type.hasPrefix("image/") }
    public var isPDF: Bool { type == "application/pdf" }

    /// The same sorting as the web's mediaKind: notes and PDFs are text
    public var mediaKind: MediaKind {
        if isNote { return .text }
        if isAudio { return .audio }
        if isVideo { return .video }
        if isImage { return .photo }
        return .text
    }
}

public extension GardenDocument {
    var materials: [Material] {
        (json["data"]?["materials"]?.array ?? []).compactMap { $0.object.map(Material.init(raw:)) }
    }

    /// Every tag in use, A to Z, as the web's filter row lists them
    var materialTags: [String] {
        Array(Set(materials.flatMap(\.tags))).sorted { $0.localizedCaseInsensitiveCompare($1) == .orderedAscending }
    }

    /// The ids of materials that have a file in storage
    var materialFileIDs: Set<String> { Set(materials.filter(\.hasFile).map(\.id)) }
}

extension GardenDocument {
    mutating func setMaterials(_ list: [Material]) { setList("materials", list.map { .object($0.raw) }) }

    mutating func updateMaterial(_ id: String, _ change: (inout Material) -> Void) {
        var list = materials
        guard let i = list.firstIndex(where: { $0.id == id }) else { return }
        change(&list[i])
        setMaterials(list)
    }
}

/// A note's name: its first line, cut at a word near 44 characters. Matches the web's noteName.
public func noteName(_ text: String) -> String {
    let first = (text.trimmingCharacters(in: .whitespacesAndNewlines).components(separatedBy: "\n").first ?? "")
        .split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    guard first.count > 44 else { return first.isEmpty ? "Note" : first }
    let cut = String(first.prefix(44))
    let space = cut.lastIndex(of: " ").map { cut.distance(from: cut.startIndex, to: $0) } ?? -1
    let kept = space > 20 ? String(cut.prefix(space)) : cut
    return kept.trimmingCharacters(in: .whitespaces) + "…"
}

/// A tag as the web keeps it: no leading #, single spaces, at most 24 characters
public func cleanTag(_ raw: String) -> String {
    var t = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    while t.hasPrefix("#") { t.removeFirst() }
    return String(t.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ").prefix(24))
}

/// "2.4 MB", "380 KB", "1:05": the small line under a material, as on the web
public func materialMeta(_ m: Material) -> String {
    if m.isNote { return m.createdAt.formatted(.dateTime.month(.abbreviated).day()) }
    if (m.isAudio || m.isVideo), let d = m.duration, d > 0 { return mediaClock(d) }
    if m.size < 1024 * 1024 { return "\(max(1, Int((Double(m.size) / 1024).rounded()))) KB" }
    return String(format: "%.1f MB", Double(m.size) / 1024 / 1024)
}

/// Minutes and seconds, like 3:07
public func mediaClock(_ seconds: Double) -> String {
    let s = max(0, Int(seconds.rounded()))
    return "\(s / 60):\(String(format: "%02d", s % 60))"
}

/// What the shelf keeps: photos, PDFs and sound up to 25 MB, videos up to 50 MB (the web's canKeep). 50 MB is the
/// most Supabase's Free plan stores in one file, whatever the bucket allows.
public enum MaterialLimits {
    public static let maxBytes = 25 * 1024 * 1024
    public static let maxVideoBytes = 50 * 1024 * 1024
    public static let maxRecordSeconds: Double = 10 * 60
    public static let keeps = "Bloom keeps photos, PDFs and audio up to 25 MB, and videos up to 50 MB."

    public static func canKeep(type: String, size: Int) -> Bool {
        let video = type.hasPrefix("video/")
        let ok = video || type.hasPrefix("image/") || type == "application/pdf" || type.hasPrefix("audio/")
        return ok && size <= (video ? maxVideoBytes : maxBytes)
    }
}
