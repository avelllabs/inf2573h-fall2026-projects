import BloomCore
import Foundation
import Observation

/// Everything the screens show comes from here: who's using Bloom and their garden.
/// Every change goes through `apply`, as one GardenEdit. For a signed-in person the edit is also queued and saved
/// to the shared garden (the same one the web uses); if the web saved at the same moment, the queued edits are
/// replayed on the fresh copy, so nobody's change is lost.
@Observable
@MainActor
final class GardenStore {
    enum Session: Equatable {
        case signedOut
        /// The demo garden lives only on this phone and starts fresh each time
        case demo
        /// A Google account; the garden is the shared one in Supabase
        case cloud(CloudUser)
    }

    enum SaveState: Equatable {
        case idle, saving, saved
        case failed(String)
    }

    private(set) var session: Session = .signedOut { didSet { updateWidgets() } }
    private(set) var doc: GardenDocument = .empty(name: "") { didSet { updateWidgets() } }
    private(set) var saveState: SaveState = .idle
    private(set) var signingIn = false
    var signInError: String?

    @ObservationIgnored private var revision = 0
    /// Edits made here that the cloud hasn't confirmed yet, oldest first
    @ObservationIgnored private var unsaved: [GardenEdit] = []
    @ObservationIgnored private var saveTask: Task<Void, Never>?
    /// Materials whose files the cloud garden listed at its last save, so a removed one's file can be deleted after
    @ObservationIgnored private var savedFiles: Set<String> = []
    @ObservationIgnored private var downloads: [String: Task<URL, Error>] = [:]

    var ideas: [Idea] { doc.ideas }
    var steps: [Step] { doc.steps }
    var materials: [Material] { doc.materials }
    var name: String { doc.name }
    var isCloud: Bool { if case .cloud = session { return true }; return false }

    init() {
        // A saved Google session opens the garden straight away
        if let saved = SupabaseAuth.shared.session {
            session = .cloud(saved.user)
            Task { await openCloud() }
        }
    }

    /// The home-screen widgets show this garden, or the sample one when no one is signed in
    private func updateWidgets() {
        WidgetBridge.gardenChanged(session == .signedOut ? nil : doc)
    }

    // MARK: Sessions

    func startDemo() {
        doc = sampleGarden(now: .now)
        session = .demo
        // The demo's shelf starts with the same photo as the web's
        MaterialCache.clear(demo: true)
        if let cat = Bundle.main.url(forResource: "cat-reference", withExtension: "jpg"),
           let photo = doc.materials.first(where: { $0.id == demoPhotoID }) {
            try? FileManager.default.copyItem(at: cat, to: MaterialCache.url(for: photo, demo: true))
        }
        NotificationScheduler.shared.sync(nil)
    }

    func signInWithGoogle() async {
        signInError = nil
        signingIn = true
        defer { signingIn = false }
        do {
            let auth = try await SupabaseAuth.shared.signInWithGoogle()
            session = .cloud(auth.user)
            await openCloud()
        } catch let error as SupabaseAuth.AuthError {
            signInError = error.errorDescription
        } catch {
            signInError = "Google sign-in didn't finish. Please try again."
        }
    }

    func leave() {
        let wasCloud = isCloud
        saveTask?.cancel()
        unsaved = []
        session = .signedOut
        doc = .empty(name: "")
        revision = 0
        savedFiles = []
        saveState = .idle
        // Nothing of this garden stays on the phone: the demo's files and the cloud files cached here go
        MaterialCache.clear(demo: true)
        if wasCloud { MaterialCache.clear(demo: false) }
        Navigator.shared.tab = .today
        NotificationScheduler.shared.sync(nil)
        if wasCloud { Task { await SupabaseAuth.shared.signOut() } }
    }

    // MARK: The shared garden

    /// Reads the cloud garden (or makes a first one, as the web does) and shows it
    func openCloud() async {
        guard case .cloud(let user) = session else { return }
        guard let auth = await SupabaseAuth.shared.validSession() else { leave(); return }
        do {
            let remote = try await GardenSync.read(user: user, token: auth.accessToken)
            if let remoteDoc = remote.document {
                var merged = remoteDoc
                for edit in unsaved { edit.apply(to: &merged) }
                doc = merged
                revision = remote.revision
                savedFiles = remoteDoc.materialFileIDs
            } else if revision == 0 {
                doc = GardenSync.newGarden(for: user)
                revision = 0
                savedFiles = []
                unsaved = []
                scheduleSave(after: .zero, forceFirst: true)
            }
            if saveState == .idle || !unsaved.isEmpty { saveState = unsaved.isEmpty ? .saved : saveState }
            NotificationScheduler.shared.sync(notificationGarden)
        } catch GardenSync.SyncError.signedOut {
            leave()
        } catch {
            saveState = .failed((error as? GardenSync.SyncError)?.errorDescription ?? "Your cloud garden couldn't be opened.")
        }
    }

