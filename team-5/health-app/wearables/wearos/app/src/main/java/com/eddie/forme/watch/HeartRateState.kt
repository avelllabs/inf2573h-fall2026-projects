package com.eddie.forme.watch

/** Runtime only: sensor samples never enter workout JSON, disk, Data Layer or cloud. */
data class HeartRateState(
    val bpm: Double? = null, val sampledAtBootMs: Long? = null,
    val tracking: Boolean = false, val message: String = "Heart rate is off",
    val stopPending: Boolean = false,
) {
    fun freshReading(nowBootMs: Long): Double? {
        val value = bpm ?: return null
        val sampled = sampledAtBootMs ?: return null
        if (stopPending || !tracking || !value.isFinite() || value <= 0 || nowBootMs - sampled !in 0..15_000) return null
        return value
    }
    fun freshBpm(nowBootMs: Long): Int? = freshReading(nowBootMs)?.let { kotlin.math.round(it).toInt() }
}

data class HeartRateZone(val number: Int, val label: String, val range: String)
/** Classification uses the unrounded fresh reading; percentage ranges avoid false integer thresholds. */
fun heartRateZone(reading: Double?, maximum: Int?): HeartRateZone? {
    if (reading == null || !reading.isFinite() || reading <= 0 || maximum == null || maximum !in 40..240) return null
    if (reading < maximum * 0.5) return HeartRateZone(0, "Below Zone 1", "below 50%")
    if (reading > maximum) return HeartRateZone(6, "Above Zone 5", "above 100%")
    val number = (1..4).firstOrNull { reading < maximum * (it + 5) / 10.0 } ?: 5
    val low = (number + 4) * 10
    return HeartRateZone(number, "Zone $number", if (number == 5) "$low–100%" else "$low–<${low + 10}%")
}
/** Normalized 50–100% position; out-of-band labels remain separate from the clamped marker. */
fun heartRateZonePosition(reading: Double?, maximum: Int?): Double? {
    if (heartRateZone(reading, maximum) == null) return null
    return ((requireNotNull(reading) / requireNotNull(maximum) - 0.5) * 2).coerceIn(0.0, 1.0)
}

/** A persisted stop request or changed workout can never silently resume the old sensor session. */
fun mayResumeSensorSession(owner: String?, desired: String?, enabled: Boolean, stopRequested: Boolean): Boolean =
    owner != null && owner == desired && enabled && !stopRequested
