package com.eddie.forme.watch

import android.os.Bundle
import android.os.Build
import android.os.SystemClock
import android.view.HapticFeedbackConstants
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.Button
import androidx.wear.compose.material.ButtonDefaults
import androidx.wear.compose.material.Chip
import androidx.wear.compose.material.ChipDefaults
import androidx.wear.compose.material.Colors
import androidx.wear.compose.material.MaterialTheme
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Scaffold
import androidx.wear.compose.material.Text
import androidx.wear.compose.material.TimeText
import kotlinx.coroutines.delay
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.util.Locale

internal val Navy = Color(0xFF0D202C)
internal val Cream = Color(0xFFF5F0E8)
internal val Sand = Color(0xFFEDD4AF)
internal val Surface = Color(0xFF1B3341)
internal val Muted = Color(0xFFB1C0C9)

class MainActivity : ComponentActivity() {
    private val store by lazy { WatchStore.get(this) }
    private val motion by lazy { MotionRepTracker(this, store) }
    private var activityVisible by mutableStateOf(false)
    private var requestedSession: String? = null
    private var requestedStop = false
    private val permissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        val draft = store.state.value.draft
        if (requestedStop && HeartRateService.hasPermission(this)) HeartRateService.start(this, stop = true)
        else if (draft?.plan?.sessionId == requestedSession && HeartRateService.hasPermission(this)) enableHeartRate()
        else HeartRateService.readings.value = HeartRateState(message = "Heart-rate permission is unavailable. Manual training still works.", stopPending = requestedStop || HeartRateService.readings.value.stopPending)
        requestedSession = null
        requestedStop = false
    }
    private fun enableHeartRate() {
        if (HeartRateService.readings.value.stopPending) return
        val d = store.state.value.draft ?: return
        if (d.phase !in setOf(Phase.ACTIVE, Phase.PAUSED)) return
        if (store.edit { it.copy(heartRateEnabled = true) }) HeartRateService.start(this)
    }
    private fun requestHeartRate() {
        if (HeartRateService.hasPermission(this)) enableHeartRate()
        else {
            requestedSession = store.state.value.draft?.plan?.sessionId
            val needed = mutableListOf(HeartRateService.permission())
            if (Build.VERSION.SDK_INT >= 33) needed.add("android.permission.POST_NOTIFICATIONS")
            permissions.launch(needed.toTypedArray())
        }
    }
    private fun retryHeartRateStop() {
        if (HeartRateService.hasPermission(this)) HeartRateService.start(this, stop = true)
        else {
            requestedStop = true
            permissions.launch(arrayOf(HeartRateService.permission()))
        }
    }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { FormeWatch(store, motion, activityVisible, onRetry = { WatchTransport.refresh(this) }, onHeartRate = ::requestHeartRate, onStopHeartRate = ::retryHeartRateStop) }
    }
    override fun onStart() {
        super.onStart(); WatchTransport.refresh(this)
        HeartRateService.recover(this)
    }
    override fun onResume() { super.onResume(); activityVisible = true; motion.setForeground(true) }
    override fun onPause() { activityVisible = false; motion.setForeground(false); super.onPause() }
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        motion.setForeground(activityVisible && hasFocus)
    }
    override fun onDestroy() { motion.close(); super.onDestroy() }
    override fun onStop() {
        store.state.value.draft?.takeIf { it.phase == Phase.ACTIVE }?.let { store.edit { d -> advance(d, System.currentTimeMillis()) } }
        super.onStop()
    }
}

