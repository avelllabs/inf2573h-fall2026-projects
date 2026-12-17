import XCTest
@testable import BloomCore

final class GardenDocumentTests: XCTestCase {
    // A garden as the web app writes it, with things this app never touches: materials, a team garden,
    // AI credits, a home layout, an avatar, and an extra field on an idea and a step.
    let webGarden = """
    {"name":"Sylvia","data":{
      "ideas":[
        {"id":"i1","title":"Zine","note":"make a zine","color":"cobalt","status":"growing","createdAt":"2026-11-01T10:00:00.000Z","lastWateredAt":"2026-11-02T10:00:00.000Z","futureField":{"a":[1,2.5,null,true]}},
        {"id":"i2","title":"Bread","note":"","color":"teal","status":"bloomed","createdAt":"2026-10-01T10:00:00.000Z","lastWateredAt":"2026-10-03T10:00:00.000Z","finishedAt":"2026-10-03T10:00:00.000Z","finishNote":"Done"}
      ],
      "steps":[
        {"id":"s1","ideaId":"i1","text":"Sketch the cover","source":"bloom","suggestedBy":"gemini","createdAt":"2026-11-01T10:00:00.000Z","remindAt":"2026-11-20T21:00:00.000Z","doneAt":null,"notifiedAt":null,"order":3},
        {"id":"s2","ideaId":"i1","text":"Walk with a camera","source":"you","createdAt":"2026-11-01T10:00:00.000Z","remindAt":null,"doneAt":"2026-11-02T10:00:00.000Z","notifiedAt":null}
      ],
      "materials":[{"id":"m1","ideaId":"i1","name":"cat.jpg","type":"image/jpeg","size":278671,"createdAt":"2026-11-01T10:00:00.000Z","tags":["cat","light"]}],
      "settings":{"morningEnabled":true,"morningTime":"08:00","lastMorningShown":null,"aiCredits":{"month":"2026-11","used":2},
        "teamGarden":{"name":"Tuesday night club","startedAt":"2026-11-05T10:00:00.000Z","invited":["Mia"],"ideaIds":["i1"]},
        "home":[{"id":"garden","on":true}],"soundOff":false},
      "account":{"avatar":"data:image/jpeg;base64,AAAA","email":"me@example.test","joinedAt":"2026-10-15T10:00:00.000Z"}
    }}
    """

    func load() throws -> (GardenDocument, JSONValue) {
        let json = try JSONValue.decode(Data(webGarden.utf8))
        return (try GardenDocument(json: json), json)
    }

    func testAnUnchangedGardenGoesBackExactlyAsItCame() throws {
        let (doc, json) = try load()
        XCTAssertEqual(doc.json, json)
        XCTAssertEqual(try JSONValue.decode(doc.json.encoded()), json)
    }

    func testEditingOneStepLeavesEverythingElseAsItWas() throws {
        let (doc, json) = try load()
        let done = ISODate.parse(.string("2026-11-12T18:30:00.000Z"))!
        let edited = doc.applying([.setStepDone(stepId: "s1", doneAt: done)])

        // Only the step's doneAt and its idea's lastWateredAt changed
        guard case .object(var expected) = json, case .object(var data) = expected["data"]!,
              case .array(var steps) = data["steps"]!, case .object(var s1) = steps[0],
              case .array(var ideas) = data["ideas"]!, case .object(var i1) = ideas[0] else { return XCTFail("shape") }
        s1["doneAt"] = .string("2026-11-12T18:30:00.000Z")
        i1["lastWateredAt"] = .string("2026-11-12T18:30:00.000Z")
        steps[0] = .object(s1); ideas[0] = .object(i1)
        data["steps"] = .array(steps); data["ideas"] = .array(ideas)
        expected["data"] = .object(data)
        XCTAssertEqual(edited.json, .object(expected))
    }

    func testWholeNumbersStayWholeAndUnknownValuesSurvive() throws {
        let (doc, _) = try load()
        let text = String(decoding: try doc.json.encoded(), as: UTF8.self)
        XCTAssertTrue(text.contains("\"order\":3"))
        XCTAssertTrue(text.contains("\"size\":278671"))
        XCTAssertTrue(text.contains("2.5"))
        // An unknown colour reads as cobalt here but is written back unchanged
        XCTAssertEqual(doc.idea("i2")?.color, .cobalt)
        XCTAssertTrue(text.contains("\"color\":\"teal\""))
    }

    func testAGardenWithoutTheRequiredListsIsRefused() {
        XCTAssertThrowsError(try GardenDocument(json: .object(["name": .string("x"), "data": .object([:])])))
    }

    func testEditsAreAppliedAgainOnTopOfANewerCopyFromTheWeb() throws {
        let (base, _) = try load()
        let now = ISODate.parse(.string("2026-11-12T18:00:00.000Z"))!
        let idea = Idea(id: "i3", title: "Knit", note: "knit a scarf", color: .blush, createdAt: now)
        let step = Step(id: "s3", ideaId: "i3", text: "Pick yarn", source: .you, createdAt: now)
        let mine: [GardenEdit] = [.plant(idea, steps: [step]), .setStepDone(stepId: "s1", doneAt: now)]

        // Meanwhile the web renamed an idea and added a material
        var newer = base.applying([.rename(ideaId: "i2", title: "Sourdough")])
        guard case .object(var raw) = newer.json, case .object(var data) = raw["data"]!, case .array(var materials) = data["materials"]! else { return XCTFail() }
        materials.append(.object(["id": .string("m2"), "name": .string("notes")]))
        data["materials"] = .array(materials); raw["data"] = .object(data)
        newer = try GardenDocument(json: .object(raw))

        let merged = newer.applying(mine)
        XCTAssertEqual(merged.idea("i2")?.title, "Sourdough")
        XCTAssertEqual(merged.idea("i3")?.title, "Knit")
        XCTAssertNotNil(merged.steps.first { $0.id == "s1" }?.doneAt)
        XCTAssertEqual(merged.json["data"]?["materials"]?.array?.count, 2)
        // Applying the same edits twice doesn't plant the idea twice
        XCTAssertEqual(merged.applying(mine).ideas.count, merged.ideas.count)
    }

