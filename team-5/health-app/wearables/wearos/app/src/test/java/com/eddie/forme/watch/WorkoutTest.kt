package com.eddie.forme.watch

import kotlinx.serialization.encodeToString
import org.junit.Assert.*
import org.junit.Test

class WorkoutTest {
    private val t = 1_800_000_000_000L
    private fun completeTarget(d: Draft, setId: String, now: Long): Draft {
        val set = currentSet(d) ?: error("No set")
        val counted = if (set.reps != null) countRepetition(d, d.exercises[d.selected].id, setId, set.reps, now) else d
        return completeSet(counted, setId, now)
    }
    @Test fun restAndPauseHaveDifferentAccounting() {
        val start = start(Draft(demoPlan()), t)
        val complete = completeTarget(start, "demo_set_1", t + 10_000)
        val duringRest = advance(complete, t + 30_000)
        assertEquals(30_000, duringRest.activeMs)
        assertEquals(10, duringRest.exercises[0].activeSeconds)
        assertEquals(25_000, duringRest.restMs)
        val paused = pause(duringRest, t + 30_000)
        assertEquals(paused, advance(paused, t + 500_000))
        val resumed = advance(resume(paused, t + 500_000), t + 530_000)
        assertEquals(60_000, resumed.activeMs)
        assertEquals(15, resumed.exercises[0].activeSeconds)
        assertEquals(0, resumed.restMs)
    }
    @Test fun recoveryProjectsTimeAndCapsLongSessions() {
        val d = start(Draft(demoPlan()), t)
        val recovered = wireJson.decodeFromString<Draft>(wireJson.encodeToString(d))
        val capped = advance(recovered, t + MAX_ACTIVE_MS + 99_000)
        assertEquals(MAX_ACTIVE_MS, capped.activeMs)
        assertEquals(Phase.PAUSED, capped.phase)
        assertThrows(IllegalArgumentException::class.java) { resume(capped, t + MAX_ACTIVE_MS + 100_000) }
        assertEquals(d, advance(d, t - 100_000))
    }
    @Test fun duplicatePlanDeliveryNeverResetsProgress() {
        val p = demoPlan()
        val state = acceptPlan(StoredWatch(), p)
        val progressed = state.copy(draft = completeTarget(start(state.draft!!, t), "demo_set_1", t + 5000))
        assertEquals(progressed, acceptPlan(progressed, p))
        assertThrows(IllegalArgumentException::class.java) { acceptPlan(progressed, p.copy(title = "Changed")) }
        assertThrows(IllegalArgumentException::class.java) { acceptPlan(progressed, demoPlan()) }
    }
    @Test fun duplicateSetCommandCannotCompleteTheNextSet() {
        val d = completeTarget(start(Draft(demoPlan()), t), "demo_set_1", t + 2000)
        val noRest = changeRest(d, -600_000, t + 3000)
        assertThrows(IllegalArgumentException::class.java) { completeTarget(noRest, "demo_set_1", t + 4000) }
        assertEquals(1, completedSets(noRest))
    }
    @Test fun undoRestoresOnlyTheLastSet() {
        val a = completeTarget(start(Draft(demoPlan()), t), "demo_set_1", t + 2000)
        val b = completeTarget(changeRest(a, -600_000, t + 3000), "demo_set_2", t + 4000)
        val undone = undoSet(b, t + 5000)
        assertTrue(undone.exercises[0].sets[0].completed)
        assertFalse(undone.exercises[0].sets[1].completed)
        assertEquals(0, undone.restMs)
        assertThrows(IllegalStateException::class.java) { undoSet(undone, t + 6000) }
    }
    @Test fun saveFreezesPartialActualsAndReceiptMustMatch() {
        val d = save(review(completeTarget(start(Draft(demoPlan()), t), "demo_set_1", t + 2000), t + 3000))
        val raw = d.frozenResult!!
        val result = wireJson.decodeFromString<WatchResult>(raw)
        assertEquals(1, result.exercises.sumOf { it.sets.count { s -> s.completed } })
        assertEquals(d, advance(d, t + 500_000))
        assertThrows(IllegalArgumentException::class.java) { changeRest(d, 15000, t + 4000) }
        assertFalse(raw.contains("heartRate"))
        val state = StoredWatch(draft = d)
        val ack = WatchReceipt(1, "ack", d.plan.pairingId, d.plan.ownerId, d.plan.sessionId)
        assertEquals(state, applyReceipt(state, ack.copy(ownerId = demoPlan().ownerId), t + 5000))
        val accepted = applyReceipt(state, ack, t + 5000)
        assertEquals(Phase.SYNCED, accepted.draft!!.phase)
        assertEquals(raw, accepted.draft!!.frozenResult)
        assertThrows(IllegalArgumentException::class.java) { acceptPlan(accepted.copy(draft = null), d.plan) }
    }
    @Test fun revokedPairingCannotRestartOrAcknowledge() {
        val p = demoPlan()
        val d = save(review(completeTarget(start(Draft(p), t), "demo_set_1", t + 2000), t + 3000))
        val revoked = applyReceipt(StoredWatch(draft = d), WatchReceipt(1, "revoke", p.pairingId, p.ownerId), t + 5000)
        assertEquals(Phase.REVOKED, revoked.draft!!.phase)
        assertThrows(IllegalArgumentException::class.java) { acceptPlan(revoked.copy(draft = null), p) }
        assertEquals(revoked, applyReceipt(revoked, WatchReceipt(1, "ack", p.pairingId, p.ownerId, p.sessionId), t + 6000))
    }
    @Test fun invalidOrCompletedIncomingTargetsAreRejected() {
        val p = demoPlan()
        val e = p.exercises[0]
        assertThrows(IllegalArgumentException::class.java) { validatePlan(p.copy(exercises = listOf(e.copy(sets = e.sets.map { it.copy(completed = true) })))) }
        assertThrows(IllegalArgumentException::class.java) { validateSet(e.sets[0].copy(weightKg = Double.NaN)) }
        assertThrows(IllegalArgumentException::class.java) { validateSet(e.sets[0].copy(reps = null)) }
        assertThrows(IllegalArgumentException::class.java) { decodePlan(" ".repeat(MAX_WIRE_BYTES + 1)) }
    }
    @Test fun heartRateExpiresBySampleTimestampNotDeliveryTime() {
        val sample = HeartRateState(81.6, 1000, true, "Live")
        assertEquals(82, sample.freshBpm(16_000))
        assertNull(sample.freshBpm(16_001))
        assertNull(sample.freshBpm(999))
        assertNull(sample.copy(tracking = false).freshBpm(2000))
        assertNull(sample.copy(bpm = 0.0).freshBpm(2000))
        assertNull(sample.copy(bpm = Double.NaN).freshBpm(2000))
        assertNull(sample.copy(stopPending = true).freshBpm(2000))
    }
    @Test fun recoveryNeverResumesAStoppedRevokedOrDifferentSensorSession() {
        assertTrue(mayResumeSensorSession("sessionA", "sessionA", true, false))
        assertFalse(mayResumeSensorSession("sessionA", "sessionA", true, true))
        assertFalse(mayResumeSensorSession("sessionA", "sessionB", true, false))
        assertFalse(mayResumeSensorSession("sessionA", null, false, false))
        assertFalse(mayResumeSensorSession(null, "sessionA", true, false))
    }
    @Test fun editedSetBoundsMatchPhoneCloudContract() {
        val draft = start(Draft(demoPlan()), t)
        val set = currentSet(draft)!!
        val max = changeSet(draft, set.copy(reps = 100, weightKg = 500.0), t + 1000)
        assertEquals(100, currentSet(max)!!.reps)
        assertThrows(IllegalArgumentException::class.java) { changeSet(draft, set.copy(reps = 101), t + 1000) }
        validateSet(set.copy(weightKg = 12.34))
        assertThrows(IllegalArgumentException::class.java) { validateSet(set.copy(weightKg = 12.345)) }
        assertThrows(IllegalArgumentException::class.java) { validateSet(set.copy(weightKg = 500.01)) }
    }
    @Test fun revokePathsPreserveSeparateOfflinePairingsAndBindIdentity() {
        val plan = demoPlan()
        val revoke = WatchReceipt(1, "revoke", plan.pairingId, plan.ownerId)
        assertTrue(receiptMatchesPath("/forme/watch/revoke", revoke))
        assertTrue(receiptMatchesPath("/forme/watch/revoke/${plan.pairingId}", revoke))
        assertFalse(receiptMatchesPath("/forme/watch/revoke/${demoPlan().pairingId}", revoke))
        assertFalse(receiptMatchesPath("/forme/watch/ack", revoke))
        val second = demoPlan()
        val firstRetired = applyReceipt(StoredWatch(), revoke, t)
        val bothRetired = applyReceipt(firstRetired, WatchReceipt(1, "revoke", second.pairingId, second.ownerId), t)
        assertThrows(IllegalArgumentException::class.java) { acceptPlan(bothRetired, plan) }
        assertThrows(IllegalArgumentException::class.java) { acceptPlan(bothRetired, second) }
    }
    @Test fun manualCountsRecoverAndOnlyActualConfirmedCountEntersWireResult() {
        val d = start(Draft(demoPlan()), t)
        assertEquals(0, repetitionCount(d, d.exercises[0], currentSet(d)!!))
        assertThrows(IllegalArgumentException::class.java) { completeSet(d, "demo_set_1", t + 1000) }
        val counted = configureHeartRateZones(countRepetition(d, "demo_squat", "demo_set_1", 5, t + 2000), 187)
        val recovered = wireJson.decodeFromString<Draft>(wireJson.encodeToString(counted))
        validateLocalTracking(recovered)
        val retained = StoredWatch(draft = recovered)
        assertEquals(retained, acceptPlan(retained, recovered.plan))
        assertEquals(5, repetitionCount(recovered, recovered.exercises[0], currentSet(recovered)!!))
        assertEquals(8, repetitionTarget(recovered, recovered.exercises[0], currentSet(recovered)!!))
        val complete = completeSet(recovered, "demo_set_1", t + 3000)
        assertEquals(5, complete.exercises[0].sets[0].reps)
        val undo = undoSet(complete, t + 4000)
        assertEquals(5, repetitionCount(undo, undo.exercises[0], currentSet(undo)!!))
        assertEquals(8, currentSet(undo)!!.reps)
        val saved = save(review(complete, t + 5000)).frozenResult!!
        val actual = wireJson.decodeFromString<WatchResult>(saved)
        assertEquals(5, actual.exercises[0].sets[0].reps)
        listOf("repCounts", "repTargets", "zoneMaximumBpm", "heartRate").forEach { assertFalse(saved.contains(it)) }
    }
    @Test fun countsAreIsolatedAndTargetsDoNotCertifyRepetitions() {
        val base = demoPlan()
        val plan = base.copy(exercises = listOf(base.exercises[0], base.exercises[0].copy(id = "second_movement")))
        val first = countRepetition(start(Draft(plan), t), "demo_squat", "demo_set_1", 9, t + 1000)
        assertEquals(9, repetitionCount(first, first.exercises[0], currentSet(first)!!))
        val retargeted = changeSet(first, currentSet(first)!!.copy(reps = 12), t + 1100)
        assertEquals(9, repetitionCount(retargeted, retargeted.exercises[0], currentSet(retargeted)!!))
        assertEquals(12, repetitionTarget(retargeted, retargeted.exercises[0], currentSet(retargeted)!!))
        val second = selectMovement(retargeted, 1, t + 2000)
        assertEquals(0, repetitionCount(second, second.exercises[1], currentSet(second)!!))
        assertThrows(IllegalArgumentException::class.java) { countRepetition(second, "demo_squat", "demo_set_1", 1, t + 3000) }
        val capped = countRepetition(first, "demo_squat", "demo_set_1", 100, t + 3000)
        assertEquals(100, repetitionCount(capped, capped.exercises[0], currentSet(capped)!!))
        val reset = countRepetition(capped, "demo_squat", "demo_set_1", -100, t + 3500)
        assertEquals(0, repetitionCount(reset, reset.exercises[0], currentSet(reset)!!))
        val paused = pause(first, t + 2000)
        assertThrows(IllegalArgumentException::class.java) { countRepetition(paused, "demo_squat", "demo_set_1", 1, t + 3000) }
        val resting = completeSet(first, "demo_set_1", t + 2000)
        assertThrows(IllegalArgumentException::class.java) { countRepetition(resting, "demo_squat", "demo_set_2", 1, t + 3000) }
    }
    @Test fun oldArchivesRecoverConfirmedActualsAndUnfinishedZero() {
        val base = start(Draft(demoPlan()), t)
        val legacy = base.copy(exercises = base.exercises.mapIndexed { index, e -> if (index != 0) e else e.copy(sets = e.sets.mapIndexed { n, s -> if (n == 0) s.copy(reps = 6, completed = true) else s }) },
            lastCompletedExercise = 0, lastCompletedSet = "demo_set_1")
        val raw = wireJson.encodeToString(legacy).replace(",\"repCounts\":{}", "").replace(",\"repTargets\":{}", "").replace(",\"zoneMaximumBpm\":null", "")
        val recovered = wireJson.decodeFromString<Draft>(raw)
        assertEquals(6, repetitionCount(recovered, recovered.exercises[0], recovered.exercises[0].sets[0]))
        assertEquals(0, repetitionCount(recovered, recovered.exercises[0], currentSet(recovered)!!))
        val undone = undoSet(recovered, t + 1000)
        assertEquals(6, repetitionCount(undone, undone.exercises[0], currentSet(undone)!!))
        assertEquals(8, repetitionTarget(undone, undone.exercises[0], currentSet(undone)!!))
        assertNull(recovered.zoneMaximumBpm)
    }
    @Test fun zonesUseFreshUnroundedReadingsAndExactBoundaryRules() {
        for (maximum in listOf(187, 200)) {
            for (zone in 1..5) {
                val boundary = maximum * (zone + 4) / 10.0
                assertEquals(zone, heartRateZone(boundary, maximum)!!.number)
                assertEquals((zone - 1) / 5.0, heartRateZonePosition(boundary, maximum)!!, 1e-12)
                assertEquals(zone - 1, heartRateZone(boundary - 0.001, maximum)!!.number)
                assertEquals(zone, heartRateZone(boundary + 0.001, maximum)!!.number)
            }
            assertEquals(5, heartRateZone(maximum.toDouble(), maximum)!!.number)
            assertEquals(6, heartRateZone(maximum + 0.001, maximum)!!.number)
            assertEquals(0.0, heartRateZonePosition(maximum * 0.4, maximum)!!, 0.0)
            assertEquals(1.0, heartRateZonePosition(maximum.toDouble(), maximum)!!, 0.0)
            assertEquals(1.0, heartRateZonePosition(maximum + 0.001, maximum)!!, 0.0)
        }
        val reading = HeartRateState(119.6, 1000, true)
        assertEquals(1, heartRateZone(reading.freshReading(2000), 200)!!.number)
        assertNull(heartRateZone(reading.freshReading(16_001), 200))
        assertNull(heartRateZonePosition(reading.freshReading(16_001), 200))
        assertNull(heartRateZonePosition(120.0, null))
        assertNull(heartRateZone(120.0, null))
        assertNull(heartRateZone(Double.NaN, 200))
        assertNull(heartRateZone(120.0, 241))
        assertNull(configureHeartRateZones(Draft(demoPlan()), null).zoneMaximumBpm)
        assertThrows(IllegalArgumentException::class.java) { configureHeartRateZones(Draft(demoPlan()), 39) }
    }
    @Test fun timedSetsRemainExplicitDurationTargetsWithoutRepetitionCounts() {
        val d = selectMovement(start(Draft(demoPlan()), t), 1, t + 1000)
        assertThrows(IllegalArgumentException::class.java) { countRepetition(d, "demo_march", "demo_timed", 1, t + 2000) }
        val completed = completeSet(d, "demo_timed", t + 2000)
        assertEquals(30, completed.exercises[1].sets[0].durationSeconds)
        assertTrue(completed.repCounts.isEmpty())
        val undone = undoSet(completed, t + 3000)
        assertNull(currentSet(undone)!!.reps)
        assertEquals(30, currentSet(undone)!!.durationSeconds)
    }
}
