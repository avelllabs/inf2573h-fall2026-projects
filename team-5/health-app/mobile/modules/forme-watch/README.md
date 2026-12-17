# Forme watch phone bridge

Local Expo 57 module, automatically discovered from `mobile/modules` by the existing Android settings and iOS Podfile. Rebuild both native phone applications after adding it; JavaScript updates and Expo Go do not install native code. Reinstall CocoaPods before the iOS build. The watchOS target must be embedded in the companion iPhone app as described by the watchOS project; the bridge alone does not distribute a watch app.

`src/lib/watch-native.ts` exposes connection state, exact JSON send/ack/revoke, durable inbox reads/removal and subscriptions. `WatchAccountSync` runs under the real SessionProvider, including signed-out routes, and serializes native owner retirement. It does not mount in the isolated sample preview. Android uses a manifest-registered `WearableListenerService`; iOS activates `WCSession` from an Expo app delegate subscriber, so results can arrive while JavaScript is inactive.

The native inbox is a bounded, atomically written file in Android `noBackupFilesDir` or an iOS Application Support file with complete-until-first-unlock protection and backup exclusion. Envelope identities bind every result to the currently active owner, pairing and dispatched session. Unknown, stale and conflicting messages cannot overwrite the stored result. Full exercise validation and cloud receipt verification belong to the shared TypeScript controller; the phone requires an explicit user Save action. Ordinary completed sets and time do not require the optional health-storage preference. No authentication token, heart-rate sample or body measurement enters this transport.

Account changes first retire the old native binding and inbox, then queue its revoke before a subsequent plan can be sent. Offline revokes may reach the watch later; the phone already refuses old results. A watch can retain its local record until the user clears it. The first version supports one watch/session per pairing, not multi-watch handoff. `reachable` describes current OS transport visibility, not delivery or a cloud receipt. Android connected-node visibility does not prove that the peer Forme app is installed.

Native state includes the active `bindingPairingId`. If signing back in finds an older phone session whose native pairing was retired, the screen preserves it and requires an explicit reset before another send. It does not silently reassign the old session. Android revokes use `/forme/watch/revoke/{pairingId}` so successive offline account changes cannot overwrite a prior revocation at a shared DataItem path.

Explicit disconnect and account changes use the same durable, deduplicated revoke queue. Removing a binding and enqueuing its revoke is one atomic write; a failed OS transfer leaves the revoke available even after sign-out or another account signs in. Queue entries are removed only after the OS accepts their transfer.

Message maximum: 90,000 UTF-8 bytes. Inbox maximum: eight results. No private data is logged. Only a verified cloud save permits `sendAck` followed by `clearResult`. A failed write or send leaves the watch's frozen result available for retry.

Clearing a confirmed session also persists an acknowledgement fence. Repeated WatchConnectivity transfers and retained Android result DataItems cannot repopulate that session's inbox. Android reconciles retained results on a connection refresh, allowing recovery after a killed process or a failed inbox write.

## Checks

From `health-app/mobile`:

```powershell
node node_modules/expo-modules-autolinking/bin/expo-modules-autolinking.js resolve --platform android --json
node node_modules/expo-modules-autolinking/bin/expo-modules-autolinking.js resolve --platform apple --json
npm run typecheck
npm run lint
cd android
.\gradlew.bat :forme-watch:compileDebugKotlin :forme-watch:testDebugUnitTest
```

The native unit tests use synthetic UUIDs and Robolectric app storage to exercise durable duplicates, conflicting retries, owner retirement, foreign messages, UTF-8 bounds, revocation and acknowledged-result replay. They use the API 28 AtomicFile backup path on Windows: the API 30 implementation renames onto an existing file, whose replacement semantics Windows does not emulate for Robolectric. The production Android OS supplies its native AtomicFile implementation. These checks do not exercise a Bluetooth connection, physical account switching or Apple signing. Exact run outcomes and any local dependency workaround belong in the task verification log.

References: [Expo local modules](https://docs.expo.dev/modules/get-started/), [Expo module registration](https://docs.expo.dev/modules/module-config/), [Expo app delegate subscribers](https://docs.expo.dev/modules/appdelegate-subscribers/), [Wear Data Layer](https://developer.android.com/training/wearables/data/overview), [Wear listener service](https://developer.android.com/training/wearables/data/events), [Apple WCSession](https://developer.apple.com/documentation/watchconnectivity/wcsession).