    func testNewIdeasAndStepsLookLikeTheWebOnes() {
        let now = ISODate.parse(.string("2026-11-12T18:00:00.000Z"))!
        let you = Step(ideaId: "i", text: "x", source: .you, createdAt: now, suggestedBy: .gemini)
        XCTAssertNil(you.raw["suggestedBy"], "only suggested steps say who suggested them")
        let bloom = Step(ideaId: "i", text: "x", source: .bloom, createdAt: now, suggestedBy: .rules)
        XCTAssertEqual(bloom.raw["suggestedBy"], .string("rules"))
        XCTAssertEqual(bloom.raw["doneAt"], .null)
        XCTAssertEqual(Idea(title: "t", note: "n", color: .plum, createdAt: now).raw["createdAt"], .string("2026-11-12T18:00:00.000Z"))
        XCTAssertEqual(newID().count, 36)
    }

    func testSettingsAndAccountEditsTouchOnlyTheirOwnFields() throws {
        let (doc, _) = try load()
        let edited = doc.applying([
            .setSoundOff(true),
            .setHome([HomeModule(id: .calendar, on: true), HomeModule(id: .garden, on: false)]),
            .setName("  Sylvia  "),
            .setEmail(""),
            .setAvatar(nil),
        ])
        XCTAssertTrue(edited.soundOff)
        XCTAssertEqual(edited.home.prefix(2).map(\.id), [.calendar, .garden])
        XCTAssertEqual(edited.home.count, HomeModuleID.allCases.count, "missing blocks are added back")
        XCTAssertEqual(edited.name, "Sylvia")
        XCTAssertNil(edited.accountEmail)
        XCTAssertEqual(edited.json["data"]?["account"]?["avatar"], .null)
        XCTAssertEqual(edited.json["data"]?["settings"]?["teamGarden"], doc.json["data"]?["settings"]?["teamGarden"])
        XCTAssertEqual(edited.json["data"]?["settings"]?["aiCredits"], doc.json["data"]?["settings"]?["aiCredits"])
    }

    func testATeamGardenRoundTripsAndLeavingRemovesIt() throws {
        let (doc, _) = try load()
        let start = ISODate.parse(.string("2026-11-01T10:00:00.000Z"))!
        let team = TeamGarden(name: "Studio friends", startedAt: start, invited: ["Mia"], ideaIds: ["i1"])
        XCTAssertTrue(team.youHost, "a garden started here is hosted by you")
        let joined = doc.applying([.setTeamGarden(team), .setCheered(["c-pod"])])
        XCTAssertEqual(joined.teamGarden, team)
        XCTAssertEqual(joined.cheered, ["c-pod"])
        XCTAssertEqual(team.days(now: ISODate.parse(.string("2026-11-16T10:00:00.000Z"))!), 16)
        let left = joined.applying([.setTeamGarden(nil)])
        XCTAssertNil(left.teamGarden)
        XCTAssertNil(left.json["data"]?["settings"]?["teamGarden"], "leaving removes the key, as the web does")
    }

