import BloomCore
import SwiftUI

/// The morning note inside Bloom, shown when the 08:00 notification is tapped and from "Preview the morning note" on
/// Today: a sunrise over the garden, a hand-written "Good morning!", and the day's steps, each beside its idea's
/// flower. The notification itself is iOS's own and only says how many steps are waiting (morningDigest in
/// BloomCore), so this is where the steps are named.
/// Tapping a step opens its idea. No divider lines: the rows are set apart by space alone.
struct MorningNoteSheet: View {
    /// The morning the note is for: now when opened from the notification, the next one from the preview
    var at: Date = .now
    @Environment(GardenStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openIdea) private var openIdea

    var body: some View {
        let steps = morningSteps(ideas: store.ideas, steps: store.steps, now: at)
        // the same count as the notification, even when only the first three are listed
        let count = morningCount(ideas: store.ideas, steps: store.steps, now: at)
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                DreamBackdrop(horizon: 84, at: at)
                    .frame(height: 132)
                    .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                    .padding(.bottom, 22)
                Text("Good morning!")
                    .font(BloomFont.hand(40, relativeTo: .largeTitle))
                    .foregroundStyle(Color.ink)
                    .accessibilityAddTraits(.isHeader)
                Text(lead(count: count, shown: steps.count))
                    .font(.body)
                    .foregroundStyle(Color.ink2)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 4)
                VStack(alignment: .leading, spacing: 18) {
                    ForEach(steps) { step in row(step) }
                }
                .padding(.top, 22)
                Text("Bloom sends this note at \(store.doc.morningTime) every morning.")
                    .font(.subheadline)
                    .foregroundStyle(Color.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.top, 24)
            }
            .padding(.horizontal, Layout.margin)
            .padding(.top, 24)
        }
        .background(Color.paper)
        .safeAreaInset(edge: .bottom) {
            Button { dismiss() } label: { Text("Got it").frame(maxWidth: .infinity) }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .padding(.horizontal, Layout.margin)
                .padding(.vertical, 12)
                .background(Color.paper)
        }
    }

    private func lead(count: Int, shown: Int) -> String {
        switch count {
        case 0: return "Your garden is resting today. Plant an idea whenever one comes to you."
        case 1: return "1 small step is waiting. That's all it takes today."
        default: return count > shown ? "\(count) small steps are waiting. Start with just one of these." : "\(count) small steps are waiting. Start with just one."
        }
    }

    @ViewBuilder
    private func row(_ step: Step) -> some View {
        if let idea = store.idea(step.ideaId) {
            Button {
                dismiss()
                // after the sheet has gone, so the idea's page opens on Today
                Task { try? await Task.sleep(for: .milliseconds(350)); openIdea?(idea.id) }
            } label: {
                HStack(alignment: .center, spacing: 14) {
                    // the flower this idea is growing into, in its own colour
                    Image(PlantView.imageName(idea: idea, stage: .bloom))
                        .resizable()
                        .interpolation(.high)
                        .scaledToFit()
                        .frame(width: 52, height: 68)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(step.text)
                            .font(.body.weight(.semibold))
                            .foregroundStyle(Color.ink)
                        Text(idea.title)
                            .font(.subheadline)
                            .foregroundStyle(Color.ink2)
                    }
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.right")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Color.muted)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .combine)
            .accessibilityHint("Opens the idea")
        }
    }
}
