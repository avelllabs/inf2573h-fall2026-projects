import BloomCore
import SwiftUI

/// One step, laid out like a reminder in Apple's Reminders: a round tick, what to do, and underneath it
/// when and which idea it waters. Nothing sits in a narrow column on the right, so long steps keep their room.
struct StepRow: View {
    enum TimeStyle { case none, time, full }
    @Environment(GardenStore.self) private var store

    let step: Step
    let idea: Idea?
    var showIdea = true
    var timeStyle: TimeStyle = .full
    var now: Date = .now
    let onToggle: () -> Void

    private var overdue: Bool {
        guard !step.isDone, let at = step.remindAt else { return false }
        return at < now
    }

    private var timeText: String? {
        guard let at = step.remindAt, !step.isDone, timeStyle != .none else { return nil }
        // On a list that's already about today, today's time alone is enough
        if timeStyle == .time, BloomDates.calendar.isDate(at, inSameDayAs: now) { return BloomDates.time(at) }
        return BloomDates.when(at, now: now)
    }

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            Button(action: onToggle) {
                Image(systemName: step.isDone ? "checkmark.circle.fill" : "circle")
                    .font(.title2)
                    .foregroundStyle(step.isDone ? Color.cobalt : Color.muted)
                    .contentTransition(.symbolEffect(.replace))
                    .symbolEffect(.bounce, value: step.isDone)
                    .frame(width: 30, height: 30)
                    .tapArea(7)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(step.isDone ? "Mark \"\(step.text)\" as not done" : "Mark \"\(step.text)\" as done")

            VStack(alignment: .leading, spacing: 8) {
                Text(step.text)
                    .font(.body)
                    .foregroundStyle(step.isDone ? Color.muted : Color.ink)
                    .strikethrough(step.isDone, color: Color.muted)
                    .fixedSize(horizontal: false, vertical: true)

                let hasIdea = showIdea && idea != nil
                if timeText != nil || hasIdea || step.source == .bloom {
                    // Always the same two lines, both starting at the step's left edge: when (and the AI mark),
                    // then the idea. The idea's dot is part of its text, so a long name wraps back to that edge too.
                    VStack(alignment: .leading, spacing: 4) {
                        if timeText != nil || step.source == .bloom {
                            HStack(spacing: 10) {
                                if let timeText {
                                    // Tap the time to change the reminder
                                    Button { store.editingReminderFor = step.id } label: {
                                        Label(timeText, systemImage: overdue ? "clock" : "bell")
                                            .labelStyle(TightLabel())
                                            .foregroundStyle(overdue ? Color.due : Color.muted)
                                            .tapArea(12)
                                    }
                                    .buttonStyle(.plain)
                                    .accessibilityLabel(overdue ? "Overdue, \(timeText). Change reminder" : "\(timeText). Change reminder")
                                }
                                if step.source == .bloom { AIBadge(by: step.suggestedBy) }
                            }
                        }
                        if hasIdea, let idea {
                            (Text(Image(systemName: "circle.fill"))
                                .font(.system(size: 7))
                                .foregroundStyle(Color(Palette.petal(idea.color)))
                                .baselineOffset(1)
                             + Text("  " + idea.title))
                                .foregroundStyle(Color.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .font(.subheadline)
                }
            }
            .padding(.top, 3)
            .frame(maxWidth: .infinity, alignment: .leading)
            // Tap the step itself to open it: change the wording, the reminder, or delete it
            .contentShape(Rectangle())
            .onTapGesture { store.editingStep = step.id }
            .accessibilityAddTraits(.isButton)
            .accessibilityHint("Opens the step to change it")
        }
        .padding(.vertical, 10)
    }
}

/// An icon and its text sitting close together, as in Reminders
private struct TightLabel: LabelStyle {
    func makeBody(configuration: Configuration) -> some View {
        HStack(spacing: 3) {
            configuration.icon.imageScale(.small)
            configuration.title
        }
    }
}

/// "✦ AI" on anything Bloom suggested, so the person always knows where a step came from
struct AIBadge: View {
    var by: SuggestedBy? = nil

    var body: some View {
        HStack(spacing: 2) {
            Image(systemName: "sparkle").imageScale(.small)
            Text(by == .rules ? "Rules" : "AI")
        }
        .font(.caption.weight(.semibold))
        .foregroundStyle(Color.ai)
        .padding(.horizontal, 6)
        .padding(.vertical, 2)
        .background(Color.aiSoft, in: Capsule())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(by == .rules ? "Suggested by Bloom's rules" : "Suggested by AI")
    }
}
