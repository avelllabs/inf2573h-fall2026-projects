import SwiftUI

enum FormeWatchStyle {
    static let background = Color(red: 13/255, green: 32/255, blue: 44/255)
    static let foreground = Color(red: 245/255, green: 240/255, blue: 232/255)
    static let muted = Color(red: 177/255, green: 192/255, blue: 201/255)
    static let accent = Color(red: 237/255, green: 212/255, blue: 175/255)
    static let secondary = Color(red: 27/255, green: 51/255, blue: 65/255)
    static func clock(_ milliseconds: Int64) -> String {
        let seconds = max(0, milliseconds / 1000)
        let remainder = seconds % 60
        return "\(seconds / 60):\(remainder < 10 ? "0" : "")\(remainder)"
    }
}

struct WorkoutView: View {
    @ObservedObject var store: WorkoutStore
    @Environment(\.scenePhase) private var scenePhase
    @State private var confirmDiscard = false
    @State private var confirmReset = false
    private let clock = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    if store.restoreFailed {
                        title("Workout recovery")
                        Text("Saved data could not be read. Reopen Forme first. Resetting removes this watch’s unsynced workout.")
                            .font(.body)
                        Button("Reset local data", role: .destructive) { confirmReset = true }
                    } else if let draft = store.draft {
                        if draft.demo && draft.phase != .active { Text("Sample · stays on this watch").font(.footnote).foregroundStyle(FormeWatchStyle.accent) }
                        switch draft.phase {
                        case .ready: ready(draft)
                        case .active: active(draft)
                        case .paused: paused(draft)
                        case .review: review(draft)
                        case .saved: saved(draft)
                        case .revoked:
                            title("Account disconnected")
                            Text("This workout remains on your watch. It cannot sync to another account.")
                            Button("Discard local workout", role: .destructive) { confirmDiscard = true }
                        }
                    } else {
                        title("Your next set.\nOn your wrist.")
                        Text("Open Forme on your iPhone and send a workout to this watch.")
                            .foregroundStyle(FormeWatchStyle.muted)
                        Text(store.connection).font(.footnote).foregroundStyle(FormeWatchStyle.muted)
                        Button("Try sample workout") { store.demo() }.buttonStyle(PrimaryWatchButton())
                    }
                }
                .padding(.horizontal, 8).padding(.bottom, 16).id("workout-focus")
            }
            .background(FormeWatchStyle.background)
            .foregroundStyle(FormeWatchStyle.foreground)
            .navigationTitle(store.draft?.phase == .active ? "" : "Forme")
            .toolbarTitleDisplayMode(.inline)
            .buttonStyle(.bordered)
            .tint(FormeWatchStyle.secondary)
            .confirmationDialog("Discard this watch workout? Unsynced sets will be removed.", isPresented: $confirmDiscard, titleVisibility: .visible) {
                Button("Discard workout", role: .destructive) { store.discard() }
                Button("Keep workout", role: .cancel) {}
            }
            .confirmationDialog("Remove unreadable local data? Unsynced work cannot be recovered after reset.", isPresented: $confirmReset, titleVisibility: .visible) {
                Button("Reset local data", role: .destructive) { store.resetUnreadableData() }
                Button("Keep data", role: .cancel) {}
            }
            .alert("Action needs attention", isPresented: Binding(get: { store.error != nil && !store.restoreFailed }, set: { if !$0 { store.error = nil } })) {
                Button("OK") { store.error = nil }
            } message: { Text(store.error ?? "") }
            .onReceive(clock) { _ in store.tick() }
            .onReceive(store.motion.$phase) { phase in
                if phase == .matching { proxy.scrollTo("workout-focus", anchor: .top) }
            }
            .onAppear { store.setMotionForeground(scenePhase == .active) }
            .onChange(of: scenePhase) { _, phase in
                store.setMotionForeground(phase == .active)
                if phase == .active { store.becameActive() } else { store.checkpoint() }
            }
            }
        }
        .preferredColorScheme(.dark)
    }

    private func title(_ text: String) -> some View {
        Text(text).font(.system(.title3, design: .serif, weight: .semibold)).fixedSize(horizontal: false, vertical: true)
    }
    private func ready(_ draft: WatchDraft) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            title(draft.plan.title)
            Text("\(draft.plan.exercises.count) movements · \(draft.totalCount) sets").font(.footnote).foregroundStyle(FormeWatchStyle.muted)
            Button("Start workout") { store.start() }.buttonStyle(PrimaryWatchButton())
            if !draft.demo { HeartRateControls(store: store) }
            NavigationLink("View movements") { MovementList(store: store, canSelect: false) }
            Button("Discard workout", role: .destructive) { confirmDiscard = true }
        }
    }
    private func active(_ draft: WatchDraft) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            let movement = draft.plan.exercises[draft.selectedExercise]
            Text(movement.name).font(.headline).lineLimit(2)
                .accessibilityLabel(movement.name).fixedSize(horizontal: false, vertical: true)
            if let index = draft.currentSetIndex {
                let set = movement.sets[index]
                let target = draft.targetReps(exercise: draft.selectedExercise, set: index)
                Text("\(draft.demo ? "Sample · " : "Set ")\(index + 1)/\(movement.sets.count)\(target.map { " · \($0) reps" } ?? " · timed")")
                    .font(.caption2).foregroundStyle(FormeWatchStyle.muted)
                    .accessibilityLabel("\(draft.demo ? "Sample workout. " : "")Set \(index + 1) of \(movement.sets.count)\(target.map { ", target \($0) repetitions" } ?? ", timed set")")
                if let target {
                    RepetitionReadout(count: draft.countedReps(exercise: draft.selectedExercise, set: index), target: target)
                } else {
                    Text("\(set.durationSeconds ?? 0) sec").font(.system(.largeTitle, design: .rounded, weight: .semibold)).monospacedDigit()
                    Text("Planned duration · confirm when done").font(.caption2).foregroundStyle(FormeWatchStyle.muted)
                }
            } else {
                Text(draft.demo ? "Sample · movement complete" : "All sets in this movement recorded").font(.footnote).foregroundStyle(FormeWatchStyle.muted)
            }
            HeartRateReadout(tracker: store.heartRate, now: Date(timeIntervalSince1970: Double(store.now) / 1000), maximum: draft.maximumHeartRate)
            if let rest = draft.rest {
                Text("Rest · \(FormeWatchStyle.clock(rest.remainingMs + 999))").font(.title3).monospacedDigit()
                    .accessibilityLabel("Rest remaining, \((rest.remainingMs + 999) / 1000) seconds")
                Button("Skip rest") { store.skipRest() }.buttonStyle(PrimaryWatchButton())
                Button("Add 15 seconds") { store.restMore() }
            } else if let index = draft.currentSetIndex {
                let set = movement.sets[index]
                let count = draft.countedReps(exercise: draft.selectedExercise, set: index)
                if set.reps != nil {
                    AutoRepControls(store: store)
                    HStack(spacing: 8) {
                        Button { store.count(index, exerciseID: movement.id, delta: -1) } label: {
                            Image(systemName: "minus").frame(maxWidth: .infinity, minHeight: 44)
                        }.disabled(count == 0).accessibilityLabel("Subtract one counted repetition")
                        Button { store.count(index, exerciseID: movement.id, delta: 1) } label: {
                            Label("1 rep", systemImage: "plus").frame(maxWidth: .infinity, minHeight: 44)
                        }.disabled(count == 100).accessibilityLabel("Add one counted repetition")
                    }
                }
                Button("Complete set") { store.complete(index) }.buttonStyle(PrimaryWatchButton())
                    .disabled(set.reps != nil && count == 0)
            } else {
                if let next = draft.plan.exercises.indices.first(where: { draft.plan.exercises[$0].sets.contains(where: { !$0.completed }) }) {
                    Button("Next movement") { store.select(next) }.buttonStyle(PrimaryWatchButton())
                } else { Button("Review workout") { store.review() }.buttonStyle(PrimaryWatchButton()) }
            }
            NavigationLink("Workout controls") { WorkoutControls(store: store) }
        }
    }
    private func paused(_ draft: WatchDraft) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            title(draft.activeMs >= WatchDraft.limitMs ? "Session limit reached" : "Workout paused")
            Text(FormeWatchStyle.clock(draft.activeMs)).font(.title2).monospacedDigit()
            Text("\(draft.completedCount) sets recorded").foregroundStyle(FormeWatchStyle.muted)
            Button("Resume workout") { store.resume() }.buttonStyle(PrimaryWatchButton()).disabled(draft.activeMs >= WatchDraft.limitMs)
            Button("Finish workout") { store.review() }.disabled(draft.completedCount == 0)
            if draft.lastCompleted != nil { Button("Undo last set") { store.undo() } }
            NavigationLink("Workout controls") { WorkoutControls(store: store) }
            Button("Discard workout", role: .destructive) { confirmDiscard = true }
        }
    }
    private func review(_ draft: WatchDraft) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            title("Your workout")
            Text("\(draft.completedCount) of \(draft.totalCount) sets completed").font(.headline)
            Text("\(FormeWatchStyle.clock(draft.activeMs)) active time, including rest").font(.footnote).foregroundStyle(FormeWatchStyle.muted)
            Text("Only the sets you marked complete will count. Unfinished sets stay unfinished.").font(.footnote)
            Button(draft.demo ? "Save sample locally" : "Save workout") { store.save() }.buttonStyle(PrimaryWatchButton())
            Button("Continue workout") { store.resume() }.disabled(draft.activeMs >= WatchDraft.limitMs)
            Button("Discard workout", role: .destructive) { confirmDiscard = true }
        }
    }
    private func saved(_ draft: WatchDraft) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Image(systemName: draft.cloudConfirmed ? "checkmark.circle" : "applewatch").font(.title).foregroundStyle(FormeWatchStyle.accent).accessibilityHidden(true)
            title(draft.cloudConfirmed ? "Saved to Forme" : "Saved on your watch")
            Text("\(draft.completedCount) completed sets · \(FormeWatchStyle.clock(draft.activeMs))").font(.footnote)
            if draft.demo {
                Text("This sample stays here. It does not enter your account or Apple Health workout history.").font(.footnote).foregroundStyle(FormeWatchStyle.muted)
                Button("Close sample") { store.discard() }.buttonStyle(PrimaryWatchButton())
            } else if draft.cloudConfirmed {
                Button("Done") { store.discard() }.buttonStyle(PrimaryWatchButton())
            } else {
                Text("Waiting for your phone to confirm cloud saving. Your recorded sets are kept here.").font(.footnote).foregroundStyle(FormeWatchStyle.muted)
                Text(store.connection).font(.footnote).foregroundStyle(FormeWatchStyle.muted)
                Button("Retry sync") { store.transmit() }.buttonStyle(PrimaryWatchButton())
                Button("Discard local workout", role: .destructive) { confirmDiscard = true }
            }
        }
    }
}

