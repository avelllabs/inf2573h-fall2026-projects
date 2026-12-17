import Foundation

enum WatchFailure: LocalizedError {
    case invalid(String)
    var errorDescription: String? { if case let .invalid(message) = self { return message }; return nil }
}

// watchOS arm64_32 has a 32-bit Int. Epoch milliseconds and elapsed arithmetic
// must never pass through it, including during Codable archive recovery.
enum WatchTime {
    static let minimumTimestampMs: Int64 = 1_577_836_800_000 // 2020-01-01, matching the phone contract
    static let maximumTimestampMs: Int64 = 9_007_199_254_740_991 // JSON safe integer
    static let maximumSessionSpanMs: Int64 = 30 * 86_400_000
    static func validTimestamp(_ value: Int64) -> Bool { (minimumTimestampMs...maximumTimestampMs).contains(value) }
    static func milliseconds(since1970 seconds: TimeInterval) -> Int64? {
        let value = (seconds * 1000).rounded(.down)
        guard value.isFinite, value >= Double(minimumTimestampMs), value <= Double(maximumTimestampMs) else { return nil }
        return Int64(value)
    }
    static func validSession(start: Int64, finish: Int64, active: Int64) -> Bool {
        guard validTimestamp(start), validTimestamp(finish), finish >= start,
              (1000...WatchDraft.limitMs).contains(active) else { return false }
        // Both operands have been bounded before subtraction, even for corrupt archives.
        let span = finish - start
        return span <= maximumSessionSpanMs && active <= span
    }
}

struct WatchLoad: Codable, Equatable {
    var basis: String
    var source: String
    var equipmentId: String
    var equipmentInstance: String?
    var historySessionId: String?
    var guidance: String

    enum CodingKeys: String, CodingKey { case basis, source, equipmentId, equipmentInstance, historySessionId, guidance }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(basis, forKey: .basis); try c.encode(source, forKey: .source)
        try c.encode(equipmentId, forKey: .equipmentId); try c.encode(guidance, forKey: .guidance)
        try c.encode(equipmentInstance, forKey: .equipmentInstance)
        try c.encode(historySessionId, forKey: .historySessionId)
    }
}

struct WatchSet: Codable, Equatable, Identifiable {
    var id: String
    var kind: String
    var reps: Int?
    var weightKg: Double?
    var durationSeconds: Int?
    var restSeconds: Int
    var completed: Bool
    var load: WatchLoad?

    enum CodingKeys: String, CodingKey { case id, kind, reps, weightKg, durationSeconds, restSeconds, completed, load }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id); try c.encode(kind, forKey: .kind)
        try c.encode(reps, forKey: .reps); try c.encode(weightKg, forKey: .weightKg)
        try c.encode(durationSeconds, forKey: .durationSeconds); try c.encode(restSeconds, forKey: .restSeconds)
        try c.encode(completed, forKey: .completed); try c.encode(load, forKey: .load)
    }

    func validate() throws {
        guard WireCodec.rowID(id), ["warmup", "working"].contains(kind), (0...600).contains(restSeconds),
              (reps == nil) != (durationSeconds == nil), reps.map({ (1...100).contains($0) }) ?? true,
              durationSeconds.map({ (1...14400).contains($0) }) ?? true else {
            throw WatchFailure.invalid("This set is not supported. Send the workout again from Forme.")
        }
        if let kg = weightKg {
            guard reps != nil, kg.isFinite, (0...500).contains(kg), abs(kg * 100 - (kg * 100).rounded()) < 0.000001 else {
                throw WatchFailure.invalid("Use a weight between 0 and 500 kg, with up to two decimals.")
            }
        }
        if let load {
            guard ["per_dumbbell", "total_external", "machine_stack"].contains(load.basis),
                  ["user", "completed_history", "coach_estimate", "minimum_setting", "clarification"].contains(load.source),
                  WireCodec.rowID(load.equipmentId), !load.guidance.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                  load.guidance.utf16.count <= 600,
                  load.equipmentInstance.map({ !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && $0.utf16.count <= 120 }) ?? true,
                  load.source == "completed_history" ? (load.historySessionId.flatMap(UUID.init(uuidString:)) != nil) : load.historySessionId == nil,
                  ["minimum_setting", "clarification"].contains(load.source) ? weightKg == nil : weightKg != nil else {
                throw WatchFailure.invalid("The weight meaning is incomplete. Review it on your phone.")
            }
        }
    }

    var loadLabel: String {
        switch load?.basis {
        case "per_dumbbell": return "kg / dumbbell"
        case "total_external": return "kg total"
        case "machine_stack": return "kg on machine"
        default: return "kg · basis unset"
        }
    }
}

