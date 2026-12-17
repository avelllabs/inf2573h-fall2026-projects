package com.eddie.forme.watch

import android.os.SystemClock
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.material.Button
import androidx.wear.compose.material.ButtonDefaults
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Scaffold
import androidx.wear.compose.material.Text
import androidx.wear.compose.material.TimeText

private enum class TrainingPage { SESSION, CONTROLS, EDIT, MOVEMENTS, ZONES, AUTO }
private val ZoneColors = listOf(Color(0xFF91AFC0), Color(0xFF8ECAA8), Color(0xFFE7CF78), Color(0xFFEDAA70), Color(0xFFED9188))

@Composable internal fun TrainingScreen(
    draft: Draft, heartRate: HeartRateState, motion: MotionRepTracker, error: String?, onChange: ((Draft) -> Draft) -> Unit,
    onHeartRate: () -> Unit, onStopHeartRate: () -> Unit,
) {
    var page by remember(draft.plan.sessionId) { mutableStateOf(TrainingPage.SESSION) }
    val auto by motion.state.collectAsState()
    var maximumInput by remember(draft.plan.sessionId) { mutableStateOf(draft.zoneMaximumBpm?.toString().orEmpty()) }
    val list = rememberScalingLazyListState(initialCenterItemIndex = 0)
    val exercise = draft.exercises[draft.selected]
    val set = currentSet(draft)
    val smallScreen = LocalConfiguration.current.screenWidthDp < 205
    val inset = (LocalConfiguration.current.screenWidthDp * 0.10f).coerceAtLeast(18f).dp
    val reading = if (draft.heartRateEnabled && draft.phase == Phase.ACTIVE) heartRate.freshReading(SystemClock.elapsedRealtime()) else null
    fun change(action: (Draft, Long) -> Draft) = onChange { action(it, System.currentTimeMillis()) }
    BackHandler(page != TrainingPage.SESSION) { motion.stop("Auto count stopped. Calibrate again when ready."); page = TrainingPage.SESSION }
    LaunchedEffect(page, draft.selected, set?.id, draft.restMs > 0, draft.phase) { list.scrollToItem(0) }
    Scaffold(timeText = { TimeText() }, positionIndicator = { PositionIndicator(scalingLazyListState = list) }) {
        ScalingLazyColumn(
            modifier = Modifier.fillMaxSize().background(Navy), state = list, autoCentering = null,
            contentPadding = PaddingValues(horizontal = inset, vertical = if (smallScreen) 24.dp else 28.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp), horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            when (page) {
                TrainingPage.SESSION -> {
                    item {
                        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(if (smallScreen) 1.dp else 2.dp)) {
                            Text(exercise.name, fontFamily = FontFamily.Serif, fontSize = if (smallScreen) 16.sp else 18.sp, lineHeight = if (smallScreen) 18.sp else 20.sp,
                                maxLines = 2, overflow = TextOverflow.Ellipsis, color = Cream, textAlign = TextAlign.Center,
                                modifier = Modifier.fillMaxWidth().semantics { contentDescription = exercise.name })
                            val position = set?.let { exercise.sets.indexOf(it) + 1 }
                            Text(if (draft.phase == Phase.PAUSED) "Paused · ${clock(draft.activeMs)}" else if (draft.restMs > 0) "Rest · ${completedSets(draft)} sets done" else if (position != null) "Set $position / ${exercise.sets.size}${if (set.kind == "warmup") " · warm-up" else ""}" else "Movement complete",
                                fontSize = 12.sp, lineHeight = 14.sp, color = Muted, textAlign = TextAlign.Center)
                            if (draft.phase == Phase.PAUSED || draft.restMs > 0) {
                                Text(if (draft.phase == Phase.PAUSED) "Paused" else clock(draft.restMs + 999), fontSize = 32.sp, lineHeight = 38.sp, color = Cream)
                            } else if (set?.reps != null) {
                                val count = repetitionCount(draft, exercise, set)
                                val target = requireNotNull(repetitionTarget(draft, exercise, set))
                                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                    CountButton("−", "Remove one counted repetition", count > 0, false) { change { d, now -> countRepetition(d, exercise.id, set.id, -1, now) } }
                                    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                                        Text("$count", fontSize = if (count >= 100) 24.sp else 30.sp, lineHeight = 32.sp, maxLines = 1, color = Cream)
                                        Text(if (auto.phase == AutoRepPhase.COUNTING) "est." else "done", fontSize = 12.sp, lineHeight = 14.sp, color = Muted)
                                    }
                                    CountButton("+", "Count one repetition", count < 100, true) { change { d, now -> countRepetition(d, exercise.id, set.id, 1, now) } }
                                }
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                    Text("${(target - count).coerceAtLeast(0)} left", fontSize = 16.sp, lineHeight = 18.sp, fontWeight = FontWeight.SemiBold, color = Sand)
                                    Text("/ target $target", fontSize = 12.sp, lineHeight = 14.sp, color = Muted)
                                }
                            } else if (set != null) {
                                Text("${set.durationSeconds} sec", fontSize = 30.sp, lineHeight = 36.sp, color = Cream)
                                Text("Duration target", fontSize = 12.sp, color = Muted)
                            }
                            HeartRatePanel(reading, draft.zoneMaximumBpm, smallScreen)
                        }
                    }
                    if (draft.phase == Phase.PAUSED) item { Action("Resume", true, { change(::resume) }, draft.activeMs < MAX_ACTIVE_MS) }
                    else if (draft.restMs > 0) {
                        item { Action("Skip rest", true, { change { d, now -> changeRest(d, -600_000, now) } }) }
                        item { Action("Add 15 seconds", false, { change { d, now -> changeRest(d, 15_000, now) } }) }
                    } else if (set != null) item {
                        Action("Complete set", true, { change { d, now ->
                            require(d.exercises[d.selected].id == exercise.id) { "The movement changed. Review this set." }
                            completeSet(d, set.id, now)
                        } }, set.reps == null || repetitionCount(draft, exercise, set) > 0)
                    } else item { Action("Next movement", true, { page = TrainingPage.MOVEMENTS }) }
                    if (draft.phase == Phase.ACTIVE && draft.restMs == 0L && set?.reps != null) item {
                        Action(if (auto.phase == AutoRepPhase.COUNTING) "Stop auto count" else "Auto count", false, {
                            if (auto.phase == AutoRepPhase.COUNTING) motion.stop("Auto estimates stopped. Check the count before completing.") else page = TrainingPage.AUTO
                        })
                    }
                    item { Action("Controls", false, { page = TrainingPage.CONTROLS }) }
                    if (set?.reps != null) item { Copy(if (auto.phase == AutoRepPhase.COUNTING) auto.message else "Check the count · confirm each set", Muted) }
                    if (auto.phase == AutoRepPhase.ERROR || auto.phase == AutoRepPhase.OFF && auto.message != "Experimental · foreground only") item { Copy(auto.message, Sand) }
                    if (draft.demo) item { Copy("Practice · never syncs", Sand) }
                }
                TrainingPage.CONTROLS -> {
                    item { Heading("Workout controls") }
                    item { Action("Back to set", true, { page = TrainingPage.SESSION }) }
                    item { Copy(exercise.name) }
                    item { Copy("${clock(draft.activeMs)} · ${completedSets(draft)}/${totalSets(draft)} sets", Muted) }
                    if (draft.phase == Phase.ACTIVE) item { Action("Pause", false, { change(::pause); page = TrainingPage.SESSION }) }
                    if (set != null) item { Action("Edit target & load", false, { page = TrainingPage.EDIT }) }
                    item { Action("Choose movement", false, { page = TrainingPage.MOVEMENTS }) }
                    if (draft.lastCompletedSet != null) item { Action("Undo last set", false, { change(::undoSet); page = TrainingPage.SESSION }) }
                    item { Action("Finish workout", false, { change(::review) }, completedSets(draft) > 0) }
                    item { Copy(heartRate.message, Muted) }
                    item { Action(if (draft.heartRateEnabled) "Stop heart rate" else "Enable heart rate", false, {
                        if (draft.heartRateEnabled) onChange { it.copy(heartRateEnabled = false) } else onHeartRate()
                    }, !heartRate.stopPending) }
                    item { Action(if (draft.zoneMaximumBpm == null) "Set heart-rate zones" else "Heart-rate zones", false, {
                        maximumInput = draft.zoneMaximumBpm?.toString().orEmpty(); page = TrainingPage.ZONES
                    }) }
                }
                TrainingPage.EDIT -> {
                    item { Heading("Set target") }
                    if (set != null) {
                        item { Copy(if (set.reps != null) "${set.reps} repetitions" else "${set.durationSeconds} seconds") }
                        item { Adjuster(if (set.reps != null) "Target repetitions" else "Seconds", {
                            change { d, now -> changeSet(d, if (set.reps != null) set.copy(reps = (set.reps - 1).coerceAtLeast(1)) else set.copy(durationSeconds = ((set.durationSeconds ?: 1) - 5).coerceAtLeast(1)), now) }
                        }, {
                            change { d, now -> changeSet(d, if (set.reps != null) set.copy(reps = (set.reps + 1).coerceAtMost(100)) else set.copy(durationSeconds = ((set.durationSeconds ?: 1) + 5).coerceAtMost(14400)), now) }
                        }) }
                        if (set.reps != null) {
                            item { Copy(loadText(set), Muted) }
                            item { Adjuster("Kilograms", { change { d, now -> changeSet(d, set.copy(weightKg = ((set.weightKg ?: 0.0) - 0.5).coerceAtLeast(0.0)), now) } },
                                { change { d, now -> changeSet(d, set.copy(weightKg = ((set.weightKg ?: 0.0) + 0.5).coerceAtMost(500.0)), now) } }) }
                            item { Action("Leave load unset", false, { change { d, now -> changeSet(d, set.copy(weightKg = null), now) } }) }
                        }
                    }
                    item { Action("Done editing", true, { page = TrainingPage.SESSION }) }
                }
                TrainingPage.MOVEMENTS -> {
                    item { Heading("Movements") }
                    draft.exercises.forEachIndexed { index, movement -> item {
                        Action("${movement.name}\n${movement.sets.count { it.completed }}/${movement.sets.size} sets", index == draft.selected, {
                            change { d, now -> selectMovement(d, index, now) }; page = TrainingPage.SESSION
                        })
                    } }
                    item { Action("Back to set", false, { page = TrainingPage.SESSION }) }
                }
                TrainingPage.ZONES -> {
                    item { Heading("Heart-rate zones") }
                    item { Copy("Enter your maximum heart rate for this workout. Forme does not estimate it.", Muted) }
                    item { Copy("Maximum bpm") }
                    item {
                        BasicTextField(value = maximumInput, onValueChange = { if (it.length <= 3 && it.all(Char::isDigit)) maximumInput = it },
                            singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
                            textStyle = TextStyle(color = Cream, fontSize = 24.sp, textAlign = TextAlign.Center),
                            modifier = Modifier.fillMaxWidth().background(Surface, RoundedCornerShape(12.dp)).padding(12.dp).semantics { contentDescription = "Maximum heart rate in beats per minute" })
                    }
                    item { Copy("40–240 bpm · watch only", Muted) }
                    item { Action("Use for this workout", true, { onChange { configureHeartRateZones(it, maximumInput.toIntOrNull()) }; page = TrainingPage.SESSION }, maximumInput.toIntOrNull() in 40..240) }
                    if (draft.zoneMaximumBpm != null) item { Action("Turn zones off", false, { onChange { configureHeartRateZones(it, null) }; page = TrainingPage.SESSION }) }
                    item { Copy("Zones 1–5 use 50–60–70–80–90–100% of your maximum. Display only, not a training recommendation.", Muted) }
                    item { Action("Cancel", false, { page = TrainingPage.CONTROLS }) }
                }
                TrainingPage.AUTO -> {
                    item { Heading("Auto count") }
                    item { Copy("Experimental · estimates", Sand) }
                    when (auto.phase) {
                        AutoRepPhase.OFF, AutoRepPhase.ERROR -> {
                            item { Copy("Calibrate one full repetition for this set. Keep Forme active; counting stops when you leave.", Muted) }
                            if (auto.phase == AutoRepPhase.ERROR) item { Copy(auto.message, Sand) }
                            item { Copy("Wrist motion can miss or miscount reps. Correct the total before completing.", Muted) }
                            item { Action("Start calibration", true, motion::startCalibration, draft.phase == Phase.ACTIVE && draft.restMs == 0L && set?.reps != null) }
                        }
                        AutoRepPhase.SETTLING -> {
                            item { Text("${auto.seconds}", fontSize = 32.sp, color = Cream) }
                            item { Copy(auto.message) }
                        }
                        AutoRepPhase.RECORDING -> {
                            item { Copy(auto.message) }
                            item { Action("Finish calibration", true, motion::finishCalibration) }
                        }
                        AutoRepPhase.READY -> {
                            item { Copy(auto.message) }
                            item { Copy("Use only if you performed one full repetition and returned to the starting pose.", Muted) }
                            item { Action("Use rep · add 1", true, { motion.useCalibration(); if (motion.state.value.phase == AutoRepPhase.COUNTING) page = TrainingPage.SESSION }) }
                            item { Action("Try calibration again", false, motion::startCalibration) }
                        }
                        AutoRepPhase.COUNTING -> {
                            item { Copy(auto.message) }
                            item { Action("Back to set", true, { page = TrainingPage.SESSION }) }
                        }
                    }
                    item { Action("Cancel auto count", false, { motion.stop(); page = TrainingPage.SESSION }) }
                }
            }
            if (error != null) item { Copy(error, Color(0xFFF0ADA6)) }
            if (heartRate.stopPending) {
                item { Copy(heartRate.message, Sand) }
                item { Action("Retry heart-rate stop", true, onStopHeartRate) }
            }
        }
    }
}