    /// Back in the app: pick up changes made on the web meanwhile
    func refreshFromCloud() async {
        guard isCloud, unsaved.isEmpty else { return }
        await openCloud()
    }

    func retrySave() { scheduleSave(after: .zero) }

    func apply(_ edit: GardenEdit) {
        edit.apply(to: &doc)
        if isCloud {
            unsaved.append(edit)
            scheduleSave(after: .milliseconds(700))
        }
        NotificationScheduler.shared.sync(notificationGarden)
    }

    /// The garden whose reminders become iPhone notifications: the person's own garden only, never the demo's
    /// sample reminders (as on the web, where only signed-in gardens get system notifications)
    var notificationGarden: GardenDocument? { isCloud ? doc : nil }

    private func scheduleSave(after delay: Duration, forceFirst: Bool = false) {
        saveTask?.cancel()
        saveTask = Task {
            try? await Task.sleep(for: delay)
            guard !Task.isCancelled else { return }
            await save(forceFirst: forceFirst)
        }
    }

    private func save(forceFirst: Bool) async {
        guard case .cloud(let user) = session, forceFirst || !unsaved.isEmpty else { return }
        guard let auth = await SupabaseAuth.shared.validSession() else { saveState = .failed(GardenSync.SyncError.signedOut.errorDescription!); return }
        saveState = .saving
        let sending = unsaved.count
        for attempt in 1...3 {
            do {
                let sent = doc
                revision = try await GardenSync.save(sent, user: user, token: auth.accessToken, revision: revision)
                unsaved.removeFirst(min(sending, unsaved.count))
                await deleteRemovedFiles(saved: sent, user: user, token: auth.accessToken)
                saveState = unsaved.isEmpty ? .saved : .saving
                if !unsaved.isEmpty { scheduleSave(after: .milliseconds(300)) }
                return
            } catch GardenSync.SyncError.conflict where attempt < 3 {
                // The web saved meanwhile: start from its copy and replay what this phone changed
                guard let remote = try? await GardenSync.read(user: user, token: auth.accessToken), let fresh = remote.document else { break }
                var merged = fresh
                for edit in unsaved { edit.apply(to: &merged) }
                doc = merged
                revision = remote.revision
                savedFiles = fresh.materialFileIDs
            } catch {
                saveState = .failed((error as? GardenSync.SyncError)?.errorDescription ?? "Your changes haven't been saved yet.")
                return
            }
        }
        saveState = .failed("Your garden changed on another device. Your changes are kept here; tap Retry.")
    }

    /// Once a save that dropped materials goes through, their files are deleted from storage too, as the web does.
    /// Only the garden that was actually saved counts, so a file is never deleted while the cloud still lists it.
    private func deleteRemovedFiles(saved: GardenDocument, user: CloudUser, token: String) async {
        let now = saved.materialFileIDs
        let removed = savedFiles.subtracting(now)
        savedFiles = now
        guard !removed.isEmpty else { return }
        do { try await MaterialStorage.delete(ids: Array(removed), user: user, token: token) } catch {
            // The garden is saved; the files can be tidied up later from the web or by the team
        }
    }

    // MARK: Materials

    /// Where a material's file is on this phone, downloading it first if it's only in the cloud so far
    func fileURL(for m: Material) async throws -> URL {
        let url = MaterialCache.url(for: m, demo: !isCloud)
        if FileManager.default.fileExists(atPath: url.path) { return url }
        if let running = downloads[m.id] { return try await running.value }
        guard case .cloud(let user) = session else { throw MaterialStorage.StorageError.download }
        let task = Task { () throws -> URL in
            guard let auth = await SupabaseAuth.shared.validSession() else { throw MaterialStorage.StorageError.signedOut }
            try await MaterialStorage.download(id: m.id, to: url, user: user, token: auth.accessToken)
            return url
        }
        downloads[m.id] = task
        defer { downloads[m.id] = nil }
        return try await task.value
    }

    /// Puts a material on the shelf. Its file is uploaded first, as on the web, so the garden never lists a file
    /// that isn't in storage yet. `file` is moved into Bloom's own folder.
    func addMaterial(_ m: Material, file: URL?) async throws {
        let owner = session
        if let file {
            let home = MaterialCache.url(for: m, demo: !isCloud)
            if file != home {
                try? FileManager.default.removeItem(at: home)
                try FileManager.default.moveItem(at: file, to: home)
            }
            if case .cloud(let user) = session {
                guard let auth = await SupabaseAuth.shared.validSession() else { throw MaterialStorage.StorageError.signedOut }
                try await MaterialStorage.upload(file: home, id: m.id, type: m.type, user: user, token: auth.accessToken)
            }
        }
        // Someone signed out or switched gardens while it was uploading
        guard session == owner else { throw MaterialStorage.StorageError.upload }
        apply(.addMaterial(m))
    }