    func testEditingATeamGardenKeepsFieldsTheWebAdded() throws {
        // The web's multi-garden work adds "members"; an edit here must not drop it (issue #22)
        let garden = webGarden.replacingOccurrences(of: #""invited":["Mia"],"ideaIds":["i1"]}"#,
                                                    with: #""invited":["Mia"],"ideaIds":["i1"],"members":["Noor","Mei"],"future":{"x":1}}"#)
        let doc = try GardenDocument(json: JSONValue.decode(Data(garden.utf8)))
        var team = try XCTUnwrap(doc.teamGarden)
        team.invited.append("Sam")
        team.name = "Tuesday club"
        let saved = doc.applying([.setTeamGarden(team)]).json["data"]?["settings"]?["teamGarden"]
        XCTAssertEqual(saved?["members"], .array([.string("Noor"), .string("Mei")]))
        XCTAssertEqual(saved?["future"]?["x"], doc.json["data"]?["settings"]?["teamGarden"]?["future"]?["x"])
        XCTAssertEqual(saved?["name"], .string("Tuesday club"))
        XCTAssertEqual(saved?["invited"], .array([.string("Mia"), .string("Sam")]))
    }

    func testSeveralTeamGardensGrowSideBySide() throws {
        let (doc, _) = try load()
        // An older garden with only settings.teamGarden reads as a list of one
        XCTAssertEqual(doc.teamGardens.map(\.name), ["Tuesday night club"])
        let start = ISODate.parse(.string("2026-11-20T10:00:00.123Z"))!
        let studio = TeamGarden(name: "Studio friends", startedAt: start, invited: ["Mia"])
        let two = doc.applying([.addTeamGarden(studio)])
        XCTAssertEqual(two.teamGardens.map(\.name), ["Tuesday night club", "Studio friends"])
        XCTAssertEqual(two.json["data"]?["settings"]?["teamGarden"]?["name"], .string("Tuesday night club"), "the first stays where the web reads it")
        XCTAssertEqual(two.json["data"]?["settings"]?["moreTeamGardens"]?.array?.count, 1)
        XCTAssertEqual(studio.id, "g1795168800123")
        // Adding the same garden again does nothing; an idea can be in both gardens
        var withIdea = studio
        withIdea.ideaIds = ["i1"]
        let both = two.applying([.addTeamGarden(studio), .updateTeamGarden(withIdea)])
        XCTAssertEqual(both.teamGardens.count, 2)
        XCTAssertEqual(both.teamGardens.map(\.ideaIds), [["i1"], ["i1"]])
        // The ids survive a save and a reload
        let reloaded = try GardenDocument(json: JSONValue.decode(both.json.encoded()))
        XCTAssertEqual(reloaded.teamGardens.map(\.id), both.teamGardens.map(\.id))
        // Leaving the first moves the next one up, and the extra key goes away
        let first = try XCTUnwrap(both.teamGardens.first)
        let left = both.applying([.removeTeamGarden(id: first.id)])
        XCTAssertEqual(left.teamGarden?.name, "Studio friends")
        XCTAssertNil(left.json["data"]?["settings"]?["moreTeamGardens"])
        let none = left.applying([.removeTeamGarden(id: withIdea.id)])
        XCTAssertTrue(none.teamGardens.isEmpty)
        XCTAssertNil(none.json["data"]?["settings"]?["teamGarden"])
    }

    func testGardenMembersRoundTripWithTheirActivity() throws {
        let (doc, _) = try load()
        let now = ISODate.parse(.string("2026-11-26T18:00:00.000Z"))!
        var team = try XCTUnwrap(doc.teamGardens.first)
        team.people = demoTeammates(now: now)
        let saved = try GardenDocument(json: JSONValue.decode(doc.applying([.updateTeamGarden(team)]).json.encoded()))
        let people = try XCTUnwrap(saved.teamGardens.first?.people)
        XCTAssertEqual(people.map(\.name), ["Sylvia", "Nora", "Wendy", "Esther"])
        XCTAssertEqual(people.first?.email, "sylvia@example.test")
        XCTAssertEqual(people.first?.days(now: now), 13, "joined 12 days ago, counting the first day")
        XCTAssertEqual(people.first?.flowers.count, 3)
        XCTAssertEqual(people[1].stepsThisWeek, 4)
        XCTAssertEqual(people.first?.avatarImage, "avatar-sylvia")
        XCTAssertEqual(people[1].avatarColor, .periwinkle)
        XCTAssertEqual(people[1].avatarImage, "avatar-nora")
        XCTAssertEqual(people[1].email, "nora@example.test")
        XCTAssertEqual(people.last?.email, "esther@example.test")
        XCTAssertEqual(people.last?.avatarImage, "avatar-esther")
        // Their flowers draw as plants, done steps and all
        let plant = try XCTUnwrap(people.first?.flowers.first?.plant)
        XCTAssertEqual(plant.steps.filter(\.isDone).count, 4)
        // Removing someone keeps everyone else; with nobody left the key goes away
        team.people.removeAll { $0.name == "Sylvia" }
        let one = saved.applying([.updateTeamGarden(team)])
        XCTAssertEqual(one.teamGardens.first?.people.map(\.name), ["Nora", "Wendy", "Esther"])
        team.people = []
        XCTAssertNil(one.applying([.updateTeamGarden(team)]).json["data"]?["settings"]?["teamGarden"]?["people"])
    }

    func testFreeHasOneTeamGardenOfSixAndProHasNoLimits() {
        XCTAssertTrue(canAddTeamGarden(isPro: false, have: 0))
        XCTAssertFalse(canAddTeamGarden(isPro: false, have: 1))
        XCTAssertTrue(canAddTeamGarden(isPro: true, have: 5))
        var team = TeamGarden(name: "Studio", startedAt: Date())
        team.people = Array(demoTeammates().prefix(2))
        team.invited = ["Mia", "Sam"]
        XCTAssertEqual(team.size, 5, "you, two members and two invited")
        XCTAssertTrue(canAddPerson(isPro: false, to: team))
        team.invited.append("Lee")
        XCTAssertEqual(team.size, 6)
        XCTAssertFalse(canAddPerson(isPro: false, to: team), "six is the most on Free")
        XCTAssertTrue(canAddPerson(isPro: true, to: team))
    }

    func testAGardenMadeNowKeepsItsIdAfterSaving() throws {
        let (doc, _) = try load()
        let made = TeamGarden(name: "Now", startedAt: Date())
        let saved = try GardenDocument(json: JSONValue.decode(doc.applying([.addTeamGarden(made)]).json.encoded()))
        XCTAssertTrue(saved.teamGardens.contains { $0.id == made.id })
    }

    func testDarkModeTextOnTheGardenPictureMeetsWCAG() {
        XCTAssertEqual(Contrast.ratio(0x000000, 0xFFFFFF), 21, accuracy: 0.01)
        // (dark paper, dark ink, dark ink2) for each look, as in Theme.swift. Over the palest pixel the picture
        // can have (white), under the night layer, both inks must still reach 4.5:1.
        let looks: [(UInt32, UInt32, UInt32)] = [(0x15151F, 0xECEBF7, 0xC3C2D6), (0x141814, 0xE8EDE6, 0xC0C9BD),
                                                 (0x1A1412, 0xF3E9E2, 0xD2C2B8), (0x17131F, 0xEFE9F7, 0xCBC2DC)]
        for (paper, ink, ink2) in looks {
            let night = Contrast.blend(paper, over: 0xFFFFFF, alpha: Contrast.darkScrim)
            XCTAssertGreaterThanOrEqual(Contrast.ratio(ink, night), Contrast.minimumForText)
            XCTAssertGreaterThanOrEqual(Contrast.ratio(ink2, night), Contrast.minimumForText)
            // The old look (the picture at half strength) failed this
            XCTAssertLessThan(Contrast.ratio(ink2, Contrast.blend(paper, over: 0xFFFFFF, alpha: 0.5)), Contrast.minimumForText)
        }
    }

    func testTheWeeklyReviewCountsThisWeeksStepsFromMonday() {
        let now = ISODate.parse(.string("2026-11-12T18:00:00.000Z"))!
        let doc = sampleGarden(now: now)
        let report = weeklyReport(ideas: doc.ideas, steps: doc.steps, start: mondayWeekStart(now))
        XCTAssertEqual(BloomDates.calendar.component(.weekday, from: report.start), 2, "weeks start on Monday")
        XCTAssertEqual(report.days.count, 7)
        XCTAssertEqual(report.days.map { $0.steps }.reduce(0, +), report.stepsDone)
        XCTAssertEqual(report.projects.map { $0.steps }.reduce(0, +), report.stepsDone)
        XCTAssertFalse(weeklySummary(report).isEmpty)
    }

    func testStartingOverClearsGardensButKeepsOtherSettingsAndTheAccount() throws {
        var (doc, _) = try load()
        doc = doc.applying([.setHome(defaultHome.reversed().map { HomeModule(id: $0.id, on: false) })])
        var team = TeamGarden(name: "Second", startedAt: Date())
        team.people = demoTeammates()
        let cleared = doc.applying([.addTeamGarden(team), .setCheered(["c-pod"]), .clearGarden])
        XCTAssertTrue(cleared.ideas.isEmpty)
        XCTAssertTrue(cleared.steps.isEmpty)
        XCTAssertEqual(cleared.materialCount, 0)
        XCTAssertTrue(cleared.teamGardens.isEmpty, "team gardens and their people go too")
        XCTAssertNil(cleared.json["data"]?["settings"]?["moreTeamGardens"])
        XCTAssertEqual(cleared.cheered, [])
        XCTAssertEqual(cleared.json["data"]?["settings"]?["aiCredits"], doc.json["data"]?["settings"]?["aiCredits"])
        XCTAssertNil(cleared.json["data"]?["settings"]?["home"], "Today's layout goes back to the default")
        XCTAssertEqual(cleared.home, defaultHome)
        XCTAssertEqual(cleared.json["data"]?["account"], doc.json["data"]?["account"])
    }

    func testAddingTheDemoTwiceStartsItFreshAndKeepsYourIdeas() throws {
        let (doc, _) = try load()
        let sample = sampleGarden(now: ISODate.parse(.string("2026-11-12T18:00:00.000Z"))!)
        let once = doc.applying([.addDemo(ideas: sample.ideas, steps: sample.steps)])
        let twice = once.applying([.addDemo(ideas: sample.ideas, steps: sample.steps)])
        XCTAssertEqual(twice.ideas.count, sample.ideas.count + 2)
        XCTAssertEqual(twice.steps.count, sample.steps.count + 2)
        XCTAssertNotNil(twice.idea("i1"))
    }

    func testResetGivesBackThisMonthsBreakdowns() throws {
        let (doc, _) = try load()
        let now = Date.now
        let used = doc.applying([.useBreakdown(now: now), .useBreakdown(now: now), .useBreakdown(now: now)])
        XCTAssertEqual(used.breakdownsLeft(now: now), freeMonthlyBreakdowns - 3)
        XCTAssertEqual(used.applying([.resetBreakdowns(now: now)]).breakdownsLeft(now: now), freeMonthlyBreakdowns)
    }

    func testCreditsCountThisMonthOnly() throws {
        let (doc, _) = try load()
        XCTAssertEqual(doc.breakdownsLeft(now: ISODate.parse(.string("2026-11-20T12:00:00.000Z"))!), freeMonthlyBreakdowns - 2)
        XCTAssertEqual(doc.breakdownsLeft(now: ISODate.parse(.string("2026-12-20T12:00:00.000Z"))!), freeMonthlyBreakdowns)
    }

    func testReorderKeepsTheSlotsTheStepsAlreadyHad() throws {
        let (doc, _) = try load()
        let reordered = doc.applying([.reorderSteps(["s2", "s1"])])
        XCTAssertEqual(reordered.steps.first { $0.id == "s2" }?.order, 3)
        XCTAssertEqual(reordered.steps.first { $0.id == "s1" }?.order, 4)
    }
}

final class GrowthTests: XCTestCase {
    let now = ISODate.parse(.string("2026-11-12T18:00:00.000Z"))!

