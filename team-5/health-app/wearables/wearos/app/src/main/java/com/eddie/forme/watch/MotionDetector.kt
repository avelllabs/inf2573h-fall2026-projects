package com.eddie.forme.watch

import kotlin.math.abs
import kotlin.math.sqrt

/** Monotonic seconds, gravity-free acceleration in g, then angular velocity in rad/s. Never serialized. */
data class MotionFrame(val seconds: Double, val axes: DoubleArray) {
    fun valid() = seconds.isFinite() && seconds >= 0 && axes.size == 6 && axes.withIndex().all { (i, v) -> v.isFinite() && abs(v) <= if (i < 3) 8.0 else 30.0 }
}
data class RepTemplate(val duration: Double, val vector: DoubleArray, val norm: Double)

object MotionCalibration {
    const val MAX_SAMPLES = 300
    fun build(captured: List<MotionFrame>): RepTemplate {
        require(captured.size in 30..MAX_SAMPLES) { "Capture one complete repetition, then hold still." }
        validateSequence(captured)
        require(captured.last().seconds - captured.first().seconds <= 12.0) { "Calibration took too long. Capture just one full rep." }
        // The touch that ends recording is not part of the learned motion.
        val frames = captured.filter { it.seconds <= captured.last().seconds - 0.20 }
        val active = frames.indices.filter { energy(frames[it]) >= 0.12 }
        require(active.isNotEmpty()) { "Too little wrist movement. Use manual counting." }
        val first = active.first(); val last = active.last()
        require(frames[first].seconds - frames.first().seconds >= 0.16 && frames.last().seconds - frames[last].seconds >= 0.24) {
            "Hold the starting pose before and after the full repetition, then try again."
        }
        val start = frames[(first - 1).coerceAtLeast(0)].seconds
        val end = frames[(last + 1).coerceAtMost(frames.lastIndex)].seconds
        require(end - start in 1.0..8.0) { "Use one full repetition lasting 1–8 seconds." }
        val window = frames.filter { it.seconds in start..end }
        // A one-way wrist rotation is not a complete out-and-back calibration.
        var signed = 0.0; var travel = 0.0
        for (axis in 3..5) {
            var net = 0.0; var distance = 0.0
            for (i in 1 until window.size) {
                val dt = window[i].seconds - window[i - 1].seconds
                val rate = (window[i].axes[axis] + window[i - 1].axes[axis]) / 2
                net += rate * dt; distance += abs(rate) * dt
            }
            signed += abs(net); travel += distance
        }
        require(travel < 0.15 || signed / travel < 0.45) { "Return to the starting pose after one full repetition." }
        val vector = centeredVector(frames, start, end)
        val norm = norm(vector)
        require(norm / sqrt(vector.size.toDouble()) >= 0.06) { "Too little wrist movement. Use manual counting." }
        return RepTemplate(end - start, vector, norm)
    }
}

private fun energy(frame: MotionFrame) = sqrt(frame.axes.withIndex().sumOf { (i, x) -> val v = if (i < 3) x else x * 0.25; v * v })
private fun norm(values: DoubleArray) = sqrt(values.sumOf { it * it })
private fun validateSequence(frames: List<MotionFrame>) {
    require(frames.all { it.valid() }) { "Motion data is invalid. Calibrate again." }
    require(frames.zipWithNext().all { (a, b) -> b.seconds > a.seconds && b.seconds - a.seconds <= 0.25 }) { "Motion samples were interrupted. Calibrate again." }
}
private fun centeredVector(frames: List<MotionFrame>, start: Double, end: Double): DoubleArray {
    require(frames.first().seconds <= start + 1e-8 && frames.last().seconds >= end - 1e-8)
    val vector = DoubleArray(32 * 6)
    var left = 0
    for (point in 0 until 32) {
        val t = start + (end - start) * point / 31
        while (left + 1 < frames.lastIndex && frames[left + 1].seconds < t) left++
        val a = frames[left]; val b = frames[(left + 1).coerceAtMost(frames.lastIndex)]
        val fraction = if (b.seconds == a.seconds) 0.0 else ((t - a.seconds) / (b.seconds - a.seconds)).coerceIn(0.0, 1.0)
        for (axis in 0..5) vector[point * 6 + axis] = (a.axes[axis] + (b.axes[axis] - a.axes[axis]) * fraction) * if (axis < 3) 1.0 else 0.25
    }
    for (axis in 0..5) {
        val mean = (0 until 32).sumOf { vector[it * 6 + axis] } / 32
        for (point in 0 until 32) vector[point * 6 + axis] -= mean
    }
    return vector
}

/** Bounded full-window matching, positive cosine only; a waveform cannot be consumed twice. */
class MotionRepDetector(private val template: RepTemplate) {
    private data class Candidate(val end: Double, val score: Double)
    private val frames = ArrayDeque<MotionFrame>()
    private var consumed = Double.NEGATIVE_INFINITY
    private var candidate: Candidate? = null
    private var failed = false
    private var previousSeconds: Double? = null
    fun reset() { frames.clear(); candidate = null; consumed = Double.NEGATIVE_INFINITY; previousSeconds = null; failed = false }
    fun add(frame: MotionFrame): Boolean {
        check(!failed) { "Motion capture stopped. Calibrate again." }
        val previous = previousSeconds
        if (!frame.valid() || previous != null && (frame.seconds <= previous || frame.seconds - previous > 0.25)) {
            failed = true; frames.clear(); candidate = null
            throw IllegalArgumentException("Motion samples were interrupted. Calibrate again.")
        }
        previousSeconds = frame.seconds
        frames.addLast(frame)
        while (frames.size > 320 || frames.size > 2 && frames.elementAt(1).seconds < frame.seconds - template.duration * 1.5 - 0.1) frames.removeFirst()
        val list = frames.toList()
        var best = -1.0
        for (scale in doubleArrayOf(0.7, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5)) {
            val start = frame.seconds - template.duration * scale
            if (start < consumed - 1e-8 || start < list.first().seconds) continue
            val vector = centeredVector(list, start, frame.seconds)
            val magnitude = norm(vector)
            val amplitude = magnitude / template.norm
            if (magnitude / sqrt(vector.size.toDouble()) < 0.06 || amplitude !in 0.45..2.2) continue
            val score = vector.indices.sumOf { vector[it] * template.vector[it] } / (magnitude * template.norm)
            if (score > best) best = score
        }
        if (best >= 0.92 && (candidate == null || best > candidate!!.score)) candidate = Candidate(frame.seconds, best)
        val pending = candidate ?: return false
        if (frame.seconds - pending.end >= 0.16 || best < pending.score - 0.02) {
            consumed = pending.end; candidate = null
            while (frames.size > 1 && frames.first().seconds < consumed - 1e-8) frames.removeFirst()
            return true
        }
        return false
    }
}
