import BloomCore
import SwiftUI

/// Today: a greeting, your garden as a picture, the week, and the steps for the day you pick
struct TodayView: View {
    @Environment(GardenStore.self) private var store
    @Environment(Navigator.self) private var navigator
    @State private var selected = BloomDates.calendar.startOfDay(for: .now)
    @State private var previewingMorning = false
    /// Drawn small and still inside You → Customize Today, to show the chosen blocks in their order
    var preview = false

    var body: some View {
        if preview {
            page(now: .now)
                .allowsHitTesting(false)
        } else {
            live
        }
    }

    private var live: some View {
        IdeaNavigationStack(tab: .today) {
            TimelineView(.everyMinute) { context in
                content(now: context.date)
            }
            .background(Color.paper)
            .toolbarTitleDisplayMode(.inline)
            .toolbar {
                // The Materials shelf lives here, as on the web's home page
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink(value: MaterialsRoute()) {
                        // Icon and word together: an icon on its own is easy to miss
                        HStack(spacing: 6) {
                            Image(systemName: "photo.on.rectangle.angled")
                            Text("Materials")
                        }
                        .font(.subheadline.weight(.semibold))
                        .padding(.horizontal, 4)
                    }
                    .accessibilityLabel("Materials: photos, notes and voice memos")
                }
            }
            // The note tomorrow morning's notification opens
            .sheet(isPresented: $previewingMorning) {
                MorningNoteSheet(at: nextMorning(store.doc.morningTime, now: .now) ?? .now)
                    .presentationDetents([.large])
                    .presentationDragIndicator(.visible)
            }
            // A tapped morning notification opens the note itself
            .sheet(isPresented: Binding(get: { navigator.morningNote }, set: { navigator.morningNote = $0 })) {
                MorningNoteSheet()
                    .presentationDetents([.large])
                    .presentationDragIndicator(.visible)
            }
        }
    }

    private var firstName: String { store.name.split(separator: " ").first.map(String.init) ?? "" }

    @ViewBuilder
    private func content(now: Date) -> some View {
        ScrollView {
            page(now: now)
        }
        .scrollIndicators(.hidden)
        .sensoryFeedback(trigger: store.steps.filter(\.isDone).count) { old, new in
            new > old ? .success : .selection
        }
    }

    /// The page itself: the greeting, then the blocks in the person's own order
    @ViewBuilder
    private func page(now: Date) -> some View {
        let calendar = BloomDates.calendar
        let isToday = calendar.isDate(selected, inSameDayAs: now)
        let today = store.today(now: now)
        let activity = store.activity()
        let daySteps: [Step] = isToday
            ? today.due + today.doneToday
            : (activity[BloomDates.dayKey(selected)].map { $0.planned + $0.done } ?? [])
        let growing = store.ideas.filter { $0.status == .growing }.sorted { $0.createdAt < $1.createdAt }
        let bloomed = store.ideas.filter { $0.status == .bloomed }.count

            VStack(alignment: .leading, spacing: 40) {
                VStack(alignment: .leading, spacing: 10) {
                    PageTitle(title: "\(BloomDates.greeting(now))\(firstName.isEmpty ? "" : ",")", eyebrow: BloomDates.longDay(now),
                              accent: firstName.isEmpty ? nil : firstName)
                    if store.isCloud { SaveStatus() }
                }

                // The blocks in the person's own order from You → Home, shared with the web's settings.home
                ForEach(store.doc.homeShown.filter(\.on), id: \.id) { module in
                    block(module.id, now: now, isToday: isToday, today: today, activity: activity,
                          daySteps: daySteps, growing: growing, bloomed: bloomed)
                }
            }
            .padding(.horizontal, Layout.margin)
            .padding(.top, 4)
            .padding(.bottom, 32)
    }

    @ViewBuilder
    private func block(_ id: HomeModuleID, now: Date, isToday: Bool, today: TodaySteps, activity: [String: DayActivity],
                       daySteps: [Step], growing: [Idea], bloomed: Int) -> some View {
        switch id {
        case .garden:
            Button { navigator.tab = .garden } label: {
                ZStack(alignment: .topLeading) {
                    GardenScene(ideas: growing, state: { store.state(of: $0, now: now) })
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Your garden").font(BloomFont.hand(26, relativeTo: .title2)).foregroundStyle(Color.ink)
                        Text("\(growing.count) growing · \(bloomed) bloomed").font(.subheadline).foregroundStyle(Color.ink2)
                    }
                    .padding(.leading, 20)
                    .padding(.top, 16)
                }
                .riso()
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Your garden: \(growing.count) growing, \(bloomed) bloomed. Open the garden.")

        case .steps:
            // Not offered on iPhone: the calendar's Today card lists the same steps
            EmptyView()

        case .calendar:
            VStack(alignment: .leading, spacing: 40) {
                WeekStrip(selected: $selected, activity: activity, now: now)
                StepCard(title: isToday ? "Today" : dayTitle(selected), detail: summary(daySteps),
                         steps: daySteps, empty: isToday ? "Nothing due today. A quiet day is part of it." : "Nothing on this day.",
                         timeStyle: isToday ? .time : .none, now: now)
            }

        case .upcoming:
            if !today.upcoming.isEmpty {
                StepCard(title: "Coming up", detail: nil, steps: Array(today.upcoming.prefix(4)), empty: "", timeStyle: .full, now: now)
            }

        case .resting:
            let resting = store.resting(now: now)
            if !resting.isEmpty {
                VStack(alignment: .leading, spacing: 12) {
                    CardTitle(title: "Resting", detail: nil)
                    VStack(spacing: 0) {
                        ForEach(Array(resting.enumerated()), id: \.element.id) { index, idea in
                            if index > 0 { Divider().padding(.leading, 70) }
                            // Opens the idea's page and timeline
                            NavigationLink(value: IdeaRoute(id: idea.id)) {
                                HStack(spacing: 14) {
                                    PlantView(idea: idea, state: store.state(of: idea, now: now), width: 44)
                                        .frame(width: 44, height: 52)
                                    VStack(alignment: .leading, spacing: 3) {
                                        Text(idea.title).foregroundStyle(Color.ink)
                                        Text("Last watered \(BloomDates.relativeDays(idea.lastWateredAt, now: now))")
                                            .font(.subheadline).foregroundStyle(Color.muted)
                                    }
                                    Spacer(minLength: 0)
                                    Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Color.muted)
                                }
                                .padding(.horizontal, 16)
                                .padding(.vertical, 10)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .card()
                    Text("No pressure. Water one with a small step, or let it go.")
                        .font(.footnote).foregroundStyle(Color.muted)
                        .padding(.horizontal, 4)
                }
            }

        case .morning:
            VStack(alignment: .leading, spacing: 12) {
                CardTitle(title: "Morning note", detail: nil)
                VStack(alignment: .leading, spacing: 14) {
                    Text(store.doc.morningEnabled
                         ? "Every morning at \(store.doc.morningTime), Bloom says good morning and how many small steps are waiting."
                         : "The morning note is off. Turn it on in You.")
                        .foregroundStyle(Color.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    Button { previewingMorning = true } label: {
                        Label("Preview the morning note", systemImage: "envelope.open")
                    }
                    .buttonStyle(.bordered)
                }
                .padding(18)
                .frame(maxWidth: .infinity, alignment: .leading)
                .card()
            }
        }
    }

    private func dayTitle(_ day: Date) -> String {
        let f = DateFormatter()
        f.locale = BloomDates.locale
        f.dateFormat = "EEEE, MMM d"
        return f.string(from: day)
    }

    private func summary(_ steps: [Step]) -> String? {
        guard !steps.isEmpty else { return nil }
        return "\(steps.filter(\.isDone).count) of \(steps.count) done"
    }
}

/// A titled group of steps on a soft card, with taps to tick and a long press for more
struct StepCard: View {
    @Environment(GardenStore.self) private var store
    @Environment(\.openIdea) private var openIdea
    let title: String
    let detail: String?
    let steps: [Step]
    let empty: String
    var timeStyle: StepRow.TimeStyle = .full
    let now: Date

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            CardTitle(title: title, detail: detail)
            VStack(spacing: 0) {
                if steps.isEmpty {
                    Text(empty)
                        .foregroundStyle(Color.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 20)
                        .padding(.vertical, 22)
                }
                ForEach(Array(steps.enumerated()), id: \.element.id) { index, step in
                    if index > 0 { Divider().padding(.leading, 64).padding(.trailing, 20) }
                    StepRow(step: step, idea: store.idea(step.ideaId), timeStyle: timeStyle, now: now) {
                        withAnimation(.snappy) { store.toggle(step) }
                    }
                    .padding(.horizontal, 18)
                    .padding(.vertical, 6)
                    .contentShape(Rectangle())
                    .contextMenu {
                        Button { openIdea?(step.ideaId) } label: { Label("Open idea", systemImage: "leaf") }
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
                    .transition(.asymmetric(insertion: .move(edge: .top).combined(with: .opacity),
                                            removal: .move(edge: .leading).combined(with: .opacity)))
                }
            }
            .padding(.vertical, 6)
            .card()
        }
    }
}

/// "Garden saved", quietly, as on the web; a failed save says why and offers Retry
struct SaveStatus: View {
    @Environment(GardenStore.self) private var store

    var body: some View {
        switch store.saveState {
        case .idle: EmptyView()
        case .saving: Label("Saving your garden…", systemImage: "icloud").font(.footnote).foregroundStyle(Color.muted)
        case .saved: Label("Garden saved", systemImage: "checkmark.icloud").font(.footnote).foregroundStyle(Color.muted)
        case .failed(let message):
            HStack(alignment: .firstTextBaseline, spacing: 10) {
                Label(message, systemImage: "exclamationmark.icloud").font(.footnote).foregroundStyle(Color.due)
                    .fixedSize(horizontal: false, vertical: true)
                Button("Retry") { store.retrySave() }.font(.footnote.weight(.semibold))
            }
        }
    }
}

struct CardTitle: View {
    let title: String
    let detail: String?

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title).font(.title3.weight(.semibold)).foregroundStyle(Color.ink)
            Spacer()
            if let detail { Text(detail).font(.subheadline).foregroundStyle(Color.muted) }
        }
        .padding(.horizontal, 4)
    }
}

extension View {
    /// A soft card on the paper, the way Apple's own apps group things
    func card() -> some View {
        background(Color.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    }

    /// Bloom's riso print: a flat pink copy of the shape, a little down and to the right
    func riso(radius: CGFloat = 28) -> some View {
        background(
            RoundedRectangle(cornerRadius: radius, style: .continuous)
                .fill(Color.blushDeep)
                .offset(x: 7, y: 7)
        )
        .padding(.trailing, 7)
        .padding(.bottom, 7)
    }
}
