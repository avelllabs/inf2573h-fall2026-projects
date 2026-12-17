import BloomCore
import SwiftUI

/// A reminder choice: one of the quick times, a day and time you pick, or none
enum ReminderChoice: Hashable {
    case preset(ReminderPreset), custom, none

    func date(custom: Date) -> Date? {
        switch self {
        case .preset(let item): return BloomDates.date(for: item)
        case .custom: return custom
        case .none: return nil
        }
    }
}

/// The quick reminder buttons, two to a row, with a 24-hour date picker under "Pick a day"
struct ReminderChips: View {
    @Binding var choice: ReminderChoice
    @Binding var customAt: Date
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        VStack(spacing: 10) {
            // One column at accessibility text sizes, so each choice has room
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: typeSize.isAccessibilitySize ? 1 : 2), spacing: 8) {
                ForEach(BloomDates.presetsInOrder(), id: \.self) { item in
                    chip(BloomDates.label(for: item), on: choice == .preset(item)) { choice = .preset(item) }
                }
                chip("Pick a day", on: choice == .custom) { choice = .custom }
                chip("No reminder", on: choice == .none) { choice = .none }
            }
            if choice == .custom {
                DatePicker("When", selection: $customAt, in: Date.now..., displayedComponents: [.date, .hourAndMinute])
                    .environment(\.locale, Locale(identifier: "en_GB"))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .background(Color.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
        }
        .animation(.snappy, value: choice)
    }

    private func chip(_ label: String, on: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                // Two lines at large text sizes rather than cut off
                .lineLimit(2)
                .multilineTextAlignment(.center)
                .font(.subheadline.weight(on ? .semibold : .regular))
                .foregroundStyle(on ? Color.onCobalt : Color.ink)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 11)
                .background(on ? Color.cobalt : Color.card, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// Change, add or remove the reminder on one step. Opened by tapping a step's time, from a step's long-press
/// menu, or after finishing a step when the next one has no reminder yet.
struct ReminderEditor: View {
    @Environment(GardenStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let stepId: String

    @State private var choice: ReminderChoice = .preset(.tomorrow)
    @State private var customAt = Date.now.addingTimeInterval(60 * 60 * 3)
    @State private var loaded = false

    var body: some View {
        NavigationStack {
            Group {
                if let step = store.steps.first(where: { $0.id == stepId }) {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 18) {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(step.text).font(.headline).foregroundStyle(Color.ink)
                                    .fixedSize(horizontal: false, vertical: true)
                                if let idea = store.idea(step.ideaId) {
                                    Text(idea.title).font(.subheadline).foregroundStyle(Color.ink2)
                                }
                                if let at = step.remindAt {
                                    Label("Now: \(BloomDates.when(at))", systemImage: "bell")
                                        .font(.subheadline).foregroundStyle(Color.muted)
                                }
                            }
                            .padding(16)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .card()
                            ReminderChips(choice: $choice, customAt: $customAt)
                        }
                        .padding(Layout.margin)
                    }
                    .onAppear {
                        guard !loaded else { return }
                        loaded = true
                        if let at = step.remindAt { choice = .custom; customAt = max(at, .now) }
                    }
                } else {
                    ContentUnavailableView("This step is gone", systemImage: "leaf")
                }
            }
            .background(Color.paper)
            .navigationTitle("Remind me")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        let at = choice.date(custom: customAt)
                        store.apply(.setReminder(stepId: stepId, remindAt: at))
                        if at != nil { NotificationScheduler.shared.askIfNeeded(store: store) }
                        dismiss()
                    }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

/// So a step id can drive a sheet
struct StepRef: Identifiable {
    let id: String
}
