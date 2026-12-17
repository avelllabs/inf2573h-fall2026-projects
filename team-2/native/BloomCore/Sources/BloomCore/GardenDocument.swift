import Foundation

/// The whole garden, exactly as stored in Supabase's bloom_gardens.document: `{ name, data: { ideas, steps,
/// materials, settings, account } }`. Ideas, steps, materials and some settings are edited here; any field the
/// web adds that this app doesn't know about passes through untouched.
public struct GardenDocument: Equatable, Sendable {
    public private(set) var raw: [String: JSONValue]

    public init(json: JSONValue) throws {
        guard let object = json.object, object["name"]?.string != nil, let data = object["data"]?.object,
              data["ideas"]?.array != nil, data["steps"]?.array != nil, data["materials"]?.array != nil,
              data["settings"]?.object != nil
        else { throw GardenError.unreadable }
        raw = object
    }

    /// A new, empty garden. Same defaults as the web app's EMPTY and DEFAULT_SETTINGS.
    public static func empty(name: String, account: [String: JSONValue] = [:]) -> GardenDocument {
        var data: [String: JSONValue] = [
            "ideas": .array([]), "steps": .array([]), "materials": .array([]),
            "settings": .object(["morningEnabled": .bool(true), "morningTime": .string("08:00"), "lastMorningShown": .null]),
        ]
        if !account.isEmpty { data["account"] = .object(account) }
        // swiftlint:disable:next force_try
        return try! GardenDocument(json: .object(["name": .string(name), "data": .object(data)]))
    }

    public var json: JSONValue { .object(raw) }

    public var name: String { raw["name"]?.string ?? "" }

    private var data: [String: JSONValue] {
        get { raw["data"]?.object ?? [:] }
        set { raw["data"] = .object(newValue) }
    }

    public var ideas: [Idea] {
        get { (data["ideas"]?.array ?? []).compactMap { $0.object.map(Idea.init(raw:)) } }
        set { data["ideas"] = .array(newValue.map { .object($0.raw) }) }
    }

    public var steps: [Step] {
        get { (data["steps"]?.array ?? []).compactMap { $0.object.map(Step.init(raw:)) } }
        set { data["steps"] = .array(newValue.map { .object($0.raw) }) }
    }

    private var settings: [String: JSONValue] {
        get { data["settings"]?.object ?? [:] }
        set { data["settings"] = .object(newValue) }
    }

    public var morningEnabled: Bool {
        get { settings["morningEnabled"]?.bool ?? true }
        set { settings["morningEnabled"] = .bool(newValue) }
    }
    /// "HH:MM", as on the web
    public var morningTime: String {
        get { settings["morningTime"]?.string ?? "08:00" }
        set { settings["morningTime"] = .string(newValue) }
    }
    public var notifyAsked: Bool {
        get { settings["notifyAsked"]?.bool ?? false }
        set { settings["notifyAsked"] = .bool(newValue) }
    }

    public var accountEmail: String? { data["account"]?["email"]?.string }

    private var account: [String: JSONValue] {
        get { data["account"]?.object ?? [:] }
        set { data["account"] = .object(newValue) }
    }

    mutating func setSetting(_ key: String, _ value: JSONValue?) {
        if let value { settings[key] = value } else { settings.removeValue(forKey: key) }
    }

    mutating func setAccount(_ key: String, _ value: JSONValue?) {
        if let value { account[key] = value } else { account.removeValue(forKey: key) }
    }

    mutating func setName(_ name: String) { raw["name"] = .string(name) }

    mutating func setList(_ key: String, _ value: [JSONValue]) { data[key] = .array(value) }

    public func idea(_ id: String) -> Idea? { ideas.first { $0.id == id } }
    public func steps(for ideaId: String) -> [Step] { steps.filter { $0.ideaId == ideaId } }
}

public enum GardenError: Error, Equatable {
    case unreadable
}

