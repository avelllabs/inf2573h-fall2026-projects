package expo.modules.formewatch

import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.WearableListenerService

class FormeWatchListenerService : WearableListenerService() {
  override fun onDataChanged(events: DataEventBuffer) {
    for (event in events) {
      if (event.type != DataEvent.TYPE_CHANGED || event.dataItem.uri.path != "/forme/watch/result") continue
      try {
        val raw = DataMapItem.fromDataItem(event.dataItem).dataMap.getString("json") ?: continue
        WatchInbox.receive(applicationContext, raw)
      } catch (_: Exception) {
        // A failed durable write never produces an acknowledgement. The watch retains its result.
      }
    }
  }
}