    func testAPlantGrowsWithItsSteps() {
        var idea = Idea(id: "i", title: "t", note: "", color: .cobalt, createdAt: now)
        XCTAssertEqual(plantState(idea, steps: [], now: now).stage, .seed)
        var step = Step(ideaId: "i", text: "a", source: .you, createdAt: now)
        XCTAssertEqual(plantState(idea, steps: [step], now: now).stage, .sprout)
        step.doneAt = now
        XCTAssertEqual(plantState(idea, steps: [step], now: now), PlantState(stage: .bud, done: 1, resting: false))
        idea.status = .bloomed
        XCTAssertEqual(plantState(idea, steps: [step], now: now).label, "In bloom")
    }

    func testAWeekWithoutWaterAndItRests() {
        var idea = Idea(id: "i", title: "t", note: "", color: .cobalt, createdAt: now.addingTimeInterval(-30 * 86_400))
        idea.lastWateredAt = now.addingTimeInterval(-7 * 86_400)
        XCTAssertTrue(plantState(idea, steps: [], now: now).resting)
        idea.lastWateredAt = now.addingTimeInterval(-6 * 86_400)
        XCTAssertFalse(plantState(idea, steps: [], now: now).resting)
        idea.status = .bloomed
        idea.lastWateredAt = now.addingTimeInterval(-90 * 86_400)
        XCTAssertFalse(plantState(idea, steps: [], now: now).resting, "a finished flower never rests")
    }

