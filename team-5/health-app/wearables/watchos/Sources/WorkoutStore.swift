import Foundation
import Combine
import WatchConnectivity
import WatchKit

struct ArchiveDisk {
    let url: URL
    init(url: URL? = nil) {
        self.url = url ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("FormeWatch", isDirectory: true).appendingPathComponent("workout.json")
    }
    func load() throws -> WatchArchive {
        guard FileManager.default.fileExists(atPath: url.path) else { return WatchArchive() }
        let data = try Data(contentsOf: url)
        guard data.count <= 1_000_000 else { throw WatchFailure.invalid("Saved watch data is too large to restore.") }
        let archive = try JSONDecoder().decode(WatchArchive.self, from: data)
        try archive.validate()
        return archive
    }
    func save(_ archive: WatchArchive) throws {
        var directory = url.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var values = URLResourceValues(); values.isExcludedFromBackup = true
        try directory.setResourceValues(values)
        let encoder = JSONEncoder(); encoder.outputFormatting = [.sortedKeys]
        let data = try encoder.encode(archive)
        guard data.count <= 1_000_000 else { throw WatchFailure.invalid("Watch storage is full. Sync or discard saved workouts before continuing.") }
        try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}

@MainActor
final class WorkoutStore: NSObject, ObservableObject {
    @Published private(set) var archive = WatchArchive()
    @Published private(set) var now = WorkoutStore.clock()
    @Published private(set) var connection = "Starting phone connection…"
    @Published var error: String?
    @Published private(set) var restoreFailed = false
    private let disk: ArchiveDisk
    let heartRate = HeartRateTracker()
    let motion = MotionRepTracker()
    private var motionForeground = false
    private var session: WCSession?

    var draft: WatchDraft? { archive.draft?.projected(now: now) }
    // Zero is an invalid-clock sentinel; start/resume/review reject it and an
    // active timer pauses without storing a fabricated timestamp.
    static func clock() -> Int64 { WatchTime.milliseconds(since1970: Date().timeIntervalSince1970) ?? 0 }

    init(disk: ArchiveDisk = ArchiveDisk(), connect: Bool = true) {
        self.disk = disk
        super.init()
        motion.onEstimate = { [weak self] scope, ticket in self?.commitMotion(scope, ticket: ticket) ?? false }
        do { archive = try disk.load() } catch {
            restoreFailed = true
            self.error = "Your saved workout could not be read. Reopen Forme to retry; resetting local data removes this watch's unsynced workout."
        }
        heartRate.recover(with: archive.draft)
        if connect && WCSession.isSupported() {
            session = WCSession.default
            session?.delegate = self
            session?.activate()
        } else { connection = "Phone connection unavailable" }
    }

    @discardableResult
    private func mutate(_ change: (inout WatchArchive) throws -> Void) -> Bool {
        guard !restoreFailed else { return false }
        do {
            var next = archive
            try change(&next)
            try next.validate()
            try disk.save(next) // Publish only after protected atomic persistence succeeds.
            archive = next; error = nil
            heartRate.align(with: next.draft)
            motion.align(draft: next.draft?.projected(now: Self.clock()), foreground: motionForeground)
            return true
        } catch {
            motion.stop("Local saving failed. Automatic counting stopped.")
            self.error = (error as? WatchFailure)?.localizedDescription ?? "Could not save on your watch. Free some storage, then try again."
            return false
        }
    }

    private func changeDraft(_ change: (inout WatchDraft, Int64) throws -> Void) {
        let timestamp = Self.clock(); now = timestamp
        mutate { state in
            guard var draft = state.draft else { return }
            // A backward clock never rewrites the timer anchor or manufactures movement.
            if draft.phase == .active && timestamp < draft.lastTickMs {
                draft.phase = .paused; state.draft = draft
                return
            }
            try change(&draft, timestamp); state.draft = draft
        }
    }

    func tick() {
        now = Self.clock()
        motion.align(draft: draft, foreground: motionForeground); motion.checkFresh()
        guard let saved = archive.draft, saved.phase == .active else { return }
        let projected = saved.projected(now: now)
        if now < saved.lastTickMs {
            changeDraft { draft, _ in draft.phase = .paused }
            error = "The watch clock changed. Check its time before resuming."
        } else if (saved.rest != nil && projected.rest == nil) || projected.phase == .paused {
            let endedRest = saved.rest != nil && projected.rest == nil
            if mutate({ $0.draft = projected }), endedRest { WKInterfaceDevice.current().play(.notification) }
        }
    }

