import Foundation

/// The demo garden, the same ideas and steps as the web's sample.ts, dated around `now` so it always looks lived in.
/// It only ever lives on this phone.
public func sampleGarden(now: Date = .now) -> GardenDocument {
    let cal = BloomDates.calendar
    func shift(_ days: Int, _ hour: Int, _ minute: Int = 0) -> Date {
        let day = cal.date(byAdding: .day, value: days, to: now) ?? now
        return cal.date(bySettingHour: hour, minute: minute, second: 0, of: day) ?? day
    }
    func daysAgo(_ n: Int, _ hour: Int = 10) -> Date { shift(-n, hour) }
    func today(_ hour: Int, _ minute: Int = 0) -> Date { shift(0, hour, minute) }
    func inDays(_ n: Int, _ hour: Int) -> Date { shift(n, hour) }

    func idea(_ id: String, _ title: String, _ note: String, _ color: PetalColor, _ status: IdeaStatus,
              created: Date, watered: Date, finished: Date? = nil, finishNote: String? = nil, flower: String? = nil) -> Idea {
        var i = Idea(id: id, title: title, note: note, color: color, createdAt: created)
        i.status = status
        if let flower { i.flower = flower }
        i.lastWateredAt = watered
        if let finished { i.finishedAt = finished; i.finishNote = finishNote }
        return i
    }

    let ideas = [
        idea("s-zine", "A tiny zine about my walks along the lake", "make a tiny zine about my walks along the lake, riso print maybe?", .cobalt, .growing, created: daysAgo(9), watered: daysAgo(1), flower: "lotus"),
        idea("s-cat", "Paint a portrait series of my cat", "paint my cat in gouache, maybe 4 small portraits", .butter, .growing, created: daysAgo(5), watered: today(9)),
        idea("s-riso", "Learn riso printing at the community studio", "learn to make riso prints at the community studio", .plum, .growing, created: daysAgo(4), watered: today(10), flower: "plum"),
        idea("s-knit", "Knit a scarf for Mia's birthday", "knit mia a scarf before her birthday in november", .blush, .growing, created: daysAgo(14), watered: daysAgo(3)),
        idea("s-site", "Personal portfolio website", "portfolio site with my design projects", .periwinkle, .growing, created: daysAgo(3), watered: daysAgo(3), flower: "orchid"),
        idea("s-bread", "Bake sourdough from scratch", "learn sourdough", .butter, .bloomed, created: daysAgo(40), watered: daysAgo(14), finished: daysAgo(14), finishNote: "First loaf came out flat but tasted great"),
        idea("s-books", "Read 3 books by Ursula K. Le Guin", "le guin reading list", .plum, .bloomed, created: daysAgo(60), watered: daysAgo(20), finished: daysAgo(20), finishNote: "The Dispossessed was the best one"),
        idea("s-5k", "Run my first 5K", "run a 5k by the end of summer", .cobalt, .bloomed, created: daysAgo(80), watered: daysAgo(30), finished: daysAgo(30), finishNote: "34 minutes, no walking"),
    ]

    func step(_ id: String, _ ideaId: String, _ text: String, _ source: StepSource,
              remind: Date? = nil, done: Date? = nil, created: Date? = nil) -> Step {
        var s = Step(id: id, ideaId: ideaId, text: text, source: source, createdAt: created ?? daysAgo(5), remindAt: remind)
        s.doneAt = done
        return s
    }

    var steps = [
        // Due today, still to do (one left over from yesterday)
        step("d1", "s-riso", "Email the studio about open hours", .you, remind: today(12), created: daysAgo(2)),
        step("d2", "s-cat", "Take 5 reference photos in the afternoon light", .bloom, remind: today(16), created: daysAgo(1)),
        step("d3", "s-zine", "Sketch the zine cover, 20 minutes", .you, remind: today(19), created: daysAgo(3)),
        step("d6", "s-knit", "Cast on and knit 10 rows", .you, remind: daysAgo(1, 21), created: daysAgo(6)),
        // Done today
        step("t1", "s-cat", "Buy a small sketchbook", .you, remind: today(9), done: today(9, 20)),
        // Coming up and open
        step("u1", "s-knit", "Choose the yarn colour with Mia's sister", .you, remind: inDays(1, 18)),
        step("u2", "s-site", "Write a two-line bio", .bloom, remind: inDays(3, 10)),
        step("o1", "s-riso", "Design a two-colour postcard", .you, created: daysAgo(1)),
        // Earlier progress, so plants have grown
        step("e1", "s-zine", "Collect 5 photos from this week's walks", .bloom, done: daysAgo(1)),
        step("e2", "s-zine", "Walk the north path with a camera", .you, done: daysAgo(4)),
        step("e3", "s-knit", "Pick a pattern and check I have the yarn", .bloom, done: daysAgo(9)),
        step("e4", "s-cat", "Watch one gouache tutorial", .bloom, done: daysAgo(3)),
        step("e5", "s-riso", "Find the studio's beginner workshop page", .bloom, done: daysAgo(2)),
    ]
    steps += (1...6).map { step("sb\($0)", "s-bread", "Feeding day \($0)", .you, done: daysAgo(20 - $0)) }
    steps += (1...3).map { step("sk\($0)", "s-books", "Finish book \($0)", .you, done: daysAgo(30 - $0 * 3)) }
    steps += ["Run 2K without stopping", "Run 3K", "Run 4K", "Sign up for the race", "Race day"].enumerated()
        .map { step("sr\($0.offset)", "s-5k", $0.element, .you, done: daysAgo(60 - $0.offset * 7)) }

    // Reminders that are already past count as delivered, so opening the demo doesn't fire a burst of notes
    for i in steps.indices where (steps[i].remindAt.map { $0 <= now }) == true { steps[i].notifiedAt = now }

    var doc = GardenDocument.empty(name: "Demo", account: ["joinedAt": .string(ISODate.string(now))])
    doc.ideas = ideas
    doc.steps = steps
    // One photo on the materials shelf, as on the web; the app puts the picture itself in the demo's folder
    var cat = Material(id: demoPhotoID, ideaId: "s-cat", name: "cat-reference.jpg", type: "image/jpeg", size: 278_671,
                       createdAt: today(9, 30), kind: .file)
    cat.tags = ["cat", "reference", "afternoon light"]
    doc.setMaterials([cat])
    return doc
}

/// The demo's photo, the same id as the web's DEMO_PHOTO
public let demoPhotoID = "s-mat-cat"
