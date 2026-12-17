import BloomCore
import SwiftUI

/// The week at the top of Today: swipe between weeks, tap a day to see its steps.
/// Today is filled in blue and the chosen day is shaded. A thin ring around a day fills in green as its steps get done.
struct WeekStrip: View {
    @Binding var selected: Date
    let activity: [String: DayActivity]
    let now: Date

    /// Weeks from this one: 0 is this week, -1 last week
    @State private var page = 0
    /// Grows with the text size, so large and accessibility sizes aren't cut off
    @ScaledMetric(relativeTo: .body) private var stripHeight: CGFloat = 78
    @Namespace private var selection
    private let pages = -26...12

    private var calendar: Calendar { BloomDates.calendar }

    private func days(for offset: Int) -> [Date] {
        let start = BloomDates.weekStart(now)
        let shifted = calendar.date(byAdding: .day, value: offset * 7, to: start) ?? start
        return BloomDates.days(ofWeekStarting: shifted)
    }

    private var monthTitle: String {
        let f = DateFormatter()
        f.locale = BloomDates.locale
        f.dateFormat = "MMMM yyyy"
        return f.string(from: days(for: page)[3])
    }

    private var showingToday: Bool { page == 0 && calendar.isDate(selected, inSameDayAs: now) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text(monthTitle)
                    .font(.headline)
                    .foregroundStyle(Color.ink)
                Spacer()
                if !showingToday {
                    Button("Today") {
                        withAnimation(.snappy) {
                            page = 0
                            selected = calendar.startOfDay(for: now)
                        }
                    }
                    .font(.subheadline.weight(.semibold))
                }
            }
            .padding(.horizontal, 4)

            TabView(selection: $page) {
                ForEach(pages, id: \.self) { offset in
                    HStack(spacing: 0) {
                        ForEach(days(for: offset), id: \.self) { day in
                            DayCell(
                                day: day,
                                isToday: calendar.isDate(day, inSameDayAs: now),
                                isSelected: calendar.isDate(day, inSameDayAs: selected),
                                activity: activity[BloomDates.dayKey(day)],
                                selection: selection
                            )
                            .frame(maxWidth: .infinity)
                            .onTapGesture {
                                withAnimation(.snappy) { selected = calendar.startOfDay(for: day) }
                            }
                        }
                    }
                    .tag(offset)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .frame(height: stripHeight)
        }
        .sensoryFeedback(.selection, trigger: selected)
    }
}

private struct DayCell: View {
    let day: Date
    let isToday: Bool
    let isSelected: Bool
    let activity: DayActivity?
    let selection: Namespace.ID
    @ScaledMetric(relativeTo: .body) private var size: CGFloat = 44

    private var letter: String {
        let f = DateFormatter()
        f.locale = BloomDates.locale
        f.dateFormat = "EEEEE"
        return f.string(from: day)
    }

    private var number: String { String(BloomDates.calendar.component(.day, from: day)) }

    private var spoken: String {
        let f = DateFormatter()
        f.locale = BloomDates.locale
        f.dateFormat = "EEEE, MMMM d"
        var text = f.string(from: day)
        if isToday { text = "Today, " + text }
        if let a = activity, !a.isEmpty { text += ", \(a.done.count) done, \(a.planned.count) planned" }
        return text
    }

    var body: some View {
        VStack(spacing: 8) {
            Text(letter)
                .font(.caption.weight(.semibold))
                .foregroundStyle(isToday ? Color.cobalt : Color.muted)
            ZStack {
                if let a = activity, !a.isEmpty {
                    Circle().stroke(Color.peri.opacity(0.45), lineWidth: 2.5)
                    Circle()
                        .trim(from: 0, to: a.progress)
                        .stroke(Color.leaf, style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                }
                // The soft circle that marks the chosen day slides from one day to the next
                if isSelected {
                    Circle()
                        .fill(Color.periSoft)
                        .padding(isToday ? 0 : 5)
                        .matchedGeometryEffect(id: "selected-day", in: selection)
                }
                if isToday {
                    Circle().fill(Color.cobalt).padding(5)
                }
                Text(number)
                    .font(.body.weight(isToday || isSelected ? .bold : .regular))
                    .monospacedDigit()
                    .foregroundStyle(isToday ? Color.onCobalt : Color.ink)
            }
            .frame(width: size, height: size)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
        .accessibilityAddTraits(isSelected ? [.isButton, .isSelected] : .isButton)
    }
}