struct WatchExercise: Codable, Equatable, Identifiable {
    var id: String
    var exerciseId: String?
    var catalogVersion: String?
    var name: String
    var trainingMode: String
    var note: String
    var activeSeconds: Int
    var energyReferenceId: String?
    var sets: [WatchSet]

    enum CodingKeys: String, CodingKey { case id, exerciseId, catalogVersion, name, trainingMode, note, activeSeconds, energyReferenceId, sets }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(id, forKey: .id); try c.encode(exerciseId, forKey: .exerciseId)
        try c.encode(catalogVersion, forKey: .catalogVersion); try c.encode(name, forKey: .name)
        try c.encode(trainingMode, forKey: .trainingMode); try c.encode(note, forKey: .note)
        try c.encode(activeSeconds, forKey: .activeSeconds); try c.encode(energyReferenceId, forKey: .energyReferenceId)
        try c.encode(sets, forKey: .sets)
    }

    func validate(ready: Bool) throws {
        guard WireCodec.rowID(id), !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, name.utf16.count <= 160,
              note.utf16.count <= 1000, ["strength", "cardio", "mobility", "mixed"].contains(trainingMode),
              (0...14400).contains(activeSeconds), energyReferenceId == nil,
              (exerciseId == nil) == (catalogVersion == nil),
              exerciseId.map(WireCodec.rowID) ?? true, catalogVersion.map({ !$0.isEmpty && $0.utf16.count <= 100 }) ?? true,
              (1...20).contains(sets.count), Set(sets.map(\.id)).count == sets.count,
              !ready || (activeSeconds == 0 && sets.allSatisfy({ !$0.completed })) else {
            throw WatchFailure.invalid("This workout has unsupported movement data. Review it on your phone.")
        }
        try sets.forEach { try $0.validate() }
    }
}

struct WatchPlan: Codable, Equatable {
    var schemaVersion: Int = 1
    var kind: String = "plan"
    var pairingId: String
    var ownerId: String
    var sessionId: String
    var title: String
    var exercises: [WatchExercise]

    func validate(ready: Bool = true) throws {
        guard schemaVersion == 1, kind == "plan", UUID(uuidString: pairingId) != nil,
              UUID(uuidString: ownerId) != nil, UUID(uuidString: sessionId) != nil,
              !title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, title.utf16.count <= 120,
              (1...30).contains(exercises.count), Set(exercises.map(\.id)).count == exercises.count else {
            throw WatchFailure.invalid("This workout cannot be opened. Send it again from Forme.")
        }
        try exercises.forEach { try $0.validate(ready: ready) }
    }
}

struct WatchReceipt: Codable {
    var schemaVersion: Int
    var kind: String
    var pairingId: String
    var ownerId: String
    var sessionId: String?
}

struct WatchResult: Codable {
    var schemaVersion = 1
    var kind = "result"
    var pairingId: String
    var ownerId: String
    var sessionId: String
    var startedAtMs: Int64
    var finishedAtMs: Int64
    var activeMs: Int64
    var exercises: [WatchExercise]
}