struct RepetitionReadout: View {
    let count: Int
    let target: Int
    @Environment(\.dynamicTypeSize) private var textSize
    var body: some View {
        Group {
            if textSize >= .xxxLarge {
                VStack(alignment: .leading, spacing: 8) {
                    metric(count, label: "Counted")
                    metric(max(0, target - count), label: "Left")
                }
            } else {
                HStack(alignment: .firstTextBaseline, spacing: 12) {
                    metric(count, label: "Counted")
                    metric(max(0, target - count), label: "Left")
                }
            }
        }.accessibilityElement(children: .ignore)
            .accessibilityLabel("\(count) repetitions counted, \(max(0, target - count)) left to target \(target)")
    }
    private func metric(_ value: Int, label: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("\(value)").font(.system(label == "Counted" ? .largeTitle : .title2, design: .rounded, weight: .semibold)).monospacedDigit()
                .foregroundStyle(label == "Left" ? FormeWatchStyle.accent : FormeWatchStyle.foreground)
            Text(label).font(.caption2).foregroundStyle(FormeWatchStyle.muted)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct AutoRepControls: View {
    @ObservedObject var store: WorkoutStore
    @ObservedObject private var motion: MotionRepTracker
    @State private var showExplanation = false
    init(store: WorkoutStore) { self.store = store; self.motion = store.motion }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            switch motion.phase {
            case .idle, .stopped:
                if case .stopped(let reason) = motion.phase { Text(reason).font(.caption2).foregroundStyle(FormeWatchStyle.muted) }
                Button("Auto count · experimental") { showExplanation = true }
            case .settling(let seconds):
                Text("Hold still · \(seconds)").font(.headline)
                Button("Cancel auto count") { motion.stop() }
            case .recording:
                Text("Pause briefly. Do one full rep, return to the start and hold still for 1 second before tapping.").font(.footnote)
                Button("Review this rep") { motion.reviewCalibration() }
                Button("Cancel") { motion.stop() }
            case .review:
                Text("Was that one full rep? Using it adds one confirmed rep, then counts similar movements.").font(.footnote)
                Button("Use rep · add 1") { store.useCalibration() }.buttonStyle(PrimaryWatchButton())
                Button("Try again") { store.startAutoCount() }
                Button("Cancel") { motion.stop() }
            case .matching:
                Text("Auto estimates · foreground only").font(.caption2).foregroundStyle(FormeWatchStyle.accent)
                Button("Stop auto count") { motion.stop() }
            }
        }
        .confirmationDialog("Experimental wrist-motion estimates. Keep Forme active: counting stops when you lower your wrist or leave the app. Calibrate once per set, correct any missed/extra reps, then confirm the set. Wrist motion may not reflect the full exercise. Motion stays in memory on this watch.", isPresented: $showExplanation, titleVisibility: .visible) {
            Button("Calibrate this set") { store.startAutoCount() }
            Button("Keep manual counting", role: .cancel) {}
        }
    }
}

