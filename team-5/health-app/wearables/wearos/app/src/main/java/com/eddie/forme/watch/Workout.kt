package com.eddie.forme.watch

import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import java.util.UUID
import kotlin.math.min

const val MAX_WIRE_BYTES = 90_000
const val MAX_ACTIVE_MS = 14_400_000L
val wireJson = Json { encodeDefaults = true; explicitNulls = true }

@Serializable data class WatchSet(
    val id: String, val kind: String, val reps: Int?, val weightKg: Double?,
    val durationSeconds: Int?, val restSeconds: Int, val completed: Boolean,
    val load: JsonElement? = null,
)
@Serializable data class WatchExercise(
    val id: String, val exerciseId: String?, val catalogVersion: String?, val name: String,
    val trainingMode: String, val note: String, val activeSeconds: Int,
    val energyReferenceId: String?, val sets: List<WatchSet>,
)
@Serializable data class WatchPlan(
    val schemaVersion: Int, val kind: String, val pairingId: String, val ownerId: String,
    val sessionId: String, val title: String, val exercises: List<WatchExercise>,
)
@Serializable data class WatchResult(
    val schemaVersion: Int = 1, val kind: String = "result", val pairingId: String,
    val ownerId: String, val sessionId: String, val startedAtMs: Long,
    val finishedAtMs: Long, val activeMs: Long, val exercises: List<WatchExercise>,
)
@Serializable data class WatchReceipt(
    val schemaVersion: Int, val kind: String, val pairingId: String,
    val ownerId: String, val sessionId: String? = null,
)
fun isRevokePath(path: String?) = path == "/forme/watch/revoke" || path?.startsWith("/forme/watch/revoke/") == true
fun receiptMatchesPath(path: String?, receipt: WatchReceipt): Boolean = when (receipt.kind) {
    "revoke" -> path == "/forme/watch/revoke" || path == "/forme/watch/revoke/${receipt.pairingId}"
    "ack" -> path == "/forme/watch/ack"
    else -> false
}
@Serializable enum class Phase { READY, ACTIVE, PAUSED, REVIEW, SAVED, SYNCED, REVOKED }
@Serializable data class Draft(
    val plan: WatchPlan, val demo: Boolean = false, val phase: Phase = Phase.READY,
    val exercises: List<WatchExercise> = plan.exercises, val selected: Int = 0,
    val startedAtMs: Long = 0, val finishedAtMs: Long = 0, val activeMs: Long = 0,
    val lastTickMs: Long = 0, val movementMs: List<Long> = List(plan.exercises.size) { 0L },
    val restMs: Long = 0, val lastCompletedExercise: Int? = null,
    val lastCompletedSet: String? = null, val frozenResult: String? = null,
    val heartRateEnabled: Boolean = false,
    val repCounts: Map<String, Int> = emptyMap(), val repTargets: Map<String, Int> = emptyMap(),
    val zoneMaximumBpm: Int? = null,
)
@Serializable data class StoredWatch(
    val version: Int = 1, val draft: Draft? = null,
    val retiredPairings: Set<String> = emptySet(), val closedSessions: Set<String> = emptySet(),
)