/// One change to the garden. Each one says exactly what to set, rather than "toggle", so the same change can be
/// applied again to a newer copy of the garden if someone saved from the web at the same moment.
public enum GardenEdit: Equatable, Sendable {
    case plant(Idea, steps: [Step])
    case addSteps([Step])
    case setStepDone(stepId: String, doneAt: Date?)
    case setStepText(stepId: String, text: String, source: StepSource)
    case setReminder(stepId: String, remindAt: Date?)
    case deleteStep(stepId: String)
    case reorderSteps([String])
    case rename(ideaId: String, title: String)
    case bloom(ideaId: String, note: String?, at: Date)
    case compost(ideaId: String)
    case regrow(ideaId: String)
    case setMorning(enabled: Bool, time: String)
    case setNotifyAsked
    case setSoundOff(Bool)
    case setHome([HomeModule])
    /// The name shown in Bloom, up to 40 characters as on the web
    case setName(String)
    case setEmail(String?)
    /// A small JPEG as a data URL, or nil to remove the photo
    case setAvatar(String?)
    /// Start over: ideas, steps, materials and team gardens go, and Today's layout goes back to the default;
    /// the account and other settings stay
    case clearGarden
    /// Adds the demo ideas; adding them again starts them fresh, as the web's "Add the demo garden" does
    case addDemo(ideas: [Idea], steps: [Step])
    /// Starts, changes or (with nil) leaves the team garden, as the web's Community page does
    case setTeamGarden(TeamGarden?)
    /// Starts another team garden alongside the ones already growing
    case addTeamGarden(TeamGarden)
    /// Changes one team garden (found by its id), keeping the others and any fields this app doesn't know
    case updateTeamGarden(TeamGarden)
    /// Leaves or closes one team garden; the next one moves up to settings.teamGarden
    case removeTeamGarden(id: String)
    /// The sample flowers this person has cheered
    case setCheered([String])
    /// Counts one AI breakdown in settings.aiCredits, the same rule as the web's credits.ts useCredit
    case useBreakdown(now: Date)
    /// Gives back this month's AI breakdowns (Developer tools, for demos)
    case resetBreakdowns(now: Date)
    /// Puts a material at the top of the shelf. Its file is uploaded before this edit is made.
    case addMaterial(Material)
    /// Takes a material off the shelf; its file is deleted from storage once this save goes through
    case removeMaterial(id: String)
    /// The note on a material (a voice memo's transcript, or a note's text, which also renames it)
    case setMaterialNote(id: String, note: String)
    case setMaterialTags(id: String, tags: [String])
    /// Files a material under an idea, or with nil leaves it loose
    case fileMaterial(id: String, ideaId: String?)

