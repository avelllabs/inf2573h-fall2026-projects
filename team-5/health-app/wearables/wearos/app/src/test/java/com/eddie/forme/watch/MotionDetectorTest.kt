package com.eddie.forme.watch

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import org.junit.Assert.*
import org.junit.Test

class MotionDetectorTest {
    private fun wave(phase: Double): DoubleArray = doubleArrayOf(
        0.6 * sin(2 * PI * phase), 0.35 * sin(4 * PI * phase), 0.2 * (1 - cos(2 * PI * phase)),
        0.7 * sin(2 * PI * phase), 0.4 * sin(4 * PI * phase), 0.3 * sin(6 * PI * phase),
    )
    private fun frames(period: Double = 2.0, cycles: Int = 1): List<MotionFrame> =
        (0..((2 + period * cycles) * 25).toInt()).map { n ->
            val time = n / 25.0
            MotionFrame(time, if (time >= 1 && time < 1 + cycles * period) wave(((time - 1) / period) % 1.0) else DoubleArray(6))
        }
    private fun template() = MotionCalibration.build(frames())
    @Test fun threeWholeDoublePeakCyclesCountOnceEachAtNearbyTempos() {
        for (tempo in listOf(0.8, 1.0, 1.25)) {
            for (amplitude in listOf(0.6, 1.0, 1.6)) {
                val detector = MotionRepDetector(template())
                assertEquals("tempo $tempo, amplitude $amplitude", 3, frames(2.0 * tempo, 3).map { it.copy(axes = it.axes.map { value -> value * amplitude }.toDoubleArray()) }.count { detector.add(it) })
            }
        }
    }
    @Test fun quietLowNoisePartialAndUnrelatedSignalsDoNotCount() {
        val template = template()
        val quiet = frames(cycles = 3).map { it.copy(axes = DoubleArray(6) { axis -> 0.002 * sin(it.seconds * (axis + 3)) }) }
        val quietDetector = MotionRepDetector(template)
        assertEquals(0, quiet.count { quietDetector.add(it) })
        val partial = (0..250).map { n -> val t = n / 25.0; val phase = ((t - 1).coerceAtLeast(0.0) % 3) / 2
            MotionFrame(t, if (t >= 1 && phase < 0.5) wave(phase) else DoubleArray(6)) }
        val partialDetector = MotionRepDetector(template)
        assertEquals(0, partial.count { partialDetector.add(it) })
        val unrelatedDetector = MotionRepDetector(template)
        assertEquals(0, frames(cycles = 3).map { it.copy(axes = doubleArrayOf(it.axes[2], 0.0, it.axes[0], -it.axes[4], it.axes[5], 0.0)) }.count { unrelatedDetector.add(it) })
        val singlePeakDetector = MotionRepDetector(template)
        val singlePeak = frames(cycles = 3).map { val distance = it.seconds - 2.0; val pulse = kotlin.math.exp(-distance * distance / 0.12)
            it.copy(axes = doubleArrayOf(pulse, 0.0, 0.0, pulse, 0.0, 0.0)) }
        assertEquals(0, singlePeak.count { singlePeakDetector.add(it) })
    }
    @Test fun calibrationRejectsQuietPartialMissingHoldAndMalformedFrames() {
        assertThrows(IllegalArgumentException::class.java) { MotionCalibration.build(frames().map { it.copy(axes = DoubleArray(6)) }) }
        val partial = frames().map { if (it.seconds in 2.0..3.0) it.copy(axes = DoubleArray(6)) else it }
        assertThrows(IllegalArgumentException::class.java) { MotionCalibration.build(partial) }
        assertThrows(IllegalArgumentException::class.java) { MotionCalibration.build(frames().filter { it.seconds >= 1.1 }) }
        assertThrows(IllegalArgumentException::class.java) { MotionCalibration.build(frames().toMutableList().apply { this[30] = this[30].copy(seconds = this[29].seconds) }) }
        assertThrows(IllegalArgumentException::class.java) { MotionCalibration.build(frames().toMutableList().apply { this[30] = this[30].copy(axes = doubleArrayOf(Double.NaN, 0.0, 0.0, 0.0, 0.0, 0.0)) }) }
    }
    @Test fun interruptedSamplesFailClosedAndResetCannotCarryACandidate() {
        val detector = MotionRepDetector(template())
        assertFalse(detector.add(MotionFrame(0.0, DoubleArray(6))))
        assertThrows(IllegalArgumentException::class.java) { detector.add(MotionFrame(0.3, DoubleArray(6))) }
        assertThrows(IllegalStateException::class.java) { detector.add(MotionFrame(0.34, DoubleArray(6))) }
        detector.reset()
        assertEquals(3, frames(cycles = 3).count { detector.add(it) })
        detector.reset()
        frames().filter { it.seconds < 2.8 }.forEach { detector.add(it) }
        detector.reset()
        assertEquals(0, (0..100).map { MotionFrame(it / 25.0, DoubleArray(6)) }.count { detector.add(it) })
        detector.reset()
        assertFalse(detector.add(MotionFrame(10.0, DoubleArray(6))))
        assertThrows(IllegalArgumentException::class.java) { detector.add(MotionFrame(9.9, DoubleArray(6))) }
    }
    @Test fun endTouchIsTrimmedAndLongQuietTailDoesNotRepeatACount() {
        val captured = frames().map { if (it.seconds > 3.8) it.copy(axes = DoubleArray(6) { 2.0 }) else it }
        val detector = MotionRepDetector(MotionCalibration.build(captured))
        val test = frames() + (101..250).map { MotionFrame(it / 25.0, DoubleArray(6)) }
        assertEquals(1, test.count { detector.add(it) })
    }
    @Test fun captureIdentityIsolatedAcrossWorkoutMovementSetAndRest() {
        val start = start(Draft(demoPlan()), 1_800_000_000_000L)
        val identity = repCaptureIdentity(start)!!
        assertNotEquals(identity, repCaptureIdentity(start.copy(plan = demoPlan())))
        val duplicate = start.exercises[0].copy(id = "second")
        assertNotEquals(identity, repCaptureIdentity(start.copy(exercises = start.exercises + duplicate, selected = 2)))
        assertNull(repCaptureIdentity(start.copy(phase = Phase.PAUSED)))
        assertNull(repCaptureIdentity(start.copy(restMs = 1000)))
        assertNull(repCaptureIdentity(start.copy(phase = Phase.REVOKED)))
        assertNull(repCaptureIdentity(start.copy(selected = 1)))
        val next = start.copy(exercises = start.exercises.mapIndexed { i, e -> if (i != 0) e else e.copy(sets = e.sets.mapIndexed { j, s -> if (j != 0) s else s.copy(completed = true) }) })
        assertNotEquals(identity, repCaptureIdentity(next))
    }
}