@Composable private fun CountButton(label: String, description: String, enabled: Boolean, primary: Boolean, click: () -> Unit) {
    Button(onClick = click, enabled = enabled, colors = if (primary) ButtonDefaults.primaryButtonColors() else ButtonDefaults.secondaryButtonColors(),
        modifier = Modifier.size(48.dp).semantics { contentDescription = description }) { Text(label, fontSize = 24.sp) }
}

@Composable private fun HeartRatePanel(reading: Double?, maximum: Int?, compact: Boolean) {
    val zone = heartRateZone(reading, maximum)
    val position = heartRateZonePosition(reading, maximum)
    val zoneColor = zone?.let { ZoneColors[(it.number - 1).coerceIn(0, 4)] } ?: Muted
    Text(if (reading == null) "— bpm" else "${kotlin.math.round(reading).toInt()} bpm · live", fontSize = 18.sp, lineHeight = if (compact) 20.sp else 22.sp, color = Cream,
        modifier = Modifier.semantics { if (reading == null) contentDescription = "Heart rate unavailable" })
    Canvas(Modifier.size(width = 108.dp, height = 12.dp).semantics {
        contentDescription = zone?.let { "Heart-rate scale, ${it.label}, ${it.range}" } ?: "Heart-rate scale unavailable"
    }) {
        val gap = 2.dp.toPx()
        val segment = (size.width - 4 * gap) / 5
        ZoneColors.forEachIndexed { index, color ->
            drawRoundRect(color = if (zone == null) Muted.copy(alpha = 0.25f) else color.copy(alpha = if (zone.number == index + 1) 1f else 0.5f),
                topLeft = Offset(index * (segment + gap), 7.dp.toPx()), size = Size(segment, 3.dp.toPx()), cornerRadius = CornerRadius(1.5.dp.toPx()))
        }
        if (position != null && zone != null) {
            // Position within the classified segment, skipping the visual gaps at exact band edges.
            val index = (zone.number - 1).coerceIn(0, 4)
            val fraction = (position * 5 - index).coerceIn(0.0, 1.0).toFloat()
            val radius = 2.dp.toPx()
            val x = (index * (segment + gap) + fraction * segment).coerceIn(radius, size.width - radius)
            drawCircle(Cream, radius, Offset(x, 3.dp.toPx()))
        }
    }
    Text(zone?.let { "${it.label} · ${it.range}" } ?: if (maximum == null) "Zone not set" else "Zone unavailable",
        fontSize = 12.sp, lineHeight = 14.sp, color = zoneColor, textAlign = TextAlign.Center,
        modifier = Modifier.widthIn(max = if (compact) 108.dp else 164.dp))
}