struct HeartRateReadout: View {
    @ObservedObject var tracker: HeartRateTracker
    let now: Date
    let maximum: Int?
    var body: some View {
        let reading = tracker.currentBPM(now: now)
        let zone = WatchHeartRate.zone(bpm: reading, maximum: maximum)
        VStack(alignment: .leading, spacing: 2) {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Image(systemName: "heart").foregroundStyle(FormeWatchStyle.accent).accessibilityHidden(true)
                Text(reading.map { String(format: "%.0f bpm", $0) } ?? "— bpm").font(.headline).monospacedDigit()
                if reading != nil {
                    Text("\(max(0, Int(now.timeIntervalSince(tracker.sampleDate ?? now))))s ago").font(.caption2)
                }
            }
            HeartRateZoneBar(zone: zone, position: WatchHeartRate.position(bpm: reading, maximum: maximum))
            if let zone {
                Text("\(zone.title) · \(zone.range)").font(.caption2).foregroundStyle(FormeWatchStyle.accent)
            } else if reading == nil {
                Text(tracker.status == "Live heart rate" ? "No fresh reading · zone unavailable" : tracker.status).font(.caption2)
            } else { Text("Zones off · set your maximum in controls").font(.caption2) }
        }.foregroundStyle(FormeWatchStyle.muted).accessibilityElement(children: .combine)
    }
}

