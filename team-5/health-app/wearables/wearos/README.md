# Forme for Wear OS

Native Kotlin / Jetpack Compose for Wear OS companion app. It receives a workout from the Android Forme app, records confirmed sets on the watch, and keeps an immutable local result until the phone confirms its cloud save. Practice mode is explicitly synthetic and never syncs.

## Build and install

Requirements: JDK 17, Android SDK platform 36, Android SDK Build Tools, and network access for the first Gradle build. The committed wrapper selects Gradle 8.13; Android Gradle Plugin 8.12.0 and Kotlin 2.1.20 are pinned. Minimum device API is 30; compile and target API are 36.

```powershell
$env:ANDROID_HOME = 'C:\path\to\Android\Sdk'
.\gradlew.bat :app:assembleDebug :app:testDebugUnitTest :app:lintDebug
adb -s <watch-serial> install -r app\build\outputs\apk\debug\app-debug.apk
```

On macOS/Linux, use `./gradlew` and set `ANDROID_HOME` to the local SDK. Android Studio can open this directory directly. Generated files and local signing keys must remain uncommitted. The debug APK is for development; release signing and Play publication are separate work.

The phone and watch must both use application ID `com.eddie.forme` **and the same signing certificate** for the Wear Data Layer. A local debug watch APK cannot communicate with a production phone APK signed with a different key. Use a paired Android phone with Google Play services and the phone native module at `../../mobile/modules/forme-watch`. This transport does not support an iPhone paired with Wear OS.

## Training and synchronization

- Round-screen `ScalingLazyColumn`, system time and scroll position, 10% horizontal margins, 48 dp adjustment buttons, Forme navy/cream/sand palette.
- Start, edit the current repetitions/load or prescribed duration, confirm one set, undo the last set, choose a movement, rest +15 seconds/skip, pause/resume, and review a partial workout.
- Active session time includes rest and excludes pauses. Movement time excludes rest. The four-hour active cap pauses the session. Durations are user-entered targets; this app does not infer completion from movement or heart rate.
- `AtomicFile` persists each accepted mutation before publishing it to the UI. Reopening projects elapsed time from the last checkpoint. A corrupt local file is retained and blocks overwriting; it requires local data recovery or an explicit app-data reset outside the app.
- A real result needs at least one confirmed set and one second of active time. Saving freezes its JSON. “Saved on watch” means local durability; only an identity-matching phone cloud acknowledgement changes the UI to “Saved to Forme.”
- Revoked pairings and closed session IDs remain locally retired. Repeated delivery cannot reset an existing session. One session is bound at a time; a new session cannot replace an active or unacknowledged one.

The version-1 contract is documented in `../../../docs/eddie/forme-watch-native-2026-12-03.md`. Data Items use `/forme/watch/plan`, `/forme/watch/result`, `/forme/watch/ack`, and `/forme/watch/revoke/{pairingId}`; the watch also accepts the legacy `/forme/watch/revoke` path. Separate revoke items preserve multiple account retirements while the watch is offline. The `DataMap` key `json` contains a UTF-8 JSON string, capped at 90,000 bytes. Revokes are applied before plans when reading cached items, and the path pairing ID must match its receipt. The watch contains no cloud token or direct backend client.

## Focused training display

The first training view groups the current movement and set, manual count, remaining target, fresh BPM and zone. The 48 dp minus/plus buttons flank the completed count. “Complete set” and “Controls” follow the metrics; Controls opens separate edit, movement and zone screens, plus pause, undo, finish and sensor opt-in. Hardware Back returns from a control screen to the current set.

At widths below 205 dp, movement text uses 16 sp / 18 sp line height (up to two lines), with 24 dp vertical padding. Larger screens use 18 sp / 20 sp and 28 dp padding. The completed count is 30 sp (24 sp for three digits); remaining is sand, 16 sp semibold; BPM is 18 sp and the textual zone is 12 sp. Small-screen zone text is constrained to 108 dp and wraps near the lower round edge. Content remains scrollable at large font settings. A two-line name, out-of-band label or 1.24 font scale can push lower metrics below the first view; actual ScalingLazyColumn positioning and the round-screen chord remain a visual review risk. Full movement names are available to accessibility and repeated in Controls. No screenshot measurement or physical clipping verification has been performed.

Each repetition set starts with zero counted reps. Counts are manually entered or explicitly enabled motion estimates and capped at 100; reaching the target never auto-confirms the set. Explicit confirmation requires a positive count and writes that user-reviewed count, even when below or above the target. Targets and counts are separately retained by exercise/set identity, survive process recovery, and are restored by undo. Adjusting the target does not change the count. Old completed archives recover their recorded actual count; old unfinished sets begin at zero. Timed-set confirmation is unchanged. These local maps never enter the v1 result.

## Experimental automatic repetition estimates

