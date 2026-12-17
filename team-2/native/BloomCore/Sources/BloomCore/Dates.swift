import Foundation

/// Bloom's wording for dates and times, matching the web app's dates.ts. Always English, like the rest of the UI.
public enum BloomDates {
    public static let locale = Locale(identifier: "en_US")

    public static var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.locale = locale
        c.timeZone = .current
        return c
    }

    /// "YYYY-MM-DD" in the phone's own time zone
    public static func dayKey(_ date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    static func at(_ date: Date, hour: Int, minute: Int = 0) -> Date {
        calendar.date(bySettingHour: hour, minute: minute, second: 0, of: date) ?? date
    }

    /// Up to 4 am the person's day hasn't ended yet: at 1 am, "tomorrow morning" means in a few hours, not the
    /// morning after. Same rule as the web app's dates.ts.
    public static let lateNightEnds = 4

    public static func isLateNight(_ now: Date) -> Bool {
        calendar.component(.hour, from: now) < lateNightEnds
    }

    /// A reminder preset as a real time, always in the future
    public static func date(for preset: ReminderPreset, now: Date = .now) -> Date {
        let cal = calendar
        switch preset {
        case .tonight:
            let tonight = at(now, hour: 21)
            return tonight > now ? tonight : now.addingTimeInterval(60 * 60)
        case .tomorrow:
            // Late at night, the next morning is later today
            if isLateNight(now) { return at(now, hour: 9) }
            return at(cal.date(byAdding: .day, value: 1, to: now) ?? now, hour: 9)
        case .weekend:
            // Next Saturday 10 am, or today if it's Saturday before 10
            let weekday = cal.component(.weekday, from: now) // Sunday = 1 … Saturday = 7
            let daysUntilSaturday = (7 - weekday + 7) % 7
            var saturday = at(cal.date(byAdding: .day, value: daysUntilSaturday, to: now) ?? now, hour: 10)
            if saturday <= now { saturday = cal.date(byAdding: .day, value: 7, to: saturday) ?? saturday }
            return saturday
        }
    }

    /// What each quick reminder button says. It names the day it will actually ring, so late at night the buttons
    /// read "Today, 09:00" and "Today, 21:00" rather than "Tomorrow" and "Tonight".
    public static func label(for preset: ReminderPreset, now: Date = .now) -> String {
        let cal = calendar
        let today = cal.isDate(date(for: preset, now: now), inSameDayAs: now)
        switch preset {
        case .tonight:
            if at(now, hour: 21) <= now { return "In an hour" }
            return isLateNight(now) ? "Today, 21:00" : "Tonight, 21:00"
        case .tomorrow:
            return today ? "Today, 09:00" : "Tomorrow, 09:00"
        case .weekend:
            if today { return "Today, 10:00" }
            // On a Saturday after 10 it's the one a week away
            return cal.component(.weekday, from: now) == 7 ? "Next Saturday, 10:00" : "Saturday, 10:00"
        }
    }

    /// The quick reminders in time order: late at night "Today, 09:00" comes before "Today, 21:00"
    public static func presetsInOrder(now: Date = .now) -> [ReminderPreset] {
        ReminderPreset.allCases.sorted { date(for: $0, now: now) < date(for: $1, now: now) }
    }

    public static func time(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = locale
        // Bloom shows the 24-hour clock everywhere: "21:00"
        f.dateFormat = "HH:mm"
        return f.string(from: date)
    }

    /// "Today, 18:00", "Tomorrow, 09:00" or "Sun, Nov 15, 10:00"
    public static func when(_ date: Date, now: Date = .now) -> String {
        let cal = calendar
        if cal.isDate(date, inSameDayAs: now) { return "Today, \(time(date))" }
        if let tomorrow = cal.date(byAdding: .day, value: 1, to: now), cal.isDate(date, inSameDayAs: tomorrow) {
            return "Tomorrow, \(time(date))"
        }
        if let yesterday = cal.date(byAdding: .day, value: -1, to: now), cal.isDate(date, inSameDayAs: yesterday) {
            return "Yesterday, \(time(date))"
        }
        let f = DateFormatter()
        f.locale = locale
        f.dateFormat = "EEE, MMM d"
        return "\(f.string(from: date)), \(time(date))"
    }

    public static func daysSince(_ date: Date, now: Date = .now) -> Int {
        max(0, Int(floor(now.timeIntervalSince(date) / 86_400)))
    }

    public static func relativeDays(_ date: Date, now: Date = .now) -> String {
        switch daysSince(date, now: now) {
        case 0: return "today"
        case 1: return "yesterday"
        case let n: return "\(n) days ago"
        }
    }

    public static func greeting(_ now: Date = .now) -> String {
        let h = calendar.component(.hour, from: now)
        if h < 12 { return "Good morning" }
        if h < 18 { return "Good afternoon" }
        return "Good evening"
    }

    /// "Thursday, November 12"
    public static func longDay(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = locale
        f.dateFormat = "EEEE, MMMM d"
        return f.string(from: date)
    }

    /// The Sunday that starts the week `date` is in, matching the web calendar's S M T W T F S
    public static func weekStart(_ date: Date) -> Date {
        let cal = calendar
        let start = cal.startOfDay(for: date)
        let weekday = cal.component(.weekday, from: start)
        return cal.date(byAdding: .day, value: -(weekday - 1), to: start) ?? start
    }

    public static func days(ofWeekStarting start: Date) -> [Date] {
        (0..<7).compactMap { calendar.date(byAdding: .day, value: $0, to: start) }
    }
}