private struct HeartRateZoneBar: View {
    let zone: WatchHeartRate.Zone?
    let position: WatchHeartRate.Position?
    private static let colors = [
        Color(red: 145/255, green: 175/255, blue: 192/255),
        Color(red: 142/255, green: 202/255, blue: 168/255),
        Color(red: 231/255, green: 207/255, blue: 120/255),
        Color(red: 237/255, green: 170/255, blue: 112/255),
        Color(red: 237/255, green: 145/255, blue: 136/255)
    ]
    var body: some View {
        GeometryReader { geometry in
            let gap: CGFloat = 2
            let width = max(0, (geometry.size.width - gap * 4) / 5)
            ZStack(alignment: .topLeading) {
                HStack(spacing: gap) {
                    ForEach(0..<5) { index in
                        RoundedRectangle(cornerRadius: 2)
                            .fill(zone == nil ? FormeWatchStyle.muted.opacity(0.3) : Self.colors[index].opacity(zone == .band(index + 1) ? 1 : 0.4))
                            .frame(width: width, height: 4)
                    }
                }.offset(y: 8)
                if let position {
                    let x = CGFloat(position.segment) * (width + gap) + CGFloat(position.fraction) * width
                    Circle().fill(FormeWatchStyle.foreground).frame(width: 4, height: 4)
                        .position(x: min(max(2, x), max(2, geometry.size.width - 2)), y: 3)
                }
            }
        }.frame(height: 12).accessibilityHidden(true) // The adjacent zone/range text conveys the same information.
    }
}