    func testFlowerShapesMatchTheWeb() {
        // Values from the web's hash() in WaterPlant.tsx
        XCTAssertEqual(stableHash("s-zine"), 957317568)
        XCTAssertEqual(stableHash("s-cat"), 107643772)
        XCTAssertEqual(stableHash("s-5k"), 3470960)
        XCTAssertEqual(stableHash("8f14e45f-ceea-467f-a8f5-6b1c2a7f0c11"), 1004638125)
        XCTAssertEqual(stableHash("été"), 227742)
    }

    func testTheDemoGardenSortsIntoTodaysLists() {
        let doc = sampleGarden(now: now)
        let today = todaysSteps(ideas: doc.ideas, steps: doc.steps, now: now)
        XCTAssertEqual(Set(today.due.map(\.id)), ["d1", "d2", "d3", "d6"])
        XCTAssertEqual(today.doneToday.map(\.id), ["t1"])
        XCTAssertEqual(today.open.map(\.id), ["o1"])
        XCTAssertEqual(today.upcoming.map(\.id), ["u1", "u2"])
        XCTAssertEqual(doc.ideas.count, 8)
        XCTAssertEqual(doc.steps.count, 27)
        XCTAssertNil(doc.steps.first { $0.id == "u1" }?.notifiedAt)
        XCTAssertNotNil(doc.steps.first { $0.id == "d1" }?.notifiedAt, "past reminders count as delivered")
    }

    func testAnIdeasTimelineRunsFromPlantedToBloomed() {
        let doc = sampleGarden(now: now)
        let events = timeline(of: doc.idea("s-5k")!, steps: doc.steps)
        XCTAssertEqual(events.first?.kind, .planted)
        XCTAssertEqual(events.last?.kind, .bloomed)
        XCTAssertEqual(events.filter { $0.kind == .step }.map(\.text), ["Run 2K without stopping", "Run 3K", "Run 4K", "Sign up for the race", "Race day"])
        XCTAssertEqual(timeline(of: doc.idea("s-site")!, steps: doc.steps).count, 1, "nothing done yet, just planted")
    }

    func testTheWeekStripCountsPlannedAndDoneDays() {
        let doc = sampleGarden(now: now)
        let days = activityByDay(ideas: doc.ideas, steps: doc.steps)
        let today = days[BloomDates.dayKey(now)]
        XCTAssertEqual(today?.done.count, 1)
        XCTAssertEqual(today?.planned.count, 3)
        XCTAssertEqual(today?.progress ?? 0, 0.25, accuracy: 0.001)
        XCTAssertEqual(BloomDates.days(ofWeekStarting: BloomDates.weekStart(now)).count, 7)
        XCTAssertEqual(BloomDates.calendar.component(.weekday, from: BloomDates.weekStart(now)), 1)
    }

    func testNamesAreShortenedLikeOnTheWeb() {
        XCTAssertEqual(titleFrom("  make a tiny zine\nabout walks"), "Make a tiny zine")
        let long = "learn to bind a book by hand with linen thread and a bone folder this winter"
        let name = titleFrom(long)
        XCTAssertLessThanOrEqual(name.count, ideaNameMax)
        XCTAssertTrue(name.hasSuffix("…"))
        XCTAssertEqual(name, "Learn to bind a book by hand with linen thread…")
    }
}

final class DatesAndRulesTests: XCTestCase {
    func date(_ s: String) -> Date {
        let f = DateFormatter()
        f.locale = BloomDates.locale
        f.timeZone = .current
        f.dateFormat = "yyyy-MM-dd HH:mm"
        return f.date(from: s)!
    }