    func checkpoint() {
        changeDraft { draft, timestamp in draft.advance(now: timestamp) }
    }
    func becameActive() {
        tick(); refreshConnection(); transmit()
        heartRate.align(with: archive.draft)
        if let session, session.activationState == .activated { receive(session.receivedApplicationContext) }
    }
    func handleConnectivityBackground() async {
        // Keep the task alive through activation and delegate delivery, then let watchOS suspend it.
        for _ in 0..<100 {
            if Task.isCancelled { return }
            if let session, session.activationState == .activated, !session.hasContentPending {
                receive(session.receivedApplicationContext)
                await Task.yield()
                transmit()
                return
            }
            try? await Task.sleep(nanoseconds: 100_000_000)
        }
    }
    func start() { changeDraft { try $0.start(now: $1) } }
    func setMotionForeground(_ active: Bool) {
        motionForeground = active
        if !active { motion.stop("Automatic counting stopped when Forme left the foreground.") }
    }
    func startAutoCount() {
        guard !restoreFailed, let scope = MotionScope.current(draft, foreground: motionForeground) else { return }
        motion.start(scope: scope)
    }
    func useCalibration() {
        guard motion.phase == .review, let scope = motion.scope else { return }
        if commitMotion(scope, ticket: motion.generation) { motion.beginMatching() }
    }
    private func commitMotion(_ scope: MotionScope, ticket: UUID) -> Bool {
        guard ticket == motion.generation, motion.scope == scope else { return false }
        let timestamp = Self.clock()
        return mutate { state in
            guard var current = state.draft,
                  MotionScope.current(current.projected(now: timestamp), foreground: motionForeground) == scope,
                  let index = current.currentSetIndex else { throw WatchFailure.invalid("This set is no longer available for automatic counting.") }
            current.adjustCount(set: index, delta: 1, now: timestamp); state.draft = current
        }
    }
    func enableHeartRate() {
        guard let draft = archive.draft, !draft.demo, [.ready, .active, .paused].contains(draft.phase) else { return }
        let id = draft.plan.sessionId
        heartRate.enable(for: id) { [weak self] enabled in
            guard let self, self.archive.draft?.plan.sessionId == id else { return }
            self.mutate { $0.draft?.heartRateEnabled = enabled }
        }
    }
    func disableHeartRate() { heartRate.disable(); mutate { $0.draft?.heartRateEnabled = false } }
    func pause() { motion.stop(); changeDraft { $0.pause(now: $1) } }
    func resume() { changeDraft { try $0.resume(now: $1) } }
    func select(_ index: Int) { motion.stop(); changeDraft { try $0.select(index, now: $1) } }
    func complete(_ index: Int) { motion.stop(); changeDraft { try $0.complete(set: index, now: $1) } }
    func count(_ index: Int, exerciseID: String, delta: Int) {
        motion.stop()
        changeDraft { draft, now in
            guard draft.plan.exercises[draft.selectedExercise].id == exerciseID else { return }
            draft.adjustCount(set: index, delta: delta, now: now)
        }
    }
    func setMaximumHeartRate(_ maximum: Int?) { changeDraft { draft, _ in try draft.setMaximumHeartRate(maximum) } }
    func undo() { motion.stop(); changeDraft { $0.undo(now: $1) } }
    func restMore() { changeDraft { $0.adjustRest(seconds: 15, now: $1) } }
    func skipRest() { changeDraft { $0.adjustRest(seconds: -600, now: $1) } }
    func review() { motion.stop(); changeDraft { try $0.review(now: $1) } }
    func edit(_ index: Int, reps: Int?, kilograms: Double?, seconds: Int?) {
        motion.stop()
        changeDraft { try $0.edit(set: index, reps: reps, kilograms: kilograms, seconds: seconds, now: $1) }
    }
    func save() {
        changeDraft { draft, _ in try draft.freeze() }
        transmit()
    }
    func discard() { motion.stop(); mutate { $0.discard() } }
    func resetUnreadableData() {
        // Explicit UI confirmation is required. No automatic reset on decoding or disk errors.
        do {
            try disk.save(WatchArchive())
            archive = WatchArchive(); restoreFailed = false; error = nil
            if let session, session.activationState == .activated { receive(session.receivedApplicationContext) }
        } catch { self.error = "Local reset failed. Reopen Forme and try again." }
    }
    func demo() {
        guard archive.draft == nil else { return }
        let makeSet: (String) -> WatchSet = { id in
            WatchSet(id: id, kind: "working", reps: 8, weightKg: nil, durationSeconds: nil, restSeconds: 45, completed: false)
        }
        let rows = [WatchExercise(id: "demo-squat", exerciseId: nil, catalogVersion: nil, name: "Bodyweight squat",
                                 trainingMode: "strength", note: "Sample workout for trying the controls.", activeSeconds: 0,
                                 energyReferenceId: nil, sets: [makeSet("demo-squat-1"), makeSet("demo-squat-2")]),
                    WatchExercise(id: "demo-pushup", exerciseId: nil, catalogVersion: nil, name: "Wall push-up",
                                  trainingMode: "strength", note: "", activeSeconds: 0, energyReferenceId: nil,
                                  sets: [makeSet("demo-pushup-1"), makeSet("demo-pushup-2")])]
        let plan = WatchPlan(pairingId: UUID().uuidString, ownerId: UUID().uuidString, sessionId: UUID().uuidString,
                             title: "Try Forme", exercises: rows)
        mutate { $0.draft = WatchDraft(plan: plan, demo: true) }
    }

