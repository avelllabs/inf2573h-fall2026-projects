package expo.modules.formewatch

import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.tasks.Tasks
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.Wearable
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.TimeUnit

class FormeWatchModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext) { "Forme is not ready." }.applicationContext
  private val onResult: (String) -> Unit = { raw -> sendEvent("onWatchMessage", mapOf("json" to raw)) }

  override fun definition() = ModuleDefinition {
    Name("FormeWatch")
    Events("onWatchMessage", "onWatchStatus")
    OnCreate { WatchInbox.listeners.add(onResult) }
    OnDestroy { WatchInbox.listeners.remove(onResult) }
    AsyncFunction("setActiveOwner") { ownerId: String? ->
      WatchInbox.setOwner(context, ownerId)
      // Retirement is durable even if the remote watch is unavailable.
      try { flushRevokes() } catch (_: Exception) { }
    }
    AsyncFunction("getState") {
      val pending = WatchInbox.pending(context)
      try {
        Tasks.await(GoogleApiAvailability.getInstance().checkApiAvailability(Wearable.getDataClient(context), Wearable.getNodeClient(context)), 10, TimeUnit.SECONDS)
        flushRevokes()
        // Reconcile a retained DataItem after a killed process or a previous failed inbox write.
        val items = Tasks.await(Wearable.getDataClient(context).dataItems, 10, TimeUnit.SECONDS)
        try {
          for (item in items) if (item.uri.path == "/forme/watch/result") {
            val raw = DataMapItem.fromDataItem(item).dataMap.getString("json")
            if (raw != null) WatchInbox.receive(context, raw)
          }
        } finally { items.release() }
        val nodes = Tasks.await(Wearable.getNodeClient(context).connectedNodes, 10, TimeUnit.SECONDS)
        // Android exposes connected nodes, not an authoritative installed-app pairing receipt.
        val state = mapOf("supported" to true, "activated" to true, "reachable" to nodes.isNotEmpty(), "paired" to nodes.isNotEmpty(), "bindingPairingId" to WatchInbox.pairing(context), "pendingResults" to WatchInbox.pending(context))
        sendEvent("onWatchStatus", state)
        state
      } catch (_: Exception) {
        mapOf("supported" to false, "activated" to false, "reachable" to false, "paired" to false, "bindingPairingId" to WatchInbox.pairing(context), "pendingResults" to pending, "error" to "Wear OS connection is unavailable. Check Google Play services and watch pairing.")
      }
    }
    AsyncFunction("sendPlan") { raw: String ->
      val value = WatchInbox.envelope(raw, "plan")
      flushRevokes()
      WatchInbox.bind(context, value)
      put("plan", raw)
    }
    AsyncFunction("sendAck") { raw: String ->
      val value = WatchInbox.envelope(raw, "ack")
      WatchInbox.requireBinding(context, value)
      put("ack", raw)
    }
    AsyncFunction("revoke") { raw: String ->
      // Fence reception and durably enqueue the revoke before attempting transmission.
      WatchInbox.revoke(context, raw)
      flushRevokes()
    }
    AsyncFunction("clearResult") { sessionId: String -> WatchInbox.clear(context, sessionId) }
  }

  private fun put(kind: String, raw: String) {
    // DataItems coalesce by path. Keep every retired pairing deliverable while a watch is offline.
    val path = if (kind == "revoke") "/forme/watch/revoke/${WatchInbox.envelope(raw, "revoke").getString("pairingId")}" else "/forme/watch/$kind"
    val request = PutDataMapRequest.create(path)
    request.dataMap.putString("json", raw)
    // Retries preserve the payload; this transport stamp makes an explicit retry observable.
    request.dataMap.putLong("sentAt", System.currentTimeMillis())
    Tasks.await(Wearable.getDataClient(context).putDataItem(request.asPutDataRequest().setUrgent()), 15, TimeUnit.SECONDS)
  }
  private fun flushRevokes() {
    for (raw in WatchInbox.pendingRevokes(context)) {
      put("revoke", raw)
      WatchInbox.didQueueRevoke(context, raw)
    }
  }
}
