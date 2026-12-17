import BloomCore
import SwiftUI

/// Every step that's waiting, in four calm groups
struct GrowingView: View {
    var body: some View {
        IdeaNavigationStack(tab: .growing) { GrowingList() }
    }
}

/// Inside the stack, so a step's "Open idea" can push the idea's page
private struct GrowingList: View {
    @Environment(GardenStore.self) private var store
    @Environment(\.openIdea) private var openIdea
    /// Which ideas' finished steps are unfolded under Done earlier
    @State private var unfolded: Set<String> = []

    var body: some View {
        TimelineView(.everyMinute) { context in
            list(now: context.date)
        }
        .toolbarTitleDisplayMode(.inline)
    }

    @ViewBuilder
    private func list(now: Date) -> some View {
        let today = store.today(now: now)
        let done = store.doneEarlier(limit: 500)
        List {
            // The page title sits on the same 20pt margin as Today, not inset like the list's rows
            Section { } header: {
                PageTitle(title: "Growing", eyebrow: "Every step that's waiting")
                    // Breathing room under the status bar, as on Today and Garden
                    .padding(.top, 28)
                    .padding(.bottom, 4)
                    .padding(.leading, 4)
                    .listRowInsets(EdgeInsets())
            }
            group("Today", today.due, now: now, empty: "Nothing due today.")
            group("Coming up", today.upcoming, now: now)
            group("Whenever you're ready", today.open, now: now)
            doneByIdea(done, now: now)
        }
        .bloomList()
        .sensoryFeedback(trigger: store.steps.filter(\.isDone).count) { old, new in
            new > old ? .success : .selection
        }
    }

    /// Done earlier, one folded row per idea (most recently watered first), so a long history never pushes
    /// everything else down. Tap an idea to see what's been done on it.
    @ViewBuilder
    private func doneByIdea(_ done: [Step], now: Date) -> some View {
        // `done` is newest first, so each idea's first step sets its place
        let order = done.reduce(into: [String]()) { ids, step in if !ids.contains(step.ideaId) { ids.append(step.ideaId) } }
        let byIdea = Dictionary(grouping: done, by: \.ideaId)
        if !order.isEmpty {
            Section {
                ForEach(order, id: \.self) { ideaId in
                    if let idea = store.idea(ideaId), let steps = byIdea[ideaId] {
                        DisclosureGroup(isExpanded: Binding(
                            get: { unfolded.contains(ideaId) },
                            set: { open in withAnimation(.snappy) { if open { unfolded.insert(ideaId) } else { unfolded.remove(ideaId) } } }
                        )) {
                            ForEach(steps) { step in row(step, now: now, showIdea: false) }
                        } label: {
                            HStack(spacing: 12) {
                                PlantView(idea: idea, state: store.state(of: idea), width: 30)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(idea.title).foregroundStyle(Color.ink).lineLimit(2)
                                    Text(summary(steps)).font(.subheadline).foregroundStyle(Color.muted)
                                }
                            }
                            .padding(.vertical, 4)
                            .accessibilityElement(children: .combine)
                        }
                        .tint(Color.muted)
                        .contextMenu {
                            Button { openIdea?(ideaId) } label: { Label("Open idea", systemImage: "leaf") }
                        }
                    }
                }
            } header: {
                SectionTitle(text: "Done earlier", trailing: "\(done.count)")
            } footer: {
                Text("Grouped by idea. Tap one to see its finished steps.")
            }
            .listRowBackground(Color.card)
        }
    }

    private func summary(_ steps: [Step]) -> String {
        let count = "\(steps.count) \(steps.count == 1 ? "step" : "steps") done"
        guard let last = steps.compactMap(\.doneAt).max() else { return count }
        return "\(count) · latest \(BloomDates.relativeDays(last))"
    }

    @ViewBuilder
    private func group(_ title: String, _ steps: [Step], now: Date, empty: String? = nil) -> some View {
        if !steps.isEmpty || empty != nil {
            Section {
                if steps.isEmpty, let empty {
                    Text(empty).foregroundStyle(Color.muted).padding(.vertical, 6)
                }
                ForEach(steps) { step in row(step, now: now) }
            } header: {
                SectionTitle(text: title, trailing: steps.isEmpty ? nil : "\(steps.count)")
            }
            .listRowBackground(Color.card)
        }
    }

    private func row(_ step: Step, now: Date, showIdea: Bool = true) -> some View {
                    StepRow(step: step, idea: store.idea(step.ideaId), showIdea: showIdea, now: now) {
                        withAnimation { store.toggle(step) }
                    }
                    .swipeActions(edge: .leading, allowsFullSwipe: true) {
                        Button { withAnimation { store.toggle(step) } } label: {
                            Label(step.isDone ? "Not done" : "Done", systemImage: step.isDone ? "arrow.uturn.backward" : "checkmark")
                        }
                        .tint(.cobalt)
                    }
                    .contextMenu {
                        Button { openIdea?(step.ideaId) } label: { Label("Open idea", systemImage: "leaf") }
                        Button { store.editingStep = step.id } label: { Label("Edit step", systemImage: "pencil") }
                        if !step.isDone {
                            Button { store.editingReminderFor = step.id } label: {
                                Label(step.remindAt == nil ? "Add a reminder" : "Change reminder", systemImage: "bell")
                            }
                        }
                    }
                    .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                        if !step.isDone {
                            Button { withAnimation { pushToTomorrow(step) } } label: {
                                Label("Tomorrow", systemImage: "arrow.turn.up.right")
                            }
                            .tint(Color.peri)
                        }
                        Button(role: .destructive) { withAnimation { store.apply(.deleteStep(stepId: step.id)) } } label: {
                            Label("Delete", systemImage: "trash")
                        }
                        .tint(Color.dangerFill)
                    }
    }

    /// Moves the step's reminder to tomorrow at the same time, or tomorrow at 09:00 if it had none
    private func pushToTomorrow(_ step: Step) {
        let cal = BloomDates.calendar
        let tomorrow = cal.date(byAdding: .day, value: 1, to: .now) ?? .now
        let parts = step.remindAt.map { cal.dateComponents([.hour, .minute], from: $0) } ?? DateComponents(hour: 9, minute: 0)
        let at = cal.date(bySettingHour: parts.hour ?? 9, minute: parts.minute ?? 0, second: 0, of: tomorrow)
        store.apply(.setReminder(stepId: step.id, remindAt: at))
    }
}
