import Foundation
import XCTest
@testable import FormeWatchCore

final class WorkoutModelTests: XCTestCase {
    private let epoch: Int64 = 1_791_417_600_000 // Synthetic 2026 epoch; valid on arm64_32.
    private func plan() -> WatchPlan {
        let sets = (1...2).map { WatchSet(id: "set-\($0)", kind: "working", reps: 8, weightKg: nil,
                                        durationSeconds: nil, restSeconds: 30, completed: false) }
        return WatchPlan(pairingId: "11111111-1111-4111-8111-111111111111", ownerId: "22222222-2222-4222-8222-222222222222",
                         sessionId: "33333333-3333-4333-8333-333333333333", title: "Synthetic test",
                         exercises: [WatchExercise(id: "move", exerciseId: nil, catalogVersion: nil, name: "Test movement",
                                                   trainingMode: "strength", note: "", activeSeconds: 0, energyReferenceId: nil, sets: sets)])
    }
    func testLargeEpochsRemainExactThroughClockArchiveAndResultJSON() throws {
        for start in [Int64(1_791_417_600_123), 2_208_988_800_123] { // 2026 and 2040
            XCTAssertNil(Int32(exactly: start))
            XCTAssertEqual(WatchTime.milliseconds(since1970: Double(start) / 1000), start)
            var archive = WatchArchive(); try archive.accept(plan())
            try archive.draft?.start(now: start)
            archive.draft?.adjustCount(set: 0, delta: 8, now: start + 1000)
            try archive.draft?.complete(set: 0, now: start + 2000)
            let encoded = try JSONEncoder().encode(archive)
            var restored = try JSONDecoder().decode(WatchArchive.self, from: encoded)
            try restored.validate()
            restored.draft?.pause(now: start + 5000)
            try restored.draft?.resume(now: start + 25_000)
            try restored.draft?.review(now: start + 30_000)
            try restored.draft?.freeze(); try restored.validate()
            let originalBytes = try XCTUnwrap(restored.draft?.frozenResultJSON)
            let result = try JSONDecoder().decode(WatchResult.self, from: Data(originalBytes.utf8))
            XCTAssertEqual(result.startedAtMs, start); XCTAssertEqual(result.finishedAtMs, start + 30_000)
            XCTAssertEqual(result.activeMs, 10_000)
            let object = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(originalBytes.utf8)) as? [String: Any])
            XCTAssertEqual((object["startedAtMs"] as? NSNumber)?.int64Value, start)
            XCTAssertFalse(object["startedAtMs"] is String)
            let again = try JSONDecoder().decode(WatchArchive.self, from: JSONEncoder().encode(restored))
            try again.validate(); XCTAssertEqual(again.draft?.frozenResultJSON, originalBytes)
        }
    }
    func testThirtyDayLimitUsesWideArithmeticAtAndAroundBoundary() throws {
        XCTAssertGreaterThan(WatchTime.maximumSessionSpanMs, Int64(Int32.max))
        for offset in [Int64(-1), 0, 1] {
            var draft = WatchDraft(plan: plan()); try draft.start(now: epoch)
            draft.adjustCount(set: 0, delta: 1, now: epoch + 1000)
            try draft.complete(set: 0, now: epoch + 2000); draft.pause(now: epoch + 2000)
            try draft.review(now: epoch + WatchTime.maximumSessionSpanMs + offset)
            if offset <= 0 { XCTAssertNoThrow(try draft.freeze()) }
            else { XCTAssertThrowsError(try draft.freeze()); XCTAssertNil(draft.frozenResultJSON) }
        }
    }
    func testInvalidClockAndExtremeAnchorsRejectWithoutIntegerConversionTrap() throws {
        for seconds in [Double.nan, Double.infinity, -Double.infinity, -1, 0, Double.greatestFiniteMagnitude] {
            XCTAssertNil(WatchTime.milliseconds(since1970: seconds))
        }
        XCTAssertNil(WatchTime.milliseconds(since1970: Double(WatchTime.maximumTimestampMs + 1) / 1000))
        for invalid in [Int64.min, -1, 0, WatchTime.minimumTimestampMs - 1, WatchTime.maximumTimestampMs + 1, Int64.max] {
            var draft = WatchDraft(plan: plan()); XCTAssertThrowsError(try draft.start(now: invalid))
            try draft.start(now: epoch); draft.lastTickMs = invalid
            var archive = WatchArchive(); archive.draft = draft
            XCTAssertThrowsError(try archive.validate())
            let projected = draft.projected(now: epoch + 1000)
            XCTAssertEqual(projected.activeMs, 0); XCTAssertEqual(projected.phase, .paused)
            draft.phase = .review; draft.startedAtMs = invalid; draft.finishedAtMs = epoch + 2000; draft.activeMs = 2000
            draft.plan.exercises[0].sets[0].completed = true
            XCTAssertThrowsError(try draft.freeze())
        }
    }
    func testFrozenRecoveryRejectsCorruptOrMismatchedResultEpochsWithoutRewriting() throws {
        var draft = WatchDraft(plan: plan()); try draft.start(now: epoch)
        draft.adjustCount(set: 0, delta: 1, now: epoch + 1000)
        try draft.complete(set: 0, now: epoch + 2000); try draft.review(now: epoch + 3000); try draft.freeze()
        let original = try XCTUnwrap(draft.frozenResultJSON)
        for invalid in [Int64.min, -1, 0, WatchTime.maximumTimestampMs + 1, Int64.max, epoch + 1] {
            var object = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(original.utf8)) as? [String: Any])
            object["startedAtMs"] = NSNumber(value: invalid)
            let corrupt = String(data: try JSONSerialization.data(withJSONObject: object, options: .sortedKeys), encoding: .utf8)!
            var archive = WatchArchive(); archive.draft = draft; archive.draft?.frozenResultJSON = corrupt
            XCTAssertThrowsError(try archive.validate()); XCTAssertEqual(archive.draft?.frozenResultJSON, corrupt)
        }
    }
    func testLargeEpochRollbackForwardJumpAndRestExtremesStayBounded() throws {
        var draft = WatchDraft(plan: plan()); try draft.start(now: epoch)
        draft.adjustCount(set: 0, delta: 1, now: epoch + 1000)
        try draft.complete(set: 0, now: epoch + 2000)
        draft.adjustRest(seconds: Int.max, now: epoch + 2000)
        XCTAssertEqual(draft.rest?.remainingMs, 600_000)
        draft.adjustRest(seconds: Int.min, now: epoch + 2000); XCTAssertNil(draft.rest)
        draft.advance(now: epoch - 1); XCTAssertEqual(draft.lastTickMs, epoch + 2000)
        XCTAssertEqual(draft.activeMs, 2000)
        draft.advance(now: WatchTime.maximumTimestampMs)
        XCTAssertEqual(draft.activeMs, WatchDraft.limitMs); XCTAssertEqual(draft.phase, .paused)
        XCTAssertEqual(draft.plan.exercises[0].activeSeconds, 14_400)
        XCTAssertThrowsError(try draft.resume(now: WatchTime.maximumTimestampMs))
    }
    func testCanonicalNullFieldsAndRoundTrip() throws {
        let json = try WireCodec.json(plan())
        let restored = try WireCodec.plan(json)
        XCTAssertEqual(restored, plan())
        XCTAssertTrue(json.contains("\"weightKg\":null")); XCTAssertTrue(json.contains("\"exerciseId\":null"))
        XCTAssertTrue(json.contains("\"durationSeconds\":null")); XCTAssertTrue(json.contains("\"energyReferenceId\":null"))
    }
    func testUnexpectedDataAndOversizeAreRejected() throws {
        let json = try WireCodec.json(plan()).replacingOccurrences(of: "\"title\":", with: "\"token\":\"not-a-real-token\",\"title\":")
        XCTAssertThrowsError(try WireCodec.plan(json))
        XCTAssertThrowsError(try WireCodec.data(String(repeating: "x", count: 90_001)))
    }
    func testRepeatPlanAndCompletionNeverResetOrDoubleCount() throws {
        var archive = WatchArchive(); try archive.accept(plan()); try archive.draft?.start(now: epoch + 1000)
        archive.draft?.adjustCount(set: 0, delta: 8, now: epoch + 1000)
        try archive.draft?.complete(set: 0, now: epoch + 2000)
        try archive.draft?.complete(set: 0, now: epoch + 9000)
        try archive.accept(plan())
        XCTAssertEqual(archive.draft?.completedCount, 1)
        XCTAssertEqual(archive.draft?.rest?.remainingMs, 30_000)
        XCTAssertEqual(archive.draft?.activeMs, 1000)
    }
    func testRestExcludedFromMovementAndPauseFreezesClocks() throws {
        var draft = WatchDraft(plan: plan()); try draft.start(now: epoch + 1000)
        draft.adjustCount(set: 0, delta: 8, now: epoch + 1000)
        try draft.complete(set: 0, now: epoch + 11_000)
        draft.advance(now: epoch + 31_000)
        XCTAssertEqual(draft.activeMs, 30_000); XCTAssertEqual(draft.plan.exercises[0].activeSeconds, 10)
        draft.pause(now: epoch + 31_000); draft.advance(now: epoch + 90_000)
        XCTAssertEqual(draft.rest?.remainingMs, 10_000)
        try draft.resume(now: epoch + 90_000); draft.advance(now: epoch + 105_000)
        XCTAssertNil(draft.rest); XCTAssertEqual(draft.plan.exercises[0].activeSeconds, 15)
        XCTAssertEqual(draft.activeMs, 45_000)
    }
    func testUndoAndPartialFinishPreserveUnfinishedSets() throws {
        var draft = WatchDraft(plan: plan()); try draft.start(now: epoch + 1000)
        draft.adjustCount(set: 0, delta: 8, now: epoch + 1000)
        try draft.complete(set: 0, now: epoch + 2000); draft.undo(now: epoch + 3000)
        XCTAssertEqual(draft.completedCount, 0); XCTAssertNil(draft.rest)
        try draft.complete(set: 0, now: epoch + 4000); try draft.review(now: epoch + 5000); try draft.freeze()
        let frozen = draft.frozenResultJSON
        draft.advance(now: epoch + 100_000); try draft.freeze()
        XCTAssertEqual(draft.frozenResultJSON, frozen)
        let result = try JSONDecoder().decode(WatchResult.self, from: Data(try XCTUnwrap(frozen).utf8))
        XCTAssertTrue(result.exercises[0].sets[0].completed); XCTAssertFalse(result.exercises[0].sets[1].completed)
        XCTAssertEqual(result.finishedAtMs, epoch + 5000)
    }
    func testFourHourLimitAndClockRollback() throws {
        var draft = WatchDraft(plan: plan()); try draft.start(now: epoch + 1000)
        draft.advance(now: epoch + 500); XCTAssertEqual(draft.activeMs, 0); XCTAssertEqual(draft.lastTickMs, epoch + 1000)
        draft.advance(now: epoch + 1000 + 20_000_000)
        XCTAssertEqual(draft.activeMs, WatchDraft.limitMs); XCTAssertEqual(draft.phase, .paused)
        XCTAssertThrowsError(try draft.resume(now: epoch + 22_000_000))
    }
    func testRevocationBeforePlanArrivalAndForeignAck() throws {
        var archive = WatchArchive()
        let revoke = WatchReceipt(schemaVersion: 1, kind: "revoke", pairingId: plan().pairingId, ownerId: plan().ownerId)
        try archive.revoke(revoke); try archive.accept(plan()); XCTAssertNil(archive.draft)
        archive = WatchArchive(); try archive.accept(plan()); try archive.draft?.start(now: epoch + 1000)
        archive.draft?.adjustCount(set: 0, delta: 8, now: epoch + 1000)
        try archive.draft?.complete(set: 0, now: epoch + 2000); try archive.draft?.review(now: epoch + 3000); try archive.draft?.freeze()
        let wrong = WatchReceipt(schemaVersion: 1, kind: "ack", pairingId: plan().pairingId, ownerId: UUID().uuidString, sessionId: plan().sessionId)
        archive.acknowledge(wrong); XCTAssertFalse(archive.draft!.cloudConfirmed)
        let correct = WatchReceipt(schemaVersion: 1, kind: "ack", pairingId: plan().pairingId, ownerId: plan().ownerId, sessionId: plan().sessionId)
        archive.acknowledge(correct); XCTAssertTrue(archive.draft!.cloudConfirmed)
        archive.discard(); try archive.accept(plan()); XCTAssertNil(archive.draft)
    }
    func testRevokingReadyWorkoutPersistsWithoutInventingStartTime() throws {
        var archive = WatchArchive(); try archive.accept(plan())
        try archive.revoke(WatchReceipt(schemaVersion: 1, kind: "revoke", pairingId: plan().pairingId, ownerId: plan().ownerId))
        try archive.validate()
        XCTAssertEqual(archive.draft?.phase, .revoked); XCTAssertNil(archive.draft?.startedAtMs)
    }
    func testRecoveryFromArchiveAndExplicitWeightEdit() throws {
        var draft = WatchDraft(plan: plan()); try draft.start(now: epoch + 1000)
        try draft.edit(set: 0, reps: 10, kilograms: 4.5, seconds: nil, now: epoch + 2000)
        var archive = WatchArchive(); archive.draft = draft
        let restored = try JSONDecoder().decode(WatchArchive.self, from: JSONEncoder().encode(archive))
        try restored.validate()
        XCTAssertEqual(restored.draft?.plan.exercises[0].sets[0].weightKg, 4.5)
        XCTAssertEqual(restored.draft?.projected(now: epoch + 5000).activeMs, 4000)
    }
    func testNoSubsecondSaveOrEmptySave() throws {
        var draft = WatchDraft(plan: plan()); try draft.start(now: epoch + 1000)
        XCTAssertThrowsError(try draft.review(now: epoch + 1100))
        draft.adjustCount(set: 0, delta: 8, now: epoch + 1100)
        try draft.complete(set: 0, now: epoch + 1100); try draft.review(now: epoch + 1200)
        XCTAssertThrowsError(try draft.freeze())
    }
    func testManualCountRecordsActualAndKeepsTargetAfterUndoAndWeightEdit() throws {
        var draft = WatchDraft(plan: plan()); try draft.start(now: epoch + 1000)
        try draft.edit(set: 0, reps: 8, kilograms: nil, seconds: nil, now: epoch + 1000)
        XCTAssertEqual(draft.countedReps(exercise: 0, set: 0), 0)
        XCTAssertThrowsError(try draft.complete(set: 0, now: epoch + 2000))
        draft.adjustCount(set: 0, delta: 5, now: epoch + 2000)
        try draft.complete(set: 0, now: epoch + 3000)
        XCTAssertEqual(draft.plan.exercises[0].sets[0].reps, 5)
        XCTAssertEqual(draft.targetReps(exercise: 0, set: 0), 8)
        draft.undo(now: epoch + 4000)
        XCTAssertEqual(draft.countedReps(exercise: 0, set: 0), 5)
        XCTAssertEqual(draft.plan.exercises[0].sets[0].reps, 8)
        try draft.edit(set: 0, reps: draft.plan.exercises[0].sets[0].reps, kilograms: 5, seconds: nil, now: epoch + 4000)
        XCTAssertEqual(draft.targetReps(exercise: 0, set: 0), 8)
        XCTAssertEqual(draft.countedReps(exercise: 0, set: 0), 5)
        draft.adjustCount(set: 0, delta: 5, now: epoch + 5000)
        XCTAssertFalse(draft.plan.exercises[0].sets[0].completed)
        try draft.complete(set: 0, now: epoch + 6000); try draft.review(now: epoch + 7000); try draft.freeze()
        let json = try XCTUnwrap(draft.frozenResultJSON)
        let result = try JSONDecoder().decode(WatchResult.self, from: Data(json.utf8))
        XCTAssertEqual(result.exercises[0].sets[0].reps, 10)
        XCTAssertFalse(json.contains("manualRepCounts")); XCTAssertFalse(json.contains("repTargets"))
    }
    func testCountBoundsRestPauseAndMovementIsolation() throws {
        var input = plan(); var second = input.exercises[0]; second.id = "second-movement"
        input.exercises.append(second) // Set IDs can legitimately repeat across movements.
        var draft = WatchDraft(plan: input); try draft.start(now: epoch + 1000)
        draft.adjustCount(set: 0, delta: -1, now: epoch + 1000)
        XCTAssertEqual(draft.countedReps(exercise: 0, set: 0), 0)
        draft.adjustCount(set: 0, delta: 100, now: epoch + 2000); draft.adjustCount(set: 0, delta: 1, now: epoch + 2000)
        XCTAssertEqual(draft.countedReps(exercise: 0, set: 0), 100)
        XCTAssertFalse(draft.plan.exercises[0].sets[0].completed)
        try draft.complete(set: 0, now: epoch + 3000)
        draft.adjustCount(set: 1, delta: 1, now: epoch + 4000)
        XCTAssertEqual(draft.countedReps(exercise: 0, set: 1), 0)
        try draft.select(1, now: epoch + 5000); draft.adjustCount(set: 0, delta: 3, now: epoch + 5000)
        draft.pause(now: epoch + 6000); draft.adjustCount(set: 0, delta: 1, now: epoch + 7000)
        XCTAssertEqual(draft.countedReps(exercise: 1, set: 0), 3)
        XCTAssertEqual(draft.countedReps(exercise: 0, set: 0), 100)
    }
    func testLegacyRecoveryAndNewLocalPreferencesStayOutOfResult() throws {
        var legacy = WatchDraft(plan: plan()); try legacy.start(now: epoch + 1000)
        legacy.plan.exercises[0].sets[0].completed = true
        legacy.plan.exercises[0].sets[0].reps = 6
        legacy.lastCompleted = SetPosition(exercise: 0, set: 0)
        var object = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(legacy)) as? [String: Any])
        for field in ["manualRepCounts", "repTargets", "maximumHeartRate"] { object.removeValue(forKey: field) }
        var restored = try JSONDecoder().decode(WatchDraft.self, from: JSONSerialization.data(withJSONObject: object))
        XCTAssertEqual(restored.countedReps(exercise: 0, set: 0), 6)
        XCTAssertEqual(restored.countedReps(exercise: 0, set: 1), 0)
        XCTAssertNil(restored.maximumHeartRate)
        restored.undo(now: epoch + 2000)
        XCTAssertEqual(restored.countedReps(exercise: 0, set: 0), 6)
        try restored.setMaximumHeartRate(187)
        var archive = WatchArchive(); archive.draft = restored
        let recovered = try JSONDecoder().decode(WatchArchive.self, from: JSONEncoder().encode(archive))
        try recovered.validate()
        XCTAssertEqual(recovered.draft?.maximumHeartRate, 187)
        XCTAssertEqual(recovered.draft?.countedReps(exercise: 0, set: 0), 6)
        try archive.accept(plan())
        XCTAssertEqual(archive.draft?.maximumHeartRate, 187)
        try archive.draft?.complete(set: 0, now: epoch + 3000); try archive.draft?.review(now: epoch + 4000); try archive.draft?.freeze()
        XCTAssertFalse(try XCTUnwrap(archive.draft?.frozenResultJSON).contains("maximumHeartRate"))
        archive.discard(); var next = plan(); next.sessionId = UUID().uuidString; try archive.accept(next)
        XCTAssertNil(archive.draft?.maximumHeartRate)
        XCTAssertEqual(archive.draft?.countedReps(exercise: 0, set: 0), 0)
    }
    func testTimedSetStillNeedsExplicitConfirmationWithoutRepetitionCount() throws {
        var input = plan(); input.exercises[0].sets[0].reps = nil; input.exercises[0].sets[0].durationSeconds = 30
        var draft = WatchDraft(plan: input); try draft.start(now: epoch + 1000)
        draft.adjustCount(set: 0, delta: 10, now: epoch + 2000)
        XCTAssertEqual(draft.countedReps(exercise: 0, set: 0), 0)
        XCTAssertFalse(draft.plan.exercises[0].sets[0].completed)
        try draft.complete(set: 0, now: epoch + 3000)
        XCTAssertTrue(draft.plan.exercises[0].sets[0].completed)
        XCTAssertEqual(draft.plan.exercises[0].sets[0].durationSeconds, 30)
    }
    func testZoneEdgesUseUnroundedReadingAndDoNotInventMaximum() throws {
        XCTAssertNil(WatchHeartRate.zone(bpm: 120, maximum: nil))
        XCTAssertNil(WatchHeartRate.zone(bpm: 120, maximum: 241))
        XCTAssertNil(WatchHeartRate.zone(bpm: .nan, maximum: 187))
        XCTAssertEqual(WatchHeartRate.zone(bpm: 93.49, maximum: 187), .below)
        XCTAssertEqual(WatchHeartRate.zone(bpm: 93.5, maximum: 187), .band(1))
        for edge in 1...4 {
            let threshold = Double(187 * (50 + edge * 10)) / 100
            XCTAssertEqual(WatchHeartRate.zone(bpm: threshold - 0.001, maximum: 187), .band(edge))
            XCTAssertEqual(WatchHeartRate.zone(bpm: threshold, maximum: 187), .band(edge + 1))
        }
        XCTAssertEqual(WatchHeartRate.zone(bpm: 112.3, maximum: 187), .band(2))
        XCTAssertEqual(WatchHeartRate.zone(bpm: 187, maximum: 187), .band(5))
        XCTAssertEqual(WatchHeartRate.zone(bpm: 187.001, maximum: 187), .above)
        XCTAssertEqual(WatchHeartRate.Zone.band(2).range, "60–<70% max")
        XCTAssertEqual(WatchHeartRate.Zone.band(5).range, "90–100% max")
        var draft = WatchDraft(plan: plan())
        XCTAssertThrowsError(try draft.setMaximumHeartRate(39)); XCTAssertThrowsError(try draft.setMaximumHeartRate(241))
        try draft.setMaximumHeartRate(187); try draft.setMaximumHeartRate(nil); XCTAssertNil(draft.maximumHeartRate)
    }
    func testStaleMissingPausedAndFutureHeartRateNeverGetsAZone() {
        let now = Date(timeIntervalSince1970: 1000)
        func fresh(_ age: TimeInterval, active: Bool = true) -> Double? {
            WatchHeartRate.fresh(bpm: 120, sampleDate: now.addingTimeInterval(-age), now: now, active: active)
        }
        XCTAssertNotNil(fresh(30)); XCTAssertNotNil(fresh(-2))
        for reading in [fresh(30.001), fresh(-2.001), fresh(0, active: false), nil] {
            XCTAssertNil(reading); XCTAssertNil(WatchHeartRate.zone(bpm: reading, maximum: 187))
        }
    }
    func testRepetitionAndWeightLimitsMatchPhoneContract() {
        var set = plan().exercises[0].sets[0]; set.reps = 101
        XCTAssertThrowsError(try set.validate()); set.reps = 100; set.weightKg = 500
        XCTAssertNoThrow(try set.validate()); set.weightKg = 500.01; XCTAssertThrowsError(try set.validate())
        set.weightKg = 1.001; XCTAssertThrowsError(try set.validate())
    }
    func testZoneMarkerUsesRawReadingAndKeepsBandGapsAtBoundaries() throws {
        XCTAssertNil(WatchHeartRate.position(bpm: nil, maximum: 187))
        XCTAssertNil(WatchHeartRate.position(bpm: 120, maximum: nil))
        XCTAssertNil(WatchHeartRate.position(bpm: 120, maximum: 241))
        XCTAssertEqual(WatchHeartRate.position(bpm: 90, maximum: 187), WatchHeartRate.Position(segment: 0, fraction: 0))
        XCTAssertEqual(WatchHeartRate.position(bpm: 190, maximum: 187), WatchHeartRate.Position(segment: 4, fraction: 1))
        for boundary in 0...4 {
            let bpm = Double(187 * (50 + boundary * 10)) / 100
            let position = try XCTUnwrap(WatchHeartRate.position(bpm: bpm, maximum: 187))
            XCTAssertEqual(position.segment, boundary)
            XCTAssertEqual(position.fraction, 0, accuracy: 0.0000001)
        }
        let midpoint = try XCTUnwrap(WatchHeartRate.position(bpm: 121.55, maximum: 187))
        XCTAssertEqual(midpoint.segment, 1); XCTAssertEqual(midpoint.fraction, 0.5, accuracy: 0.0000001)
        XCTAssertEqual(WatchHeartRate.position(bpm: 187, maximum: 187), WatchHeartRate.Position(segment: 4, fraction: 1))
    }
}
