package expo.modules.formewatch

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.CopyOnWriteArraySet

/** Private credential-encrypted, no-backup storage; writes finish before JS sees a result. */
internal object WatchInbox {
  const val MAX_BYTES = 90000
  private val lock = Any()
  val listeners = CopyOnWriteArraySet<(String) -> Unit>()
  private val uuid = Regex("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

  fun envelope(raw: String, kind: String): JSONObject {
    require(raw.toByteArray(Charsets.UTF_8).size <= MAX_BYTES) { "Watch message is too large." }
    val value = try { JSONObject(raw) } catch (_: Exception) { throw IllegalArgumentException("Invalid watch message.") }
    require(value.optInt("schemaVersion") == 1 && value.optString("kind") == kind) { "Unsupported watch message." }
    for (key in listOf("ownerId", "pairingId") + if (kind == "revoke") emptyList() else listOf("sessionId")) {
      require(uuid.matches(value.optString(key))) { "Invalid watch identity." }
    }
    return value
  }

  private fun file(context: Context) = AtomicFile(File(context.noBackupFilesDir, "forme-watch-inbox-v1.json"))
  private fun read(context: Context): JSONObject {
    val file = file(context)
    val backup = File(file.baseFile.path + ".bak")
    if (!file.baseFile.exists() && !backup.exists()) return JSONObject().put("results", JSONArray())
    require(maxOf(file.baseFile.length(), backup.length()) <= 800000) { "Watch inbox needs recovery." }
    return try { JSONObject(file.openRead().bufferedReader().use { it.readText() }) } catch (_: Exception) { throw IllegalStateException("The watch inbox needs recovery. Saved data was retained.") }
  }
  private fun write(context: Context, value: JSONObject) {
    val file = file(context)
    val stream = file.startWrite()
    try {
      stream.write(value.toString().toByteArray(Charsets.UTF_8))
      file.finishWrite(stream)
    } catch (error: Exception) {
      file.failWrite(stream)
      throw error
    }
  }
  private fun matches(a: JSONObject, b: JSONObject, session: Boolean = true) =
    a.optString("ownerId") == b.optString("ownerId") && a.optString("pairingId") == b.optString("pairingId") &&
      (!session || a.optString("sessionId") == b.optString("sessionId"))
  private fun enqueueRevoke(state: JSONObject, raw: String) {
    val value = envelope(raw, "revoke")
    val revokes = state.optJSONArray("revokes") ?: JSONArray()
    for (i in 0 until revokes.length()) if (matches(JSONObject(revokes.getString(i)), value, false)) return
    require(revokes.length() < 8) { "Reconnect the watch to finish disconnecting previous accounts." }
    revokes.put(raw)
    state.put("revokes", revokes)
  }

  fun bind(context: Context, plan: JSONObject) = synchronized(lock) {
    val state = read(context)
    require(state.optString("activeOwner") == plan.getString("ownerId")) { "Open the watch screen in the signed-in account first." }
    state.optJSONObject("binding")?.let {
      require(matches(it, plan, false)) { "Disconnect the previous watch pairing first." }
    }
    state.put("binding", JSONObject().put("ownerId", plan.getString("ownerId")).put("pairingId", plan.getString("pairingId")).put("sessionId", plan.getString("sessionId")))
    write(context, state)
  }
  fun requireBinding(context: Context, value: JSONObject) = synchronized(lock) {
    val state = read(context)
    require(state.optString("activeOwner") == value.optString("ownerId") && state.optJSONObject("binding")?.let { matches(it, value) } == true) { "Watch pairing changed." }
  }
  fun pairing(context: Context): String? = synchronized(lock) {
    val state = read(context)
    state.optJSONObject("binding")?.takeIf { it.optString("ownerId") == state.optString("activeOwner") }?.getString("pairingId")
  }
  fun setOwner(context: Context, owner: String?) = synchronized(lock) {
    require(owner == null || uuid.matches(owner)) { "Invalid account identity." }
    val state = read(context)
    val binding = state.optJSONObject("binding")
    if (binding != null && binding.getString("ownerId") != owner) {
      enqueueRevoke(state, JSONObject().put("schemaVersion", 1).put("kind", "revoke").put("pairingId", binding.getString("pairingId")).put("ownerId", binding.getString("ownerId")).toString())
      state.remove("binding")
      state.put("results", JSONArray())
    }
    state.put("activeOwner", owner ?: JSONObject.NULL)
    write(context, state)
  }
  fun pendingRevokes(context: Context): List<String> = synchronized(lock) {
    val values = read(context).optJSONArray("revokes") ?: JSONArray()
    (0 until values.length()).map { values.getString(it) }
  }
  fun didQueueRevoke(context: Context, raw: String) = synchronized(lock) {
    val state = read(context)
    val values = state.optJSONArray("revokes") ?: JSONArray()
    val kept = JSONArray()
    for (i in 0 until values.length()) if (values.getString(i) != raw) kept.put(values.getString(i))
    state.put("revokes", kept)
    write(context, state)
  }
  fun revoke(context: Context, raw: String) = synchronized(lock) {
    val value = envelope(raw, "revoke")
    val state = read(context)
    // Store the retry and local retirement in one atomic write, before any network attempt.
    enqueueRevoke(state, raw)
    val binding = state.optJSONObject("binding")
    if (binding != null && matches(binding, value, false)) state.remove("binding")
    val kept = JSONArray()
    val results = state.getJSONArray("results")
    for (i in 0 until results.length()) {
      val raw = results.getString(i)
      if (!matches(JSONObject(raw), value, false)) kept.put(raw)
    }
    state.put("results", kept)
    write(context, state)
  }
  fun receive(context: Context, raw: String): Boolean {
    val accepted = synchronized(lock) {
      val value = envelope(raw, "result")
      val state = read(context)
      val binding = state.optJSONObject("binding") ?: return@synchronized false
      if (state.optString("activeOwner") != value.optString("ownerId")) return@synchronized false
      if (!matches(binding, value)) return@synchronized false
      if (state.optString("acknowledgedSessionId") == value.getString("sessionId")) return@synchronized false
      val results = state.getJSONArray("results")
      for (i in 0 until results.length()) {
        val existing = results.getString(i)
        if (JSONObject(existing).getString("sessionId") == value.getString("sessionId")) {
          require(existing == raw) { "Conflicting watch result; the saved copy was retained." }
          return@synchronized false
        }
      }
      require(results.length() < 8) { "Save existing watch results before receiving more." }
      results.put(raw)
      write(context, state)
      true
    }
    if (accepted) listeners.forEach { it(raw) }
    return accepted
  }
  fun pending(context: Context): List<String> = synchronized(lock) {
    val state = read(context)
    val results = state.getJSONArray("results")
    (0 until results.length()).map { results.getString(it) }.filter { JSONObject(it).optString("ownerId") == state.optString("activeOwner") }
  }
  fun clear(context: Context, sessionId: String) = synchronized(lock) {
    require(uuid.matches(sessionId)) { "Invalid watch identity." }
    val state = read(context)
    val kept = JSONArray()
    val results = state.getJSONArray("results")
    for (i in 0 until results.length()) {
      val raw = results.getString(i)
      if (JSONObject(raw).getString("sessionId") != sessionId) kept.put(raw)
    }
    state.put("results", kept)
    if (state.optJSONObject("binding")?.optString("sessionId") == sessionId) state.put("acknowledgedSessionId", sessionId)
    write(context, state)
  }
}