private fun uuid(value: String): Boolean = runCatching { UUID.fromString(value).toString() == value.lowercase() }.getOrDefault(false)
private fun rowId(value: String) = Regex("^[A-Za-z0-9_-]{1,80}$").matches(value)
fun validatePlan(plan: WatchPlan) {
    require(plan.schemaVersion == 1 && plan.kind == "plan") { "Unsupported workout version." }
    require(uuid(plan.pairingId) && uuid(plan.ownerId) && uuid(plan.sessionId)) { "Invalid workout identity." }
    require(plan.title.isNotBlank() && plan.title.length <= 120) { "Check the workout name on your phone." }
    require(plan.exercises.size in 1..30 && plan.exercises.map { it.id }.distinct().size == plan.exercises.size)
    plan.exercises.forEach { e ->
        require(rowId(e.id) && e.name.isNotBlank() && e.name.length <= 160 && e.note.length <= 1000)
        require(e.trainingMode in setOf("strength", "cardio", "mobility", "mixed"))
        require((e.exerciseId == null) == (e.catalogVersion == null))
        require(e.activeSeconds == 0 && e.energyReferenceId == null)
        require(e.sets.size in 1..20 && e.sets.map { it.id }.distinct().size == e.sets.size)
        e.sets.forEach { s ->
            require(rowId(s.id) && s.kind in setOf("warmup", "working") && !s.completed)
            validateSet(s)
        }
    }
}
fun validateSet(s: WatchSet) {
    require(s.restSeconds in 0..600)
    require((s.reps == null) != (s.durationSeconds == null)) { "Enter repetitions or a duration." }
    require(s.reps == null || s.reps in 1..100)
    require(s.durationSeconds == null || s.durationSeconds in 1..14400)
    require(s.weightKg == null || (s.weightKg.isFinite() && s.weightKg in 0.0..500.0 && s.durationSeconds == null && kotlin.math.abs(s.weightKg * 100 - kotlin.math.round(s.weightKg * 100)) <= 1e-7))
}
fun decodePlan(raw: String): WatchPlan {
    require(raw.toByteArray(Charsets.UTF_8).size <= MAX_WIRE_BYTES) { "Workout is too large. Send fewer movements." }
    return wireJson.decodeFromString<WatchPlan>(raw).also(::validatePlan)
}
fun acceptPlan(state: StoredWatch, plan: WatchPlan): StoredWatch {
    validatePlan(plan)
    require(plan.pairingId !in state.retiredPairings) { "This pairing was disconnected. Connect again on your phone." }
    require(plan.sessionId !in state.closedSessions) { "This workout was already received." }
    val current = state.draft
    if (current?.plan?.sessionId == plan.sessionId) {
        require(current.plan == plan) { "A changed workout cannot replace this session." }
        return state // repeated delivery never resets confirmed work or a frozen result
    }
    require(current == null) { "Finish or explicitly clear this watch workout before receiving another." }
    return state.copy(draft = Draft(plan))
}
fun completedSets(d: Draft) = d.exercises.sumOf { e -> e.sets.count { it.completed } }
fun totalSets(d: Draft) = d.exercises.sumOf { it.sets.size }
fun currentSet(d: Draft): WatchSet? = d.exercises[d.selected].sets.firstOrNull { !it.completed }
fun repetitionKey(exercise: WatchExercise, set: WatchSet) = "${exercise.id}/${set.id}"
fun repetitionCount(d: Draft, exercise: WatchExercise, set: WatchSet): Int =
    d.repCounts[repetitionKey(exercise, set)] ?: if (set.completed) set.reps ?: 0 else 0
fun repetitionTarget(d: Draft, exercise: WatchExercise, set: WatchSet): Int? =
    d.repTargets[repetitionKey(exercise, set)] ?: if (!set.completed) set.reps
    else d.plan.exercises.firstOrNull { it.id == exercise.id }?.sets?.firstOrNull { it.id == set.id }?.reps
fun countRepetition(draft: Draft, exerciseId: String, setId: String, delta: Int, now: Long): Draft {
    val d = advance(draft, now)
    require(d.phase == Phase.ACTIVE && d.restMs == 0L)
    val exercise = d.exercises[d.selected]
    val set = currentSet(d) ?: error("Choose an unfinished set.")
    require(exercise.id == exerciseId && set.id == setId && set.reps != null && delta in -100..100)
    val key = repetitionKey(exercise, set)
    return d.copy(repCounts = d.repCounts + (key to (repetitionCount(d, exercise, set) + delta).coerceIn(0, 100)),
        repTargets = d.repTargets + (key to requireNotNull(repetitionTarget(d, exercise, set))))
}
fun configureHeartRateZones(d: Draft, maximum: Int?): Draft {
    require(d.phase in setOf(Phase.READY, Phase.ACTIVE, Phase.PAUSED))
    require(maximum == null || maximum in 40..240) { "Enter a maximum heart rate from 40 to 240 bpm." }
    return d.copy(zoneMaximumBpm = maximum)
}
fun validateLocalTracking(d: Draft) {
    val keys = d.exercises.flatMap { e -> e.sets.filter { it.reps != null }.map { repetitionKey(e, it) } }.toSet()
    require(d.repCounts.all { (key, value) -> key in keys && value in 0..100 })
    require(d.repTargets.all { (key, value) -> key in keys && value in 1..100 })
    require(d.zoneMaximumBpm == null || d.zoneMaximumBpm in 40..240)
}

