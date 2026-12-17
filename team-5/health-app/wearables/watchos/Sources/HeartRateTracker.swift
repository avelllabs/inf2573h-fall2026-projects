import Foundation
import Combine
import HealthKit

/// Live sensor values stay in memory. They are never part of the workout wire payload or disk archive.
@MainActor
final class HeartRateTracker: NSObject, ObservableObject {
    @Published private(set) var bpm: Double?
    @Published private(set) var sampleDate: Date?
    @Published private(set) var status = "Heart rate off"
    @Published private(set) var requesting = false
    private let healthStore = HKHealthStore()
    private let heartType = HKQuantityType.quantityType(forIdentifier: .heartRate)!
    private var session: HKWorkoutSession?
    private var builder: HKLiveWorkoutBuilder?
    private var sessionID: String?
    private var desired: WatchDraft?
    private var recovering = false
    private var requestID: UUID?
    private var failedSessionID: String?

    func currentBPM(now: Date) -> Double? {
        WatchHeartRate.fresh(bpm: bpm, sampleDate: sampleDate, now: now, active: desired?.phase == .active)
    }

    func enable(for id: String, completion: @escaping (Bool) -> Void) {
        guard !requesting else { return }
        guard HKHealthStore.isHealthDataAvailable() else { status = "Heart rate unavailable on this device"; completion(false); return }
        let ticket = UUID(); requestID = ticket; requesting = true; status = "Waiting for Health permission…"
        healthStore.requestAuthorization(toShare: [HKObjectType.workoutType()], read: [heartType]) { [weak self] success, _ in
            Task { @MainActor in
                guard let self, self.requestID == ticket else { return }
                self.requesting = false; self.requestID = nil
                let canStart = success && self.healthStore.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized
                // HealthKit intentionally does not reveal whether heart-rate read access was declined.
                self.status = canStart ? "Waiting for a heart-rate reading" : "Heart rate unavailable · review Health permissions"
                self.failedSessionID = nil
                completion(canStart)
            }
        }
    }

    func align(with draft: WatchDraft?) {
        desired = draft
        guard !recovering else { return }
        guard let draft, draft.heartRateEnabled, !draft.demo,
              [.active, .paused, .review].contains(draft.phase) else {
            let mayBeRequesting = draft.map { !$0.demo && [.ready, .active, .paused].contains($0.phase) } ?? false
            stop(cancelPermissionRequest: !mayBeRequesting)
            if !requesting, draft == nil || draft?.phase == .saved || draft?.phase == .revoked { status = "Heart rate off" }
            return
        }
        if healthStore.authorizationStatus(for: HKObjectType.workoutType()) != .sharingAuthorized {
            failedSessionID = draft.plan.sessionId; stop()
            status = "Heart rate unavailable · review Health permissions"
            return
        }
        if let existing = session {
            guard sessionID == draft.plan.sessionId else { stop(); return }
            if draft.phase == .active && existing.state == .paused { existing.resume(); status = "Waiting for a heart-rate reading" }
            else if draft.phase != .active && existing.state == .running { existing.pause(); bpm = nil; sampleDate = nil; status = "Heart rate paused" }
            return
        }
        guard draft.phase == .active, failedSessionID != draft.plan.sessionId else { return }
        start(draft)
    }

    func recover(with draft: WatchDraft?) {
        guard HKHealthStore.isHealthDataAvailable(), !recovering, session == nil else { return }
        desired = draft; recovering = true
        healthStore.recoverActiveWorkoutSession { [weak self] recovered, _ in
            Task { @MainActor in
                guard let self else { return }
                self.recovering = false
                if let recovered {
                    let recoveredBuilder = recovered.associatedWorkoutBuilder()
                    if let current = self.desired, current.heartRateEnabled, !current.demo,
                       self.failedSessionID != current.plan.sessionId,
                       [.active, .paused, .review].contains(current.phase),
                       [.running, .paused].contains(recovered.state),
                       recoveredBuilder.metadata[HKMetadataKeyExternalUUID] as? String == current.plan.sessionId {
                        self.session = recovered; self.builder = recoveredBuilder; self.sessionID = current.plan.sessionId
                        self.configure(recovered, builder: recoveredBuilder)
                        self.status = "Waiting for a fresh heart-rate reading"
                    } else {
                        recovered.end(); recoveredBuilder.discardWorkout()
                    }
                }
                self.align(with: self.desired)
            }
        }
    }

