# Forme for Apple Watch

Native SwiftUI app targeting watchOS 10 or newer. It receives a workout from the paired Forme iPhone app, records explicit sets offline, recovers its protected local draft, runs rest/pause timers and retains a frozen result until the phone confirms cloud saving. The sample workout is explicitly labelled, stays on the watch and cannot enter the transport.

The active first view prioritizes the current movement, set, counted repetitions, remaining target and fresh heart rate. Counts start at zero and can be entered manually or estimated after explicit motion calibration. The target is kept separately; reaching it never completes a set. **Complete set** requires at least one counted repetition and records the user-confirmed total, including counts below or above target. Undo reopens the set with the same count and original target. Counts use movement/set identity and survive recovery; older completed sets recover their recorded repetitions, while older unfinished sets start at zero. Timed sets retain explicit duration and confirmation.

**Workout controls** contains editing, pause/resume, movements, finish, undo, heart-rate settings and discard. Editing a target never increments the manual count. Finish can save a partial workout; unfinished sets never become complete automatically. Active time includes rest but excludes pause and stops at four hours. Movement time excludes rest. Timing uses persisted anchors, so a suspended screen does not reset the countdown; foreground rest expiry produces a haptic. Delivery of timely background haptics is not claimed for manual sessions without an active HealthKit session. Dynamic Type and native scrolling provide a fallback on small displays; physical layout acceptance remains separate from source checks.

## Build and test

