import BloomCore
import SwiftUI

/// "Tell me a bit more": when an idea is too vague to break down, Bloom asks one short question instead of
/// guessing a project. The answer goes back with the idea and Bloom gives steps; it never asks twice.
/// Teammates asked for this after the AI turned "???" into a made-up software project.
struct ClarifyCard: View {
    let question: String
    let onAnswer: (String) -> Void
    let onSkip: () -> Void

    @State private var answer = ""
    @FocusState private var focused: Bool

    private var trimmed: String { answer.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                AIBadge()
                Text("Tell me a bit more").font(.subheadline.weight(.semibold)).foregroundStyle(Color.ink)
            }
            Text(question)
                .foregroundStyle(Color.ink)
                .fixedSize(horizontal: false, vertical: true)
            TextField("Your answer", text: $answer, axis: .vertical)
                .lineLimit(1...4)
                .focused($focused)
                .submitLabel(.done)
                .onSubmit { if !trimmed.isEmpty { onAnswer(trimmed) } }
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
                .background(Color.paper, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .accessibilityLabel("Your answer to: \(question)")
            HStack(spacing: 10) {
                Button("Break it down") { onAnswer(trimmed) }
                    .buttonStyle(.borderedProminent)
                    .disabled(trimmed.isEmpty)
                Button("Just give me steps", action: onSkip)
                    .buttonStyle(.bordered)
            }
            .controlSize(.regular)
        }
        .onAppear { focused = true }
    }
}