    private func configure(_ session: HKWorkoutSession, builder: HKLiveWorkoutBuilder) {
        session.delegate = self; builder.delegate = self
        let source = HKLiveWorkoutDataSource(healthStore: healthStore, workoutConfiguration: session.workoutConfiguration)
        // Do not collect distance or energy into this builder; this feature displays heart rate only.
        for type in source.typesToCollect where type != heartType { source.disableCollection(for: type) }
        builder.dataSource = source
    }

    private func start(_ draft: WatchDraft) {
        guard HKHealthStore.isHealthDataAvailable(),
              healthStore.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else {
            status = "Heart rate unavailable · review Health permissions"; failedSessionID = draft.plan.sessionId; return
        }
        do {
            let configuration = HKWorkoutConfiguration()
            let modes = Set(draft.plan.exercises.map(\.trainingMode))
            configuration.activityType = modes == ["strength"] ? .traditionalStrengthTraining
                : modes == ["cardio"] ? .mixedCardio : modes == ["mobility"] ? .flexibility : .other
            configuration.locationType = .unknown
            let fresh = try HKWorkoutSession(healthStore: healthStore, configuration: configuration)
            let live = fresh.associatedWorkoutBuilder()
            session = fresh; builder = live; sessionID = draft.plan.sessionId
            configure(fresh, builder: live)
            let identity = draft.plan.sessionId
            // Exact identity is required for recovery; never attach an unrelated sensor session.
            live.addMetadata([HKMetadataKeyExternalUUID: identity]) { [weak self] success, _ in
                Task { @MainActor in
                    guard let self, self.session === fresh, self.desired?.plan.sessionId == identity else { return }
                    guard success, self.desired?.phase == .active else { self.stop(); return }
                    let date = Date()
                    fresh.startActivity(with: date)
                    live.beginCollection(withStart: date) { [weak self] began, _ in
                        Task { @MainActor in
                            guard let self, self.session === fresh else { return }
                            if !began { self.failedSessionID = identity; self.stop(); self.status = "Heart rate unavailable · tap Enable to retry" }
                        }
                    }
                }
            }
            status = "Waiting for a heart-rate reading"
        } catch {
            failedSessionID = draft.plan.sessionId
            status = "Heart rate unavailable · another workout may be running"
        }
    }

    func stop(cancelPermissionRequest: Bool = true) {
        if cancelPermissionRequest { requestID = nil; requesting = false }
        let oldSession = session, oldBuilder = builder
        session = nil; builder = nil; sessionID = nil; bpm = nil; sampleDate = nil
        oldSession?.end()
        oldBuilder?.discardWorkout()
        // Forme does not call finishWorkout() or upload raw sensor samples.
        // Apple Watch may independently keep sensor samples in Apple Health during a session.
    }
    func disable() {
        // Respect the immediate off action even if persisting the preference fails.
        // Only another explicit Enable clears this in-memory session fence.
        failedSessionID = desired?.plan.sessionId
        stop(); status = "Heart rate off"
    }

    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
                                   from fromState: HKWorkoutSessionState, date: Date) {
        Task { @MainActor [weak self] in
            guard let self, self.session === workoutSession else { return }
            if toState == .ended {
                self.failedSessionID = self.sessionID; self.stop(); self.status = "Heart-rate session ended · tap Enable to retry"
            } else if toState == .paused || toState == .running {
                if toState == .paused { self.bpm = nil; self.sampleDate = nil; self.status = "Heart rate paused" }
                // Pause/resume completes asynchronously. A second tap may have changed the
                // manual phase before this callback; reconcile against the latest intention.
                self.align(with: self.desired)
            }
        }
    }
    nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        Task { @MainActor [weak self] in
            guard let self, self.session === workoutSession else { return }
            self.failedSessionID = self.sessionID; self.stop(); self.status = "Heart rate unavailable · tap Enable to retry"
        }
    }
    nonisolated func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
    nonisolated func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        Task { @MainActor [weak self] in
            guard let self, self.builder === workoutBuilder, self.desired?.phase == .active,
                  collectedTypes.contains(self.heartType), let statistics = workoutBuilder.statistics(for: self.heartType),
                  let quantity = statistics.mostRecentQuantity(), let interval = statistics.mostRecentQuantityDateInterval() else { return }
            let value = quantity.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
            guard value.isFinite, value > 0, let start = workoutBuilder.startDate, interval.end >= start else { return }
            self.bpm = value; self.sampleDate = interval.end; self.status = "Live heart rate"
        }
    }
}

extension HeartRateTracker: HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {}
