# Forme wearables

Native wrist-training clients connected to the existing Forme phone app:

| Client | Implementation | Build and device requirements |
| --- | --- | --- |
| [Apple Watch](watchos/README.md) | SwiftUI, WatchConnectivity, HealthKit live heart rate | watchOS 10+, Xcode on macOS; paired physical iPhone/Watch for transport and sensor acceptance |
| [Wear OS](wearos/README.md) | Kotlin, Wear Compose, Data Layer, Health Services live heart rate | API 30+, JDK 17, SDK 36; paired Android phone/watch using the same application ID and signing certificate |

Use a phone build containing the [local Expo bridge](../mobile/modules/forme-watch/README.md). Open the current workout in Train, choose **Send to watch**, then confirm **Send this workout to watch**. Previously saved routines remain available on the watch-management page. Complete sets on the watch, then review and explicitly save the returned workout on the phone. Enable heart rate on the watch to request sensor permission. The watch shows actual recent BPM during an opted-in workout; absent or stale measurements remain unavailable. It does not provide all-day background monitoring, diagnostic alerts, or infer set completion from heart rate.

Raw heart rate stays in watch memory. Results contain confirmed sets and timing only, without body measurements, health-history exports, provider tokens or AI context. A saved-on-watch result remains pending until a matching cloud acknowledgement arrives. Sample practice never syncs. Wear OS practice can explicitly enable real local sensor readings; Apple sample practice keeps heart-rate monitoring disabled but permits a separate explicit motion-counting experiment.

The focused training screen highlights the current movement, counted repetitions and remaining target, then recent BPM and its optional zone. Count using the plus/minus controls or explicitly enable experimental motion estimates, then review/correct and complete each set; target repetitions never become completed repetitions automatically. Auto count learns one user-confirmed repetition for the current set and runs only while Forme stays active in the foreground. Raw motion and the template remain in memory; stopping or changing sets requires learning again. It does not claim human counting accuracy or screen-off support. See the automatic-count contract.

In workout controls, an explicitly entered maximum heart rate enables five percentage bands for this workout only. No maximum is inferred; missing or stale readings have no zone. These local display settings never enter the phone or cloud result. See the focused-screen behavior contract.

See the architecture and protocol and the coordinated phone/watch testing release for exact signed versions, source commits and current store evidence. Android phone 14 and Wear OS 15 are available to the existing internal testers; iOS 18 contains the embedded Watch app. Source publication, simulator compilation, signed distribution and real-device acceptance remain separate checkpoints. No production store rollout is included.