Auto count is opt-in for the current active repetition set, including an explicitly labeled practice workout. It uses real `SensorManager` linear acceleration and gyroscope readings requested at 25 Hz. Both sensors must exist and actually deliver fresh data; no raw-accelerometer gravity-filter fallback is provided in this version. Missing hardware leaves manual counting available. This adds no sensor permission, Health Services session or foreground service and does not secretly enable heart rate.

The flow is Auto count → Start calibration → 3-second settling countdown → briefly hold the start pose, perform one complete representative rep, return and hold for one second → Finish calibration → Use rep. Accepting adds exactly one user-confirmed rep, then begins estimates after a 600 ms touch guard. Subsequent whole waveform matches increment the existing durable counter. Plus/minus correction stops auto capture first; group completion remains explicit. The live counter shows “est.” while estimating, and stopped capture explains that recalibration is required. Heart rate does not determine repetitions.

Capture runs only while the Activity is resumed, focused and interactive. Leaving Forme, screen inactivity, pause/rest, changing set/movement, completion/review, revocation, restarting the process, sensor failure or rejected storage writes clears listeners, calibration and candidate windows. There is no wrist-down, screen-off or background counting guarantee. Each callback and count write checks a generation plus session/exercise/set identity. Raw samples, templates and matching buffers remain in volatile memory; only the existing bounded count is saved. No archive or wire fields were added, and practice never syncs.

Acceleration is converted from m/s² to g. Samples use sensor monotonic timestamps; data older than 250 ms or more than 50 ms in the future is rejected. Acceleration/gyro alignment must be within 80 ms, inter-frame gaps within 250 ms, and a callback watchdog stops a stalled stream. Validated aligned samples delivered faster than requested are decimated to at least 39 ms spacing while retaining their actual timestamps. No gaps or delayed batches are backfilled. Calibration holds at most 300 frames / 12 seconds and discards the final 200 ms touch interval. It requires quiet lead/trailing hold, a 1–8 second active waveform, sufficient energy, and an out-and-back rotation check. Templates resample 32 points across six mean-centered channels with gyro weight 0.25. Full-window matching checks tempo scales 0.7/0.8/0.9/1/1.1/1.25/1.5, positive cosine ≥0.92, amplitude ratio 0.45–2.2 and an energy floor. Local score peaks and non-overlap prevent consuming the same motion twice; the matcher retains at most 320 frames.

Synthetic tests verify those mechanics, including three continuous double-peak cycles at 0.8/1/1.25 tempo and 0.6/1/1.6 amplitude, quiet/noise, unrelated/partial/single-peak signals, touch trimming, resets, gaps and capture identity. They do not establish human accuracy. Wrist position, exercises with little wrist motion, changed tempo and similar incidental movement can cause missed or extra counts. Real watch recordings with manually reviewed counts remain required before any accuracy claim or default-on behavior.

## Live heart rate

“Enable heart rate” explicitly requests the system permission after a workout starts. The app uses Health Services `ExerciseClient` with `ExerciseType.WORKOUT`, verifies `HEART_RATE_BPM` capability, disables GPS, and runs a health foreground service with a workout notification. Unsupported hardware, denied permission, off-wrist/unavailable data, or stale samples display unavailable; none become zero or fabricated measurements.

API 36+ requests `android.permission.health.READ_HEART_RATE`; API 30–35 requests `BODY_SENSORS` with `maxSdkVersion=35`. No background sensor permission is requested: the service starts from the visible activity. No activity-recognition permission is required for this HR-only configuration. Notifications are requested alongside initial heart-rate permission on API 33+.

Sensor sample timestamps use Health Services time since boot. Values older than 15 seconds are unavailable. Raw samples stay in volatile process memory and never enter the workout file, result, cloud, or AI context. Pause/resume follows the manual workout; finish, account revoke, and disabling HR request sensor stop. An unconfirmed stop retains its durable owner and foreground service and exposes “Retry heart-rate stop” on every screen. The next visible launch queries Health Services to resume the same opted-in workout or stop an old session; it never overrides another app's exercise. Process death can interrupt presentation and does not imply the sensor session ended.

Zones require entering and explicitly saving a maximum heart rate for this workout; the field starts empty and the app does not infer a maximum. The 40–240 input bounds are validation limits, not a recommendation. Zone bands use 50/60/70/80/90/100%; lower edges are inclusive, internal upper edges exclusive, and 100% belongs to Zone 5. Below/above values are labeled separately. Classification uses the unrounded fresh reading. BPM is rounded for display; percentage band labels avoid presenting rounded integer BPM thresholds as exact. Missing/stale readings or no maximum show no active zone. The maximum remains in this local draft and is excluded from the frozen result and cloud. Zone display is not a clinical alarm or exercise recommendation.

