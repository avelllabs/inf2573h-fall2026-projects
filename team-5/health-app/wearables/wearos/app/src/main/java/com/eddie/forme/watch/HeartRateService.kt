package com.eddie.forme.watch

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.health.services.client.ExerciseUpdateCallback
import androidx.health.services.client.HealthServices
import androidx.health.services.client.data.Availability
import androidx.health.services.client.data.DataType
import androidx.health.services.client.data.DataTypeAvailability
import androidx.health.services.client.data.ExerciseConfig
import androidx.health.services.client.data.ExerciseLapSummary
import androidx.health.services.client.data.ExerciseState
import androidx.health.services.client.data.ExerciseTrackedStatus
import androidx.health.services.client.data.ExerciseType
import androidx.health.services.client.data.ExerciseUpdate
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.guava.await
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock

class HeartRateService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val gate = Mutex()
    private val client by lazy { HealthServices.getClient(this).exerciseClient }
    private val store by lazy { WatchStore.get(this) }
    private var sessionId: String? = null
    private var owned = false
    private var ending = false
    private var starting = false
    private var stopRequested = false
    private val preferences by lazy { getSharedPreferences("forme_sensor_owner", Context.MODE_PRIVATE) }
    private var sensorState: ExerciseState? = null
    private var requestedPhase: Phase? = null
    private val callback = object : ExerciseUpdateCallback {
        override fun onRegistered() { }
        override fun onRegistrationFailed(throwable: Throwable) { fail("Heart-rate service unavailable. You can continue manually.") }
        override fun onLapSummaryReceived(lapSummary: ExerciseLapSummary) { }
        override fun onAvailabilityChanged(dataType: DataType<*, *>, availability: Availability) {
            if (!stopRequested && dataType == DataType.HEART_RATE_BPM && availability != DataTypeAvailability.AVAILABLE) {
                readings.value = HeartRateState(tracking = false, message = "Waiting for a reliable heart-rate reading")
            }
        }
        override fun onExerciseUpdateReceived(update: ExerciseUpdate) {
            scope.launch {
                sensorState = update.exerciseStateInfo.state
                if (sensorState == ExerciseState.ACTIVE && requestedPhase == Phase.ACTIVE || sensorState?.isPaused == true && requestedPhase == Phase.PAUSED) requestedPhase = null
                if (update.exerciseStateInfo.state.isEnded) {
                    owned = false
                    preferences.edit().clear().commit()
                    readings.value = HeartRateState(message = if (ending) "Heart rate is off" else "Heart-rate tracking ended. Your sets are retained.")
                    if (!ending) store.state.value.draft?.takeIf { it.plan.sessionId == sessionId }?.let {
                        store.edit { d -> (if (d.phase == Phase.ACTIVE) pause(d, System.currentTimeMillis()) else d).copy(heartRateEnabled = false) }
                    }
                    stopSelf()
                    return@launch
                }
                if (stopRequested) return@launch
                val active = sensorState == ExerciseState.ACTIVE && store.state.value.draft?.phase == Phase.ACTIVE
                val point = update.latestMetrics.getData(DataType.HEART_RATE_BPM).maxByOrNull { it.timeDurationFromBoot }
                if (point != null && active) {
                    readings.value = HeartRateState(point.value, point.timeDurationFromBoot.toMillis(), true, "Live heart rate")
                } else if (!active) readings.value = HeartRateState(message = "Heart-rate tracking paused")
                syncPhase()
            }
        }
    }
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onCreate() {
        super.onCreate()
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel("forme_training", "Workout heart rate", NotificationManager.IMPORTANCE_LOW))
        val launch = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val notification = Notification.Builder(this, "forme_training").setSmallIcon(R.drawable.ic_forme)
            .setContentTitle("Forme workout").setContentText("Heart-rate tracking during your session")
            .setContentIntent(launch).setOngoing(true).setCategory(if (Build.VERSION.SDK_INT >= 31) Notification.CATEGORY_WORKOUT else Notification.CATEGORY_SERVICE).build()
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(21, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
            else startForeground(21, notification)
        } catch (_: Exception) {
            readings.value = HeartRateState(message = "Open Forme and allow heart-rate permission to recover tracking.", stopPending = preferences.getString("session", null) != null)
            stopSelf(); return
        }
        scope.launch {
            store.state.collect { state ->
                val d = state.draft
                if (sessionId != null && (d == null || d.plan.sessionId != sessionId || !d.heartRateEnabled || d.phase !in setOf(Phase.ACTIVE, Phase.PAUSED))) end()
                else if (owned) syncPhase()
            }
        }
        scope.launch {
            while (true) {
                delay(1000)
                val d = store.state.value.draft
                if (d?.phase == Phase.ACTIVE && d.plan.sessionId == sessionId && advance(d, System.currentTimeMillis()).phase == Phase.PAUSED) {
                    store.edit { advance(it, System.currentTimeMillis()) }
                }
                if (!hasPermission(this@HeartRateService)) { fail("Heart-rate permission changed. You can continue manually."); break }
            }
        }
    }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        scope.launch { gate.withLock {
            if (intent?.action == ACTION_STOP) {
                stopRequested = true
                preferences.edit().putBoolean("stop_requested", true).commit()
            }
            if (sessionId == null) begin() else if (stopRequested) end()
        } }
        // Reopen from the visible activity after a kill; never create a sensor FGS from the background.
        return START_NOT_STICKY
    }
    // The official ExerciseClient lifecycle guide uses these constants. In pinned 1.1.0
    // their containing IntDef is accidentally @RestrictTo(LIBRARY); no private API is called.
    @SuppressLint("RestrictedApi", "WrongConstant")
    private suspend fun begin() {
        val d = store.state.value.draft
        val desired = d?.takeIf { it.heartRateEnabled && it.phase in setOf(Phase.ACTIVE, Phase.PAUSED) }
        stopRequested = stopRequested || preferences.getBoolean("stop_requested", false)
        if (!hasPermission(this)) { stopSelf(); return }
        starting = true
        try {
            readings.value = HeartRateState(message = "Connecting to watch sensor")
            val info = client.getCurrentExerciseInfoAsync().await()
            require(info.exerciseTrackedStatus != ExerciseTrackedStatus.OTHER_APP_IN_PROGRESS) { "Another app is tracking a workout. End it there first." }
            if (info.exerciseTrackedStatus == ExerciseTrackedStatus.OWNED_EXERCISE_IN_PROGRESS) {
                val owner = preferences.getString("session", null)
                sessionId = owner ?: "orphaned_forme_sensor"
                owned = true
                if (!mayResumeSensorSession(owner, desired?.plan?.sessionId, desired != null, stopRequested)) stopRequested = true
                client.setUpdateCallback(callback)
            } else {
                preferences.edit().clear().commit() // Health Services confirmed no exercise owned by Forme.
                if (desired == null || stopRequested) {
                    starting = false
                    readings.value = HeartRateState(message = "Heart rate is off")
                    stopSelf(); return
                }
                sessionId = desired.plan.sessionId
                val capabilities = client.getCapabilitiesAsync().await()
                require(ExerciseType.WORKOUT in capabilities.supportedExerciseTypes && DataType.HEART_RATE_BPM in capabilities.getExerciseTypeCapabilities(ExerciseType.WORKOUT).supportedDataTypes) {
                    "This watch does not support heart rate for workouts."
                }
                require(preferences.edit().putString("session", sessionId).commit()) { "Could not retain sensor recovery identity." }
                client.setUpdateCallback(callback)
                // Keep identity even if the start acknowledgement fails after the service accepted it.
                owned = true
                client.startExerciseAsync(ExerciseConfig(exerciseType = ExerciseType.WORKOUT, dataTypes = setOf(DataType.HEART_RATE_BPM), isAutoPauseAndResumeEnabled = false, isGpsEnabled = false)).await()
            }
            starting = false
            // Recheck after asynchronous setup: finish/revoke may have happened in the meantime.
            val latest = store.state.value.draft
            if (stopRequested || latest == null || latest.plan.sessionId != sessionId || !latest.heartRateEnabled || latest.phase !in setOf(Phase.ACTIVE, Phase.PAUSED)) end()
            else syncPhase()
        } catch (e: Exception) {
            starting = false
            fail((e as? IllegalArgumentException)?.message ?: "Heart-rate tracking is unavailable. Check permission and retry.")
        }
    }
    private suspend fun syncPhase() {
        val d = store.state.value.draft ?: return
        if (!owned || ending || stopRequested || d.plan.sessionId != sessionId) return
        val target = d.phase
        try {
            if (target == Phase.PAUSED && sensorState?.isPaused != true && requestedPhase != Phase.PAUSED) {
                requestedPhase = Phase.PAUSED
                readings.value = HeartRateState(message = "Pausing heart-rate tracking")
                client.pauseExerciseAsync().await()
            } else if (target == Phase.ACTIVE && sensorState?.isPaused == true && requestedPhase != Phase.ACTIVE) {
                requestedPhase = Phase.ACTIVE
                readings.value = HeartRateState(message = "Resuming heart-rate tracking")
                client.resumeExerciseAsync().await()
            }
        } catch (_: Exception) { requestedPhase = null; fail("Could not update heart-rate tracking. Your manual workout is retained.") }
    }
    @SuppressLint("RestrictedApi", "WrongConstant")
    private suspend fun end(): Boolean {
        stopRequested = true
        preferences.edit().putBoolean("stop_requested", true).commit()
        if (starting || ending) return false
        ending = true
        readings.value = HeartRateState(message = "Stopping heart-rate tracking", stopPending = true)
        try {
            // Query on retries/recovery too: never end another application's exercise.
            val info = client.getCurrentExerciseInfoAsync().await()
            if (info.exerciseTrackedStatus == ExerciseTrackedStatus.OWNED_EXERCISE_IN_PROGRESS) {
                owned = true
                client.endExerciseAsync().await()
            }
            owned = false
            preferences.edit().clear().commit()
            readings.value = HeartRateState(message = "Heart rate is off")
            stopSelf()
            return true
        } catch (_: Exception) {
            // Keep the foreground service and durable owner: an unacknowledged stop is not success.
            ending = false
            readings.value = HeartRateState(message = "Could not confirm heart-rate stop. Tap Retry stop.", stopPending = true)
            return false
        }
    }
    private fun fail(message: String) {
        readings.value = HeartRateState(message = message)
        store.state.value.draft?.takeIf { it.plan.sessionId == sessionId }?.let { store.edit { d -> d.copy(heartRateEnabled = false) } }
        scope.launch { if (end()) readings.value = HeartRateState(message = message) }
    }
    override fun onDestroy() {
        // Process loss must not erase ownership. The visible activity queries and recovers or stops it.
        client.clearUpdateCallbackAsync(callback)
        scope.cancel()
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
    companion object {
        private const val ACTION_STOP = "com.eddie.forme.watch.STOP_HEART_RATE"
        val readings = MutableStateFlow(HeartRateState())
        fun permission() = if (Build.VERSION.SDK_INT >= 36) "android.permission.health.READ_HEART_RATE" else "android.permission.BODY_SENSORS"
        fun hasPermission(context: Context) = context.checkSelfPermission(permission()) == PackageManager.PERMISSION_GRANTED
        fun start(context: Context, stop: Boolean = false) {
            try { context.startForegroundService(Intent(context, HeartRateService::class.java).apply { if (stop) action = ACTION_STOP }) }
            catch (_: Exception) { readings.value = HeartRateState(message = "Open Forme to check heart-rate tracking.", stopPending = stop) }
        }
        fun recover(context: Context) {
            val prefs = context.getSharedPreferences("forme_sensor_owner", Context.MODE_PRIVATE)
            val d = WatchStore.get(context).state.value.draft
            if (prefs.getString("session", null) == null && d?.heartRateEnabled != true) return
            if (hasPermission(context)) start(context)
            else readings.value = HeartRateState(message = "Heart-rate permission changed. Re-enable permission to check the previous sensor session.", stopPending = prefs.getString("session", null) != null)
        }
    }
}
