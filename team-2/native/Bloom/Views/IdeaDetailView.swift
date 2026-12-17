import BloomCore
import SwiftUI

/// One idea's own page, as on the web: the plant with room around it, what the idea is, its facts, a timeline
/// from planting to blooming, the steps still open, and a ⋯ menu to rename it, bloom it, let it go or bring it back.
struct IdeaDetailView: View {
    @Environment(GardenStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let ideaId: String

    @State private var newStep = ""
    @State private var renaming = false
    @State private var renameText = ""
    @State private var blooming = false
    @State private var lettingGo = false
    @State private var celebrating = false
    @State private var pendingCelebration = false

    var body: some View {
        Group {
            if let idea = store.idea(ideaId), idea.status != .composted {
                content(idea)
            } else {
                ContentUnavailableView("This idea is gone", systemImage: "leaf", description: Text("It may have been let go."))
            }
        }
        .background(Color.paper)
        .navigationBarTitleDisplayMode(.inline)
    }

    @ViewBuilder
    private func content(_ idea: Idea) -> some View {
        let state = store.state(of: idea)
        let mine = store.steps.filter { $0.ideaId == idea.id }
        let open = mine.filter { !$0.isDone }.sorted { byOrder($0, $1) ?? ($0.createdAt < $1.createdAt) }
        let events = timeline(of: idea, steps: store.steps)

        ScrollView {
            VStack(alignment: .leading, spacing: Layout.section) {
                // The plant stands on plain paper with a soft shadow for ground, so a seed or sprout doesn't float
                // in an empty box (teammates found the old card looked empty once the flowers became pictures)
                PlantView(idea: idea, state: state, width: 150)
                    .padding(.top, 20)
                    .background(alignment: .bottom) {
                        Ellipse()
                            .fill(Color.ink.opacity(0.08))
                            .frame(width: 150, height: 18)
                            .offset(y: 6)
                            .accessibilityHidden(true)
                    }
                    .padding(.bottom, 16)
                    .frame(maxWidth: .infinity)

                VStack(alignment: .leading, spacing: 10) {
                    Text(state.label)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(state.resting ? Color.muted : (state.stage == .bloom ? Color.cobalt : Color.success))
                    Text(idea.title)
                        .font(BloomFont.hand(36, relativeTo: .title))
                        .foregroundStyle(Color.ink)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                    if !idea.note.isEmpty, idea.note != idea.title {
                        Text(idea.note).foregroundStyle(Color.ink2).fixedSize(horizontal: false, vertical: true)
                    }
                }

                facts(idea, steps: mine)

                // Blooming used to hide in the ⋯ menu, where teammates couldn't find it
                if idea.status == .growing {
                    Button { blooming = true } label: {
                        Label("Mark as bloomed", systemImage: "camera.macro")
                            .frame(maxWidth: .infinity)
                    }
                    // Filled, like the page's other main actions: the pale bordered style was hard to see
                    .buttonStyle(.borderedProminent)
                    .tint(Color.cobalt)
                    .controlSize(.large)
                    .accessibilityHint("Celebrates this idea as done. You can bring it back to growing later.")
                }

                if let note = idea.finishNote, !note.isEmpty {
                    VStack(alignment: .leading, spacing: 6) {
                        CardTitle(title: "How it ended", detail: nil)
                        Text(note)
                            .foregroundStyle(Color.ink)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(18)
                            .card()
                    }
                }

                VStack(alignment: .leading, spacing: 12) {
                    CardTitle(title: "Timeline", detail: nil)
                    TimelineList(events: events)
                        .padding(18)
                        .card()
                }

                if idea.status == .growing {
                    VStack(alignment: .leading, spacing: 12) {
                        CardTitle(title: "Next steps", detail: open.isEmpty ? nil : "\(open.count)")
                        VStack(spacing: 0) {
                            ForEach(Array(open.enumerated()), id: \.element.id) { index, step in
                                if index > 0 { Divider().padding(.leading, 64).padding(.trailing, 20) }
                                StepRow(step: step, idea: idea, showIdea: false) {
                                    withAnimation(.snappy) { store.toggle(step) }
                                }
                                .padding(.horizontal, 18)
                                .padding(.vertical, 6)
                                .contentShape(Rectangle())
                                .contextMenu { stepMenu(step) }
                                .transition(.asymmetric(insertion: .move(edge: .top).combined(with: .opacity),
                                                        removal: .move(edge: .leading).combined(with: .opacity)))
                            }
                            if !open.isEmpty { Divider().padding(.horizontal, 20) }
                            HStack(spacing: 12) {
                                TextField("Add a step", text: $newStep, axis: .vertical)
                                    .submitLabel(.done)
                                    .onSubmit { addStep(to: idea) }
                                // Add the step and choose when to be reminded about it
                                Button { addStep(to: idea, remind: true) } label: { Image(systemName: "bell") }
                                    .buttonStyle(.bordered)
                                    .accessibilityLabel("Add with a reminder")
                                    .disabled(newStep.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                                Button("Add") { addStep(to: idea) }
                                    .buttonStyle(.borderedProminent)
                                    .disabled(newStep.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                            }
                            .padding(.horizontal, 18)
                            .padding(.vertical, 14)
                        }
                        .padding(.vertical, 6)
                        .card()
                    }
                }

                if idea.status == .growing { IdeaAISection(idea: idea) }

                IdeaMaterialsSection(ideaId: idea.id)
            }
            .padding(.horizontal, Layout.margin)
            .padding(.top, 8)
            .padding(.bottom, 40)
        }
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) { menu(idea) }
        }
        .alert("Rename this idea", isPresented: $renaming) {
            TextField("Name", text: $renameText)
            Button("Save") {
                let name = renameText.trimmingCharacters(in: .whitespacesAndNewlines)
                if !name.isEmpty { store.apply(.rename(ideaId: idea.id, title: name)) }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Up to \(ideaNameMax) characters.")
        }
        .sheet(isPresented: $blooming, onDismiss: {
            if store.idea(ideaId)?.status == .bloomed, pendingCelebration { pendingCelebration = false; celebrating = true }
        }) {
            BloomSheet(idea: idea) { note in
                store.apply(.bloom(ideaId: idea.id, note: note, at: .now))
                pendingCelebration = true
            }
        }
        .fullScreenCover(isPresented: $celebrating) {
            if let bloomed = store.idea(ideaId) {
                BloomMoment(idea: bloomed, onGarden: {
                    celebrating = false
                    dismiss()
                    Navigator.shared.tab = .garden
                }, onFlowers: {
                    celebrating = false
                    dismiss()
                    Navigator.shared.tab = .garden
                    Navigator.shared.pendingAlbum = true
                }, onStay: { celebrating = false })
            }
        }
        .confirmationDialog("Let \"\(idea.title)\" go?", isPresented: $lettingGo, titleVisibility: .visible) {
            Button("Let it go", role: .destructive) {
                store.apply(.compost(ideaId: idea.id))
                dismiss()
            }
        } message: {
            Text("It leaves your garden. Its finished steps stay in your history.")
        }
    }

    private func menu(_ idea: Idea) -> some View {
        Menu {
            Button { renameText = idea.title; renaming = true } label: { Label("Rename", systemImage: "pencil") }
            if idea.status == .growing {
                Button { blooming = true } label: { Label("Mark as bloomed", systemImage: "camera.macro") }
            } else {
                Button { store.apply(.regrow(ideaId: idea.id)) } label: { Label("Keep growing", systemImage: "arrow.uturn.backward") }
            }
            Divider()
            Button(role: .destructive) { lettingGo = true } label: { Label("Let this idea go", systemImage: "leaf.arrow.triangle.circlepath") }
        } label: {
            Image(systemName: "ellipsis.circle").font(.body.weight(.semibold))
        }
        .accessibilityLabel("More for this idea")
    }

    private func facts(_ idea: Idea, steps: [Step]) -> some View {
        let done = steps.filter(\.isDone).count
        let last: (String, String) = idea.status == .bloomed
            ? ("Bloomed", idea.finishedAt.map(Self.day) ?? "")
            : ("Last watered", BloomDates.relativeDays(idea.lastWateredAt).capitalizedFirst)
        return HStack(alignment: .top, spacing: 0) {
            fact("Planted", Self.day(idea.createdAt))
            Divider().frame(height: 40)
            fact("Steps done", "\(done) of \(steps.count)")
            Divider().frame(height: 40)
            fact(last.0, last.1)
        }
        .padding(.vertical, 16)
        .card()
    }

    private func fact(_ label: String, _ value: String) -> some View {
        VStack(spacing: 4) {
            Text(value).font(.headline).foregroundStyle(Color.ink).multilineTextAlignment(.center)
            Text(label).font(.footnote).foregroundStyle(Color.muted)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
    }

    private func addStep(to idea: Idea, remind: Bool = false) {
        let text = newStep.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        let step = Step(ideaId: idea.id, text: text, source: .you, createdAt: .now)
        withAnimation(.snappy) { store.apply(.addSteps([step])) }
        newStep = ""
        if remind { store.editingReminderFor = step.id }
    }

    /// The same long-press choices as a step on Today, so every step can be changed from its idea's page too
    @ViewBuilder
    private func stepMenu(_ step: Step) -> some View {
        Button { store.editingStep = step.id } label: { Label("Edit step", systemImage: "pencil") }
        Button { withAnimation { store.toggle(step) } } label: {
            Label(step.isDone ? "Mark as not done" : "Mark as done", systemImage: step.isDone ? "arrow.uturn.backward" : "checkmark.circle")
        }
        if !step.isDone {
            Button { store.editingReminderFor = step.id } label: {
                Label(step.remindAt == nil ? "Add a reminder" : "Change reminder", systemImage: "bell")
            }
        }
        Button(role: .destructive) { withAnimation { store.apply(.deleteStep(stepId: step.id)) } } label: {
            Label("Delete step", systemImage: "trash")
        }
    }

    static func day(_ date: Date) -> String {
        date.formatted(.dateTime.month(.abbreviated).day().year())
    }
}

/// Planted → each finished step → Bloomed, down a soft line
private struct TimelineList: View {
    let events: [TimelineEvent]

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(events.enumerated()), id: \.element.id) { index, event in
                HStack(alignment: .top, spacing: 14) {
                    VStack(spacing: 0) {
                        Circle()
                            .fill(dotColor(event))
                            .frame(width: 12, height: 12)
                            .padding(.top, 5)
                        if index < events.count - 1 {
                            Rectangle().fill(Color.line).frame(width: 2).frame(maxHeight: .infinity)
                        }
                    }
                    .frame(width: 12)

                    VStack(alignment: .leading, spacing: 4) {
                        Text(event.text)
                            .font(event.kind == .step ? .body : .body.weight(.semibold))
                            .foregroundStyle(Color.ink)
                            .fixedSize(horizontal: false, vertical: true)
                        HStack(spacing: 8) {
                            Text(IdeaDetailView.day(event.at)).font(.subheadline).foregroundStyle(Color.muted)
                            if event.source == .bloom { AIBadge() }
                        }
                    }
                    .padding(.bottom, index < events.count - 1 ? 18 : 0)
                    Spacer(minLength: 0)
                }
            }
            if events.count == 1 {
                Text("Finish a step and it shows up here.")
                    .font(.subheadline).foregroundStyle(Color.muted)
                    .padding(.leading, 26).padding(.top, 10)
            }
        }
    }

    private func dotColor(_ event: TimelineEvent) -> Color {
        switch event.kind {
        case .planted: return .leaf
        case .step: return .cobalt
        case .bloomed: return .blushDeep
        }
    }
}

/// "Mark as bloomed", with an optional note on how it ended
private struct BloomSheet: View {
    @Environment(\.dismiss) private var dismiss
    let idea: Idea
    let onBloom: (String?) -> Void
    @State private var note = ""

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("What came of it? (optional)", text: $note, axis: .vertical)
                        .lineLimit(3...8)
                } header: {
                    Text("\"\(idea.title)\" is in bloom")
                } footer: {
                    Text("It moves to In bloom in your garden. You can bring it back to growing at any time.")
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.paper)
            .navigationTitle("Mark as bloomed")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Bloom") {
                        let text = note.trimmingCharacters(in: .whitespacesAndNewlines)
                        onBloom(text.isEmpty ? nil : text)
                        dismiss()
                    }
                }
            }
        }
        .presentationDetents([.medium])
    }
}

private extension String {
    var capitalizedFirst: String { prefix(1).uppercased() + dropFirst() }
}
