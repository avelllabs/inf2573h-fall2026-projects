package expo.modules.formewatch

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File

/** Synthetic transport envelopes only; full workout validation belongs to the shared phone contract. */
@RunWith(RobolectricTestRunner::class)
// API 28's backup-rename path works on Windows hosts, where API 30's
// rename-to-existing cannot emulate Android's replace semantics in Robolectric.
@Config(sdk = [28])
class WatchInboxTest {
  private lateinit var context: Context
  private val owner = "10000000-0000-4000-8000-000000000001"
  private val other = "20000000-0000-4000-8000-000000000002"
  private val pairing = "30000000-0000-4000-8000-000000000003"
  private val session = "40000000-0000-4000-8000-000000000004"
  private fun message(kind: String, account: String = owner) = JSONObject().put("schemaVersion", 1).put("kind", kind).put("ownerId", account).put("pairingId", pairing).apply { if (kind != "revoke") put("sessionId", session) }

  @Before fun reset() {
    context = ApplicationProvider.getApplicationContext()
    for (suffix in listOf("", ".bak", ".new")) File(context.noBackupFilesDir, "forme-watch-inbox-v1.json$suffix").delete()
    WatchInbox.listeners.clear()
    WatchInbox.setOwner(context, owner)
    WatchInbox.bind(context, message("plan"))
    assertEquals(pairing, WatchInbox.pairing(context))
  }
  @Test fun repeatedResultIsDurableAndEmitsOnlyOnce() {
    var delivered = 0
    WatchInbox.listeners.add { delivered++ }
    val raw = message("result").toString()
    assertTrue(WatchInbox.receive(context, raw))
    assertFalse(WatchInbox.receive(context, raw))
    assertEquals(listOf(raw), WatchInbox.pending(context))
    assertEquals(1, delivered)
    assertTrue(File(context.noBackupFilesDir, "forme-watch-inbox-v1.json").isFile)
  }
  @Test fun conflictingRetryKeepsOriginalBytes() {
    val raw = message("result").toString()
    WatchInbox.receive(context, raw)
    assertThrows(IllegalArgumentException::class.java) { WatchInbox.receive(context, message("result").put("activeMs", 12).toString()) }
    assertEquals(listOf(raw), WatchInbox.pending(context))
  }
  @Test fun switchingAccountFencesOldResultsAndQueuesRevoke() {
    val raw = message("result").toString()
    WatchInbox.receive(context, raw)
    WatchInbox.setOwner(context, other)
    assertNull(WatchInbox.pairing(context))
    assertTrue(WatchInbox.pending(context).isEmpty())
    assertFalse(WatchInbox.receive(context, raw))
    assertEquals(owner, JSONObject(WatchInbox.pendingRevokes(context).single()).getString("ownerId"))
    assertThrows(IllegalArgumentException::class.java) { WatchInbox.bind(context, message("plan")) }
    WatchInbox.bind(context, message("plan", other))
    assertEquals(pairing, WatchInbox.pairing(context))
    assertThrows(IllegalArgumentException::class.java) { WatchInbox.requireBinding(context, message("ack")) }
  }
  @Test fun foreignResultCannotEnterInbox() {
    assertFalse(WatchInbox.receive(context, message("result", other).toString()))
    assertTrue(WatchInbox.pending(context).isEmpty())
  }
  @Test fun byteLimitCountsUnicodeAndMalformedIdentityFails() {
    assertThrows(IllegalArgumentException::class.java) { WatchInbox.envelope(message("result").put("note", "界".repeat(31000)).toString(), "result") }
    assertThrows(IllegalArgumentException::class.java) { WatchInbox.envelope(message("result").put("ownerId", "wrong").toString(), "result") }
  }
  @Test fun matchingRevokeClearsInboxAndRejectsLateDelivery() {
    val raw = message("result").toString()
    WatchInbox.receive(context, raw)
    WatchInbox.revoke(context, message("revoke").toString())
    assertTrue(WatchInbox.pending(context).isEmpty())
    assertFalse(WatchInbox.receive(context, raw))
  }
  @Test fun cloudAcknowledgementFencesRetainedDataItemReplay() {
    val raw = message("result").toString()
    assertTrue(WatchInbox.receive(context, raw))
    WatchInbox.clear(context, session)
    assertTrue(WatchInbox.pending(context).isEmpty())
    assertFalse(WatchInbox.receive(context, raw))
    assertTrue(WatchInbox.pending(context).isEmpty())
  }
  @Test fun explicitRevokeSurvivesFailedTransferThenSignOutAndOwnerChange() {
    val raw = message("revoke").toString()
    WatchInbox.receive(context, message("result").toString())
    WatchInbox.revoke(context, raw)
    // No didQueueRevoke call: the OS transfer failed or the process stopped before it.
    assertNull(WatchInbox.pairing(context))
    assertTrue(WatchInbox.pending(context).isEmpty())
    WatchInbox.setOwner(context, null)
    WatchInbox.setOwner(context, other)
    WatchInbox.revoke(context, message("revoke").toString(2))
    assertEquals(listOf(raw), WatchInbox.pendingRevokes(context))
    assertFalse(WatchInbox.receive(context, message("result").toString()))
    WatchInbox.didQueueRevoke(context, raw)
    assertTrue(WatchInbox.pendingRevokes(context).isEmpty())
  }
}