    /// Takes a material off the shelf. In the cloud its file is deleted once the save goes through.
    func removeMaterial(_ m: Material) {
        apply(.removeMaterial(id: m.id))
        try? FileManager.default.removeItem(at: MaterialCache.url(for: m, demo: !isCloud))
    }

    // MARK: Reading the garden

    func idea(_ id: String) -> Idea? { doc.idea(id) }

    func state(of idea: Idea, now: Date = .now) -> PlantState { plantState(idea, steps: doc.steps, now: now) }

    func today(now: Date = .now) -> TodaySteps { todaysSteps(ideas: doc.ideas, steps: doc.steps, now: now) }

    func activity() -> [String: DayActivity] { activityByDay(ideas: doc.ideas, steps: doc.steps) }

    func resting(now: Date = .now) -> [Idea] { restingIdeas(doc.ideas, steps: doc.steps, now: now) }

    /// Done steps of ideas still in the garden, newest first
    func doneEarlier(limit: Int = 30) -> [Step] {
        let live = Set(doc.ideas.filter { $0.status != .composted }.map(\.id))
        return doc.steps.filter { $0.isDone && live.contains($0.ideaId) }
            .sorted { ($0.doneAt ?? .distantPast) > ($1.doneAt ?? .distantPast) }
            .prefix(limit).map { $0 }
    }

    // MARK: Changing it

    /// Ticks a step done, or back to not done
    func toggle(_ step: Step) {
        // Finishing a step waters its idea: two little drops, as on the web
        if !step.isDone { SoundEffects.play(.water, enabled: !doc.soundOff) }
        apply(.setStepDone(stepId: step.id, doneAt: step.isDone ? nil : .now))
        // Then, if the idea's next step has no reminder yet, offer to set one
        if !step.isDone, let next = nextOpenStep(of: step.ideaId), next.remindAt == nil {
            Task {
                try? await Task.sleep(for: .milliseconds(700))
                promptReminderFor = next.id
            }
        }
    }

    /// The idea's next step still to do, in the person's order
    func nextOpenStep(of ideaId: String) -> Step? {
        doc.steps(for: ideaId).filter { !$0.isDone }.sorted { byOrder($0, $1) ?? ($0.createdAt < $1.createdAt) }.first
    }

    // MARK: Moments the screens show

    /// The step whose reminder is being changed (a sheet over everything)
    var editingReminderFor: String?
    /// The step open for editing: wording, reminder, done, delete (a sheet over everything)
    var editingStep: String?
    /// The next step to offer a reminder for, after one is done
    var promptReminderFor: String?

    /// Plants a new idea, with its first step if there is one. Same rules as the web: a random colour, a random one
    /// of the garden's flowers, a short name.
    @discardableResult
    func plant(note: String, firstStep: String?, source: StepSource = .you, suggestedBy: SuggestedBy? = nil,
               remindAt: Date? = nil, laterSteps: [String] = [], laterBy: SuggestedBy? = nil) -> Idea {
        let now = Date.now
        let cleanNote = note.trimmingCharacters(in: .whitespacesAndNewlines)
        var idea = Idea(title: titleFrom(cleanNote), note: cleanNote, color: PetalColor.allCases.randomElement() ?? .cobalt, createdAt: now)
        // Any of the garden's flowers, picked at random, the same as the web
        idea.flower = pickFlower(ideas)
        var steps: [Step] = []
        if let text = firstStep?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty {
            steps.append(Step(ideaId: idea.id, text: text, source: source, createdAt: now, remindAt: remindAt, suggestedBy: suggestedBy))
            steps += laterSteps.map { Step(ideaId: idea.id, text: $0, source: .bloom, createdAt: now, suggestedBy: laterBy) }
        }
        apply(.plant(idea, steps: steps))
        return idea
    }

    /// Plants an idea with the steps the person put in order, the first one next. Each step keeps who wrote it
    /// and its own reminder. They're a millisecond apart, so they stay in this order.
    @discardableResult
    func plant(note: String, steps drafts: [(text: String, source: StepSource, by: SuggestedBy?, remindAt: Date?)]) -> Idea {
        let now = Date.now
        let cleanNote = note.trimmingCharacters(in: .whitespacesAndNewlines)
        var idea = Idea(title: titleFrom(cleanNote), note: cleanNote, color: PetalColor.allCases.randomElement() ?? .cobalt, createdAt: now)
        // Any of the garden's flowers, picked at random, the same as the web
        idea.flower = pickFlower(ideas)
        let steps = drafts.enumerated().map { index, draft in
            Step(ideaId: idea.id, text: draft.text, source: draft.source, createdAt: now.addingTimeInterval(Double(index) / 1000),
                 remindAt: draft.remindAt, suggestedBy: draft.source == .bloom ? draft.by : nil)
        }
        apply(.plant(idea, steps: steps))
        return idea
    }
}