    func testRemindersAlwaysLandInTheFuture() {
        XCTAssertEqual(BloomDates.date(for: .tonight, now: date("2026-11-12 18:00")), date("2026-11-12 21:00"))
        XCTAssertEqual(BloomDates.date(for: .tonight, now: date("2026-11-12 22:00")), date("2026-11-12 23:00"))
        XCTAssertEqual(BloomDates.label(for: .tonight, now: date("2026-11-12 22:00")), "In an hour")
        XCTAssertEqual(BloomDates.date(for: .tomorrow, now: date("2026-11-12 18:00")), date("2026-11-13 09:00"))
        // Thursday → Saturday; Saturday after 10 → the next Saturday
        XCTAssertEqual(BloomDates.date(for: .weekend, now: date("2026-11-12 18:00")), date("2026-11-14 10:00"))
        XCTAssertEqual(BloomDates.date(for: .weekend, now: date("2026-11-14 08:00")), date("2026-11-14 10:00"))
        XCTAssertEqual(BloomDates.date(for: .weekend, now: date("2026-11-14 11:00")), date("2026-11-21 10:00"))
        // Late at night (before 4 am) tomorrow morning is later today, and the buttons name the day they ring
        XCTAssertEqual(BloomDates.date(for: .tomorrow, now: date("2026-11-22 01:30")), date("2026-11-22 09:00"))
        XCTAssertEqual(BloomDates.label(for: .tomorrow, now: date("2026-11-22 01:30")), "Today, 09:00")
        XCTAssertEqual(BloomDates.label(for: .tonight, now: date("2026-11-22 01:30")), "Today, 21:00")
        XCTAssertEqual(BloomDates.presetsInOrder(now: date("2026-11-22 01:30")), [.tomorrow, .tonight, .weekend])
        XCTAssertEqual(BloomDates.date(for: .tomorrow, now: date("2026-11-22 04:00")), date("2026-11-23 09:00"))
        XCTAssertEqual(BloomDates.label(for: .tomorrow, now: date("2026-11-22 04:00")), "Tomorrow, 09:00")
        XCTAssertEqual(BloomDates.label(for: .weekend, now: date("2026-11-14 08:00")), "Today, 10:00")
        XCTAssertEqual(BloomDates.label(for: .weekend, now: date("2026-11-14 11:00")), "Next Saturday, 10:00")
        XCTAssertEqual(BloomDates.label(for: .weekend, now: date("2026-11-22 01:30")), "Saturday, 10:00")
    }

    func testTimesReadLikeTheWeb() {
        let now = date("2026-11-12 18:00")
        XCTAssertEqual(BloomDates.when(date("2026-11-12 21:00"), now: now), "Today, 21:00")
        XCTAssertEqual(BloomDates.when(date("2026-11-13 09:00"), now: now), "Tomorrow, 09:00")
        XCTAssertEqual(BloomDates.when(date("2026-11-15 10:00"), now: now), "Sun, Nov 15, 10:00")
        XCTAssertEqual(BloomDates.when(date("2026-11-11 21:00"), now: now), "Yesterday, 21:00")
        XCTAssertEqual(BloomDates.greeting(now), "Good evening")
        XCTAssertEqual(BloomDates.relativeDays(date("2026-11-10 17:00"), now: now), "2 days ago")
    }

    func testRulesStandInForTheAI() {
        let zine = ruleSuggestion("make a tiny zine this weekend")
        XCTAssertEqual(zine.step, "Collect 5 photos or sketches for the first spread")
        XCTAssertEqual(zine.reminder, .weekend)
        XCTAssertEqual(zine.source, .rules)
        XCTAssertEqual(ruleSuggestion("make a zine", existing: ["Collect 5 photos or sketches for the first spread"]).step,
                       "Spend 20 minutes writing what 'done' looks like")
        XCTAssertEqual(rulePlan("learn sourdough").first, "Find one beginner lesson and do the first 30 minutes")
        XCTAssertEqual(rulePlan("something else").count, 4)
    }

    func testNotificationsCoverFutureRemindersAndTheMorningNote() {
        let now = date("2026-11-12 18:00")
        let doc = sampleGarden(now: now)
        let plan = planNotifications(doc, now: now)
        let reminders = plan.filter { $0.kind == .reminder }
        XCTAssertEqual(Set(reminders.map(\.id)), ["bloom-step-d3", "bloom-step-u1", "bloom-step-u2"])
        XCTAssertEqual(reminders.first?.title, "A small step for \"A tiny zine about my walks along the lake\"")
        XCTAssertEqual(reminders.first?.body, "Sketch the zine cover, 20 minutes · Today, 19:00")
        let morning = plan.first { $0.kind == .morning }
        XCTAssertEqual(morning?.at, date("2026-11-13 08:00"))
        XCTAssertNil(nextMorning("13:00", now: now), "only mornings")
        var quiet = doc
        quiet.morningEnabled = false
        XCTAssertNil(planNotifications(quiet, now: now).first { $0.kind == .morning })
    }
}

final class CreditsTests: XCTestCase {
    func testABreakdownIsCountedLikeTheWebDoes() throws {
        var doc = GardenDocument.empty(name: "Me")
        let nov = ISODate.parse(.string("2026-11-14T12:00:00.000Z"))!
        XCTAssertEqual(doc.breakdownsLeft(now: nov), freeMonthlyBreakdowns)
        GardenEdit.useBreakdown(now: nov).apply(to: &doc)
        GardenEdit.useBreakdown(now: nov).apply(to: &doc)
        XCTAssertEqual(doc.breakdownsLeft(now: nov), freeMonthlyBreakdowns - 2)
        XCTAssertEqual(doc.json["data"]?["settings"]?["aiCredits"]?["month"]?.string, "2026-11")
        XCTAssertEqual(doc.json["data"]?["settings"]?["aiCredits"]?["used"]?.number, 2)
        // A new month starts again from one
        let dec = ISODate.parse(.string("2026-12-02T12:00:00.000Z"))!
        GardenEdit.useBreakdown(now: dec).apply(to: &doc)
        XCTAssertEqual(doc.breakdownsLeft(now: dec), freeMonthlyBreakdowns - 1)
    }
}

final class MaterialTests: XCTestCase {
    func garden() throws -> GardenDocument {
        try GardenDocumentTests().load().0
    }

    func testTheWebsMaterialsReadWithTheirTags() throws {
        let doc = try garden()
        let photo = try XCTUnwrap(doc.materials.first)
        XCTAssertEqual(photo.name, "cat.jpg")
        XCTAssertEqual(photo.kind, .file)
        XCTAssertEqual(photo.mediaKind, .photo)
        XCTAssertEqual(photo.tags, ["cat", "light"])
        XCTAssertEqual(doc.materialTags, ["cat", "light"])
        XCTAssertEqual(doc.materialFileIDs, ["m1"])
    }

