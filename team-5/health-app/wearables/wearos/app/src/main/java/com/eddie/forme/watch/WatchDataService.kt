package com.eddie.forme.watch

import android.content.Context
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataItem
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService

class WatchDataService : WearableListenerService() {
    override fun onDataChanged(events: DataEventBuffer) {
        events.filter { it.type == DataEvent.TYPE_CHANGED }
            .map { it.dataItem.freeze() }
            .sortedBy { if (isRevokePath(it.uri.path)) 0 else 1 }
            .forEach { WatchTransport.receive(this, it) }
        WatchTransport.publish(this)
    }
}
object WatchTransport {
    fun receive(context: Context, item: DataItem) {
        val path = item.uri.path
        if (path !in setOf("/forme/watch/plan", "/forme/watch/ack") && !isRevokePath(path)) return
        val store = WatchStore.get(context)
        try {
            val raw = DataMapItem.fromDataItem(item).dataMap.getString("json") ?: return
            if (raw.toByteArray(Charsets.UTF_8).size > MAX_WIRE_BYTES) return
            if (path == "/forme/watch/plan") store.receivePlan(raw) else {
                val receipt = wireJson.decodeFromString<WatchReceipt>(raw)
                require(receiptMatchesPath(path, receipt))
                store.receiveReceipt(raw)
            }
        } catch (_: Exception) { /* Untrusted/malformed transport never replaces local state. */ }
    }
    fun refresh(context: Context) {
        Wearable.getDataClient(context).dataItems.addOnSuccessListener { items ->
            try { items.map { it.freeze() }.sortedBy { if (isRevokePath(it.uri.path)) 0 else 1 }.forEach { receive(context, it) } }
            finally { items.release() }
            publish(context)
        }.addOnFailureListener { if (WatchStore.get(context).pending() != null) WatchStore.get(context).reportTransportError() }
    }
    fun publish(context: Context) {
        val store = WatchStore.get(context)
        val frozen = store.pending() ?: return
        val request = PutDataMapRequest.create("/forme/watch/result").apply { dataMap.putString("json", frozen) }.asPutDataRequest().setUrgent()
        Wearable.getDataClient(context).putDataItem(request).addOnFailureListener { store.reportTransportError() }
        // Data Layer acceptance intentionally does not mark this record cloud-saved.
    }
}
