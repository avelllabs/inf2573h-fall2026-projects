import BloomCore
import SwiftUI

/// AI help on an idea that's already growing: one next step (free), or a few small steps (one AI suggestion from
/// this month's allowance, as when planting). Teammates found that once an idea was planted, or its steps were
/// added by hand, there was no way to ask Bloom for help. Nothing is added until the person taps it.
struct IdeaAISection: View {
    @Environment(GardenStore.self) private var store
    @Environment(ProStore.self) private var pro
    let idea: Idea

    @State private var next: Suggestion?
    @State private var ideas: [String] = []
    @State private var ideasBy: SuggestedBy = .rules
    @State private var loading: Kind?
    @State private var question: String?

    private enum Kind { case next, breakdown }

    /// What the AI reads: the idea's name and, when there is one, its note
    private var ideaText: String {
        let note = idea.note.trimmingCharacters(in: .whitespacesAndNewlines)
        return note.isEmpty || note == idea.title ? idea.title : "\(idea.title). \(note)"
    }

    private var existing: [String] { store.steps.filter { $0.ideaId == idea.id }.map(\.text) }
    private var canAsk: Bool { pro.isPro || store.doc.breakdownsLeft() > 0 }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "Ideas from Bloom", detail: nil)
            VStack(alignment: .leading, spacing: 0) {
                if let loading {
                    HStack(spacing: 10) {
                        ProgressView()
                        Text(loading == .next ? "Thinking of a next step…" : "Thinking of small steps…").foregroundStyle(Color.muted)
                    }
                    .padding(18)
                } else if let question {
                    ClarifyCard(question: question,
                                onAnswer: { answer in Task { await breakDown(details: answer) } },
                                onSkip: { Task { await breakDown(allowClarify: false) } })
                        .padding(18)
                } else if next == nil, ideas.isEmpty {
                    actions
                } else {
                    if let next { row(next.step, by: next.source, reason: next.reason) }
                    ForEach(ideas, id: \.self) { text in
                        if next != nil || text != ideas.first { Divider().padding(.leading, 56) }
                        row(text, by: ideasBy, reason: nil)
                    }
                    Divider().padding(.horizontal, 18)
                    actions
                }
            }
            .padding(.vertical, 6)
            .card()
            Text(pro.isPro ? "Tap + to add an idea to your steps. Unlimited with Bloom Pro."
                 : "Tap + to add an idea to your steps. Small steps use 1 of \(store.doc.breakdownsLeft()) AI suggestions left this month; a next step is free.")
                .font(.footnote)
                .foregroundStyle(Color.muted)
                .padding(.horizontal, 4)
        }
    }

    private var actions: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button { Task { await suggestNext() } } label: {
                Label("Suggest the next step", systemImage: "sparkle")
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 18).padding(.vertical, 14)
            }
            Divider().padding(.leading, 18)
            Button { Task { await breakDown() } } label: {
                Label("Break it into small steps", systemImage: "sparkles")
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 18).padding(.vertical, 14)
            }
        }
        .buttonStyle(.plain)
        .foregroundStyle(Color.cobalt)
    }

    private func row(_ text: String, by: SuggestedBy, reason: String?) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Button { add(text, by: by) } label: {
                Image(systemName: "plus.circle.fill").font(.title3).foregroundStyle(Color.cobalt)
                    .tapArea(10)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Add \"\(text)\" to your steps")
            VStack(alignment: .leading, spacing: 4) {
                Text(text).foregroundStyle(Color.ink).fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 8) {
                    AIBadge(by: by)
                    if let reason, !reason.isEmpty { Text(reason).font(.footnote).foregroundStyle(Color.muted) }
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
    }

    private func add(_ text: String, by: SuggestedBy) {
        withAnimation(.snappy) {
            store.apply(.addSteps([Step(ideaId: idea.id, text: text, source: .bloom, createdAt: .now, suggestedBy: by)]))
            if next?.step == text { next = nil }
            ideas.removeAll { $0 == text }
        }
        SoundEffects.play(.step, enabled: !store.doc.soundOff)
    }

    /// One next step. Free, as on the web, but once this month's AI suggestions are used up Bloom's rules answer.
    private func suggestNext() async {
        loading = .next
        let have = existing
        let result = canAsk ? await AIClient.suggest(idea: ideaText, existing: have) : ruleSuggestion(ideaText, existing: have)
        next = have.contains(result.step) ? nil : result
        loading = nil
    }

    /// A few small steps that build on the ones already there. A vague idea may get one question first.
    private func breakDown(details: String? = nil, allowClarify: Bool = true) async {
        loading = .breakdown
        let have = existing
        let prompt = have.isEmpty ? ideaText : "\(ideaText)\nSteps they already have: \(have.joined(separator: "; "))"
        let result: AIClient.Breakdown = canAsk
            ? await AIClient.breakdown(idea: prompt, details: details, allowClarify: allowClarify && details == nil)
            : .steps(rulePlan(ideaText), .rules)
        switch result {
        case .question(let asked):
            question = asked
        case .steps(let list, let source):
            question = nil
            if source == .gemini, !pro.isPro { store.apply(.useBreakdown(now: .now)) }
            let known = Set(have.map { $0.lowercased() })
            ideas = list.filter { !known.contains($0.lowercased()) && $0 != next?.step }
            ideasBy = source
        }
        loading = nil
    }
}