    func testANewMaterialGoesOnTopAndKeepsTheWebsFields() throws {
        var doc = try garden()
        let at = ISODate.parse(.string("2026-11-19T09:00:00.000Z"))!
        let memo = Material(id: "m2", ideaId: nil, name: "Voice memo · Nov 19, 09:00", type: "audio/mp4", size: 52_000,
                            createdAt: at, kind: .voice, note: "Ask Noor about the mic", duration: 12.4)
        GardenEdit.addMaterial(memo).apply(to: &doc)
        GardenEdit.addMaterial(memo).apply(to: &doc)
        XCTAssertEqual(doc.materials.map(\.id), ["m2", "m1"])
        XCTAssertEqual(doc.materials.first?.mediaKind, .audio)
        let text = String(decoding: try doc.json.encoded(), as: UTF8.self)
        XCTAssertTrue(text.contains("\"duration\":12"))
        XCTAssertTrue(text.contains("\"ideaId\":null"))
        // A voice memo has a file in storage; a note doesn't
        let note = Material(id: "m3", ideaId: "i1", name: "Note", type: "text/plain", size: 4, createdAt: at, kind: .note, note: "Blue")
        GardenEdit.addMaterial(note).apply(to: &doc)
        XCTAssertEqual(doc.materialFileIDs, ["m1", "m2"])
    }

    func testEditingAMaterialChangesOnlyThatMaterial() throws {
        var doc = try garden()
        let at = ISODate.parse(.string("2026-11-19T09:00:00.000Z"))!
        GardenEdit.addMaterial(Material(id: "n1", ideaId: nil, name: "Note", type: "text/plain", size: 1, createdAt: at, kind: .note, note: "")).apply(to: &doc)
        doc = doc.applying([
            .setMaterialNote(id: "n1", note: "Colours for the zine cover\nblue and pink"),
            .setMaterialTags(id: "m1", tags: ["cat"]),
            .fileMaterial(id: "n1", ideaId: "i1"),
        ])
        let note = try XCTUnwrap(doc.materials.first { $0.id == "n1" })
        XCTAssertEqual(note.name, "Colours for the zine cover")
        XCTAssertEqual(note.ideaId, "i1")
        XCTAssertEqual(doc.materials.first { $0.id == "m1" }?.tags, ["cat"])
        XCTAssertEqual(doc.materials.first { $0.id == "m1" }?.name, "cat.jpg")

        GardenEdit.fileMaterial(id: "n1", ideaId: nil).apply(to: &doc)
        GardenEdit.removeMaterial(id: "m1").apply(to: &doc)
        XCTAssertNil(doc.materials.first?.ideaId)
        XCTAssertEqual(doc.materials.map(\.id), ["n1"])
    }

    func testNamesTagsAndLimitsMatchTheWeb() {
        XCTAssertEqual(noteName("  "), "Note")
        XCTAssertEqual(noteName("A short note\nsecond line"), "A short note")
        XCTAssertEqual(noteName("Remember to ask the library about the long-term loan for the sewing machine"),
                       "Remember to ask the library about the…")
        XCTAssertEqual(cleanTag("  ##colour   reference "), "colour reference")
        XCTAssertTrue(MaterialLimits.canKeep(type: "image/jpeg", size: 2_000_000))
        XCTAssertFalse(MaterialLimits.canKeep(type: "image/jpeg", size: 30 * 1024 * 1024))
        XCTAssertTrue(MaterialLimits.canKeep(type: "video/mp4", size: 40 * 1024 * 1024))
        XCTAssertFalse(MaterialLimits.canKeep(type: "video/mp4", size: 60 * 1024 * 1024))
        XCTAssertFalse(MaterialLimits.canKeep(type: "application/zip", size: 10))
        XCTAssertEqual(mediaClock(65), "1:05")
    }
}

/// The same rules as the web's tests/flower-kinds.test.ts and tests/sky-lights.test.ts
final class FlowerTests: XCTestCase {
    private func idea(_ id: String, bloomed at: String? = nil, status: IdeaStatus? = nil) -> Idea {
        var raw: [String: JSONValue] = ["id": .string(id), "title": .string(id), "note": .string(""), "color": .string("cobalt"),
                                        "status": .string((status ?? (at == nil ? .growing : .bloomed)).rawValue),
                                        "createdAt": .string("2026-11-01T10:00:00.000Z"), "lastWateredAt": .string("2026-11-01T10:00:00.000Z")]
        if let at { raw["finishedAt"] = .string(at) }
        return Idea(raw: raw)
    }

    func testOlderIdeasKeepTheKindTheyAlwaysHad() {
        XCTAssertEqual(flowerOf(idea("s-cat")), "tulip") // the same as the web
        var lotus = idea("s-cat")
        lotus.flower = "lotus"
        XCTAssertEqual(flowerOf(lotus), "lotus")
        lotus.flower = "sunflower" // a kind this version doesn't know
        XCTAssertEqual(flowerOf(lotus), "tulip")
    }

