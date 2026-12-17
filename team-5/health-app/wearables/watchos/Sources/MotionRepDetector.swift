import Foundation

struct MotionFrame {
    let time: Double
    let values: [Double] // Acceleration in g, then rotation rate in radians/second.
    var weighted: [Double] { values.enumerated().map { $0.element * ($0.offset < 3 ? 1 : 0.25) } }
    var energy: Double { sqrt(weighted.reduce(0) { $0 + $1 * $1 }) }
    func validate(after previous: Double?) throws {
        guard time.isFinite, time >= 0, values.count == 6,
              values.enumerated().allSatisfy({ $0.element.isFinite && abs($0.element) <= ($0.offset < 3 ? 8 : 40) }),
              previous.map({ time > $0 && time - $0 <= 0.25 }) ?? true else {
            throw WatchFailure.invalid("Motion was interrupted. Start calibration again.")
        }
    }
}

struct MotionScope: Equatable {
    let session: String
    let movement: String
    let set: String
    static func current(_ draft: WatchDraft?, foreground: Bool) -> MotionScope? {
        guard foreground, let draft, draft.phase == .active, draft.rest == nil,
              let index = draft.currentSetIndex,
              draft.plan.exercises[draft.selectedExercise].sets[index].reps != nil,
              draft.countedReps(exercise: draft.selectedExercise, set: index) < 100 else { return nil }
        return MotionScope(session: draft.plan.sessionId, movement: draft.plan.exercises[draft.selectedExercise].id,
                           set: draft.plan.exercises[draft.selectedExercise].sets[index].id)
    }
}

/// Pure, bounded waveform matching. Synthetic tests do not establish human counting accuracy.
struct MotionRepDetector {
    private let template: [Double]
    private let templateNorm: Double
    let duration: Double
    private var frames: [MotionFrame] = []
    private var previousTime: Double?
    private var acceptedEnd = -Double.infinity
    private var best: (score: Double, end: Double)?
    private var failed = false

    init(calibration captured: [MotionFrame]) throws {
        guard (35...300).contains(captured.count) else { throw WatchFailure.invalid("Record one full repetition, then hold still for one second.") }
        var previous: Double?
        for frame in captured { try frame.validate(after: previous); previous = frame.time }
        // The final touch is excluded; the preceding hold must demonstrate a quiet return.
        let frames = captured.filter { $0.time <= captured.last!.time - 0.24 }
        let peak = frames.map(\.energy).max() ?? 0
        let quiet = max(0.04, peak * 0.08)
        guard peak >= 0.12, let end = frames.last,
              let beginning = frames.first,
              frames.filter({ $0.time <= beginning.time + 0.2 }).allSatisfy({ $0.energy < quiet }),
              frames.filter({ $0.time >= end.time - 0.28 }).allSatisfy({ $0.energy < quiet }),
              let first = frames.firstIndex(where: { $0.energy >= quiet }),
              let last = frames.lastIndex(where: { $0.energy >= quiet }) else {
            throw WatchFailure.invalid("No clear full repetition and still return. Try again, then hold still before tapping.")
        }
        let trimmed = Array(frames[max(0, first - 1)...min(frames.count - 1, last + 1)])
        var net = Array(repeating: 0.0, count: 6)
        var travel = 0.0
        for pair in zip(trimmed, trimmed.dropFirst()) {
            let dt = pair.1.time - pair.0.time
            for channel in 0..<6 { net[channel] += (pair.0.weighted[channel] + pair.1.weighted[channel]) * 0.5 * dt }
            travel += (pair.0.energy + pair.1.energy) * 0.5 * dt
        }
        guard travel > 0, sqrt(net.reduce(0) { $0 + $1 * $1 }) / travel <= 0.4 else {
            throw WatchFailure.invalid("The wrist movement did not clearly return. Try one full repetition and return to the start.")
        }
        duration = trimmed.last!.time - trimmed.first!.time
        guard (1...8).contains(duration), let vector = Self.vector(trimmed, start: trimmed.first!.time, end: trimmed.last!.time) else {
            throw WatchFailure.invalid("Use one complete repetition lasting 1–8 seconds.")
        }
        let norm = sqrt(vector.reduce(0) { $0 + $1 * $1 })
        guard norm / sqrt(Double(vector.count)) >= 0.025 else { throw WatchFailure.invalid("Too little wrist movement for automatic counting.") }
        template = vector; templateNorm = norm
    }

    mutating func push(_ frame: MotionFrame) throws -> Bool {
        guard !failed else { throw WatchFailure.invalid("Motion was interrupted. Start calibration again.") }
        do { try frame.validate(after: previousTime) } catch {
            failed = true; frames = []; best = nil; throw error
        }
        previousTime = frame.time
        frames.append(frame)
        let cutoff = max(acceptedEnd - 0.04, frame.time - duration * 1.5 - 0.3)
        frames.removeAll { $0.time < cutoff }
        if frames.count > 320 { frames.removeFirst(frames.count - 320) }
        var scoreNow = 0.0
        for scale in [0.7, 0.8, 1.0, 1.25, 1.5] {
            let start = frame.time - duration * scale
            guard start >= acceptedEnd - 0.000001,
                  let vector = Self.vector(frames, start: start, end: frame.time) else { continue }
            let norm = sqrt(vector.reduce(0) { $0 + $1 * $1 })
            let ratio = norm / templateNorm
            guard (0.45...2.2).contains(ratio), norm / sqrt(Double(vector.count)) >= 0.025 else { continue }
            let dot = zip(vector, template).reduce(0) { $0 + $1.0 * $1.1 }
            scoreNow = max(scoreNow, dot / (norm * templateNorm))
        }
        if scoreNow >= 0.92 && scoreNow > (best?.score ?? 0) { best = (scoreNow, frame.time) }
        // Wait for a local best to pass; never increment at each acceleration peak.
        if let candidate = best, frame.time - candidate.end >= 0.16,
           scoreNow < candidate.score - 0.01 || frame.time - candidate.end >= 0.28 {
            acceptedEnd = candidate.end; best = nil
            return true
        }
        return false
    }

    private static func vector(_ frames: [MotionFrame], start: Double, end: Double) -> [Double]? {
        guard frames.count >= 2, frames.first!.time <= start + 0.000001, frames.last!.time >= end,
              end > start else { return nil }
        var result = Array(repeating: 0.0, count: 32 * 6)
        var cursor = 0
        for point in 0..<32 {
            let time = start + (end - start) * Double(point) / 31
            while cursor + 1 < frames.count - 1 && frames[cursor + 1].time < time { cursor += 1 }
            let a = frames[cursor], b = frames[cursor + 1]
            let fraction = min(1, max(0, (time - a.time) / (b.time - a.time)))
            for channel in 0..<6 {
                result[point * 6 + channel] = (a.values[channel] + (b.values[channel] - a.values[channel]) * fraction) * (channel < 3 ? 1 : 0.25)
            }
        }
        for channel in 0..<6 {
            let mean = (0..<32).reduce(0.0) { $0 + result[$1 * 6 + channel] } / 32
            for point in 0..<32 { result[point * 6 + channel] -= mean }
        }
        return result
    }
}