    func receive(_ dictionary: [String: Any]) {
        guard let kind = dictionary["kind"] as? String, let json = dictionary["json"] as? String else { return }
        do {
            switch kind {
            case "plan":
                let plan = try WireCodec.plan(json)
                mutate { try $0.accept(plan) }
            case "ack":
                let receipt = try WireCodec.receipt(json, kind: kind)
                if mutate({ $0.acknowledge(receipt) }), archive.draft?.cloudConfirmed == true {
                    cancelTransfers(pairingID: receipt.pairingId, sessionID: receipt.sessionId)
                }
            case "revoke":
                let receipt = try WireCodec.receipt(json, kind: kind)
                if mutate({ try $0.revoke(receipt) }) { cancelTransfers(pairingID: receipt.pairingId) }
            default: break
            }
        } catch {
            self.error = (error as? WatchFailure)?.localizedDescription ?? "This phone message could not be read. Open Forme on your phone and send it again."
        }
    }

    private func cancelTransfers(pairingID: String, sessionID: String? = nil) {
        session?.outstandingUserInfoTransfers.forEach { transfer in
            guard let json = transfer.userInfo["json"] as? String, let data = json.data(using: .utf8),
                  let result = try? JSONDecoder().decode(WatchResult.self, from: data), result.pairingId == pairingID,
                  sessionID == nil || result.sessionId == sessionID else { return }
            transfer.cancel()
        }
    }

    func transmit() {
        guard !restoreFailed, let draft = archive.draft, draft.phase == .saved, !draft.demo, !draft.cloudConfirmed,
              !archive.revokedPairings.contains(draft.plan.pairingId), let json = draft.frozenResultJSON,
              let session, session.activationState == .activated, session.isCompanionAppInstalled else { return }
        let payload: [String: Any] = ["kind": "result", "json": json]
        if !session.outstandingUserInfoTransfers.contains(where: { $0.userInfo["json"] as? String == json }) {
            session.transferUserInfo(payload)
        }
        if session.isReachable {
            session.sendMessage(payload, replyHandler: nil) { [weak self] _ in
                Task { @MainActor in self?.connection = "Waiting for your phone · workout kept here" }
            }
        }
    }

    private func refreshConnection() {
        guard let session else { return }
        if session.activationState != .activated { connection = "Phone connection starting…" }
        else if !session.isCompanionAppInstalled { connection = "Install Forme on your iPhone" }
        else if session.isReachable { connection = "Phone reachable" }
        else { connection = "Phone not reachable · offline recording available" }
    }

    nonisolated func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        Task { @MainActor [weak self] in
            self?.refreshConnection()
            if error == nil { self?.receive(session.receivedApplicationContext); self?.transmit() }
            else { self?.connection = "Phone connection unavailable. Reopen Forme to retry." }
        }
    }
    nonisolated func sessionReachabilityDidChange(_ session: WCSession) {
        Task { @MainActor [weak self] in self?.refreshConnection(); self?.transmit() }
    }
    nonisolated func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        Task { @MainActor [weak self] in self?.receive(applicationContext) }
    }
    nonisolated func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        Task { @MainActor [weak self] in self?.receive(userInfo) }
    }
    nonisolated func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        Task { @MainActor [weak self] in self?.receive(message) }
    }
    nonisolated func session(_ session: WCSession, didFinish userInfoTransfer: WCSessionUserInfoTransfer, error: Error?) {
        guard error != nil else { return } // OS delivery is not a cloud receipt.
        Task { @MainActor [weak self] in self?.connection = "Transfer paused · workout kept here. Tap Retry sync." }
    }
}

extension WorkoutStore: WCSessionDelegate {}
