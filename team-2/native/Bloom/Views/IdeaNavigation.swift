import SwiftUI

/// Where to go when an idea is opened: its own page with the timeline (IdeaDetailView)
struct IdeaRoute: Hashable {
    let id: String
}

/// Opens an idea's page from anywhere inside a tab, for example from a step's long-press menu
struct OpenIdeaAction {
    let open: (String) -> Void
    func callAsFunction(_ ideaId: String) { open(ideaId) }
}

private struct OpenIdeaKey: EnvironmentKey {
    static let defaultValue: OpenIdeaAction? = nil
}

extension EnvironmentValues {
    var openIdea: OpenIdeaAction? {
        get { self[OpenIdeaKey.self] }
        set { self[OpenIdeaKey.self] = newValue }
    }
}

/// A tab's navigation stack that can push an idea's page, by a `NavigationLink(value: IdeaRoute)` or by `openIdea`
struct IdeaNavigationStack<Content: View>: View {
    /// The tab this stack belongs to, so an idea opened from a step's sheet opens on the tab you're looking at
    let tab: MainTabView.Tab
    @ViewBuilder let content: () -> Content
    @Environment(Navigator.self) private var navigator
    @State private var path = NavigationPath()

    var body: some View {
        NavigationStack(path: $path) {
            content()
                .navigationDestination(for: IdeaRoute.self) { IdeaDetailView(ideaId: $0.id) }
                .navigationDestination(for: MaterialsRoute.self) { _ in MaterialsView() }
                .navigationDestination(for: FlowersRoute.self) { _ in FlowersView() }
                .navigationDestination(for: TeamGardenRoute.self) { TeamGardenPage(gardenId: $0.id) }
        }
        .environment(\.openIdea, OpenIdeaAction { path.append(IdeaRoute(id: $0)) })
        .onChange(of: navigator.openIdeaHere) {
            guard let id = navigator.openIdeaHere, navigator.tab == tab else { return }
            navigator.openIdeaHere = nil
            path.append(IdeaRoute(id: id))
        }
    }
}