A 108 × 12 dp horizontal scale uses five segments: blue-gray `#91AFC0`, green `#8ECAA8`, yellow `#E7CF78`, orange `#EDAA70` and red `#ED9188`. The active band is fully colored; the others remain recognizable at half opacity. A small cream dot follows the unrounded 50–100% position above the line, skipping segment gaps at band boundaries. Below/above-band readings clamp the marker to an endpoint while retaining their explicit text, without highlighting a false band. Missing or stale readings or absent configuration render all segments neutral and omit the marker. Zone name and percentage range remain visible for users who cannot distinguish the colors. The added 12 dp can require more scrolling with long names or larger fonts.

## Verification

On 2026-12-03, the local Java 17 / SDK 36 build completed `assembleDebug`, `testDebugUnitTest`, and `lintDebug`. Twenty-three unit tests cover rest/pause accounting, recovery/cap, duplicate delivery and set commands, undo, frozen partial results and acknowledgements, revocation, invalid plans, sample freshness, sensor-session recovery isolation, shared numeric limits, offline pairing revokes, durable count/target recovery and isolation, actual-count serialization, timed-set compatibility, exact zone boundaries and the synthetic motion cases above. Lint completed with zero errors and 19 warnings: pinned dependency update suggestions and intentional synchronous recovery preference writes/KTX suggestions. The official lifecycle guide uses `ExerciseTrackedStatus`; the pinned 1.1.0 artifact marks its IntDef as restricted, so only those documented status checks have scoped lint suppression.

No Android emulator binary, Wear AVD, or attached ADB device was available. No rendered round-screen screenshot, physical heart-rate reading, permission flow, paired phone round trip, background lifecycle or battery result is claimed. Before release, verify these on a real round Wear OS watch with a matching phone build: permission grant/deny/revoke, off-wrist/stale readings, rest/pause/resume, screen-off tracking, process interruption, retrying failed stop, partial finish, duplicate delivery, offline save/reconnect, cloud acknowledgement, and account disconnect.

No host-side Compose screenshot tool was configured in this project. The current official guidance recommends AGP 9.5 test suites instead of the retired standalone screenshot plugin; this feature keeps the established AGP 8.12 toolchain. Native 192 dp / larger-round layout, 1.24 font scaling, numeric keyboard and accessibility acceptance remain pending.

## Coordinated release builds

The phone and Wear app share the Play application ID `com.eddie.forme`, but need different, unused Play version codes. Supply `-PformeWatchVersionCode=<reserved-code>` and `-PformeWatchVersionName=<version>` for `:app:bundleRelease`. Advance the phone's remote EAS version counter to at least the Wear code before allocating the next phone build.

Release signing requires all four process environment inputs: `FORME_WEAR_KEYSTORE_PATH`, `FORME_WEAR_KEYSTORE_PASSWORD`, `FORME_WEAR_KEY_ALIAS`, and `FORME_WEAR_KEY_PASSWORD`. Use the existing coordinated upload identity; never commit a keystore or put passwords in command arguments. The release task graph rejects absent version/signing inputs rather than falling back to debug signing. Debug builds and unit/lint tasks do not require release credentials.

The coordinated release uses a frozen Git worktree, an owner-only temporary keystore, environment-only passwords, and a no-daemon/no-configuration-cache build. It removes the temporary key afterward. Independently verify the resulting AAB before uploading to the account's actual Wear internal track (`wear:internal` on December 3, 2026). Matching upload certificates alone do not prove Data Layer compatibility: compare the Play-generated phone and Wear APK app-signing certificates as well. The exact joint-release source, versions and delivery evidence are recorded in `docs/eddie/forme-phone-watch-test-release-2026-12-03.md` at repository root.

## Primary references

- [Wear Compose](https://developer.android.com/training/wearables/compose)
- [Data Items and payload limits](https://developer.android.com/training/wearables/data/data-items)
- [Data Layer listener events](https://developer.android.com/training/wearables/data/events)
- [Health Services active exercise data](https://developer.android.com/health-and-fitness/health-services/active-data)
- [Health Services permissions](https://developer.android.com/health-and-fitness/health-services/permissions)
- [Health foreground services](https://developer.android.com/develop/background-work/services/fgs/service-types#health)
- [AGP 8.12 compatibility](https://developer.android.com/build/releases/agp-8-12-0-release-notes)
- [Wear OS different screen sizes](https://developer.android.com/training/wearables/compose/screen-size)
- [Five percentage zones](https://www.polar.com/en/guide/heart-rate-zones)
- [Compose screenshot tooling](https://developer.android.com/studio/preview/compose-screenshot-testing)
- [Android motion sensors and units](https://developer.android.com/develop/sensors-and-location/sensors/sensors_motion)
- [Sensor foreground lifecycle](https://developer.android.com/develop/sensors-and-location/sensors/sensors_overview)
