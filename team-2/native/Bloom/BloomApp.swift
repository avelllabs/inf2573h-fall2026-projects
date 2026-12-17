import BloomCore
import SwiftUI
import UserNotifications

@main
struct BloomApp: App {
    @State private var store = GardenStore()
    @State private var theme = ThemeStore.shared
    @State private var pro = ProStore.shared

    init() {
        BloomFont.registerFonts()
        Appearance.apply()
        UNUserNotificationCenter.current().delegate = NotificationScheduler.shared
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .environment(theme)
                .environment(pro)
                .tint(.cobalt)
                .task { await pro.start() }
                // A garden invite: bloom://join?garden=<name>, opened from the web page an invite link goes to
                .onOpenURL { url in
                    // From the home-screen widgets: bloom://plant opens the Plant sheet, bloom://garden the Garden
                    if url.scheme == "bloom", url.host == "plant" { Navigator.shared.pendingPlant = true; return }
                    if url.scheme == "bloom", url.host == "garden" {
                        Navigator.shared.gardenSection = nil
                        Navigator.shared.tab = .garden
                        return
                    }
                    guard let garden = JoinLink.garden(from: url) else { return }
                    let navigator = Navigator.shared
                    navigator.pendingJoin = garden
                    navigator.tab = .garden
                    navigator.gardenSection = .together
                }
        }
    }
}



struct RootView: View {
    @Environment(GardenStore.self) private var store
    @Environment(ThemeStore.self) private var theme
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        Group {
            switch store.session {
            case .signedOut: EntryView()
            case .demo, .cloud: MainTabView()
            }
        }
        // A new look rebuilds every view, so every colour (Canvas drawings included) redraws in it
        .id(theme.look)
        // The entry screen's cobalt reaches under the status bar, so its clock and battery are white there.
        // Everywhere else Bloom follows Light / Dark / Match system from You → Theme.
        .preferredColorScheme(store.session == .signedOut ? .dark : theme.appearance.scheme)
        .animation(.easeInOut(duration: 0.25), value: store.session)
        .onChange(of: store.session) { _, session in
            if session == .signedOut { SoundEngine.shared.setAmbient(false) }
        }
        // Coming back to Bloom picks up anything changed on the web meanwhile
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await store.refreshFromCloud() } }
        }
    }
}

/// Values set at build time from Base.xcconfig and each person's Config.xcconfig
enum AppConfig {
    private static func value(_ key: String) -> String {
        let raw = Bundle.main.object(forInfoDictionaryKey: key) as? String ?? ""
        return raw.contains("$(") ? "" : raw.trimmingCharacters(in: .whitespaces)
    }

    static var siteHost: String { value("BloomSiteHost").isEmpty ? "inf2573-group-two.vercel.app" : value("BloomSiteHost") }
    static var site: URL { URL(string: "https://\(siteHost)")! }
    static var supabaseHost: String { value("BloomSupabaseHost") }
    static var supabaseKey: String { value("BloomSupabaseKey") }
    static var cloudConfigured: Bool { !supabaseHost.isEmpty && !supabaseKey.isEmpty }
}