This folder contains an XcodeGen specification, not a prebuilt signed app. On macOS with Xcode, its watchOS SDK and [XcodeGen](https://github.com/yonaskolb/XcodeGen) 2.44 or newer installed:

```sh
cd health-app/wearables/watchos
swift test
xcodegen generate
xcodebuild -project FormeWatch.xcodeproj -scheme FormeWatch \
  -sdk watchsimulator -destination 'generic/platform=watchOS Simulator' \
  CODE_SIGNING_ALLOWED=NO build
xcodebuild -project FormeWatch.xcodeproj -scheme FormeWatchCoreTests \
  -destination 'platform=macOS' CODE_SIGNING_ALLOWED=NO test
```

`swift test` and the macOS test scheme run the same pure XCTest state/contract tests; choose one for routine checks. They do not exercise HealthKit, SwiftUI, WatchConnectivity, file protection or an actual device. The unsigned simulator build checks Apple API compilation without provisioning. In Xcode, select your existing Apple team and run FormeWatch on a paired physical Apple Watch for sensor/transport acceptance. No team ID or signing material is committed.

Also compile the physical-watch target with `xcodebuild -project FormeWatch.xcodeproj -scheme FormeWatch -sdk watchos -destination 'generic/platform=watchOS' CODE_SIGNING_ALLOWED=NO build`. The `arm64_32` device ABI uses a 32-bit `Int`; the simulator alone does not catch that width difference. Epoch timestamps, elapsed/rest milliseconds and timer inputs use explicit `Int64`, including archive recovery and JSON result encoding. JSON fields remain numbers under the unchanged v1 contract. Invalid or inconsistent saved timestamps are rejected before subtraction; a confirmed frozen result is validated without rewriting its bytes. The five timing XCTest cases cover 2026/2040 epochs, 30-day boundaries, invalid/extreme clocks, frozen-result recovery and large clock jumps. `node --test scripts/timestamp-width.test.mjs` is an additional source-width guard, not a Swift execution or device test.

Watch bundle ID: `com.eddie.form.watchkitapp`. Companion ID: `com.eddie.form`. For distribution with the existing phone app, add this watch target to its Xcode build/archive and verify the generated embedding phase against the installed Xcode version. The separate project lets the watch target compile independently; it does not silently modify or sign the existing Expo iPhone target. The local Expo phone module lives in `health-app/mobile/modules/forme-watch`.

## Experimental automatic repetitions

**Auto count** is opt-in for the current repetition set. It operates only while Forme is active in the foreground; lowering the wrist or leaving the app stops counting. It does not enable heart rate or create a HealthKit session. Apple sample practice can explicitly try real local motion while retaining its existing heart-rate restriction; sample results never sync.

After a three-second settling countdown, pause briefly, perform one complete representative repetition, return to the starting pose and hold still for one second before tapping **Review this rep**. Calibration requires quiet beginning/end, sufficient motion and a conservative net/travel return check. The final 240 ms is excluded to reduce end-touch contamination. **Use rep · add 1** explicitly records that calibration repetition, then starts estimates. Correct with +/− before completing; manual correction stops automatic capture. Wrist motion cannot establish full-body technique or accuracy for every exercise.

One `CMMotionManager` requests processed acceleration/rotation at 25 Hz on a serial queue. Timestamps remain monotonic; high-rate input is decimated, stale/nonfinite/out-of-order data and gaps over 250 ms stop capture. The bounded detector compares 32-point, mean-centered six-channel waveforms at tempo scales 0.7/0.8/1.0/1.25/1.5, with gyro weight 0.25, signed cosine ≥0.92, amplitude ratio 0.45–2.2 and an independent energy floor. A short local-best delay and nonoverlapping windows prevent repeated acceptance of one candidate. Calibration and matching memory are bounded to 300/320 frames.

Pause, rest, movement/set changes, completion, review, discard, revoke, inactivity, sensor failure or a rejected atomic write stop detection and discard its in-memory template. Restart requires calibration. Session/movement/set identity and a generation fence reject late callbacks. Only the existing count is persisted; motion frames, templates and buffers never enter archives, phone transport, cloud or AI context. The motion usage string is included in the target.

Synthetic waveform tests cover timing, multiple tempos, double peaks, noise, partial/unrelated motion, invalid intervals and scope boundaries. They do not establish human accuracy or test Core Motion permission/hardware callbacks, foreground transitions, file-write failures or battery use. Those require a real watch and manually reviewed repetition recordings. This experiment is not default-on.

## Heart-rate monitoring

Tap **Enable heart rate** to request HealthKit access. Forme asks to read heart rate and share workout sessions because watchOS requires workout-sharing authorization to run a live workout session. Authorization-sheet completion is not treated as proof of heart-rate read access. Manual recording remains available without access.

`HKWorkoutSession` and `HKLiveWorkoutBuilder` deliver actual sensor values. Each value carries the sample's own timestamp; values older than 30 seconds, future-dated beyond a two-second tolerance, or missing values display **— bpm**. Pause clears the visible value; resume waits for a fresh sample. No readiness score, invented heart rate, calorie estimate or clinical alarm is shown. Metadata binds the HealthKit session to the Forme session UUID for crash recovery; an unrelated recovered session is ended and discarded. Failed collection requires an explicit retry.

Heart-rate zones are off until the user explicitly enters their own maximum for this workout (input bounds 40–240 bpm, no estimated or preselected maximum). Five bands span 50/60/70/80/90/100%; lower edges are included, internal upper edges are excluded, and exactly 100% remains in Zone 5. Below/above readings are labelled explicitly. Classification uses the unrounded fresh sensor value, while the familiar BPM number is rounded only for display. Zone labels show percentage intervals, avoiding contradictory rounded BPM boundaries. No fresh reading or no valid maximum means no active zone. This is a display convention, not personalized exercise advice or a clinical alarm.

The maximum and counting/target maps belong only to the local draft; none is added to the v1 phone result. Discard/new workout removes that configuration. Apple sample practice keeps heart-rate monitoring disabled and cannot produce a real zone; motion sampling is a separate explicit experiment described above.

A compact five-segment heart-rate strip uses gray-blue, green, yellow, orange and red for Zones 1–5. The current band stays bright and the other bands are subdued; a cream dot follows the raw reading, accounting for the gaps between bands. Below/above readings keep their explicit text and pin the dot to the endpoint without claiming Zone 1 or 5. Missing/stale readings or an unset maximum show a neutral strip without a marker. Textual zone/range labels remain the accessible, non-color explanation.

Heart rate is in memory only and is not included in Forme disk archives, phone results, cloud uploads or AI context. At finish/discard/revoke, the builder is discarded, and Forme does not create an `HKWorkout` history record. Apple Watch may independently persist sensor samples in Apple Health during an active workout; discarding the builder is not a promise to erase system-collected samples. The UI explains this before opt-in.

The target declares the HealthKit entitlement, reading/writing purpose strings and `workout-processing` background mode. These source declarations do not prove provisioning, read access or hardware availability. Apple requires a physical watch/iPhone pair for WatchConnectivity acceptance.

## Persistence and synchronization

The exact v1 contract uses `{kind,json}` dictionaries. The UTF-8 JSON cap is 90,000 bytes. The app receives plan/ack/revoke through context, user info or reachable messages. A result is atomically persisted before transfer, then sent using `transferUserInfo` and optionally `sendMessage`; transport completion never marks cloud saving complete. Repeated plans preserve current progress. Ack identity must match owner, pairing and session. Revoke fences late messages and cancels queued transfers; the former account's local workout cannot upload to a new account.

There is one outstanding workout at a time. A new plan waits until the previous workout is cloud-confirmed or explicitly discarded. Local storage uses Application Support, atomic replacement, protection until first unlock and backup exclusion. Failed writes leave the displayed confirmed state unchanged. Corrupt archives show recovery/reset controls rather than silently dropping data. A bounded replay ledger stores consumed sessions and revoked pairings; it must not be cleared independently of re-pairing in any future retention update.

The launcher image is a byte-identical copy of the project's original folded-f icon (`health-app/mobile/ios/Form/Images.xcassets/AppIcon.appiconset/App-Icon-1024x1024@1x.png`), SHA-256 `cbed3fbc70568df9f644009fa81ba0027084f1aa49a36606bbefcba82c43c108`. Its provenance remains in the mobile asset record.

## Verification and remaining device acceptance

- Source `2431964` passed 30 model tests, the watchOS simulator build and a generic physical-watch SDK build in [CI run 47169972606](https://github.com/Eddie-H-Lin/INF2573H-Vibe5/actions/runs/47169972606). Its synthetic simulator capture proves rendering, not physical sensor or transport behavior.
- Inspect small/large watch sizes and accessibility text sizes; exercise Ready, set editing, rest, pause, partial review, local save, rejected transfer and cloud ack.
- On a real watch, verify denied/partial/revoked permissions, no fresh sensor data, actual BPM freshness, wrist-down/background execution, process recovery and another workout already running.
- On a paired phone/watch, verify duplicate transfer, account revoke before/after plan arrival, offline completion, background delivery, an unknown cloud-save response and exact retry.
- Verify physical installation and pairing separately. The coordinated iOS 0.3.1 (18) archive embeds this Watch app and has passed independent signing, resource, entitlement and companion-version checks. Its exact TestFlight status is recorded in the joint-release record; no production App Store rollout is included.

API references: [running workout sessions](https://developer.apple.com/documentation/healthkit/running-workout-sessions), [HealthKit statistics](https://developer.apple.com/documentation/healthkit/hkstatistics), [discarding a builder](https://developer.apple.com/documentation/healthkit/hkworkoutbuilder/discardworkout()), [WatchConnectivity transport](https://developer.apple.com/documentation/watchconnectivity/transferring-data-with-watch-connectivity), [SwiftUI background connectivity](https://developer.apple.com/documentation/swiftui/backgroundtask/watchconnectivity).
