package com.eddie.forme.watch

import android.content.Context
import android.util.AtomicFile
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.encodeToString
import java.io.File

/** One process, one serialized writer; publish only after AtomicFile's fsync+rename. */
class WatchStore private constructor(context: Context) {
    private val file = AtomicFile(File(context.noBackupFilesDir, "forme-watch-v1.json"))
    private val mutable = MutableStateFlow(StoredWatch())
    val state = mutable.asStateFlow()
    private val mutableError = MutableStateFlow<String?>(null)
    val error = mutableError.asStateFlow()
    private var corrupt = false
    init {
        try {
            if (file.baseFile.exists()) {
                require(file.baseFile.length() <= 2_000_000)
                val restored = wireJson.decodeFromString<StoredWatch>(file.openRead().use { it.readBytes().toString(Charsets.UTF_8) })
                require(restored.version == 1)
                restored.draft?.let { d ->
                    validatePlan(d.plan)
                    require(d.selected in d.exercises.indices && d.movementMs.size == d.exercises.size)
                    require(d.exercises.size == d.plan.exercises.size && d.activeMs in 0..MAX_ACTIVE_MS && d.restMs in 0..600_000)
                    require(d.movementMs.all { it >= 0 } && d.movementMs.sum() <= d.activeMs)
                    d.exercises.forEach { e -> e.sets.forEach(::validateSet) }
                    validateLocalTracking(d)
                    if (d.phase in setOf(Phase.SAVED, Phase.SYNCED)) {
                        val result = wireJson.decodeFromString<WatchResult>(requireNotNull(d.frozenResult))
                        require(result.sessionId == d.plan.sessionId && result.ownerId == d.plan.ownerId && result.pairingId == d.plan.pairingId)
                    }
                }
                mutable.value = restored
            }
        } catch (_: Exception) {
            corrupt = true
            mutableError.value = "Local workout could not be read. It has not been overwritten."
        }
    }
    @Synchronized fun update(change: (StoredWatch) -> StoredWatch): Boolean {
        if (corrupt) return false
        return try {
            val next = change(mutable.value)
            if (next == mutable.value) return true
            val bytes = wireJson.encodeToString(next).toByteArray(Charsets.UTF_8)
            val stream = file.startWrite()
            try { stream.write(bytes); file.finishWrite(stream) } catch (e: Exception) { file.failWrite(stream); throw e }
            mutable.value = next
            mutableError.value = null
            true
        } catch (e: Exception) {
            mutableError.value = if (e is IllegalArgumentException || e is IllegalStateException) e.message ?: "Check this workout on your phone." else "Could not save on this watch. Try again before continuing."
            false
        }
    }
    fun edit(change: (Draft) -> Draft) = update { state -> state.copy(draft = change(requireNotNull(state.draft))) }
    fun receivePlan(raw: String) = update { acceptPlan(it, decodePlan(raw)) }
    fun receiveReceipt(raw: String) = update {
        require(raw.toByteArray(Charsets.UTF_8).size <= MAX_WIRE_BYTES)
        applyReceipt(it, wireJson.decodeFromString(raw), System.currentTimeMillis())
    }
    fun demo() = update { require(it.draft == null); it.copy(draft = Draft(demoPlan(), demo = true)) }
    fun clear() = update { state ->
        val d = requireNotNull(state.draft)
        require(d.demo || d.phase in setOf(Phase.SYNCED, Phase.REVOKED, Phase.READY)) { "Keep this workout until it is saved to Forme." }
        state.copy(draft = null, closedSessions = state.closedSessions + d.plan.sessionId)
    }
    fun reportTransportError() { mutableError.value = "Saved on watch. Phone sync is unavailable; open both Forme apps and retry." }
    fun pending(): String? = state.value.draft?.takeIf { !it.demo && it.phase == Phase.SAVED && it.plan.pairingId !in state.value.retiredPairings }?.frozenResult
    companion object {
        @Volatile private var instance: WatchStore? = null
        fun get(context: Context): WatchStore = instance ?: synchronized(this) { instance ?: WatchStore(context.applicationContext).also { instance = it } }
    }
}
