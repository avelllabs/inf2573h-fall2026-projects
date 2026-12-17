import Foundation
import XCTest
@testable import FormeWatchCore

final class MotionRepDetectorTests: XCTestCase {
    private let epoch: Int64 = 1_791_417_600_000 // Synthetic 2026 epoch; valid on arm64_32.
    private func wave(_ phase: Double, amplitude: Double = 1) -> [Double] {
        let angle = phase * 2 * Double.pi
        return [sin(angle), 0.5 * sin(2 * angle), 0.3 * sin(3 * angle),
                0.7 * sin(angle), 0.2 * sin(2 * angle), 0.1 * sin(3 * angle)].map { $0 * amplitude }
    }
    private func calibration() -> [MotionFrame] {
        stride(from: 0.0, through: 3.2, by: 0.04).map { time in
            MotionFrame(time: time, values: time >= 0.4 && time <= 2.4 ? wave((time - 0.4) / 2) : Array(repeating: 0, count: 6))
        }
    }
    private func countCycles(scale: Double, count: Int, amplitude: Double = 1) throws -> Int {
        var detector = try MotionRepDetector(calibration: calibration())
        let length = 2 * scale, spacing = length + 0.4
        var accepted = 0
        for time in stride(from: 0.0, through: Double(count) * spacing + 1, by: 0.04) {
            let within = time.truncatingRemainder(dividingBy: spacing)
            let index = Int(time / spacing)
            let values = index < count && within <= length ? wave(within / length, amplitude: amplitude) : Array(repeating: 0, count: 6)
            if try detector.push(MotionFrame(time: 100 + time, values: values)) { accepted += 1 }
        }
        return accepted
    }
    func testThreeFullCyclesAtSeveralTemposCountOnceEach() throws {
        for scale in [0.8, 1.0, 1.25] { XCTAssertEqual(try countCycles(scale: scale, count: 3), 3, "Tempo \(scale)") }
    }
    func testDoublePeaksInOneFullWaveformDoNotDoubleCount() throws {
        XCTAssertEqual(try countCycles(scale: 1, count: 1), 1)
        XCTAssertEqual(try countCycles(scale: 1, count: 3, amplitude: 0.7), 3)
    }
    func testQuietAndTinyNoiseCannotBeAmplifiedIntoRepetitions() throws {
        XCTAssertEqual(try countCycles(scale: 1, count: 3, amplitude: 0.01), 0)
        var detector = try MotionRepDetector(calibration: calibration())
        for time in stride(from: 10.0, through: 16.0, by: 0.04) {
            XCTAssertFalse(try detector.push(MotionFrame(time: time, values: Array(repeating: 0, count: 6))))
        }
    }
    func testPartialAndUnrelatedMotionAreRejected() throws {
        for unrelated in [false, true] {
            var detector = try MotionRepDetector(calibration: calibration())
            var accepted = 0
            for time in stride(from: 0.0, through: 8.0, by: 0.04) {
                let phase = time.truncatingRemainder(dividingBy: 2.4)
                var values = phase < 1 ? wave(phase / 2) : Array(repeating: 0.0, count: 6)
                if unrelated { values = [0, 0, sin(time * 7), 0, 0, 0] }
                if try detector.push(MotionFrame(time: 50 + time, values: values)) { accepted += 1 }
            }
            XCTAssertEqual(accepted, 0)
        }
    }
    func testInvalidAndInterruptedSamplesFailClosedAndFreshDetectorResets() throws {
        var detector = try MotionRepDetector(calibration: calibration())
        _ = try detector.push(MotionFrame(time: 100, values: wave(0)))
        XCTAssertThrowsError(try detector.push(MotionFrame(time: 100, values: wave(0.1))))
        XCTAssertThrowsError(try detector.push(MotionFrame(time: 99, values: wave(0.1))))
        XCTAssertThrowsError(try detector.push(MotionFrame(time: 101, values: wave(0.1))))
        XCTAssertThrowsError(try detector.push(MotionFrame(time: 100.04, values: [.nan, 0, 0, 0, 0, 0])))
        XCTAssertThrowsError(try detector.push(MotionFrame(time: 100.04, values: [0, 0])))
        XCTAssertThrowsError(try detector.push(MotionFrame(time: 100.04, values: wave(0.1))))
        detector = try MotionRepDetector(calibration: calibration())
        XCTAssertFalse(try detector.push(MotionFrame(time: 200, values: Array(repeating: 0, count: 6))))
    }
    func testCalibrationRequiresQuietStartReturnHoldAndMotion() throws {
        let frames = calibration()
        XCTAssertThrowsError(try MotionRepDetector(calibration: Array(frames.dropFirst(15))))
        XCTAssertThrowsError(try MotionRepDetector(calibration: Array(frames.prefix(50))))
        XCTAssertThrowsError(try MotionRepDetector(calibration: frames.map { MotionFrame(time: $0.time, values: Array(repeating: 0, count: 6)) }))
        XCTAssertThrowsError(try MotionRepDetector(calibration: frames.map { MotionFrame(time: $0.time, values: $0.values.map(abs)) }))
    }
    func testMotionScopeRejectsForegroundRestPauseCompletedAndChangedIdentities() throws {
        let set = WatchSet(id: "set", kind: "working", reps: 8, weightKg: nil, durationSeconds: nil, restSeconds: 30, completed: false)
        let row = WatchExercise(id: "movement", exerciseId: nil, catalogVersion: nil, name: "Synthetic", trainingMode: "strength",
                                note: "", activeSeconds: 0, energyReferenceId: nil, sets: [set])
        let plan = WatchPlan(pairingId: UUID().uuidString, ownerId: UUID().uuidString, sessionId: UUID().uuidString, title: "Test", exercises: [row])
        var draft = WatchDraft(plan: plan); try draft.start(now: epoch + 1000)
        let scope = try XCTUnwrap(MotionScope.current(draft, foreground: true))
        XCTAssertNil(MotionScope.current(draft, foreground: false))
        draft.demo = true; XCTAssertEqual(MotionScope.current(draft, foreground: true), scope)
        draft.phase = .paused; XCTAssertNil(MotionScope.current(draft, foreground: true)); draft.phase = .active
        draft.rest = RestState(exerciseId: row.id, setId: set.id, remainingMs: 1000)
        XCTAssertNil(MotionScope.current(draft, foreground: true)); draft.rest = nil
        draft.plan.sessionId = UUID().uuidString; XCTAssertNotEqual(MotionScope.current(draft, foreground: true), scope)
        draft.plan.exercises[0].sets[0].completed = true; XCTAssertNil(MotionScope.current(draft, foreground: true))
    }
}
