import Foundation
import Combine
import CoreMotion

enum MotionCapturePhase: Equatable { case idle, settling(Int), recording, review, matching, stopped(String) }

@MainActor
final class MotionRepTracker: ObservableObject {
    typealias Phase = MotionCapturePhase
    @Published private(set) var phase: Phase = .idle
    private(set) var scope: MotionScope?
    private(set) var generation = UUID()
    var onEstimate: ((MotionScope, UUID) -> Bool)?
    private let manager = CMMotionManager()
    private let queue: OperationQueue = { let q = OperationQueue(); q.maxConcurrentOperationCount = 1; q.qualityOfService = .userInitiated; return q }()
    private let worker = MotionWorker()
    private var lastCallback = 0.0

    func start(scope: MotionScope) {
        stop()
        guard manager.isDeviceMotionAvailable else { phase = .stopped("Motion unavailable on this watch."); return }
        self.scope = scope; phase = .settling(3)
        let ticket = generation, worker = worker
        queue.addOperation { worker.reset(ticket: ticket) }
        startUpdates(ticket: ticket)
    }
    private func startUpdates(ticket: UUID) {
        lastCallback = ProcessInfo.processInfo.systemUptime
        manager.deviceMotionUpdateInterval = 1 / 25
        let worker = worker
        manager.startDeviceMotionUpdates(to: queue) { [weak self] motion, error in
            guard error == nil, let motion else {
                worker.fail(ticket: ticket)
                Task { @MainActor in if self?.generation == ticket { self?.stop("Motion unavailable. Calibrate again.") } }; return
            }
            let a = motion.userAcceleration, r = motion.rotationRate
            let frame = MotionFrame(time: motion.timestamp, values: [a.x, a.y, a.z, r.x, r.y, r.z])
            do {
                let age = ProcessInfo.processInfo.systemUptime - frame.time
                guard (-0.05...0.5).contains(age) else { throw WatchFailure.invalid("Motion data arrived late. Calibrate again.") }
                let event = try worker.receive(frame, ticket: ticket)
                Task { @MainActor in
                    guard let self, self.generation == ticket, let scope = self.scope else { return }
                    guard ProcessInfo.processInfo.systemUptime - frame.time <= 0.5 else {
                        self.stop("Motion data arrived late. Calibrate again."); return
                    }
                    self.lastCallback = ProcessInfo.processInfo.systemUptime
                    if let stage = event.phase { self.phase = stage }
                    if event.count && self.onEstimate?(scope, ticket) != true { self.stop("Count could not be saved. Automatic counting stopped.") }
                }
            } catch {
                worker.fail(ticket: ticket)
                let message = error.localizedDescription
                Task { @MainActor in if self?.generation == ticket { self?.stop(message) } }
            }
        }
    }
    func reviewCalibration() {
        guard phase == .recording else { return }
        manager.stopDeviceMotionUpdates()
        let worker = worker, ticket = generation
        queue.addOperation { [weak self] in
            do {
                try worker.finish(ticket: ticket)
                Task { @MainActor in if self?.generation == ticket { self?.phase = .review } }
            } catch {
                let message = error.localizedDescription
                Task { @MainActor in if self?.generation == ticket { self?.stop(message) } }
            }
        }
    }
    func beginMatching() {
        guard phase == .review, scope != nil else { return }
        let worker = worker, ticket = generation
        queue.addOperation { worker.match(ticket: ticket) }
        phase = .matching; startUpdates(ticket: ticket)
    }
    func align(draft: WatchDraft?, foreground: Bool) {
        if let scope, MotionScope.current(draft, foreground: foreground) != scope { stop("Automatic counting stopped. Calibrate again for this set.") }
    }
    func checkFresh() {
        guard scope != nil, phase != .review else { return }
        if ProcessInfo.processInfo.systemUptime - lastCallback > 1 { stop("No fresh motion data. Calibrate again.") }
    }
    func stop(_ reason: String? = nil) {
        generation = UUID(); scope = nil; manager.stopDeviceMotionUpdates()
        phase = reason.map(Phase.stopped) ?? .idle
        let worker = worker, ticket = generation
        queue.addOperation { worker.reset(ticket: ticket) }
    }
}

/// Every access happens on the one serial motion queue. No frame/template is serialized.
private final class MotionWorker: @unchecked Sendable {
    private var ticket = UUID()
    private var firstTime: Double?
    private var previous: Double?
    private var previousProcessed: Double?
    private var capture: [MotionFrame] = []
    private var detector: MotionRepDetector?
    private var matching = false
    private var reviewing = false
    private var countdown = 3
    private var failed = false
    func reset(ticket: UUID) {
        self.ticket = ticket; firstTime = nil; previous = nil; previousProcessed = nil; capture = []; detector = nil
        matching = false; reviewing = false; countdown = 3
        failed = false
    }
    func fail(ticket: UUID) { if ticket == self.ticket { failed = true; capture = []; detector = nil } }
    func receive(_ frame: MotionFrame, ticket: UUID) throws -> (phase: MotionCapturePhase?, count: Bool) {
        guard ticket == self.ticket, !reviewing, !failed else { return (nil, false) }
        try frame.validate(after: previous); previous = frame.time
        if let previousProcessed, frame.time - previousProcessed < 0.039 { return (nil, false) }
        previousProcessed = frame.time
        if matching { return (nil, try detector?.push(frame) ?? false) }
        if firstTime == nil { firstTime = frame.time }
        let elapsed = frame.time - firstTime!
        if elapsed < 3 {
            let remaining = Int(ceil(3 - elapsed))
            if remaining != countdown { countdown = remaining; return (.settling(remaining), false) }
            return (nil, false)
        }
        guard capture.count < 300, elapsed <= 15 else { throw WatchFailure.invalid("Calibration took too long. Record one repetition and hold still.") }
        capture.append(frame)
        return (capture.count == 1 ? .recording : nil, false)
    }
    func finish(ticket: UUID) throws {
        guard ticket == self.ticket else { return }
        detector = try MotionRepDetector(calibration: capture); capture = []; reviewing = true
    }
    func match(ticket: UUID) {
        guard ticket == self.ticket, detector != nil else { return }
        previous = nil; previousProcessed = nil; reviewing = false; matching = true
    }
}
