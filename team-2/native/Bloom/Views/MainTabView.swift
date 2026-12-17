import BloomCore
import SwiftUI

/// Which tab is showing, so one page can send you to another. Shared, so changing the look
/// (which rebuilds every view) keeps you on the same tab.
@Observable
final class Navigator {
    static let shared = Navigator()
    var tab: MainTabView.Tab = .today
    /// An idea to open as soon as the Garden tab shows (from a tapped notification)
    var pendingIdea: String?
    /// Which part of the Garden to show when another page sends you there (You → Growing / Bloomed)
    var gardenSection: GardenSection?
    /// Open the flower album as soon as the Garden tab shows (from "See your flowers" when a bloom finds one)
    var pendingAlbum = false
    /// Show the morning note on Today (from a tapped morning notification)
    var morningNote = false
    /// A garden someone was invited to (from a bloom://join link), to ask about once the tabs show
    var pendingJoin: String?
    /// Open the Plant sheet as soon as the tabs show (from the garden widget's Plant button)
    var pendingPlant = false
    /// The team garden to open in Together (after joining one from an invite)
    var openTeamGarden: String?
    /// An idea to open on the tab that's showing (from a step's sheet, which sits above every tab)
    var openIdeaHere: String?
    /// Goes up on Start over, so Today is built afresh (today's date, its default cards, scrolled to the top)
    var startedOver = 0
}

struct MainTabView: View {
    /// Plant sits in the middle of the tab bar; choosing it opens the planting sheet and stays on the current tab
    enum Tab: Hashable { case today, growing, plant, garden, you }
    @Environment(GardenStore.self) private var store
    @State private var navigator = Navigator.shared
    @Environment(ProStore.self) private var pro
    @State private var upgrading = false
    @State private var planting = false

    var body: some View {
        @Bindable var store = store
        TabView(selection: Binding(get: { navigator.tab }, set: { tab in
            if tab == .plant { planting = true } else { navigator.tab = tab }
        })) {
            TodayView()
                .id(navigator.startedOver)
                .tabItem { Label("Today", systemImage: "sun.max") }
                .tag(Tab.today)
            GrowingView()
                .tabItem { Label("Growing", systemImage: "checklist") }
                .tag(Tab.growing)
            Color.paper
                .tabItem { Label("Plant", systemImage: "plus.circle.fill") }
                .tag(Tab.plant)
                .accessibilityLabel("Plant an idea")
            GardenView()
                .tabItem { Label("Garden", systemImage: "leaf") }
                .tag(Tab.garden)
            YouView()
                .tabItem { Label("You", systemImage: "person.crop.circle") }
                .tag(Tab.you)
        }
        .environment(navigator)
        .sheet(isPresented: $planting) { PlantSheet().environment(navigator) }
        // The garden widget's Plant button: open the sheet now, or as soon as the tabs show after signing in
        .onChange(of: navigator.pendingPlant, initial: true) { _, pending in
            guard pending else { return }
            navigator.pendingPlant = false
            planting = true
        }
        .sheet(isPresented: $upgrading) { ProPaywall() }
        // Opened from a garden invite: join it here, with sample teammates, as there's no shared backend yet
        .alert("Join \(navigator.pendingJoin ?? "this garden")?",
               isPresented: Binding(get: { navigator.pendingJoin != nil }, set: { if !$0 { navigator.pendingJoin = nil } }),
               presenting: navigator.pendingJoin) { name in
            if canJoin(name) {
                Button("Join garden") { join(name) }
            } else {
                // Free includes one team garden; joining a second is Pro
                Button("See Bloom Pro") { navigator.pendingJoin = nil; upgrading = true }
            }
            Button("Not now", role: .cancel) {}
        } message: { name in
            Text(joinMessage(name))
        }
        // Change a step's reminder, from anywhere
        .sheet(item: Binding(get: { store.editingReminderFor.map(StepRef.init) }, set: { store.editingReminderFor = $0?.id })) { ref in
            ReminderEditor(stepId: ref.id).environment(navigator)
        }
        // Open a step to change it, from anywhere
        .sheet(item: Binding(get: { store.editingStep.map(StepRef.init) }, set: { store.editingStep = $0?.id })) { ref in
            // Sheets sit outside the TabView's .environment(navigator), so pass it in (the step sheet reads it)
            StepEditor(stepId: ref.id).environment(navigator)
        }
        // After a step is done: is the next one ready for a reminder?
        .alert("Nice work. Ready for the next step?",
               isPresented: Binding(get: { store.promptReminderFor != nil }, set: { if !$0 { store.promptReminderFor = nil } }),
               presenting: store.promptReminderFor.flatMap { id in store.steps.first { $0.id == id } }) { next in
            Button("Set a reminder") { store.editingReminderFor = next.id }
            Button("Not now", role: .cancel) {}
        } message: { next in
            Text("Are you ready to set a reminder for \"\(next.text)\"?")
        }
        .onAppear {
            NotificationScheduler.shared.onOpenToday = {
                navigator.tab = .today
                navigator.morningNote = true
            }
            NotificationScheduler.shared.onOpenIdea = { id in
                navigator.tab = .garden
                navigator.pendingIdea = id
            }
            NotificationScheduler.shared.deliverWaiting()
        }
    }

    /// Already in it, or room for another garden (Pro, or Free with none yet)
    private func canJoin(_ name: String) -> Bool {
        store.doc.teamGardens.contains { $0.name == name } || canAddTeamGarden(isPro: pro.isPro, have: store.doc.teamGardens.count)
    }

    private func joinMessage(_ name: String) -> String {
        let preview = "Team gardens are a preview: \(name) is set up on your account. "
            + "Shared gardens aren't connected yet, so your friend won't see your flowers here."
        if store.doc.teamGardens.contains(where: { $0.name == name }) { return "You're already in \(name)." }
        if !canJoin(name) {
            return "Free includes one team garden, and you're already growing one. With Bloom Pro you can join \(name) too, and as many gardens as you like."
        }
        // Several gardens can grow at once, so joining one keeps the others
        return preview
    }

    private func join(_ name: String) {
        navigator.pendingJoin = nil
        navigator.tab = .garden
        navigator.gardenSection = .together
        if let existing = store.doc.teamGardens.first(where: { $0.name == name }) {
            navigator.openTeamGarden = existing.id
            return
        }
        let garden = TeamGarden(name: name, startedAt: .now, host: "A friend")
        withAnimation { store.apply(.addTeamGarden(garden)) }
        navigator.openTeamGarden = garden.id
    }
}

extension View {
    /// Lists sit on Bloom's paper, with rows on the lighter card colour
    func bloomList() -> some View {
        listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .background(Color.paper)
            .listSectionSpacing(Layout.section - 8)
    }
}

/// A section title in the list, larger than iOS's small capitals so the page has room to breathe
struct SectionTitle: View {
    let text: String
    var trailing: String? = nil

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(text)
                .font(.title3.weight(.semibold))
                .foregroundStyle(Color.ink)
            Spacer()
            if let trailing {
                Text(trailing).font(.subheadline).foregroundStyle(Color.muted)
            }
        }
        .textCase(nil)
        .padding(.bottom, 4)
    }
}
