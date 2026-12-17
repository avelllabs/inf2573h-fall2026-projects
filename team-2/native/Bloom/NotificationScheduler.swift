import BloomCore
import Foundation
import Observation
import UserNotifications

/// Keeps iOS's waiting notifications in step with the garden: one per future step reminder and the morning note,
/// worked out by BloomCore's planNotifications (the same plan as the web's reminder-schedule.ts).
/// Only notifications Bloom made (ids "bloom-step-…" and "bloom-morning") are touched, and only once the
/// person has allowed notifications; it never asks on its own except right after they set a reminder.
@MainActor
final class NotificationScheduler: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationScheduler()

    private let center = UNUserNotificationCenter.current()
    private var pending: Task<Void, Never>?

    /// The idea a tapped notification belongs to; MainTabView opens it
    @ObservationIgnored var onOpenIdea: ((String) -> Void)?
    /// A tapped morning note goes to Today
    @ObservationIgnored var onOpenToday: (() -> Void)?

    /// Re-plans shortly after a change, so a burst of edits only schedules once
    func sync(_ doc: GardenDocument?) {
        pending?.cancel()
        pending = Task {
            try? await Task.sleep(for: .milliseconds(600))
            guard !Task.isCancelled else { return }
            await apply(doc)
        }
    }

    private func apply(_ doc: GardenDocument?) async {
        let settings = await center.notificationSettings()
        let allowed = [.authorized, .provisional, .ephemeral].contains(settings.authorizationStatus)
        let waiting = await center.pendingNotificationRequests()
        let mine = waiting.map(\.identifier).filter { $0.hasPrefix(reminderPrefix) || $0 == morningNotificationID }
        let plan = (doc != nil && allowed) ? planNotifications(doc!) : []

        // Remove what's no longer planned or has changed; add what's new. Same id = same step, so no duplicates.
        let planned = Dictionary(plan.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let current = Dictionary(waiting.map { ($0.identifier, $0) }, uniquingKeysWith: { a, _ in a })
        let stale = mine.filter { id in
            guard let p = planned[id], let c = current[id] else { return true }
            return c.content.title != p.title || c.content.body != p.body || (c.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate() != p.at
        }
        if !stale.isEmpty { center.removePendingNotificationRequests(withIdentifiers: stale) }
        let keep = Set(mine).subtracting(stale)
        for item in plan where !keep.contains(item.id) {
            let content = UNMutableNotificationContent()
            content.title = item.title
            content.body = item.body
            content.sound = .default
            content.userInfo = ["kind": item.kind.rawValue, "ideaId": item.ideaId ?? ""]
            let parts = BloomDates.calendar.dateComponents([.year, .month, .day, .hour, .minute, .second], from: item.at)
            let trigger = UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
            try? await center.add(UNNotificationRequest(identifier: item.id, content: content, trigger: trigger))
        }
    }

    /// The first time someone sets a reminder, ask once (and remember that Bloom asked, in the shared garden as the web does)
    func askIfNeeded(store: GardenStore) {
        Task {
            let status = await center.notificationSettings().authorizationStatus
            guard status == .notDetermined else { return }
            _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge])
            if !store.doc.notifyAsked { store.apply(.setNotifyAsked) }
            sync(store.notificationGarden)
        }
    }

    // MARK: UNUserNotificationCenterDelegate

    /// Bloom's own notifications show as banners even while Bloom is open
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                            withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        completionHandler([.banner, .list, .sound])
    }

    /// Tapping a notification brings Bloom up: a reminder opens its idea, the morning note opens Today.
    /// iOS may call this off the main thread (also when the tap launches Bloom), so the work hops to the main
    /// thread and iOS is told straight away that the tap was handled; an unanswered tap can end the app.
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
                                            withCompletionHandler completionHandler: @escaping () -> Void) {
        let ideaId = response.notification.request.content.userInfo["ideaId"] as? String ?? ""
        DispatchQueue.main.async {
            MainActor.assumeIsolated {
                let scheduler = NotificationScheduler.shared
                if !ideaId.isEmpty { scheduler.openIdea(ideaId) } else { scheduler.openToday() }
            }
        }
        completionHandler()
    }

    /// A tap that arrives before the tabs are on screen is kept until MainTabView is ready for it
    private var waitingIdea: String?
    private var waitingToday = false

    func openIdea(_ id: String) {
        if let onOpenIdea { onOpenIdea(id) } else { waitingIdea = id }
    }

    func openToday() {
        if let onOpenToday { onOpenToday() } else { waitingToday = true }
    }

    /// Called by MainTabView once it has set the handlers
    func deliverWaiting() {
        if let id = waitingIdea { waitingIdea = nil; onOpenIdea?(id) }
        if waitingToday { waitingToday = false; onOpenToday?() }
    }
}
