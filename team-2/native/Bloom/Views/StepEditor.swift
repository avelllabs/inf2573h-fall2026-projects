import BloomCore
import SwiftUI

/// One step, opened by tapping it anywhere (Today, Growing, an idea's page): change what it says, add or change
/// its reminder, tick it off, or delete it. Teammates found steps couldn't be opened or changed after planting.
struct StepEditor: View {
    @Environment(GardenStore.self) private var store
    @Environment(Navigator.self) private var navigator
    @Environment(\.dismiss) private var dismiss
    let stepId: String

    @State private var text = ""
    @State private var choice: ReminderChoice = .none
    @State private var customAt = Date.now.addingTimeInterval(60 * 60 * 3)
    @State private var reminderChanged = false
    @State private var loaded = false
    @State private var confirmingDelete = false

    private var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        NavigationStack {
            Group {
                if let step = store.steps.first(where: { $0.id == stepId }) {
                    form(step)
                } else {
                    ContentUnavailableView("This step is gone", systemImage: "leaf")
                }
            }
            .background(Color.paper)
            .navigationTitle("Step")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { save() }.disabled(trimmed.isEmpty)
                }
            }
        }
        .presentationDetents([.large])
    }

    private func form(_ step: Step) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: Layout.section) {
                VStack(alignment: .leading, spacing: 10) {
                    CardTitle(title: "What to do", detail: nil)
                    VStack(alignment: .leading, spacing: 8) {
                        TextField("One small step", text: $text, axis: .vertical)
                            .font(.body)
                            .lineLimit(1...5)
                            .accessibilityLabel("Step")
                        if step.source == .bloom { AIBadge(by: step.suggestedBy) }
                    }
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .card()
                }

                if let idea = store.idea(step.ideaId) { ideaSection(idea, step: step) }

                if !step.isDone {
                    VStack(alignment: .leading, spacing: 10) {
                        CardTitle(title: "Remind me", detail: step.remindAt.map { "Now: \(BloomDates.when($0))" })
                        ReminderChips(choice: $choice, customAt: $customAt)
                    }
                }

                VStack(spacing: 12) {
                    Button {
                        withAnimation(.snappy) { store.toggle(step) }
                        dismiss()
                    } label: {
                        Label(step.isDone ? "Mark as not done" : "Mark as done",
                              systemImage: step.isDone ? "arrow.uturn.backward" : "checkmark.circle")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.large)

                    Button(role: .destructive) { confirmingDelete = true } label: {
                        Label("Delete step", systemImage: "trash").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                    // Red, as a delete should be; the app's own tint otherwise colours it like every other button
                    .tint(Color.danger)
                    .controlSize(.large)
                }
            }
            .padding(Layout.margin)
        }
        .scrollDismissesKeyboard(.interactively)
        .onAppear {
            guard !loaded else { return }
            loaded = true
            text = step.text
            if let at = step.remindAt { choice = .custom; customAt = max(at, .now) } else { choice = .none }
        }
        // Only a choice the person made changes the reminder, so opening and saving leaves it alone
        .onChange(of: choice) { if loaded { reminderChanged = true } }
        .onChange(of: customAt) { if loaded, choice == .custom { reminderChanged = true } }
        .confirmationDialog("Delete this step?", isPresented: $confirmingDelete, titleVisibility: .visible) {
            Button("Delete step", role: .destructive) {
                withAnimation { store.apply(.deleteStep(stepId: step.id)) }
                dismiss()
            }
        } message: {
            Text("It's removed from the idea. This can't be undone.")
        }
    }

    /// The idea this step belongs to, and its other steps: every step comes from one idea, so you can see the
    /// whole series from any of them and open the idea's own page
    private func ideaSection(_ idea: Idea, step: Step) -> some View {
        let others = store.steps.filter { $0.ideaId == idea.id && $0.id != step.id }
            .sorted { ($0.isDone ? 1 : 0, $0.createdAt) < ($1.isDone ? 1 : 0, $1.createdAt) }
        let done = others.filter(\.isDone).count + (step.isDone ? 1 : 0)
        return VStack(alignment: .leading, spacing: 10) {
            CardTitle(title: "Part of", detail: "\(done) of \(others.count + 1) steps done")
            VStack(spacing: 0) {
                Button { openIdea(idea) } label: {
                    HStack(spacing: 12) {
                        PlantView(idea: idea, state: store.state(of: idea), width: 34)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(idea.title).font(.headline).foregroundStyle(Color.ink).multilineTextAlignment(.leading)
                            Text("See the whole idea").font(.subheadline).foregroundStyle(Color.cobalt)
                        }
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.right").font(.subheadline.weight(.semibold)).foregroundStyle(Color.muted)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Open \(idea.title), with all its steps")

                if !others.isEmpty {
                    Divider().padding(.leading, 16)
                    VStack(alignment: .leading, spacing: 0) {
                        Text("Other steps in this idea").font(.footnote.weight(.semibold)).foregroundStyle(Color.muted)
                            .padding(.horizontal, 16).padding(.top, 12).padding(.bottom, 4)
                        ForEach(others.prefix(8), id: \.id) { other in
                            // Opens that step here instead
                            Button { store.editingStep = other.id } label: {
                                HStack(alignment: .firstTextBaseline, spacing: 10) {
                                    Image(systemName: other.isDone ? "checkmark.circle.fill" : "circle")
                                        .foregroundStyle(other.isDone ? Color.cobalt : Color.muted)
                                    Text(other.text)
                                        .foregroundStyle(other.isDone ? Color.muted : Color.ink)
                                        .strikethrough(other.isDone, color: Color.muted)
                                        .multilineTextAlignment(.leading)
                                        .fixedSize(horizontal: false, vertical: true)
                                    Spacer(minLength: 0)
                                }
                                .padding(.horizontal, 16)
                                .padding(.vertical, 8)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("\(other.isDone ? "Done" : "To do"): \(other.text). Open this step")
                        }
                        if others.count > 8 {
                            Text("and \(others.count - 8) more on the idea's page").font(.footnote).foregroundStyle(Color.muted)
                                .padding(.horizontal, 16).padding(.vertical, 6)
                        }
                    }
                    .padding(.bottom, 8)
                }
            }
            .card()
        }
    }

    /// Closes this sheet and opens the idea's page on the tab that's showing
    private func openIdea(_ idea: Idea) {
        dismiss()
        Task {
            try? await Task.sleep(for: .milliseconds(350))
            navigator.openIdeaHere = idea.id
        }
    }

    private func save() {
        guard let step = store.steps.first(where: { $0.id == stepId }), !trimmed.isEmpty else { dismiss(); return }
        if trimmed != step.text {
            // Rewording a suggested step makes it the person's own
            store.apply(.setStepText(stepId: step.id, text: String(trimmed.prefix(200)), source: .you))
        }
        if reminderChanged, !step.isDone {
            let at = choice.date(custom: customAt)
            if at != step.remindAt {
                store.apply(.setReminder(stepId: step.id, remindAt: at))
                if at != nil { NotificationScheduler.shared.askIfNeeded(store: store) }
            }
        }
        dismiss()
    }
}