    func testEachBloomFindsTheNextFlowerOldestFirst() {
        let ideas = [idea("b", bloomed: "2026-11-20T10:00:00.000Z"), idea("g"), idea("a", bloomed: "2026-11-10T10:00:00.000Z"), idea("c", status: .composted)]
        XCTAssertEqual(foundFlowers(ideas).map(\.kind), ["lotus", "plum"])
        XCTAssertEqual(foundFlowers(ideas).map(\.by.id), ["a", "b"])
        XCTAssertEqual(flowersToPlant(ideas), Flowers.first + ["lotus", "plum"])
        XCTAssertEqual(foundBy(ideas, ideaId: "b")?.kind, "plum")
        XCTAssertNil(foundBy(ideas, ideaId: "g"))
        XCTAssertEqual(pickFlower(ideas, random: { 0 }), "cosmos")
        XCTAssertEqual(pickFlower(ideas, random: { 0.999 }), "plum")
        let many = (0..<9).map { idea("i\($0)", bloomed: "2026-11-1\($0)T10:00:00.000Z") }
        XCTAssertEqual(flowersToPlant(many), Flowers.all)
        XCTAssertNil(foundBy(many, ideaId: "i8"))
    }

    func testTheDemoGardenFoundThreeFlowers() {
        let ideas = sampleGarden().ideas
        XCTAssertEqual(foundFlowers(ideas).map(\.kind), ["lotus", "plum", "orchid"])
        XCTAssertEqual(ideas.first { $0.id == "s-zine" }.map(flowerOf), "lotus")
    }

    func testTheSunAndMoonFollowTheTimeOfDay() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "America/Toronto")!
        func at(_ h: Int, _ m: Int = 0) -> Date { cal.date(from: DateComponents(year: 2026, month: 11, day: 25, hour: h, minute: m))! }
        let noon = skyLights(at: at(12), calendar: cal)
        XCTAssertEqual(noon.sun, SkyLight(x: 0.5, y: 0.3, opacity: 1))
        XCTAssertNil(noon.moon)
        let midnight = skyLights(at: at(0), calendar: cal)
        XCTAssertEqual(midnight.moon, SkyLight(x: 0.5, y: 0.3, opacity: 1))
        XCTAssertNil(midnight.sun)
        let morning = skyLights(at: at(8), calendar: cal).sun!, evening = skyLights(at: at(16), calendar: cal).sun!
        XCTAssertLessThan(morning.x, 0.5)
        XCTAssertGreaterThan(evening.x, 0.5)
        XCTAssertEqual(morning.y, evening.y)
        // at dusk both are up: the sun setting on the right, the moon rising on the left
        let dusk = skyLights(at: at(18), calendar: cal)
        XCTAssertGreaterThan(dusk.sun!.x, 0.85)
        XCTAssertLessThan(dusk.moon!.x, 0.15)
        XCTAssertEqual(skyLights(at: at(18, 15), calendar: cal).sun!.opacity, 0.5)
        XCTAssertNil(skyLights(at: at(18, 30), calendar: cal).sun)
        // the sky is never empty
        for minute in stride(from: 0, to: 24 * 60, by: 1) {
            let l = skyLights(at: at(minute / 60, minute % 60), calendar: cal)
            XCTAssertTrue((l.sun?.opacity ?? 0) >= 0.5 || (l.moon?.opacity ?? 0) >= 0.5, "minute \(minute)")
        }
        XCTAssertNotNil(skyLights(at: at(22), calendar: cal).moon)
    }
}

/// The morning note: encouraging, private, and a different line each day (the same as the web's today.ts)
final class MorningNoteTests: XCTestCase {
    func testTheNoteSaysHowManyStepsButNotWhatTheyAre() {
        let garden = sampleGarden()
        let cal = BloomDates.calendar
        let morning = cal.date(bySettingHour: 8, minute: 0, second: 0, of: .now)!
        let note = morningDigest(ideas: garden.ideas, steps: garden.steps, now: morning)
        XCTAssertEqual(note.title, "Good morning 🌱")
        XCTAssertTrue(note.body.contains("small step"))
        XCTAssertTrue(note.body.hasSuffix(morningLine(morning)))
        for step in morningSteps(ideas: garden.ideas, steps: garden.steps, now: morning) {
            XCTAssertFalse(note.body.contains(step.text), "the lock screen never names a step")
        }
        XCTAssertFalse(morningSteps(ideas: garden.ideas, steps: garden.steps, now: morning).isEmpty)
        XCTAssertLessThanOrEqual(morningSteps(ideas: garden.ideas, steps: garden.steps, now: morning).count, 3)
        // the note inside Bloom says the same number as the notification
        let n = morningCount(ideas: garden.ideas, steps: garden.steps, now: morning)
        XCTAssertTrue(note.body.hasPrefix(n == 1 ? "1 small step" : "\(n) small steps"))
        let empty = morningDigest(ideas: [], steps: [], now: morning)
        XCTAssertEqual(empty.body, "Your garden is resting today. Plant an idea whenever one comes to you.")
    }

    func testTheLineChangesEachDayAndNeverRepeatsWithinAWeek() {
        let cal = BloomDates.calendar
        let monday = cal.date(from: DateComponents(year: 2026, month: 11, day: 30, hour: 8))!
        let night = cal.date(from: DateComponents(year: 2026, month: 11, day: 30, hour: 23))!
        XCTAssertEqual(morningLine(monday), morningLine(night))
        let week = (0..<7).map { morningLine(cal.date(from: DateComponents(year: 2026, month: 12, day: 1 + $0, hour: 8))!) }
        XCTAssertEqual(Set(week).count, 7)
        // the same line as the web for the same day: 2026 * 372 + 12 * 31 + 1 = 754 045, and 754 045 % 7 = 6
        XCTAssertEqual(week[0], morningLines[(2026 * 372 + 12 * 31 + 1) % 7])
    }
}