    public func apply(to doc: inout GardenDocument) {
        switch self {
        case .plant(let idea, let steps):
            guard doc.idea(idea.id) == nil else { return }
            doc.ideas.insert(idea, at: 0)
            doc.steps.append(contentsOf: steps)
        case .addSteps(let new):
            let existing = Set(doc.steps.map(\.id))
            doc.steps.append(contentsOf: new.filter { !existing.contains($0.id) })
        case .setStepDone(let id, let doneAt):
            guard let i = doc.steps.firstIndex(where: { $0.id == id }) else { return }
            var steps = doc.steps
            steps[i].doneAt = doneAt
            doc.steps = steps
            // Finishing a step waters its idea
            if let doneAt { updateIdea(steps[i].ideaId, in: &doc) { $0.lastWateredAt = doneAt } }
        case .setStepText(let id, let text, let source):
            updateStep(id, in: &doc) { $0.text = text; $0.source = source }
        case .setReminder(let id, let remindAt):
            updateStep(id, in: &doc) { $0.remindAt = remindAt; $0.notifiedAt = nil }
        case .deleteStep(let id):
            doc.steps.removeAll { $0.id == id }
        case .reorderSteps(let ids):
            reorder(ids, in: &doc)
        case .rename(let id, let title):
            let clean = clampName(title)
            guard !clean.isEmpty else { return }
            updateIdea(id, in: &doc) { $0.title = clean }
        case .bloom(let id, let note, let at):
            updateIdea(id, in: &doc) {
                $0.status = .bloomed
                $0.finishedAt = at
                $0.lastWateredAt = at
                let trimmed = note?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                $0.finishNote = trimmed.isEmpty ? nil : trimmed
            }
        case .compost(let id):
            updateIdea(id, in: &doc) { $0.status = .composted }
        case .regrow(let id):
            updateIdea(id, in: &doc) { $0.status = .growing; $0.finishedAt = nil }
        case .setMorning(let enabled, let time):
            doc.morningEnabled = enabled
            doc.morningTime = time
        case .setNotifyAsked:
            doc.notifyAsked = true
        case .setSoundOff(let off):
            doc.setSetting("soundOff", .bool(off))
        case .setHome(let modules):
            doc.setSetting("home", .array(modules.map { .object(["id": .string($0.id.rawValue), "on": .bool($0.on)]) }))
        case .setName(let name):
            let clean = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(40))
            if !clean.isEmpty { doc.setName(clean) }
        case .setEmail(let email):
            let clean = email?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            doc.setAccount("email", clean.isEmpty ? nil : .string(clean))
        case .setAvatar(let avatar):
            doc.setAccount("avatar", avatar.map { .string($0) } ?? .null)
        case .clearGarden:
            doc.ideas = []
            doc.steps = []
            doc.setList("materials", [])
            // Team gardens, the people in them and cheers go too; other settings and the account stay
            doc.setTeamGardens([])
            doc.setCheered([])
            // Today's cards, in their default order and on/off, as on a new account
            doc.setSetting("home", nil)
        case .useBreakdown(let now):
            let month = monthKey(now)
            let credits = doc.json["data"]?["settings"]?["aiCredits"]
            let used = credits?["month"]?.string == month ? Int(credits?["used"]?.number ?? 0) : 0
            doc.setSetting("aiCredits", .object(["month": .string(month), "used": .number(Double(used + 1))]))
        case .resetBreakdowns(let now):
            doc.setSetting("aiCredits", .object(["month": .string(monthKey(now)), "used": .number(0)]))
        case .setTeamGarden(let team):
            doc.setTeamGarden(team)
        case .addTeamGarden(let team):
            let gardens = doc.teamGardens
            if !gardens.contains(where: { $0.id == team.id }) { doc.setTeamGardens(gardens + [team]) }
        case .updateTeamGarden(let team):
            doc.setTeamGardens(doc.teamGardens.map { $0.id == team.id ? team : $0 })
        case .removeTeamGarden(let id):
            doc.setTeamGardens(doc.teamGardens.filter { $0.id != id })
        case .setCheered(let ids):
            doc.setCheered(ids)
        case .addMaterial(let material):
            var list = doc.materials
            guard !list.contains(where: { $0.id == material.id }) else { return }
            list.insert(material, at: 0)
            doc.setMaterials(list)
        case .removeMaterial(let id):
            doc.setMaterials(doc.materials.filter { $0.id != id })
        case .setMaterialNote(let id, let note):
            doc.updateMaterial(id) {
                $0.note = note
                if $0.isNote { $0.name = noteName(note) }
            }
        case .setMaterialTags(let id, let tags):
            doc.updateMaterial(id) { $0.tags = tags }
        case .fileMaterial(let id, let ideaId):
            doc.updateMaterial(id) { $0.ideaId = ideaId }
        case .addDemo(let ideas, let steps):
            let demo = Set(ideas.map(\.id))
            doc.ideas = ideas + doc.ideas.filter { !demo.contains($0.id) }
            doc.steps = steps + doc.steps.filter { !demo.contains($0.ideaId) }
        }
    }

    private func updateIdea(_ id: String, in doc: inout GardenDocument, _ change: (inout Idea) -> Void) {
        var ideas = doc.ideas
        guard let i = ideas.firstIndex(where: { $0.id == id }) else { return }
        change(&ideas[i])
        doc.ideas = ideas
    }

    private func updateStep(_ id: String, in doc: inout GardenDocument, _ change: (inout Step) -> Void) {
        var steps = doc.steps
        guard let i = steps.firstIndex(where: { $0.id == id }) else { return }
        change(&steps[i])
        doc.steps = steps
    }

    // The same slot-keeping reorder as the web's reorderSteps: the dragged steps take the order numbers they
    // already had, so steps of other ideas keep their places.
    private func reorder(_ ids: [String], in doc: inout GardenDocument) {
        var steps = doc.steps
        let byId = Dictionary(steps.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var next = (steps.compactMap(\.order).max() ?? -1) + 1
        var slots: [Double] = ids.map { id in
            if let order = byId[id]?.order { return order }
            defer { next += 1 }
            return next
        }
        slots.sort()
        let order = Dictionary(zip(ids, slots), uniquingKeysWith: { a, _ in a })
        for i in steps.indices { if let o = order[steps[i].id] { steps[i].order = o } }
        doc.steps = steps
    }
}

public extension GardenDocument {
    func applying(_ edits: [GardenEdit]) -> GardenDocument {
        var copy = self
        for edit in edits { edit.apply(to: &copy) }
        return copy
    }
}