enum WireCodec {
    static let byteLimit = 90_000
    static func rowID(_ value: String) -> Bool {
        value.range(of: "^[A-Za-z0-9_-]{1,80}$", options: .regularExpression) != nil
    }
    static func data(_ json: String) throws -> Data {
        let data = Data(json.utf8)
        guard data.count <= byteLimit else { throw WatchFailure.invalid("The workout is too large to transfer.") }
        return data
    }
    static func keys(_ object: [String: Any], required: Set<String>, optional: Set<String> = []) throws {
        let actual = Set(object.keys)
        guard required.isSubset(of: actual), actual.isSubset(of: required.union(optional)) else {
            throw WatchFailure.invalid("This message uses an unsupported workout format.")
        }
    }
    static func plan(_ json: String) throws -> WatchPlan {
        let bytes = try data(json)
        guard let raw = try JSONSerialization.jsonObject(with: bytes) as? [String: Any],
              let rows = raw["exercises"] as? [[String: Any]] else { throw WatchFailure.invalid("The workout message is incomplete.") }
        try keys(raw, required: ["schemaVersion", "kind", "pairingId", "ownerId", "sessionId", "title", "exercises"])
        for row in rows {
            try keys(row, required: ["id", "exerciseId", "catalogVersion", "name", "trainingMode", "note", "activeSeconds", "energyReferenceId", "sets"])
            guard let sets = row["sets"] as? [[String: Any]] else { throw WatchFailure.invalid("The workout has no sets.") }
            for set in sets {
                try keys(set, required: ["id", "kind", "reps", "weightKg", "durationSeconds", "restSeconds", "completed"], optional: ["load"])
                if let load = set["load"] as? [String: Any] {
                    try keys(load, required: ["basis", "source", "equipmentId", "equipmentInstance", "historySessionId", "guidance"])
                }
            }
        }
        let plan = try JSONDecoder().decode(WatchPlan.self, from: bytes)
        try plan.validate()
        return plan
    }
    static func receipt(_ json: String, kind: String) throws -> WatchReceipt {
        let bytes = try data(json)
        guard let raw = try JSONSerialization.jsonObject(with: bytes) as? [String: Any] else { throw WatchFailure.invalid("Invalid connection message.") }
        var required: Set<String> = ["schemaVersion", "kind", "pairingId", "ownerId"]
        if kind == "ack" { required.insert("sessionId") }
        try keys(raw, required: required)
        let receipt = try JSONDecoder().decode(WatchReceipt.self, from: bytes)
        guard receipt.schemaVersion == 1, receipt.kind == kind, UUID(uuidString: receipt.pairingId) != nil,
              UUID(uuidString: receipt.ownerId) != nil,
              kind != "ack" || receipt.sessionId.flatMap(UUID.init(uuidString:)) != nil else {
            throw WatchFailure.invalid("Invalid connection receipt.")
        }
        return receipt
    }
    static func json<T: Encodable>(_ value: T) throws -> String {
        let encoder = JSONEncoder(); encoder.outputFormatting = [.sortedKeys]
        let data = try encoder.encode(value)
        guard data.count <= byteLimit, let text = String(data: data, encoding: .utf8) else {
            throw WatchFailure.invalid("The workout is too large to save.")
        }
        return text
    }
}

enum WorkoutPhase: String, Codable { case ready, active, paused, review, saved, revoked }
struct RestState: Codable, Equatable { var exerciseId: String; var setId: String; var remainingMs: Int64 }
struct SetPosition: Codable, Equatable { var exercise: Int; var set: Int }

enum WatchHeartRate {
    static let maximumRange = 40...240
    static func fresh(bpm: Double?, sampleDate: Date?, now: Date, active: Bool) -> Double? {
        guard active, let bpm, bpm.isFinite, bpm > 0, let sampleDate,
              (-2...30).contains(now.timeIntervalSince(sampleDate)) else { return nil }
        return bpm
    }
    enum Zone: Equatable {
        case below, band(Int), above
        var title: String {
            switch self { case .below: return "Below Zone 1"; case .band(let number): return "Zone \(number)"; case .above: return "Above Zone 5" }
        }
        var range: String {
            switch self {
            case .below: return "<50% max"
            case .band(let number): return "\(40 + number * 10)–\(number == 5 ? "" : "<")\(50 + number * 10)% max"
            case .above: return ">100% max"
            }
        }
    }
    static func zone(bpm: Double?, maximum: Int?) -> Zone? {
        guard let bpm, bpm.isFinite, bpm > 0, let maximum, maximumRange.contains(maximum) else { return nil }
        // Compare the sensor value itself. Rounded display BPM never selects the band.
        let maxBPM = Double(maximum)
        if bpm < maxBPM * 0.5 { return .below }
        for number in 1...4 {
            if bpm < maxBPM * Double(50 + number * 10) / 100 { return .band(number) }
        }
        return bpm <= maxBPM ? .band(5) : .above
    }
    struct Position: Equatable { var segment: Int; var fraction: Double }
    static func position(bpm: Double?, maximum: Int?) -> Position? {
        guard let bpm, let maximum, let current = zone(bpm: bpm, maximum: maximum) else { return nil }
        switch current {
        case .below: return Position(segment: 0, fraction: 0)
        case .above: return Position(segment: 4, fraction: 1)
        case .band(let number):
            let lower = Double(maximum) * Double(40 + number * 10) / 100
            let upper = Double(maximum) * Double(50 + number * 10) / 100
            return Position(segment: number - 1, fraction: min(1, max(0, (bpm - lower) / (upper - lower))))
        }
    }
}