struct WorkoutControls: View {
    @ObservedObject var store: WorkoutStore
    @Environment(\.dismiss) private var dismiss
    @State private var editSet: Int?
    @State private var confirmDiscard = false
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                if let draft = store.draft, [.active, .paused].contains(draft.phase) {
                    Text("\(FormeWatchStyle.clock(draft.activeMs)) · \(draft.completedCount)/\(draft.totalCount) sets")
                        .font(.footnote).monospacedDigit().foregroundStyle(FormeWatchStyle.muted)
                    if let index = draft.currentSetIndex {
                        let set = draft.plan.exercises[draft.selectedExercise].sets[index]
                        Text(set.kind == "warmup" ? "Warm-up set" : "Working set").font(.headline)
                        if set.reps != nil {
                            Text(set.weightKg.map { "\($0.formatted(.number.precision(.fractionLength(0...2)))) \(set.loadLabel)" } ?? "Weight unset")
                                .font(.footnote)
                        }
                        if let load = set.load { Text(load.guidance).font(.footnote).foregroundStyle(FormeWatchStyle.muted) }
                        Button("Edit set details") { editSet = index }
                    }
                    if draft.phase == .active { Button("Pause workout") { store.pause(); dismiss() } }
                    else { Button("Resume workout") { store.resume(); dismiss() }.disabled(draft.activeMs >= WatchDraft.limitMs) }
                    if draft.lastCompleted != nil { Button("Undo last set") { store.undo(); dismiss() } }
                    NavigationLink("Movements") { MovementList(store: store, canSelect: true) }
                    Button("Finish workout") { store.review(); dismiss() }.disabled(draft.completedCount == 0)
                    if !draft.demo { HeartRateControls(store: store) }
                    Button("Discard workout", role: .destructive) { confirmDiscard = true }
                } else {
                    Text("This workout is no longer active.")
                    Button("Back to workout") { dismiss() }
                }
            }.padding(.horizontal, 8).padding(.bottom, 16)
        }
        .background(FormeWatchStyle.background).foregroundStyle(FormeWatchStyle.foreground)
        .navigationTitle("Controls").tint(FormeWatchStyle.secondary)
        .sheet(isPresented: Binding(get: { editSet != nil }, set: { if !$0 { editSet = nil } })) {
            if let index = editSet, let draft = store.draft, draft.plan.exercises[draft.selectedExercise].sets.indices.contains(index) {
                SetEditor(set: draft.plan.exercises[draft.selectedExercise].sets[index]) { reps, kg, seconds in
                    store.edit(index, reps: reps, kilograms: kg, seconds: seconds)
                }
            }
        }
        .confirmationDialog("Discard this watch workout? Unsynced sets will be removed.", isPresented: $confirmDiscard, titleVisibility: .visible) {
            Button("Discard workout", role: .destructive) { store.discard(); dismiss() }
            Button("Keep workout", role: .cancel) {}
        }
    }
}

struct HeartRateControls: View {
    @ObservedObject var store: WorkoutStore
    @ObservedObject private var tracker: HeartRateTracker
    @State private var editMaximum = false
    init(store: WorkoutStore) { self.store = store; self.tracker = store.heartRate }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let draft = store.draft, !draft.demo {
                if draft.heartRateEnabled {
                    Button("Retry heart rate") { store.enableHeartRate() }.disabled(tracker.requesting)
                    Button("Turn heart rate off") { store.disableHeartRate() }
                } else {
                    Text("Optional heart rate during this workout. Readings are not sent to Forme cloud or AI. Apple Watch may keep sensor samples in Apple Health.")
                        .font(.footnote).foregroundStyle(FormeWatchStyle.muted)
                    Button("Enable heart rate") { store.enableHeartRate() }.disabled(tracker.requesting)
                }
                Button(draft.maximumHeartRate.map { "Zones · maximum \($0) bpm" } ?? "Set heart-rate zones") { editMaximum = true }
            }
        }
        .sheet(isPresented: $editMaximum) {
            MaximumHeartRateEditor(maximum: store.draft?.maximumHeartRate) { store.setMaximumHeartRate($0) }
        }
    }
}

struct MaximumHeartRateEditor: View {
    let onSave: (Int?) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var selected: Int
    init(maximum: Int?, onSave: @escaping (Int?) -> Void) {
        self.onSave = onSave; _selected = State(initialValue: maximum ?? 0)
    }
    var body: some View {
        NavigationStack {
            Form {
                Text("Enter your own maximum heart rate. No maximum is estimated for you.")
                    .font(.footnote)
                Picker("Maximum heart rate", selection: $selected) {
                    Text("Not set").tag(0)
                    ForEach(WatchHeartRate.maximumRange, id: \.self) { value in Text("\(value) bpm").tag(value) }
                }.frame(height: 90)
                Text("Five bands: 50–60–70–80–90–100% of your maximum. Each lower edge is included; 100% is in Zone 5. Values outside are labelled below or above.")
                    .font(.footnote)
                Text("For this workout only. A display convention, not personal exercise advice or a clinical alarm. This setting stays on your watch.")
                    .font(.footnote).foregroundStyle(FormeWatchStyle.muted)
                Button(selected == 0 ? "Keep zones off" : "Use this maximum") {
                    onSave(selected == 0 ? nil : selected); dismiss()
                }.buttonStyle(PrimaryWatchButton())
                Button("Cancel", role: .cancel) { dismiss() }
            }.navigationTitle("Heart-rate zones")
        }
    }
}

