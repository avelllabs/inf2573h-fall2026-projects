import Foundation

/// Which notifications Bloom should have waiting on the phone, worked out from the garden alone.
/// The same plan as the web's reminder-schedule.ts; the app compares it with what iOS has and fixes the difference.
public struct PlannedNotification: Equatable, Sendable {
    public enum Kind: String, Sendable { case reminder, morning }
    public let id: String
    public let kind: Kind
    public let title: String
    public let body: String
    public let at: Date
    /// The idea a reminder belongs to, so tapping it opens that idea
    public let ideaId: String?
}

/// iOS keeps at most 64 waiting notifications per app; leave room for the morning note
public let maxReminders = 60
public let morningNotificationID = "bloom-morning"
public let reminderPrefix = "bloom-step-"

/// The next time the morning note is due. Only mornings count, matching the in-app note that shows before noon.
public func nextMorning(_ time: String, now: Date) -> Date? {
    let parts = time.split(separator: ":").compactMap { Int($0) }
    guard parts.count == 2, (0..<12).contains(parts[0]), (0..<60).contains(parts[1]) else { return nil }
    let cal = BloomDates.calendar
    guard var at = cal.date(bySettingHour: parts[0], minute: parts[1], second: 0, of: now) else { return nil }
    if at <= now { at = cal.date(byAdding: .day, value: 1, to: at) ?? at }
    return at
}

public func planNotifications(_ doc: GardenDocument, now: Date = .now) -> [PlannedNotification] {
    let ideas = Dictionary(doc.ideas.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    var plan: [PlannedNotification] = doc.steps
        .compactMap { step -> (Step, Date)? in
            guard !step.isDone, let at = step.remindAt, at > now, ideas[step.ideaId]?.status == .growing else { return nil }
            return (step, at)
        }
        .sorted { $0.1 < $1.1 }
        .prefix(maxReminders)
        .map { step, at in
            let title = "A small step for \"\(ideas[step.ideaId]?.title ?? "your idea")\""
            // The time is fixed when it's scheduled, so the body says the time relative to the moment it arrives
            let body = "\(step.text) · \(BloomDates.when(at, now: at))"
            return PlannedNotification(id: reminderPrefix + step.id, kind: .reminder, title: title, body: body, at: at, ideaId: step.ideaId)
        }
    if doc.morningEnabled, let at = nextMorning(doc.morningTime, now: now) {
        let digest = morningDigest(ideas: doc.ideas, steps: doc.steps, now: at)
        plan.append(PlannedNotification(id: morningNotificationID, kind: .morning, title: digest.title, body: digest.body, at: at, ideaId: nil))
    }
    return plan
}