struct WatchDraft: Codable {
    static let limitMs: Int64 = 14_400_000
    var plan: WatchPlan
    var demo = false
    var heartRateEnabled = false
    var phase: WorkoutPhase = .ready
    var startedAtMs: Int64?
    var finishedAtMs: Int64?
    var activeMs: Int64 = 0
    var lastTickMs: Int64 = 0
    var selectedExercise = 0
    var rest: RestState?
    var exerciseActiveMs: [String: Int64] = [:]
    var lastCompleted: SetPosition?
    var frozenResultJSON: String?
    var cloudConfirmed = false
    // Optional fields let archives written before manual counting decode unchanged.
    // Composite keys keep identically named set IDs in different movements isolated.
    var manualRepCounts: [String: Int]?
    var repTargets: [String: Int]?
    var maximumHeartRate: Int?

    var completedCount: Int { plan.exercises.reduce(0) { $0 + $1.sets.filter(\.completed).count } }
    var totalCount: Int { plan.exercises.reduce(0) { $0 + $1.sets.count } }
    var currentSetIndex: Int? { plan.exercises[selectedExercise].sets.firstIndex { !$0.completed } }

    func countKey(exercise: Int, set: Int) -> String {
        "\(plan.exercises[exercise].id)/\(plan.exercises[exercise].sets[set].id)"
    }
    func countedReps(exercise: Int, set: Int) -> Int {
        let item = plan.exercises[exercise].sets[set]
        guard item.reps != nil else { return 0 }
        return manualRepCounts?[countKey(exercise: exercise, set: set)] ?? (item.completed ? item.reps ?? 0 : 0)
    }
    func targetReps(exercise: Int, set: Int) -> Int? {
        repTargets?[countKey(exercise: exercise, set: set)] ?? plan.exercises[exercise].sets[set].reps
    }
    mutating func adjustCount(set index: Int, delta: Int, now: Int64) {
        guard phase == .active, plan.exercises[selectedExercise].sets.indices.contains(index),
              plan.exercises[selectedExercise].sets[index].reps != nil,
              !plan.exercises[selectedExercise].sets[index].completed else { return }
        advance(now: now)
        guard phase == .active, rest == nil else { return }
        let key = countKey(exercise: selectedExercise, set: index)
        let count = countedReps(exercise: selectedExercise, set: index)
        let target = targetReps(exercise: selectedExercise, set: index)!
        if manualRepCounts == nil { manualRepCounts = [:] }
        if repTargets == nil { repTargets = [:] }
        manualRepCounts?[key] = min(100, max(0, count + min(100, max(-100, delta))))
        repTargets?[key] = target
    }
    mutating func setMaximumHeartRate(_ maximum: Int?) throws {
        guard maximum == nil || WatchHeartRate.maximumRange.contains(maximum!) else {
            throw WatchFailure.invalid("Enter a maximum heart rate between 40 and 240 bpm, or leave zones off.")
        }
        guard [.ready, .active, .paused].contains(phase), !demo else { return }
        maximumHeartRate = maximum
    }

