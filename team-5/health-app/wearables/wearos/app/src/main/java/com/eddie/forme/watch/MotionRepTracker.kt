package com.eddie.forme.watch

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.ceil

enum class AutoRepPhase { OFF, SETTLING, RECORDING, READY, COUNTING, ERROR }
data class AutoRepState(val phase: AutoRepPhase = AutoRepPhase.OFF, val message: String = "Experimental · foreground only", val seconds: Int = 0)
data class RepCaptureIdentity(val session: String, val exercise: String, val set: String)
fun repCaptureIdentity(draft: Draft?): RepCaptureIdentity? {
    if (draft == null || draft.phase != Phase.ACTIVE || draft.restMs != 0L) return null
    val set = currentSet(draft)?.takeIf { it.reps != null } ?: return null
    return RepCaptureIdentity(draft.plan.sessionId, draft.exercises[draft.selected].id, set.id)
}

/** Activity-owned sensor listeners. No foreground service, archive field or background restart. */
class MotionRepTracker(context: Context, private val store: WatchStore) {
    private val sensors = context.getSystemService(SensorManager::class.java)
    private val power = context.getSystemService(PowerManager::class.java)
    private val acceleration = sensors.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION)
    private val gyroscope = sensors.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
    private val handler = Handler(Looper.getMainLooper())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val mutable = MutableStateFlow(AutoRepState())
    val state = mutable.asStateFlow()
    private var foreground = false
    private var generation = 0L
    private var identity: RepCaptureIdentity? = null
    private var listener: SensorEventListener? = null
    private var gyro: Pair<Long, DoubleArray>? = null
    private var lastAcceleration = 0L
    private var lastProcessedTimestamp = 0L
    private var lastFrameAt = 0L
    private var registeredAt = 0L
    private var deadline = 0L
    private val captured = ArrayList<MotionFrame>()
    private var template: RepTemplate? = null
    private var detector: MotionRepDetector? = null
    init {
        scope.launch { store.state.collect {
            if (identity != null && currentIdentity() != identity) stop("Auto count stopped. Calibrate the current set again.")
        } }
    }
    private fun currentIdentity() = repCaptureIdentity(store.state.value.draft?.let { advance(it, System.currentTimeMillis()) })
    private fun allowed() = foreground && power.isInteractive && identity != null && identity == currentIdentity()
    fun setForeground(value: Boolean) {
        foreground = value
        if (!value && identity != null) stop("Auto count stopped when Forme became inactive. Calibrate again.")
    }
    fun startCalibration() {
        stop()
        if (!foreground || !power.isInteractive) { stop("Open Forme to calibrate.", true); return }
        val binding = currentIdentity()
        if (binding == null) { stop("Choose an active repetition set with no rest timer.", true); return }
        if (acceleration == null || gyroscope == null) { stop("This watch cannot provide both motion sensors. Count manually.", true); return }
        identity = binding
        mutable.value = AutoRepState(AutoRepPhase.SETTLING, "Hold your starting pose", 3)
        deadline = SystemClock.elapsedRealtime() + 3000
        registerSensors()
    }
    fun finishCalibration() {
        if (mutable.value.phase != AutoRepPhase.RECORDING || !allowed()) return
        try {
            template = MotionCalibration.build(captured)
            unregisterSensors()
            captured.clear()
            mutable.value = AutoRepState(AutoRepPhase.READY, "One full repetition captured. Use it to add 1 and begin estimates.")
        } catch (error: IllegalArgumentException) { stop(error.message ?: "Calibrate again.", true) }
    }
    fun useCalibration() {
        val learned = template
        if (mutable.value.phase != AutoRepPhase.READY || learned == null || !allowed()) { stop("The set changed. Calibrate again.", true); return }
        if (!persistOne()) return
        val draft = store.state.value.draft ?: return
        if (currentSet(draft)?.let { repetitionCount(draft, draft.exercises[draft.selected], it) } == 100) {
            stop("Count limit reached. Review and complete this set."); return
        }
        detector = MotionRepDetector(learned)
        captured.clear()
        mutable.value = AutoRepState(AutoRepPhase.COUNTING, "Get ready · estimates begin in a moment")
        // Ignore the acceptance tap; do not manufacture or backfill motion in this interval.
        deadline = SystemClock.elapsedRealtime() + 600
        registerSensors()
    }
    private fun persistOne(): Boolean {
        val binding = identity ?: return false
        val token = generation
        val saved = store.edit { draft ->
            require(token == generation && allowed() && repCaptureIdentity(advance(draft, System.currentTimeMillis())) == binding) { "Auto count stopped because this set changed." }
            val set = currentSet(draft) ?: error("Set unavailable.")
            require(repetitionCount(draft, draft.exercises[draft.selected], set) < 100) { "Count limit reached. Review and complete this set." }
            countRepetition(draft, binding.exercise, binding.set, 1, System.currentTimeMillis())
        }
        if (!saved) stop("Auto count stopped because the count could not be saved. Review it before continuing.", true)
        return saved
    }
    private fun registerSensors() {
        unregisterSensors()
        gyro = null; lastAcceleration = 0; lastProcessedTimestamp = 0; lastFrameAt = 0
        registeredAt = SystemClock.elapsedRealtime()
        val token = generation
        val observer = object : SensorEventListener {
            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) { }
            override fun onSensorChanged(event: SensorEvent) {
                if (token != generation || !allowed()) return
                val nowNanos = SystemClock.elapsedRealtimeNanos()
                if (event.values.size < 3 || event.values.take(3).any { !it.isFinite() } || event.timestamp <= 0 || event.timestamp > nowNanos + 50_000_000 || nowNanos - event.timestamp > 250_000_000) {
                    stop("Motion data is invalid. Calibrate again.", true); return
                }
                if (event.sensor.type == Sensor.TYPE_GYROSCOPE) {
                    if (gyro != null && event.timestamp <= gyro!!.first) { stop("Motion timestamps changed. Calibrate again.", true); return }
                    gyro = event.timestamp to DoubleArray(3) { event.values[it].toDouble() }
                    return
                }
                if (event.timestamp <= lastAcceleration) { stop("Motion timestamps changed. Calibrate again.", true); return }
                lastAcceleration = event.timestamp
                val rotation = gyro ?: return
                if (abs(event.timestamp - rotation.first) > 80_000_000) return
                val frame = MotionFrame(event.timestamp / 1_000_000_000.0, DoubleArray(6) {
                    if (it < 3) event.values[it].toDouble() / SensorManager.GRAVITY_EARTH else rotation.second[it - 3]
                })
                if (!frame.valid()) { stop("Motion data is out of range. Calibrate again.", true); return }
                lastFrameAt = SystemClock.elapsedRealtime()
                // Requested rates are hints. Bound the matching buffers when hardware delivers faster.
                if (lastProcessedTimestamp != 0L && event.timestamp - lastProcessedTimestamp < 39_000_000) return
                lastProcessedTimestamp = event.timestamp
                consume(frame)
            }
        }
        listener = observer
        try {
            if (!sensors.registerListener(observer, acceleration, 40_000, handler) || !sensors.registerListener(observer, gyroscope, 40_000, handler)) {
                stop("Motion sensing did not start. Count manually.", true); return
            }
        } catch (_: Exception) { stop("Motion sensing is unavailable. Count manually.", true); return }
        tick(token)
    }
    private fun tick(token: Long) {
        if (token != generation) return
        if (!allowed()) { stop("Auto count stopped. Calibrate the current set again."); return }
        val now = SystemClock.elapsedRealtime()
        if (now - registeredAt > 1000 && (lastFrameAt == 0L || now - lastFrameAt > 300)) {
            stop("Motion samples stopped. Count manually or calibrate again.", true); return
        }
        when (mutable.value.phase) {
            AutoRepPhase.SETTLING -> {
                if (now >= deadline) {
                    captured.clear()
                    mutable.value = AutoRepState(AutoRepPhase.RECORDING, "Hold briefly, do 1 full rep, return and hold for 1 second.")
                } else mutable.value = mutable.value.copy(seconds = ceil((deadline - now) / 1000.0).toInt())
            }
            AutoRepPhase.COUNTING -> if (now >= deadline) mutable.value = AutoRepState(AutoRepPhase.COUNTING, "Auto estimates · check before completing")
            else -> Unit
        }
        handler.postDelayed({ tick(token) }, 100)
    }
    private fun consume(frame: MotionFrame) {
        try {
            when (mutable.value.phase) {
                AutoRepPhase.RECORDING -> {
                    if (captured.isNotEmpty()) require(frame.seconds > captured.last().seconds && frame.seconds - captured.last().seconds <= 0.25) { "Motion samples were interrupted. Calibrate again." }
                    require(captured.isEmpty() || frame.seconds - captured.first().seconds <= 12.0) { "Calibration took too long. Capture just one full rep." }
                    require(captured.size < MotionCalibration.MAX_SAMPLES) { "Calibration took too long. Capture just one full rep." }
                    captured.add(frame)
                }
                AutoRepPhase.COUNTING -> if (SystemClock.elapsedRealtime() >= deadline && detector?.add(frame) == true) {
                    if (persistOne()) {
                        val d = store.state.value.draft ?: return
                        val set = currentSet(d) ?: return
                        if (repetitionCount(d, d.exercises[d.selected], set) == 100) stop("Count limit reached. Review and complete this set.")
                    }
                }
                else -> Unit
            }
        } catch (error: Exception) { stop(error.message ?: "Auto count stopped. Calibrate again.", true) }
    }
    private fun unregisterSensors() {
        generation++
        listener?.let(sensors::unregisterListener)
        listener = null
        handler.removeCallbacksAndMessages(null)
    }
    fun stop(message: String = "Experimental · foreground only", error: Boolean = false) {
        unregisterSensors()
        identity = null; gyro = null; template = null; detector = null; captured.clear()
        mutable.value = AutoRepState(if (error) AutoRepPhase.ERROR else AutoRepPhase.OFF, message)
    }
    fun close() { stop(); scope.cancel() }
}