@Composable private fun FormeWatch(store: WatchStore, motion: MotionRepTracker, visible: Boolean, onRetry: () -> Unit, onHeartRate: () -> Unit, onStopHeartRate: () -> Unit) {
    val state by store.state.collectAsState()
    val error by store.error.collectAsState()
    val heartRate by HeartRateService.readings.collectAsState()
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var clearReview by remember { mutableStateOf(false) }
    val source = state.draft
    val d = source?.let { advance(it, now) }
    val view = LocalView.current
    LaunchedEffect(source, visible) {
        now = System.currentTimeMillis()
        var previousRest = source?.restMs ?: 0L
        while (visible && source?.phase == Phase.ACTIVE) {
            now = System.currentTimeMillis()
            val rest = source?.let { advance(it, now).restMs } ?: 0L
            if (previousRest > 0 && rest == 0L && now - source.lastTickMs - source.restMs in 0..1000 && view.hasWindowFocus()) view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
            previousRest = rest
            delay(500)
        }
    }
    fun act(change: (Draft) -> Draft) {
        if (motion.state.value.phase !in setOf(AutoRepPhase.OFF, AutoRepPhase.ERROR)) motion.stop("Auto count stopped for a manual change. Check the total before completing.")
        store.edit(change); now = System.currentTimeMillis()
    }
    val list = rememberScalingLazyListState(initialCenterItemIndex = 0)
    MaterialTheme(colors = Colors(primary = Sand, onPrimary = Navy, surface = Surface, onSurface = Cream, background = Navy, onBackground = Cream)) {
        if (d != null && d.phase in setOf(Phase.ACTIVE, Phase.PAUSED)) {
            TrainingScreen(d, heartRate, motion, error, onChange = { act(it) }, onHeartRate = onHeartRate, onStopHeartRate = onStopHeartRate)
            return@MaterialTheme
        }
        Scaffold(timeText = { TimeText() }, positionIndicator = { PositionIndicator(scalingLazyListState = list) }) {
            ScalingLazyColumn(modifier = Modifier.fillMaxSize().background(Navy), state = list,
                contentPadding = PaddingValues(horizontal = 26.dp, vertical = 38.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                if (error != null) item { Copy(error!!, color = Color(0xFFF0ADA6)) }
                if (heartRate.stopPending) {
                    item { Copy(heartRate.message, Sand) }
                    item { Action("Retry heart-rate stop", true, onStopHeartRate) }
                }
                if (d == null) {
                    item { Heading("Forme") }
                    item { Copy("Your next session, at hand.") }
                    item { Copy("Open Forme on your phone to send a workout.", Muted) }
                    item { Action("Check phone", true, onRetry) }
                    item { Action("Try practice", false, { store.demo() }) }
                    item { Copy("Practice uses sample movements and never syncs.", Muted) }
                } else if (clearReview) {
                    item { Heading("Clear from watch?") }
                    item { Copy(if (d.phase == Phase.REVOKED) "This account was disconnected. Clearing removes its local workout." else "This removes the local copy from your watch.") }
                    item { Action("Keep workout", true, { clearReview = false }) }
                    item { Action("Clear local copy", false, { if (store.clear()) clearReview = false }) }
                } else {
                    if (d.demo) item { Copy("Practice · sample data", Sand) }
                    when (d.phase) {
                        Phase.READY -> {
                            item { Heading(d.plan.title) }
                            item { Copy("${d.exercises.size} movements · ${totalSets(d)} sets", Muted) }
                            item { Action("Start workout", true, { act { start(it, System.currentTimeMillis()) } }) }
                            item { Copy("Record each set yourself. You can enable heart rate after starting.", Muted) }
                            item { Action("Clear workout", false, { clearReview = true }) }
                        }
                        Phase.ACTIVE, Phase.PAUSED -> Unit
                        Phase.REVIEW -> {
                            item { Heading("Your workout") }
                            item { Copy("${completedSets(d)} of ${totalSets(d)} sets completed") }
                            item { Copy("${clock(d.activeMs)} active time", Sand) }
                            item { Copy("Only confirmed sets become actual records. Unfinished sets remain incomplete.", Muted) }
                            item { Action("Save workout", true, { if (store.edit(::save)) onRetry() }) }
                            item { Action("Back to workout", false, { act { backToWorkout(it, System.currentTimeMillis()) } }) }
                        }
                        Phase.SAVED -> {
                            item { Heading("Saved on watch") }
                            item { Copy("${completedSets(d)} completed sets · ${clock(d.activeMs)}") }
                            item { Copy(if (d.demo) "Practice stays here. It will not enter your Forme history." else "Waiting for Forme cloud confirmation. Keep this copy until the phone finishes saving.", Muted) }
                            item { Action(if (d.demo) "Clear practice" else "Retry sync", true, { if (d.demo) clearReview = true else onRetry() }) }
                        }
                        Phase.SYNCED -> {
                            item { Heading("Saved to Forme") }
                            item { Copy("Your phone confirmed this workout was saved.") }
                            item { Action("Done", true, { store.clear() }) }
                        }
                        Phase.REVOKED -> {
                            item { Heading("Account disconnected") }
                            item { Copy("This local workout will not sync. Reconnect from your phone after clearing this copy.", Muted) }
                            item { Action("Clear local copy", true, { clearReview = true }) }
                        }
                    }
                }
            }
        }
    }
}
@Composable internal fun Heading(text: String) { Text(text, fontSize = 23.sp, fontFamily = FontFamily.Serif, textAlign = TextAlign.Center, color = Cream) }
@Composable internal fun Copy(text: String, color: Color = Cream) { Text(text, fontSize = 14.sp, color = color, textAlign = TextAlign.Center) }
@Composable internal fun Action(label: String, primary: Boolean, onClick: () -> Unit, enabled: Boolean = true) {
    Chip(onClick = onClick, enabled = enabled, label = { Text(label, maxLines = 4) },
        colors = if (primary) ChipDefaults.primaryChipColors() else ChipDefaults.secondaryChipColors(), modifier = Modifier.fillMaxWidth())
}
@Composable internal fun Adjuster(label: String, less: () -> Unit, more: () -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Copy(label, Muted)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
            Button(onClick = less, colors = ButtonDefaults.secondaryButtonColors(), modifier = Modifier.size(48.dp).semantics { contentDescription = "Decrease $label" }) { Text("−", fontSize = 24.sp) }
            Button(onClick = more, colors = ButtonDefaults.secondaryButtonColors(), modifier = Modifier.size(48.dp).semantics { contentDescription = "Increase $label" }) { Text("+", fontSize = 24.sp) }
        }
    }
}
internal fun clock(milliseconds: Long): String = "%02d:%02d".format(Locale.US, milliseconds / 60000, milliseconds / 1000 % 60)
internal fun loadText(set: WatchSet): String {
    val weight = set.weightKg ?: return "Load not set"
    val basis = runCatching { set.load?.jsonObject?.get("basis")?.jsonPrimitive?.content }.getOrNull()
    val meaning = when { weight == 0.0 -> "no external load"; basis == "per_dumbbell" -> "per dumbbell"; basis == "total_external" -> "total external"; basis == "machine_stack" -> "machine display"; else -> "basis not recorded" }
    return "${String.format(Locale.US, "%.1f", weight)} kg · $meaning"
}
