import BloomCore
import SwiftUI

/// Planting an idea, from Plant in the middle of the tab bar, in three pages:
/// 1. the idea, typed or spoken; 2. its steps: write them yourself, or ask Bloom for a few ideas and tap the ones
/// you want; edit, drag to reorder or remove them, and step 1 comes next; 3. a reminder for step 1, shown again
/// so it's clear what the reminder is for. It ends on "Your idea buds". Nothing Bloom suggests is kept unless added.
struct PlantSheet: View {
    @Environment(GardenStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @Environment(ProStore.self) private var pro

    private enum Stage { case idea, step, reminder, done }

    @State private var stage: Stage = .idea
    @State private var note = ""
    @FocusState private var focused: Bool
    @FocusState private var stepFocused: Bool
    @State private var speech = SpeechInput()

    // Step 2
    @State private var reminder: ReminderChoice = .none
    @State private var customAt = Date.now.addingTimeInterval(60 * 60 * 3)
    @State private var steps: [Draft] = []
    @State private var newStep = ""
    @State private var ideas: [String] = []
    @State private var ideasBy: SuggestedBy = .rules
    @State private var loadingIdeas = false
    /// Bloom's one question when the idea is too vague to break down ("Tell me a bit more")
    @State private var question: String?

    @State private var planted: Idea?

    var body: some View {
        NavigationStack {
            Group {
                switch stage {
                case .idea: ideaPage
                case .step: stepPage
                case .reminder: reminderPage
                case .done: donePage
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.paper)
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if stage != .done {
                    ToolbarItem(placement: .cancellationAction) {
                        if stage == .idea { Button("Cancel") { dismiss() } }
                        else { Button("Back") { withAnimation { stage = stage == .reminder ? .step : .idea } } }
                    }
                }
            }
            .animation(.snappy, value: stage)
        }
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled((stage == .step || stage == .reminder) && !steps.isEmpty)
        .onDisappear { speech.stop() }
        .onChange(of: stage) { _, _ in speech.stop() }
    }

    private var title: String {
        switch stage {
        case .idea: return "Plant an idea"
        case .step: return "Next steps"
        case .reminder: return "A reminder"
        case .done: return ""
        }
    }

    private var cleanNote: String { note.trimmingCharacters(in: .whitespacesAndNewlines) }

    // MARK: 1. The idea

    private var ideaPage: some View {
        Form {
            Section {
                TextField("make a tiny zine about my walks along the lake…", text: $note, axis: .vertical)
                    .lineLimit(3...8)
                    .focused($focused)
                HStack(alignment: .center) {
                    MicStatus(speech: speech, field: "idea")
                    Spacer(minLength: 8)
                    MicButton(speech: speech, field: "idea", text: $note)
                }
                .listRowSeparator(.hidden)
            } header: {
                Text("What's the idea?").font(.headline).foregroundStyle(Color.ink).textCase(nil)
            } footer: {
                    Text("Half-formed is fine. Type it or say it; next you'll add the first small steps.")
            }
            Section {
                Button {
                    withAnimation { stage = .step }
                } label: {
                    Text("Next").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(cleanNote.isEmpty)
            }
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets())
        }
        .onAppear { focused = true }
    }

    // MARK: 2. Your steps

    private var stepPage: some View {
        List {
            Section {
                Text(titleFrom(cleanNote))
                    .font(BloomFont.hand(30, relativeTo: .title2))
                    .foregroundStyle(Color.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 0, leading: 4, bottom: 0, trailing: 4))
            }

            Section {
                ForEach($steps) { $draft in
                    let index = steps.firstIndex { $0.id == draft.id } ?? 0
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        Text("\(index + 1)")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(index == 0 ? Color.onCobalt : Color.ink2)
                            .frame(width: 26, height: 26)
                            .background(index == 0 ? Color.cobalt : Color.periSoft, in: Circle())
                            .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 8 }
                        VStack(alignment: .leading, spacing: 4) {
                            TextField("Step", text: $draft.text, axis: .vertical)
                                .foregroundStyle(Color.ink)
                            if index == 0 || draft.fromAI { HStack(spacing: 8) {
                                if index == 0 { Text("Next").font(.caption.weight(.semibold)).foregroundStyle(Color.cobalt) }
                                if draft.fromAI { AIBadge(by: draft.by) }
                            } }
                        }
                    }
                    .padding(.vertical, 2)
                    .alignmentGuide(.listRowSeparatorLeading) { $0[.leading] }
                }
                .onMove { steps.move(fromOffsets: $0, toOffset: $1) }
                .onDelete { steps.remove(atOffsets: $0) }

                VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 10) {
                    TextField(steps.isEmpty ? "Your next small step" : "Add another step", text: $newStep, axis: .vertical)
                        .lineLimit(1...4)
                        .focused($stepFocused)
                        .submitLabel(.done)
                        .onSubmit(addTyped)
                        // In a growing text field Return types a new line; here it adds the step instead
                        .onChange(of: newStep) { _, text in
                            guard text.contains("\n") else { return }
                            newStep = text.replacingOccurrences(of: "\n", with: " ").trimmingCharacters(in: .whitespaces)
                            addTyped()
                            // Stay in the box, ready for the next step
                            Task { @MainActor in
                                try? await Task.sleep(for: .milliseconds(80))
                                stepFocused = true
                            }
                        }
                        // A clear box to type in, set into the card (it looked like plain text before)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 10)
                        .background(Color.paper, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .stroke(stepFocused ? Color.cobalt : Color.line, lineWidth: stepFocused ? 1.5 : 1))
                    MicButton(speech: speech, field: "step", text: $newStep).fixedSize()
                    // Adds to the list; a round plus, nothing like the big Plant button
                    Button(action: addTyped) {
                        Image(systemName: "plus.circle.fill")
                            .font(.system(size: 34))
                            .foregroundStyle(newStep.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? Color.muted.opacity(0.4) : Color.cobalt)
                    }
                    .buttonStyle(.plain)
                    .disabled(newStep.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    .accessibilityLabel("Add this step to the list")
                }
                MicStatus(speech: speech, field: "step")
                }
            } header: {
                SectionTitle(text: "Your steps")
            } footer: {
                Text(steps.count > 1 ? "Drag \u{2261} to reorder. Step 1 comes next; the rest wait in the idea."
                                     : "Something small you could do in 30 minutes. Write it, or add one of Bloom's ideas.")
            }
            .listRowBackground(Color.card)

            Section {
                if loadingIdeas {
                    HStack(spacing: 10) { ProgressView(); Text("Thinking of small steps…").foregroundStyle(Color.muted) }
                } else if let question {
                    ClarifyCard(question: question,
                                onAnswer: { answer in Task { await loadIdeas(details: answer) } },
                                onSkip: { Task { await loadIdeas(allowClarify: false) } })
                        .padding(.vertical, 6)
                } else if ideas.isEmpty {
                    // A real button, in the AI colour, not a row that looks like a list item
                    Button { Task { await loadIdeas() } } label: {
                        // The sparkles in the same white as the words; left to the list, they came out cobalt
                        Label {
                            Text("Suggest steps with AI")
                        } icon: {
                            Image(systemName: "sparkles").symbolRenderingMode(.monochrome)
                        }
                        .font(.body.weight(.semibold))
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)
                    .buttonBorderShape(.capsule)
                    .tint(Color.ai)
                    .controlSize(.large)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 4, trailing: 0))
                } else {
                    ForEach(ideas, id: \.self) { idea in
                        Button { add(idea) } label: {
                            HStack(alignment: .firstTextBaseline, spacing: 12) {
                                Image(systemName: "plus.circle.fill").foregroundStyle(Color.cobalt)
                                Text(idea).foregroundStyle(Color.ink).fixedSize(horizontal: false, vertical: true)
                                Spacer(minLength: 0)
                            }
                        }
                        .accessibilityLabel("Add \"\(idea)\" to your steps")
                    }
                    // Bloom already has the idea's steps in hand, so more ideas never ask a question
                    Button { Task { await loadIdeas(allowClarify: false) } } label: {
                        Label("More ideas", systemImage: "arrow.clockwise")
                    }
                }
            } header: {
                SectionTitle(text: "Ideas from Bloom")
            } footer: {
                Text(pro.isPro ? "Tap an idea to add it to your steps. Unlimited with Bloom Pro."
                     : "Tap an idea to add it to your steps. \(store.doc.breakdownsLeft()) of \(freeMonthlyBreakdowns) AI suggestions left this month.")
            }
            .listRowBackground(Color.card)

        }
        .bloomList()
        .environment(\.editMode, .constant(.active))
        .toolbar {
            // Puts the keyboard away so Next is in reach again
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Done") { stepFocused = false }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .animation(.snappy, value: steps)
        .safeAreaInset(edge: .bottom) {
            // Hidden while you're typing a step, so it can't be hit instead of +
            if !stepFocused {
                Button {
                    addTyped()
                    if steps.isEmpty { plant() } else { withAnimation { stage = .reminder } }
                } label: {
                    Group {
                        if steps.isEmpty { Label("Plant without steps", systemImage: "leaf.fill") } else { Text("Next") }
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .padding(.horizontal, Layout.margin)
                .padding(.top, 10)
                .padding(.bottom, 8)
                .background(Color.paper)
            }
        }
    }

    private func addTyped() {
        let text = newStep.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        speech.stop()
        withAnimation(.snappy) { steps.append(Draft(text: text, original: nil, by: nil)) }
        newStep = ""
        SoundEffects.play(.step, enabled: !store.doc.soundOff)
    }

    private func add(_ idea: String) {
        withAnimation(.snappy) {
            steps.append(Draft(text: idea, original: idea, by: ideasBy))
            ideas.removeAll { $0 == idea }
        }
        SoundEffects.play(.step, enabled: !store.doc.soundOff)
    }

    /// A few small steps from AI (or Bloom's rules once this month's AI suggestions are used up), as on the web.
    /// The first ask may get a question back instead; answering it, or skipping, gets the steps.
    private func loadIdeas(details: String? = nil, allowClarify: Bool = true) async {
        loadingIdeas = true
        stepFocused = false
        // Pro is unlimited; Free has this month's AI suggestions, then Bloom's own rules stand in, as on the web
        let canAsk = pro.isPro || store.doc.breakdownsLeft() > 0
        let result: AIClient.Breakdown = canAsk
            ? await AIClient.breakdown(idea: cleanNote, details: details, allowClarify: allowClarify && details == nil)
            : .steps(rulePlan(cleanNote), .rules)
        switch result {
        case .question(let asked):
            // A question uses no credit; the steps that follow it do
            question = asked
        case .steps(let list, let source):
            question = nil
            if source == .gemini, !pro.isPro { store.apply(.useBreakdown(now: .now)) }
            let have = Set(steps.map(\.clean))
            ideas = list.filter { !have.contains($0) }
            ideasBy = source
        }
        loadingIdeas = false
    }

    private var chosenReminder: Date? { reminder.date(custom: customAt) }

    // MARK: 3. A reminder for step 1

    private var reminderPage: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text("Remind me about step 1")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(Color.ink)
                if let first = steps.first {
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        Text("1")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Color.onCobalt)
                            .frame(width: 26, height: 26)
                            .background(Color.cobalt, in: Circle())
                            .alignmentGuide(.firstTextBaseline) { $0[.bottom] - 8 }
                        VStack(alignment: .leading, spacing: 4) {
                            Text(first.clean).font(.body.weight(.medium)).foregroundStyle(Color.ink)
                                .fixedSize(horizontal: false, vertical: true)
                            Text(titleFrom(cleanNote)).font(.subheadline).foregroundStyle(Color.ink2)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(16)
                    .card()
                    if steps.count > 1 {
                        Text("The other \(steps.count - 1) \(steps.count == 2 ? "step waits" : "steps wait") in the idea. You can set their reminders later.")
                            .font(.footnote).foregroundStyle(Color.muted)
                    }
                }
                ReminderChips(choice: $reminder, customAt: $customAt)
            }
            .padding(.horizontal, Layout.margin)
            .padding(.top, 8)
            .padding(.bottom, 24)
        }
        .safeAreaInset(edge: .bottom) {
            Button { plant() } label: {
                Label("Plant this idea", systemImage: "leaf.fill").frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .padding(.horizontal, Layout.margin)
            .padding(.top, 10)
            .padding(.bottom, 8)
            .background(Color.paper)
        }
    }

    /// Step 1, for the done page
    private var firstStep: String? { steps.first(where: { !$0.clean.isEmpty })?.clean }

    // MARK: Done

    private var donePage: some View {
        Group {
            if let planted {
                BudMoment(idea: planted,
                          message: chosenReminder == nil || firstStep == nil
                            ? "It's in your garden. Every step you finish waters it."
                            : "Bloom will remind you \(BloomDates.when(chosenReminder!).lowercased()).",
                          onDone: { dismiss() })
            }
        }
    }

    // MARK: Planting

    private func plant() {
        // Anything still in the box goes on the list too, so nothing typed is lost
        addTyped()
        let first = steps.firstIndex { !$0.clean.isEmpty }
        let drafts = steps.indices.filter { !steps[$0].clean.isEmpty }.map { i in
            (text: steps[i].clean, source: steps[i].fromAI ? StepSource.bloom : .you, by: steps[i].fromAI ? steps[i].by : nil,
             remindAt: i == first ? chosenReminder : nil)
        }
        planted = store.plant(note: cleanNote, steps: drafts)
        if drafts.contains(where: { $0.remindAt != nil }) { NotificationScheduler.shared.askIfNeeded(store: store) }
        withAnimation { stage = .done }
    }
}

/// A step in the planting list: what it says, and what Bloom first wrote if it came from Bloom
private struct Draft: Identifiable, Equatable {
    let id = UUID()
    var text: String
    let original: String?
    let by: SuggestedBy?

    var clean: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    /// Still exactly as Bloom wrote it; once you change it, it's yours
    var fromAI: Bool { original != nil && clean == original }

}