struct PrimaryWatchButton: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.headline).foregroundStyle(FormeWatchStyle.background)
            .frame(maxWidth: .infinity, minHeight: 44).padding(.horizontal, 8)
            .background(FormeWatchStyle.accent.opacity(enabled ? (configuration.isPressed ? 0.8 : 1) : 0.5), in: Capsule())
            .contentShape(Capsule())
    }
}

struct MovementList: View {
    @ObservedObject var store: WorkoutStore
    let canSelect: Bool
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        List {
            if let draft = store.draft {
                ForEach(Array(draft.plan.exercises.enumerated()), id: \.element.id) { index, row in
                    Button {
                        if canSelect { store.select(index); dismiss() }
                    } label: {
                        VStack(alignment: .leading) {
                            Text(row.name)
                            Text("\(row.sets.filter(\.completed).count)/\(row.sets.count) sets").font(.footnote).foregroundStyle(.secondary)
                        }
                    }.disabled(!canSelect)
                }
            }
        }.navigationTitle("Movements")
    }
}

struct SetEditor: View {
    let set: WatchSet
    let onSave: (Int?, Double?, Int?) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var reps: Int
    @State private var seconds: Int
    @State private var kilograms: Double
    @State private var hasWeight: Bool
    init(set: WatchSet, onSave: @escaping (Int?, Double?, Int?) -> Void) {
        self.set = set; self.onSave = onSave
        _reps = State(initialValue: set.reps ?? 1); _seconds = State(initialValue: set.durationSeconds ?? 1)
        _kilograms = State(initialValue: set.weightKg ?? 0); _hasWeight = State(initialValue: set.weightKg != nil)
    }
    var body: some View {
        NavigationStack {
            Form {
                if set.reps != nil {
                    Picker("Target reps", selection: $reps) {
                        ForEach(1...100, id: \.self) { value in Text("\(value) reps").tag(value) }
                    }.frame(height: 80)
                    Toggle("Record weight", isOn: $hasWeight)
                    if hasWeight {
                        WatchValueAdjustment(label: "\(kilograms.formatted(.number.precision(.fractionLength(0...2)))) kg",
                                             value: $kilograms, bounds: 0...500, step: 0.5, unit: "kilograms")
                        Text("Use the amount you actually used. Editing removes earlier weight-source confirmation.").font(.footnote)
                    }
                } else {
                    WatchValueAdjustment(label: "\(seconds) seconds", value: Binding(get: { Double(seconds) }, set: { seconds = Int($0.rounded()) }),
                                         bounds: 1...14400, step: 1, unit: "seconds")
                }
                Button("Apply to this set") {
                    onSave(set.reps == nil ? nil : reps, set.reps == nil || !hasWeight ? nil : kilograms, set.reps == nil ? seconds : nil)
                    dismiss()
                }.buttonStyle(PrimaryWatchButton())
                Button("Cancel", role: .cancel) { dismiss() }
            }.navigationTitle("Set details")
        }
    }
}

/// Native watch buttons and Digital Crown avoid the iOS-only Stepper control.
private struct WatchValueAdjustment: View {
    let label: String
    @Binding var value: Double
    let bounds: ClosedRange<Double>
    let step: Double
    let unit: String
    var body: some View {
        VStack(spacing: 8) {
            Text(label).font(.title3).monospacedDigit().focusable()
                .digitalCrownRotation($value, from: bounds.lowerBound, through: bounds.upperBound, by: step,
                                      sensitivity: .medium, isContinuous: false, isHapticFeedbackEnabled: true)
                .accessibilityHint("Turn the Digital Crown to change \(unit)")
            HStack {
                Button { value = max(bounds.lowerBound, value - step) } label: { Image(systemName: "minus").frame(minWidth: 44, minHeight: 44) }
                    .disabled(value <= bounds.lowerBound).accessibilityLabel("Decrease \(unit)")
                Spacer(minLength: 8)
                Button { value = min(bounds.upperBound, value + step) } label: { Image(systemName: "plus").frame(minWidth: 44, minHeight: 44) }
                    .disabled(value >= bounds.upperBound).accessibilityLabel("Increase \(unit)")
            }
        }
    }
}