/** Epoch projection survives process death; pause and rest retain distinct accounting. */
fun advance(d: Draft, now: Long): Draft {
    if (d.phase != Phase.ACTIVE || now <= d.lastTickMs) return d
    val delta = min(now - d.lastTickMs, MAX_ACTIVE_MS - d.activeMs)
    val rest = min(delta, d.restMs)
    val movement = d.movementMs.toMutableList()
    if (currentSet(d) != null) movement[d.selected] += delta - rest
    val active = d.activeMs + delta
    return d.copy(activeMs = active, lastTickMs = now, restMs = (d.restMs - delta).coerceAtLeast(0),
        movementMs = movement, exercises = d.exercises.mapIndexed { i, e -> e.copy(activeSeconds = (movement[i] / 1000).toInt()) },
        phase = if (active == MAX_ACTIVE_MS) Phase.PAUSED else Phase.ACTIVE)
}
fun start(d: Draft, now: Long): Draft {
    require(d.phase == Phase.READY)
    return d.copy(phase = Phase.ACTIVE, startedAtMs = now, lastTickMs = now)
}
fun pause(d: Draft, now: Long): Draft { require(d.phase == Phase.ACTIVE); return advance(d, now).copy(phase = Phase.PAUSED) }
fun resume(d: Draft, now: Long): Draft {
    require(d.phase == Phase.PAUSED && d.activeMs < MAX_ACTIVE_MS)
    return d.copy(phase = Phase.ACTIVE, lastTickMs = maxOf(now, d.lastTickMs))
}
fun changeSet(draft: Draft, set: WatchSet, now: Long): Draft {
    val d = advance(draft, now)
    require(d.phase == Phase.ACTIVE || d.phase == Phase.PAUSED)
    val prior = currentSet(d) ?: error("Choose an unfinished movement.")
    require(set.id == prior.id && !set.completed && set.kind == prior.kind && set.restSeconds == prior.restSeconds)
    validateSet(set)
    require((set.reps == null) == (prior.reps == null))
    val targets = if (set.reps != null) d.repTargets + (repetitionKey(d.exercises[d.selected], set) to set.reps) else d.repTargets
    return d.copy(repTargets = targets, exercises = d.exercises.mapIndexed { i, e -> if (i != d.selected) e else e.copy(sets = e.sets.map { if (it.id == set.id) set.copy(load = null) else it }) })
}
fun completeSet(draft: Draft, setId: String, now: Long): Draft {
    val d = advance(draft, now)
    require(d.phase == Phase.ACTIVE && d.restMs == 0L)
    val set = currentSet(d) ?: error("This movement is complete.")
    require(set.id == setId) { "This set changed. Review it before confirming." }
    validateSet(set)
    val exercise = d.exercises[d.selected]
    val count = repetitionCount(d, exercise, set)
    require(set.reps == null || count > 0) { "Count at least one repetition before confirming this set." }
    val key = repetitionKey(exercise, set)
    val targets = if (set.reps != null) d.repTargets + (key to requireNotNull(repetitionTarget(d, exercise, set))) else d.repTargets
    return d.copy(repTargets = targets, exercises = d.exercises.mapIndexed { i, e -> if (i != d.selected) e else e.copy(sets = e.sets.map { if (it.id == setId) it.copy(reps = if (it.reps != null) count else null, completed = true) else it }) },
        restMs = set.restSeconds * 1000L, lastCompletedExercise = d.selected, lastCompletedSet = setId)
}
fun undoSet(draft: Draft, now: Long): Draft {
    val d = advance(draft, now)
    require(d.phase == Phase.ACTIVE || d.phase == Phase.PAUSED)
    val eIndex = d.lastCompletedExercise ?: error("No set to undo.")
    val setId = d.lastCompletedSet ?: error("No set to undo.")
    val exercise = d.exercises[eIndex]
    val set = exercise.sets.first { it.id == setId }
    val counts = if (set.reps != null) d.repCounts + (repetitionKey(exercise, set) to repetitionCount(d, exercise, set)) else d.repCounts
    return d.copy(selected = eIndex, restMs = 0, lastCompletedExercise = null, lastCompletedSet = null,
        repCounts = counts, exercises = d.exercises.mapIndexed { i, e -> if (i != eIndex) e else e.copy(sets = e.sets.map { if (it.id == setId) it.copy(reps = repetitionTarget(d, e, it), completed = false) else it }) })
}
fun selectMovement(draft: Draft, index: Int, now: Long): Draft {
    val d = advance(draft, now)
    require((d.phase == Phase.ACTIVE || d.phase == Phase.PAUSED) && index in d.exercises.indices)
    return d.copy(selected = index, restMs = 0)
}
fun changeRest(draft: Draft, delta: Long, now: Long): Draft {
    val d = advance(draft, now)
    require(d.phase == Phase.ACTIVE || d.phase == Phase.PAUSED)
    return d.copy(restMs = (d.restMs + delta).coerceIn(0, 600_000))
}
fun review(draft: Draft, now: Long): Draft {
    val d = advance(draft, now)
    require(d.phase == Phase.ACTIVE || d.phase == Phase.PAUSED)
    require(completedSets(d) > 0) { "Complete at least one set before saving." }
    require(now - d.startedAtMs in 0..2_592_000_000L) { "This workout is older than 30 days." }
    return d.copy(phase = Phase.REVIEW, finishedAtMs = maxOf(now, d.lastTickMs), restMs = 0)
}
fun backToWorkout(d: Draft, now: Long): Draft {
    require(d.phase == Phase.REVIEW)
    return d.copy(phase = Phase.PAUSED, finishedAtMs = 0, lastTickMs = maxOf(now, d.lastTickMs))
}
fun save(d: Draft): Draft {
    require(d.phase == Phase.REVIEW && completedSets(d) > 0 && d.activeMs >= 1000) { "Record at least one second of training." }
    val result = WatchResult(pairingId = d.plan.pairingId, ownerId = d.plan.ownerId, sessionId = d.plan.sessionId,
        startedAtMs = d.startedAtMs, finishedAtMs = d.finishedAtMs, activeMs = d.activeMs, exercises = d.exercises)
    val frozen = wireJson.encodeToString(result)
    require(frozen.toByteArray(Charsets.UTF_8).size <= MAX_WIRE_BYTES)
    return d.copy(phase = Phase.SAVED, frozenResult = frozen)
}
fun applyReceipt(state: StoredWatch, receipt: WatchReceipt, now: Long): StoredWatch {
    require(receipt.schemaVersion == 1 && receipt.kind in setOf("ack", "revoke"))
    require(uuid(receipt.pairingId) && uuid(receipt.ownerId))
    val current = state.draft
    if (receipt.kind == "revoke") {
        val matches = current != null && !current.demo && current.plan.pairingId == receipt.pairingId && current.plan.ownerId == receipt.ownerId
        return state.copy(retiredPairings = state.retiredPairings + receipt.pairingId,
            draft = if (matches) advance(current!!, now).copy(phase = Phase.REVOKED) else current)
    }
    if (current == null || current.demo || current.phase != Phase.SAVED) return state
    if (receipt.pairingId != current.plan.pairingId || receipt.ownerId != current.plan.ownerId || receipt.sessionId != current.plan.sessionId) return state
    return state.copy(draft = current.copy(phase = Phase.SYNCED), closedSessions = state.closedSessions + current.plan.sessionId)
}

fun demoPlan(): WatchPlan = WatchPlan(1, "plan", UUID.randomUUID().toString(), UUID.randomUUID().toString(), UUID.randomUUID().toString(), "Practice workout",
    listOf(WatchExercise("demo_squat", null, null, "Bodyweight squat", "strength", "Practice only. Choose a comfortable movement.", 0, null,
        (1..3).map { WatchSet("demo_set_$it", "working", 8, 0.0, null, 45, false) }),
        WatchExercise("demo_march", null, null, "March in place", "cardio", "Practice only.", 0, null,
            listOf(WatchSet("demo_timed", "working", null, null, 30, 0, false)))))