    mutating func start(now: Int64) throws {
        guard phase == .ready else { return }
        guard WatchTime.validTimestamp(now) else { throw WatchFailure.invalid("Check the watch clock before starting.") }
        startedAtMs = now; lastTickMs = now; phase = .active
    }
    mutating func advance(now: Int64) {
        guard phase == .active else { return }
        guard WatchTime.validTimestamp(now), WatchTime.validTimestamp(lastTickMs),
              (0...Self.limitMs).contains(activeMs) else { phase = .paused; return }
        guard now > lastTickMs else { return }
        let delta = min(now - lastTickMs, Self.limitMs - activeMs)
        let rested = min(delta, rest?.remainingMs ?? 0)
        let movement = delta - rested
        let row = plan.exercises[selectedExercise]
        // When every set in the selected movement is done, no further movement is inferred.
        if row.sets.contains(where: { !$0.completed }) {
            let milliseconds = (exerciseActiveMs[row.id] ?? 0) + movement
            exerciseActiveMs[row.id] = milliseconds
            // Active movement time is bounded by four hours, safe even for Int32.
            plan.exercises[selectedExercise].activeSeconds = Int(milliseconds / 1000)
        }
        if let running = rest {
            let remaining = max(0, running.remainingMs - delta)
            rest = remaining == 0 ? nil : RestState(exerciseId: running.exerciseId, setId: running.setId, remainingMs: remaining)
        }
        activeMs += delta; lastTickMs = now
        if activeMs >= Self.limitMs { phase = .paused }
    }
    mutating func pause(now: Int64) { advance(now: now); if phase == .active { phase = .paused } }
    mutating func resume(now: Int64) throws {
        guard phase == .paused || phase == .review else { return }
        guard WatchTime.validTimestamp(now), activeMs < Self.limitMs, now >= lastTickMs else { throw WatchFailure.invalid("Check the watch clock, or finish this four-hour session.") }
        phase = .active; finishedAtMs = nil; lastTickMs = now
    }
    mutating func select(_ index: Int, now: Int64) throws {
        guard [.active, .paused].contains(phase), plan.exercises.indices.contains(index) else { return }
        advance(now: now); selectedExercise = index; rest = nil
    }
    mutating func edit(set index: Int, reps: Int?, kilograms: Double?, seconds: Int?, now: Int64) throws {
        guard [.active, .paused].contains(phase), plan.exercises[selectedExercise].sets.indices.contains(index),
              !plan.exercises[selectedExercise].sets[index].completed else { return }
        var set = plan.exercises[selectedExercise].sets[index]
        if set.weightKg != kilograms { set.load = nil }
        set.reps = reps; set.weightKg = kilograms; set.durationSeconds = seconds
        try set.validate(); advance(now: now)
        plan.exercises[selectedExercise].sets[index] = set
        if let reps {
            let key = countKey(exercise: selectedExercise, set: index)
            if repTargets == nil { repTargets = [:] }
            repTargets?[key] = reps
        }
    }
    mutating func complete(set index: Int, now: Int64) throws {
        guard phase == .active, plan.exercises[selectedExercise].sets.indices.contains(index),
              !plan.exercises[selectedExercise].sets[index].completed else { return }
        try plan.exercises[selectedExercise].sets[index].validate()
        if plan.exercises[selectedExercise].sets[index].reps != nil {
            guard countedReps(exercise: selectedExercise, set: index) >= 1 else {
                throw WatchFailure.invalid("Count at least one repetition before completing this set.")
            }
        }
        advance(now: now)
        guard phase == .active else { return }
        if let target = targetReps(exercise: selectedExercise, set: index) {
            let key = countKey(exercise: selectedExercise, set: index)
            let actual = countedReps(exercise: selectedExercise, set: index)
            if repTargets == nil { repTargets = [:] }
            if manualRepCounts == nil { manualRepCounts = [:] }
            repTargets?[key] = target; manualRepCounts?[key] = actual
            plan.exercises[selectedExercise].sets[index].reps = actual
        }
        plan.exercises[selectedExercise].sets[index].completed = true
        lastCompleted = SetPosition(exercise: selectedExercise, set: index)
        let row = plan.exercises[selectedExercise], set = row.sets[index]
        rest = set.restSeconds > 0 ? RestState(exerciseId: row.id, setId: set.id, remainingMs: Int64(set.restSeconds) * 1000) : nil
    }
    mutating func undo(now: Int64) {
        guard [.active, .paused].contains(phase), let previous = lastCompleted else { return }
        advance(now: now)
        if let target = targetReps(exercise: previous.exercise, set: previous.set) {
            let key = countKey(exercise: previous.exercise, set: previous.set)
            let actual = countedReps(exercise: previous.exercise, set: previous.set)
            if manualRepCounts == nil { manualRepCounts = [:] }
            if repTargets == nil { repTargets = [:] }
            manualRepCounts?[key] = actual; repTargets?[key] = target
            plan.exercises[previous.exercise].sets[previous.set].reps = target
        }
        plan.exercises[previous.exercise].sets[previous.set].completed = false
        selectedExercise = previous.exercise; rest = nil; lastCompleted = nil
    }
    mutating func adjustRest(seconds: Int, now: Int64) {
        guard [.active, .paused].contains(phase) else { return }
        advance(now: now)
        guard let running = rest else { return }
        let deltaMs = Int64(min(600, max(-600, seconds))) * 1000
        let remaining = min(600_000, max(0, running.remainingMs + deltaMs))
        rest = remaining > 0 ? RestState(exerciseId: running.exerciseId, setId: running.setId, remainingMs: remaining) : nil
    }
    mutating func review(now: Int64) throws {
        guard [.active, .paused].contains(phase) else { return }
        guard completedCount > 0 else { throw WatchFailure.invalid("Complete at least one set before saving. You can discard an empty workout.") }
        guard WatchTime.validTimestamp(now) else { throw WatchFailure.invalid("Check the watch clock before saving.") }
        advance(now: now); phase = .review; finishedAtMs = max(now, lastTickMs)
    }
    mutating func freeze() throws {
        if phase == .saved { return }
        guard phase == .review, let start = startedAtMs, let finish = finishedAtMs,
              WatchTime.validSession(start: start, finish: finish, active: activeMs),
              completedCount > 0 else { throw WatchFailure.invalid("Record at least one second and one completed set before saving.") }
        try plan.validate(ready: false)
        let result = WatchResult(pairingId: plan.pairingId, ownerId: plan.ownerId, sessionId: plan.sessionId,
                                 startedAtMs: start, finishedAtMs: finish, activeMs: activeMs, exercises: plan.exercises)
        frozenResultJSON = try WireCodec.json(result); phase = .saved; rest = nil
    }
    func projected(now: Int64) -> WatchDraft { var copy = self; copy.advance(now: now); return copy }
}

struct WatchArchive: Codable {
    var schemaVersion = 1
    var draft: WatchDraft?
    var revokedPairings: [String] = []
    var consumedSessions: [String] = []

    mutating func accept(_ plan: WatchPlan) throws {
        try plan.validate()
        guard !revokedPairings.contains(plan.pairingId), !consumedSessions.contains(plan.sessionId) else { return }
        if let current = draft {
            if current.plan.sessionId == plan.sessionId {
                guard current.plan.pairingId == plan.pairingId, current.plan.ownerId == plan.ownerId else {
                    throw WatchFailure.invalid("A different account sent a conflicting workout.")
                }
                return // Delayed/repeated plan delivery never resets actual progress.
            }
            guard current.phase == .saved && current.cloudConfirmed else {
                throw WatchFailure.invalid("Finish or discard the current workout before receiving another.")
            }
        }
        guard consumedSessions.count < 1000 else { throw WatchFailure.invalid("Reconnect this watch from Forme before starting another workout.") }
        draft = WatchDraft(plan: plan)
    }
    mutating func acknowledge(_ receipt: WatchReceipt) {
        guard let current = draft, current.phase == .saved, !current.demo,
              receipt.pairingId == current.plan.pairingId, receipt.ownerId == current.plan.ownerId,
              receipt.sessionId == current.plan.sessionId, !revokedPairings.contains(receipt.pairingId) else { return }
        draft?.cloudConfirmed = true
        if !consumedSessions.contains(current.plan.sessionId) { consumedSessions.append(current.plan.sessionId) }
    }
    mutating func revoke(_ receipt: WatchReceipt) throws {
        // Keep tombstones even if the matching plan has not arrived yet.
        if !revokedPairings.contains(receipt.pairingId) {
            guard revokedPairings.count < 1000 else { throw WatchFailure.invalid("Reset this watch's local data before reconnecting.") }
            revokedPairings.append(receipt.pairingId)
        }
        if draft?.plan.pairingId == receipt.pairingId && draft?.plan.ownerId == receipt.ownerId { draft?.phase = .revoked }
    }
    mutating func discard() {
        if let current = draft, !current.demo, !consumedSessions.contains(current.plan.sessionId) { consumedSessions.append(current.plan.sessionId) }
        draft = nil
    }
    func validate() throws {
        guard schemaVersion == 1, revokedPairings.count <= 1000, consumedSessions.count <= 1001,
              revokedPairings.allSatisfy({ UUID(uuidString: $0) != nil }),
              consumedSessions.allSatisfy({ UUID(uuidString: $0) != nil }) else { throw WatchFailure.invalid("Saved watch data could not be restored.") }
        guard let draft else { return }
        try draft.plan.validate(ready: draft.phase == .ready)
        let repKeys = Set(draft.plan.exercises.enumerated().flatMap { exerciseIndex, row in
            row.sets.enumerated().compactMap { setIndex, item in
                item.reps == nil ? nil : draft.countKey(exercise: exerciseIndex, set: setIndex)
            }
        })
        guard draft.manualRepCounts?.allSatisfy({ repKeys.contains($0.key) && (0...100).contains($0.value) }) ?? true,
              draft.repTargets?.allSatisfy({ repKeys.contains($0.key) && (1...100).contains($0.value) }) ?? true,
              draft.maximumHeartRate.map({ WatchHeartRate.maximumRange.contains($0) }) ?? true else {
            throw WatchFailure.invalid("Saved repetition or heart-rate display settings are invalid.")
        }
        guard draft.plan.exercises.indices.contains(draft.selectedExercise), (0...WatchDraft.limitMs).contains(draft.activeMs),
              (0...WatchTime.maximumTimestampMs).contains(draft.lastTickMs),
              draft.startedAtMs.map(WatchTime.validTimestamp) ?? true,
              draft.finishedAtMs.map(WatchTime.validTimestamp) ?? true,
              draft.exerciseActiveMs.values.allSatisfy({ (0...WatchDraft.limitMs).contains($0) }),
              draft.rest.map({ (1...600_000).contains($0.remainingMs) }) ?? true,
              [.ready, .revoked].contains(draft.phase) || (draft.startedAtMs != nil && draft.lastTickMs >= draft.startedAtMs!),
              draft.phase != .saved || draft.frozenResultJSON != nil else { throw WatchFailure.invalid("Saved workout data is incomplete.") }
        if let finish = draft.finishedAtMs {
            guard let start = draft.startedAtMs, finish >= start, finish >= draft.lastTickMs,
                  draft.activeMs <= finish - start else { throw WatchFailure.invalid("Saved workout timing is inconsistent.") }
        }
        if [.review, .saved].contains(draft.phase), draft.finishedAtMs == nil {
            throw WatchFailure.invalid("Saved workout end time is missing.")
        }
        if let json = draft.frozenResultJSON {
            let bytes = try WireCodec.data(json)
            guard let raw = try JSONSerialization.jsonObject(with: bytes) as? [String: Any] else {
                throw WatchFailure.invalid("Saved workout result could not be restored.")
            }
            try WireCodec.keys(raw, required: ["schemaVersion", "kind", "pairingId", "ownerId", "sessionId", "startedAtMs", "finishedAtMs", "activeMs", "exercises"])
            let result = try JSONDecoder().decode(WatchResult.self, from: bytes)
            guard result.schemaVersion == 1, result.kind == "result", result.ownerId == draft.plan.ownerId,
                  result.pairingId == draft.plan.pairingId, result.sessionId == draft.plan.sessionId,
                  result.startedAtMs == draft.startedAtMs, result.finishedAtMs == draft.finishedAtMs,
                  result.activeMs == draft.activeMs, result.exercises == draft.plan.exercises, draft.completedCount > 0,
                  WatchTime.validSession(start: result.startedAtMs, finish: result.finishedAtMs, active: result.activeMs) else {
                throw WatchFailure.invalid("Saved workout result timing or identity is inconsistent.")
            }
            // Keep the exact confirmed bytes for retries; validation never re-encodes them.
        }
        if let last = draft.lastCompleted {
            guard draft.plan.exercises.indices.contains(last.exercise), draft.plan.exercises[last.exercise].sets.indices.contains(last.set) else {
                throw WatchFailure.invalid("Saved set recovery data is incomplete.")
            }
        }
    }
}
