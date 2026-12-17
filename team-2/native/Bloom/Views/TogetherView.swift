import BloomCore
import Charts
import SwiftUI

/// Garden → Together: the web's Community page. Team up on one garden with friends, cheer them on, and look back
/// on your week. Team gardens are a prototype here as on the web: the teammates are samples (labelled so) and no
/// invites are sent. Several gardens can grow at once: a card for each, tap one to open it, and start another any
/// time. They're saved in settings.teamGarden (the first, which the web reads) and settings.moreTeamGardens; cheers in
/// settings.cheered. The weekly review is real, worked out from the steps you finished.
struct TogetherView: View {
    @Environment(GardenStore.self) private var store
    @Environment(Navigator.self) private var navigator
    @Environment(ProStore.self) private var pro
    /// Bloom Pro, offered only when someone asks for more than Free includes
    @State private var upgrading = false
    /// The garden that's full on Free, when someone tries to add a seventh person
    @State private var fullGarden: TeamGarden?
    @State private var gardenName = ""
    /// The garden that's open; none shows every garden as a card
    @State private var openId: String?
    @State private var confirmingLeave = false
    @State private var shareImage: Image?
    @Environment(\.openIdea) private var openIdea
    /// The invite sheet for the open garden (from its + button)
    @State private var inviting = false
    /// A person's profile in the open garden: a member, or someone invited who hasn't joined
    @State private var viewing: GardenFriend?
    /// A teammate's flower, opened to see how it's going
    @State private var peeking: SampleFlower?
    @State private var renaming = false
    @State private var newName = ""
    /// Set when the garden has just been made here, so it grows in with a little celebration
    @State private var justMade = false
    @State private var celebrate = 0
    @State private var showAllActivity = false
    @State private var openFlower: TeamFlower?

    private var gardens: [TeamGarden] { store.doc.teamGardens }
    private var openGarden: TeamGarden? { openId.flatMap { id in gardens.first { $0.id == id } } }

    var body: some View {
        VStack(alignment: .leading, spacing: Layout.section) {
            if let team = openGarden {
                Button { withAnimation(.snappy) { openId = nil } } label: {
                    Label(gardens.count > 1 ? "All \(gardens.count) gardens" : "Your gardens", systemImage: "chevron.left")
                        .font(.subheadline.weight(.semibold))
                        .tapArea(12)
                }
                .buttonStyle(.plain)
                .foregroundStyle(Color.cobalt)
                teamSection(team)
            } else if gardens.isEmpty {
                invite
            } else {
                gardenList
            }
            // The week in detail belongs to one garden, so it shows once that garden is open, not on the list
            if let team = openGarden { WeeklyReviewCard(team: team) }
        }
        .sensoryFeedback(.success, trigger: store.doc.cheered.count)
        .sensoryFeedback(.success, trigger: celebrate)
        .sheet(isPresented: $upgrading) { ProPaywall() }
        .alert("\(fullGarden?.name ?? "This garden") has \(freeTeamSize) people",
               isPresented: Binding(get: { fullGarden != nil }, set: { if !$0 { fullGarden = nil } })) {
            Button("See Bloom Pro") { upgrading = true }
            Button("Not now", role: .cancel) {}
        } message: {
            Text("Free gardens hold up to \(freeTeamSize) people, you included. Bloom Pro has no limit.")
        }
        .onAppear(perform: openRequested)
        .onChange(of: navigator.openTeamGarden) { openRequested() }
    }

    /// A garden another page asked to open (one just joined from an invite)
    private func openRequested() {
        guard let id = navigator.openTeamGarden else { return }
        navigator.openTeamGarden = nil
        withAnimation(.snappy) { openId = id }
    }

    // MARK: Every garden

    private var gardenList: some View {
        VStack(alignment: .leading, spacing: 14) {
            CardTitle(title: gardens.count == 1 ? "Your garden together" : "Your \(gardens.count) gardens together", detail: nil)
            ForEach(gardens, id: \.id) { team in
                Button { withAnimation(.snappy) { openId = team.id } } label: { gardenCard(team) }
                    .buttonStyle(.plain)
            }
            startAnother
        }
    }

    private func gardenCard(_ team: TeamGarden) -> some View {
        let planted = store.ideas.filter { $0.status != .composted && team.ideaIds.contains($0.id) }
        let theirs = team.people.flatMap(\.flowers)
        let total = planted.count + theirs.count
        let inBloom = planted.filter { $0.status == .bloomed }.count + theirs.filter { $0.status == .bloomed }.count
        // The name and counts sit above the picture on the card colour, never over the sky or the flowers
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(team.name).font(BloomFont.hand(26, relativeTo: .title3)).foregroundStyle(Color.ink)
                    Text("\(total) \(total == 1 ? "flower" : "flowers") · \(inBloom) bloomed")
                        .font(.subheadline).foregroundStyle(Color.ink2)
                }
                Spacer(minLength: 8)
                // Who's in it, at a glance
                HStack(spacing: -10) {
                    ForEach(team.people.prefix(4)) { person in
                        PersonAvatar(name: person.name, size: 30, emoji: person.avatarEmoji, image: person.avatarImage, color: person.avatarColor)
                            .overlay(Circle().stroke(Color.card, lineWidth: 2))
                    }
                }
                Image(systemName: "chevron.right").font(.subheadline.weight(.semibold)).foregroundStyle(Color.muted)
            }
            .padding(.horizontal, 18)
            .padding(.vertical, 14)
            GardenScene(ideas: planted + theirs.map(\.plant.idea), state: { Self.memberState($0, team) ?? store.state(of: $0) }, height: 140)
        }
        .background(Color.card)
        .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
        .riso()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(team.name): \(total) flowers, \(inBloom) bloomed. Open garden.")
        .accessibilityAddTraits(.isButton)
    }

    private var startAnother: some View {
        VStack(alignment: .leading, spacing: 10) {
            if canAddTeamGarden(isPro: pro.isPro, have: gardens.count) {
                Text("Start another garden").font(.headline).foregroundStyle(Color.ink)
                Text("Each garden can have different friends. One idea can grow in more than one.")
                    .font(.footnote).foregroundStyle(Color.muted)
                nameField
            } else {
                // Free includes one team garden; a locked card where the next one would go opens Bloom Pro
                lockedGardenCard
            }
        }
        .padding(.top, 6)
    }

    /// An empty, dashed garden card with a small Pro tag: another garden could grow here, with Bloom Pro
    private var lockedGardenCard: some View {
        Button { upgrading = true } label: {
            HStack(spacing: 12) {
                Image(systemName: "plus")
                    .font(.body.weight(.semibold))
                    .foregroundStyle(Color.cobalt)
                    .frame(width: 36, height: 36)
                    .background(Color.periSoft, in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    Text("Start another garden").font(.headline).foregroundStyle(Color.ink)
                    Text("Grow with a different group").font(.subheadline).foregroundStyle(Color.ink2)
                }
                Spacer(minLength: 8)
                HStack(spacing: 3) {
                    Image(systemName: "sparkles").imageScale(.small)
                    Text("Pro")
                }
                .font(.caption.weight(.semibold))
                .foregroundStyle(Color.ai)
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(Color.aiSoft, in: Capsule())
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(Color.muted.opacity(0.55), style: StrokeStyle(lineWidth: 1.5, dash: [6, 5])))
            .contentShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Start another garden, with Bloom Pro")
        .accessibilityHint("Free includes one team garden of up to \(freeTeamSize) people")
    }

    private var nameField: some View {
        HStack(spacing: 10) {
            TextField("Name your garden", text: $gardenName)
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
                .background(Color.card, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                .submitLabel(.done)
                .onSubmit(createGarden)
            Button("Create garden", action: createGarden)
                .buttonStyle(.borderedProminent)
                .disabled(gardenName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
    }

    // MARK: No team yet

    private var invite: some View {
        VStack(alignment: .leading, spacing: 14) {
            GardenScene(ideas: Array(store.ideas.filter { $0.status == .growing }.prefix(3)), state: { store.state(of: $0) }, height: 170)
            Text("Grow a garden together").font(.title3.weight(.semibold)).foregroundStyle(Color.ink)
            Text("Team up with friends on one shared garden. Everyone's flowers grow side by side, and you can cheer each other on.")
                .foregroundStyle(Color.ink2)
                .fixedSize(horizontal: false, vertical: true)
            nameField
        }
    }

    private func createGarden() {
        let name = String(gardenName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(40))
        guard !name.isEmpty else { return }
        guard canAddTeamGarden(isPro: pro.isPro, have: gardens.count) else { upgrading = true; return }
        justMade = true
        let garden = TeamGarden(name: name, startedAt: .now)
        withAnimation(.spring(response: 0.5, dampingFraction: 0.8)) {
            store.apply(.addTeamGarden(garden))
            openId = garden.id
        }
        gardenName = ""
        // Once the flowers are up: a ring of petals and two bright notes
        Task {
            try? await Task.sleep(for: .milliseconds(650))
            celebrate += 1
            SoundEffects.play(.cheer, enabled: !store.doc.soundOff)
        }
    }

    // MARK: The team garden

    @ViewBuilder
    private func teamSection(_ team: TeamGarden) -> some View {
        let mine = store.ideas.filter { $0.status != .composted }
        let planted = mine.filter { team.ideaIds.contains($0.id) }
        let notPlanted = mine.filter { !team.ideaIds.contains($0.id) }
        let theirs = team.people.flatMap(\.flowers)
        let total = planted.count + theirs.count
        let inBloom = planted.filter { $0.status == .bloomed }.count + theirs.filter { $0.status == .bloomed }.count
        let sceneIdeas = planted + theirs.map(\.plant.idea)

        VStack(alignment: .leading, spacing: 14) {
            ZStack(alignment: .topLeading) {
                // Tap the garden to walk into it: everyone's flowers, growing and bloomed, as in your own garden
                NavigationLink(value: TeamGardenRoute(id: team.id)) {
                    GardenScene(ideas: sceneIdeas, state: { Self.memberState($0, team) ?? store.state(of: $0) }, height: 250, growIn: justMade)
                        .overlay { PetalBurst(color: Color.blushDeep, trigger: celebrate).offset(y: 10) }
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Open \(team.name), with everyone's flowers")
                VStack(alignment: .leading, spacing: 2) {
                    Text(team.name).font(BloomFont.hand(26, relativeTo: .title2)).foregroundStyle(Color.ink)
                    Text("\(total) \(total == 1 ? "flower" : "flowers") together, \(inBloom) bloomed")
                        .font(.subheadline).foregroundStyle(Color.ink2)
                }
                .padding(.leading, 20)
                .padding(.top, 16)
            }
            .overlay(alignment: .topTrailing) {
                if let shareImage {
                    ShareLink(item: shareImage, preview: SharePreview(team.name, image: shareImage)) {
                        Image(systemName: "square.and.arrow.up")
                            .font(.body.weight(.semibold))
                            .foregroundStyle(Color.cobalt)
                            .frame(width: 40, height: 40)
                            .background(Color.card, in: Circle())
                    }
                    .accessibilityLabel("Share a picture of \(team.name)")
                    .padding(12)
                }
            }
            .overlay(alignment: .bottomTrailing) {
                // Open the garden as a full page
                NavigationLink(value: TeamGardenRoute(id: team.id)) {
                    Image(systemName: "arrow.up.left.and.arrow.down.right")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(Color.cobalt)
                        .frame(width: 40, height: 40)
                        .background(Color.card, in: Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("See the whole garden")
                .padding(12)
            }
            .riso()

            Text("Team gardens are a preview: invites open Bloom, but friends' flowers don't show here yet.")
                .font(.footnote).foregroundStyle(Color.muted)

        }
        .task(id: "\(team.name)-\(planted.count)-\(inBloom)") {
            shareImage = renderShare(team: team, ideas: sceneIdeas, total: total, inBloom: inBloom)
        }

        if team.youHost, !team.requests.isEmpty { requests(team) }

        members(team)

        // Everyone's flowers in one list, the most recently worked on first; five at a time
        let activity = (planted.map { Activity.mine($0, at: lastActive($0)) }
            + team.people.flatMap { person in person.flowers.map { Activity.theirs(person, $0, at: $0.activeAt ?? person.joinedAt) } })
            .sorted { $0.at > $1.at }
        let shown = showAllActivity ? activity : Array(activity.prefix(5))

        VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "Recent activity", detail: nil)
            VStack(spacing: 0) {
                ForEach(Array(shown.enumerated()), id: \.element.id) { index, item in
                    if index > 0 { Divider().padding(.leading, 76) }
                    switch item {
                    case .mine(let idea, _):
                        let state = store.state(of: idea)
                        // Swipe left to take it out of the garden; tap to open the idea and its steps
                        SwipeToRemove(label: "Remove \"\(idea.title)\" from \(team.name)", onTap: { openIdea?(idea.id) }) {
                            var changed = team
                            changed.ideaIds.removeAll { $0 == idea.id }
                            withAnimation { store.apply(.updateTeamGarden(changed)) }
                        } content: {
                            row(plant: PlantView(idea: idea, state: state, width: 40), title: idea.title, who: "You",
                                detail: "", sample: false) {
                                Image(systemName: "chevron.right").font(.subheadline.weight(.semibold)).foregroundStyle(Color.muted)
                            }
                        }
                        .accessibilityAction(named: "Open idea") { openIdea?(idea.id) }
                    case .theirs(let person, let flower, _):
                        let plant = flower.plant
                        row(plant: PlantView(idea: plant.idea, state: plantState(plant.idea, steps: plant.steps), width: 40),
                            title: flower.title, who: person.name,
                            detail: "",
                            sample: false) {
                            cheerButton(id: flower.id, base: flower.cheers, who: person.name)
                        }
                        .contentShape(Rectangle())
                        .onTapGesture { openFlower = TeamFlower(person: person, flower: flower) }
                        .accessibilityAction(named: "Open \(flower.title)") { openFlower = TeamFlower(person: person, flower: flower) }
                    }
                }
                if activity.count > 5 {
                    Divider().padding(.horizontal, 16)
                    Button {
                        withAnimation(.snappy) { showAllActivity.toggle() }
                    } label: {
                        Label(showAllActivity ? "Show less" : "Show \(activity.count - 5) more",
                              systemImage: showAllActivity ? "chevron.up" : "chevron.down")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(Color.cobalt)
                }
                if activity.isEmpty {
                    Text("Nothing growing here yet. Add your projects below.")
                        .foregroundStyle(Color.muted)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(16)
                }
            }
            .padding(.vertical, 6)
            .card()
            // The red behind a swiped row stays inside the card's corners
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }

        if !notPlanted.isEmpty {
            DisclosureGroup {
                VStack(spacing: 0) {
                    ForEach(Array(notPlanted.enumerated()), id: \.element.id) { index, idea in
                        if index > 0 { Divider().padding(.leading, 76) }
                        let state = store.state(of: idea)
                        row(plant: PlantView(idea: idea, state: state, width: 40), title: idea.title, who: nil, detail: state.label, sample: false) {
                            Button("Add") {
                                var changed = team
                                changed.ideaIds.append(idea.id)
                                // Your flower springs up in the team garden
                                withAnimation(.spring(response: 0.55, dampingFraction: 0.6)) { store.apply(.updateTeamGarden(changed)) }
                                SoundEffects.play(.plant, enabled: !store.doc.soundOff)
                            }
                            .buttonStyle(.borderedProminent)
                            .accessibilityLabel("Add \"\(idea.title)\" to \(team.name)")
                        }
                    }
                }
                .padding(.vertical, 6)
                .card()
                .padding(.top, 10)
            } label: {
                HStack {
                    Text("Add your projects to this garden").font(.headline).foregroundStyle(Color.ink)
                    Text("\(notPlanted.count)").font(.subheadline).foregroundStyle(Color.muted)
                }
            }
            .tint(Color.cobalt)
        }

        VStack(alignment: .leading, spacing: 12) {
            if team.youHost {
                CardTitle(title: "You're the host", detail: nil)
                Text("As host you can rename the garden, remove people you invited, and close the garden.")
                    .font(.footnote).foregroundStyle(Color.muted)
                HStack(spacing: 10) {
                    Button { newName = team.name; renaming = true } label: { Label("Rename", systemImage: "pencil") }
                        .buttonStyle(.bordered)
                    Button(role: .destructive) { confirmingLeave = true } label: { Label("Close garden", systemImage: "xmark.circle") }
                        .buttonStyle(.bordered)
                        .tint(Color.danger)
                }
            } else {
                Button("Leave garden", role: .destructive) { confirmingLeave = true }
                    .foregroundStyle(Color.danger)
            }
        }
        .confirmationDialog(team.youHost ? "Close \(team.name)?" : "Leave \(team.name)?", isPresented: $confirmingLeave, titleVisibility: .visible) {
            Button(team.youHost ? "Close garden" : "Leave garden", role: .destructive) { withAnimation { store.apply(.removeTeamGarden(id: team.id)); openId = nil } }
        } message: {
            Text(team.youHost ? "The garden closes for everyone. Your own ideas stay in your garden." : "Your own ideas stay in your garden.")
        }
        .alert("Rename garden", isPresented: $renaming) {
            TextField("Garden name", text: $newName)
            Button("Save") {
                let name = String(newName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(40))
                guard !name.isEmpty else { return }
                var changed = team
                changed.name = name
                store.apply(.updateTeamGarden(changed))
            }
            Button("Cancel", role: .cancel) {}
        }
        .sheet(isPresented: $inviting) {
            InviteSheet(team: team, image: shareImage)
        }
        .sheet(item: $viewing) { friend in
            FriendSheet(friend: friend, team: team, onRemove: { removed in
                var changed = team
                switch removed {
                case .member(let person): changed.people.removeAll { $0.id == person.id }
                case .invited(let name): changed.invited.removeAll { $0 == name }
                case .request(let person): changed.requests.removeAll { $0.id == person.id }
                }
                withAnimation { store.apply(.updateTeamGarden(changed)) }
            }, onApprove: { approve($0, in: team) })
        }
        .sheet(item: $peeking) { flower in
            FlowerPeek(flower: flower)
        }
        .sheet(item: $openFlower) { item in
            TeamFlowerSheet(item: item) {
                openFlower = nil
                Task {
                    try? await Task.sleep(for: .milliseconds(350))
                    viewing = .member(item.person)
                }
            }
        }
    }

    /// People who opened the invite link and asked to join: the host lets each one in (green ✓) or not (red ✗)
    private func requests(_ team: TeamGarden) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "Waiting to join", detail: "\(team.requests.count)")
            VStack(spacing: 0) {
                ForEach(Array(team.requests.enumerated()), id: \.element.id) { index, person in
                    if index > 0 { Divider().padding(.leading, 76) }
                    HStack(spacing: 14) {
                        Button { viewing = .request(person) } label: {
                            HStack(spacing: 14) {
                                PersonAvatar(name: person.name, size: 44, emoji: person.avatarEmoji, image: person.avatarImage, color: person.avatarColor)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(person.name).font(.headline).foregroundStyle(Color.ink)
                                    Text("Asked to join with your link").font(.subheadline).foregroundStyle(Color.ink2)
                                }
                                Spacer(minLength: 8)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint("Shows \(person.name)'s profile")
                        // The same soft bordered buttons as the rest of the app, as circles: red to decline, green to let in
                        Button { decline(person, in: team) } label: {
                            Image(systemName: "xmark").font(.subheadline.weight(.bold)).frame(width: 30, height: 30)
                        }
                        .buttonStyle(.bordered)
                        .buttonBorderShape(.circle)
                        .tint(Color.danger)
                        .accessibilityLabel("Decline \(person.name)")
                        Button { approve(person, in: team) } label: {
                            Image(systemName: "checkmark").font(.subheadline.weight(.bold)).frame(width: 30, height: 30)
                        }
                        .buttonStyle(.bordered)
                        .buttonBorderShape(.circle)
                        .tint(Color.success)
                        .accessibilityLabel("Approve \(person.name)")
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                }
            }
            .padding(.vertical, 4)
            .card()
        }
    }

    /// Lets them in, joined from now; on Free a full garden offers Pro instead
    private func approve(_ person: GardenMember, in team: TeamGarden) {
        guard canAddPerson(isPro: pro.isPro, to: team) else { fullGarden = team; return }
        var changed = team
        changed.requests.removeAll { $0.id == person.id }
        var joined = person
        joined.joinedAt = .now
        changed.people.append(joined)
        withAnimation(.snappy) { store.apply(.updateTeamGarden(changed)) }
        SoundEffects.play(.cheer, enabled: !store.doc.soundOff)
    }

    private func decline(_ person: GardenMember, in team: TeamGarden) {
        var changed = team
        changed.requests.removeAll { $0.id == person.id }
        withAnimation(.snappy) { store.apply(.updateTeamGarden(changed)) }
    }

    private func members(_ team: TeamGarden) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "Who's in it", detail: nil)
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 16) {
                    member(Avatar(dataURL: store.doc.avatar, name: store.name, size: 48), name: "You", note: team.youHost ? "Host" : nil)
                    ForEach(team.people) { person in
                        Button { viewing = .member(person) } label: {
                            member(PersonAvatar(name: person.name, size: 48, emoji: person.avatarEmoji, image: person.avatarImage, color: person.avatarColor),
                                   name: person.name, note: nil)
                        }
                        .buttonStyle(.plain)
                        .accessibilityHint("Shows \(person.name)'s profile")
                    }
                    ForEach(team.invited, id: \.self) { name in
                        Button { viewing = .invited(name) } label: {
                            member(PersonAvatar(name: name, size: 48).opacity(0.6), name: name, note: "Invited")
                        }
                        .buttonStyle(.plain)
                        .contextMenu {
                            Button { inviting = true } label: { Label("Send the invite again", systemImage: "square.and.arrow.up") }
                            if team.youHost {
                                Button(role: .destructive) {
                                    var changed = team
                                    changed.invited.removeAll { $0 == name }
                                    withAnimation { store.apply(.updateTeamGarden(changed)) }
                                } label: { Label("Remove from garden", systemImage: "person.badge.minus") }
                            }
                        }
                    }
                    // Add friends: a + in the row of people, which opens the invite to send (up to six on Free)
                    Button { if canAddPerson(isPro: pro.isPro, to: team) { inviting = true } else { fullGarden = team } } label: {
                        member(Image(systemName: "plus")
                                .font(.title3.weight(.semibold))
                                .foregroundStyle(Color.cobalt)
                                .frame(width: 48, height: 48)
                                .background(Color.periSoft, in: Circle())
                                .overlay(Circle().strokeBorder(Color.cobalt.opacity(0.35), style: StrokeStyle(lineWidth: 1.5, dash: [4, 3]))),
                               name: "Add", note: "friends")
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Add friends to \(team.name)")
                }
                .padding(.horizontal, 4)
            }
            .scrollIndicators(.hidden)
        }
    }

    private func member(_ avatar: some View, name: String, note: String?) -> some View {
        VStack(spacing: 4) {
            avatar
            Text(name).font(.footnote.weight(.medium)).foregroundStyle(Color.ink).lineLimit(1)
            if let note { Text(note).font(.caption).foregroundStyle(Color.muted) }
        }
        .frame(width: 64)
        .accessibilityElement(children: .combine)
    }

    /// The last time you touched an idea: watered it, finished it, or added or ticked off one of its steps
    private func lastActive(_ idea: Idea) -> Date {
        let steps = store.steps.filter { $0.ideaId == idea.id }.flatMap { [$0.createdAt, $0.doneAt ?? .distantPast] }
        return ([idea.lastWateredAt, idea.finishedAt ?? .distantPast] + steps).max() ?? idea.createdAt
    }

    private func row<Action: View>(plant: PlantView, title: String, who: String?, detail: String, sample: Bool,
                                   @ViewBuilder action: () -> Action) -> some View {
        HStack(spacing: 14) {
            plant.frame(width: 44, height: 54)
            VStack(alignment: .leading, spacing: 3) {
                Text(title).foregroundStyle(Color.ink).fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 6) {
                    if let who { Text(who).fontWeight(.medium) }
                    if !detail.isEmpty { Text(detail) }
                    if sample {
                        Text("Sample").font(.caption.weight(.semibold))
                            .padding(.horizontal, 6).padding(.vertical, 1)
                            .background(Color.periSoft, in: Capsule())
                    }
                }
                .font(.subheadline)
                .foregroundStyle(Color.ink2)
            }
            Spacer(minLength: 8)
            action()
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
    }

    private func cheerButton(_ flower: SampleFlower) -> some View {
        cheerButton(id: flower.id, base: flower.cheers, who: flower.author)
    }

    private func cheerButton(id: String, base: Int, who: String) -> some View {
        CheerButton(id: id, base: base, who: who)
    }
}

/// Cheer a friend's flower on: a clap with the count, yours added on top. Tap again to take it back.
struct CheerButton: View {
    @Environment(GardenStore.self) private var store
    let id: String
    let base: Int
    let who: String

    var body: some View {
        let on = store.doc.cheered.contains(id)
        Button {
            let ids = store.doc.cheered
            if !on { SoundEffects.play(.cheer, enabled: !store.doc.soundOff) }
            store.apply(.setCheered(on ? ids.filter { $0 != id } : ids + [id]))
        } label: {
            HStack(spacing: 4) {
                Image(systemName: on ? "hands.clap.fill" : "hands.clap")
                    .symbolEffect(.bounce, value: on)
                Text("\(base + (on ? 1 : 0))")
                    .contentTransition(.numericText())
            }
            .animation(.snappy, value: on)
            .tapArea(6)
        }
        .buttonStyle(.bordered)
        .tint(on ? Color.cobalt : Color.ink2)
        .accessibilityLabel(on ? "Cheered \(who). Tap to take it back." : "Cheer \(who) on")
    }
}

private extension TogetherView {

    // MARK: Sharing

    /// "You and Noor, Theo and Ana have grown … together for 15 days", with the garden, as a picture to share
    private func renderShare(team: TeamGarden, ideas: [Idea], total: Int, inBloom: Int) -> Image? {
        let friends = team.people.map(\.name) + team.invited
        let card = ShareCard(team: team, friends: friends, ideas: ideas, total: total, inBloom: inBloom,
                             state: { Self.sampleState($0) ?? store.state(of: $0) })
        let renderer = ImageRenderer(content: card)
        renderer.scale = 3
        return renderer.uiImage.map { Image(uiImage: $0) }
    }

    /// A member's flower is drawn from its own steps; your ideas use your garden
    static func memberState(_ idea: Idea, _ team: TeamGarden) -> PlantState? {
        guard let flower = team.people.flatMap(\.flowers).first(where: { $0.id == idea.id }) else { return nil }
        let plant = flower.plant
        return plantState(plant.idea, steps: plant.steps)
    }

    /// Sample flowers are drawn from their sample steps; everything else is a real idea
    static func sampleState(_ idea: Idea) -> PlantState? {
        guard let flower = sampleTeammates.first(where: { $0.id == idea.id }) else { return nil }
        let plant = samplePlant(flower)
        return plantState(plant.idea, steps: plant.steps)
    }
}

/// The picture that's shared: the team garden and how long you've grown it together
private struct ShareCard: View {
    let team: TeamGarden
    let friends: [String]
    let ideas: [Idea]
    let total: Int
    let inBloom: Int
    let state: (Idea) -> PlantState

    private var names: String {
        switch friends.count {
        case 0: return "You"
        case 1: return "You and \(friends[0])"
        default: return "You, " + friends.dropLast().joined(separator: ", ") + " and " + friends.last!
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            GardenScene(ideas: ideas, state: state, height: 240)
            Text("\(names) have grown \(team.name) together for \(team.days()) \(team.days() == 1 ? "day" : "days")")
                .font(BloomFont.hand(26))
                .foregroundStyle(Color.ink)
                .fixedSize(horizontal: false, vertical: true)
            Text("\(total) flowers, \(inBloom) in bloom · Bloom").font(.subheadline).foregroundStyle(Color.ink2)
        }
        .padding(24)
        .frame(width: 390)
        .background(Color.paper)
    }
}

/// Someone who isn't you: their first letter on a circle in their own colour
struct PersonAvatar: View {
    let name: String
    var size: CGFloat = 40
    /// Their picture, a cartoon animal on their colour (a member's avatar); without one, their initial on their colour
    var emoji: String? = nil
    var image: String? = nil
    var color: PetalColor? = nil

    var body: some View {
        let tint = Color(Palette.petal(color ?? personColor(name)))
        Group {
            if let image {
                Image(image)
                    .resizable()
                    .scaledToFill()
                    .frame(width: size, height: size)
                    .clipShape(Circle())
                    .overlay(Circle().strokeBorder(tint.opacity(0.7), lineWidth: 2))
            } else if let emoji {
                Text(emoji)
                    .font(.system(size: size * 0.56))
                    .frame(width: size, height: size)
                    .background(tint.opacity(0.35), in: Circle())
                    .overlay(Circle().strokeBorder(tint.opacity(0.6), lineWidth: 1.5))
            } else {
                Text(String(name.prefix(1)).uppercased())
                    .font(.system(size: size * 0.42, weight: .semibold))
                    .foregroundStyle(Color.ink)
                    .frame(width: size, height: size)
                    .background(tint.opacity(0.55), in: Circle())
            }
        }
        .accessibilityHidden(true)
    }
}

/// The week at a glance, from the steps actually finished, in a calm finance-app style: a muted label, one big
/// number, a thin line of the days you can drag across, range pills, then plain rows split by hairlines.
/// No cards. Weeks run Monday to Sunday, as on the web. A slower week is never compared with a better one.
private struct WeeklyReviewCard: View {
    @Environment(GardenStore.self) private var store
    let team: TeamGarden?
    @State private var weeksAgo = 0
    @State private var picked: Date?
    /// How much of the line is drawn, 0 to 1, so it draws itself in from the left
    @State private var reveal: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let report = weeklyReport(ideas: store.ideas, steps: store.steps, start: mondayWeekStart(.now, weeksAgo: weeksAgo))
        let selected = picked.flatMap { day in report.days.first { BloomDates.calendar.isDate($0.date, inSameDayAs: day) } }
        let peak = report.days.map(\.steps).max() ?? 0
        // Days that haven't happened yet aren't drawn as zero; the line stops at today
        let shown = report.days.filter { $0.date <= .now }

        VStack(alignment: .leading, spacing: 0) {
            Text(selected.map { Self.longDay($0.date) } ?? (weeksAgo == 0 ? "Steps done this week" : "Steps done, \(weekLabel(report.start))"))
                .font(.subheadline)
                .foregroundStyle(Color.ink2)
            Text("\(selected?.steps ?? report.stepsDone)")
                .font(.largeTitle.weight(.bold))
                .foregroundStyle(Color.ink)
                .contentTransition(.numericText())
                .animation(.snappy, value: selected?.steps ?? report.stepsDone)
            Group {
                if selected != nil {
                    Text(" ")
                } else if report.stepsDone > report.lastWeekSteps, report.lastWeekSteps > 0 {
                    Label("\(report.stepsDone - report.lastWeekSteps) more than the week before", systemImage: "arrow.up.right")
                        .foregroundStyle(Color.success)
                } else {
                    Text("\(report.lastWeekSteps) the week before").foregroundStyle(Color.muted)
                }
            }
            .font(.subheadline.weight(.medium))

            Chart {
                ForEach(shown, id: \.date) { day in
                    LineMark(x: .value("Day", day.date, unit: .day), y: .value("Steps", day.steps))
                        .interpolationMethod(.monotone)
                        .lineStyle(StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
                        .foregroundStyle(Color.cobalt)
                }
                if let selected {
                    RuleMark(x: .value("Day", selected.date, unit: .day))
                        .foregroundStyle(Color.line)
                        .lineStyle(StrokeStyle(lineWidth: 1))
                    PointMark(x: .value("Day", selected.date, unit: .day), y: .value("Steps", selected.steps))
                        .symbolSize(90)
                        .foregroundStyle(Color.cobalt)
                } else if weeksAgo == 0, let today = report.days.first(where: { BloomDates.calendar.isDateInToday($0.date) }) {
                    PointMark(x: .value("Day", today.date, unit: .day), y: .value("Steps", today.steps))
                        .symbolSize(70)
                        .foregroundStyle(Color.cobalt)
                }
            }
            .chartYScale(domain: 0...max(peak + 1, 4))
            .chartXScale(domain: report.start...BloomDates.calendar.date(byAdding: .day, value: 7, to: report.start)!)
            .chartYAxis(.hidden)
            .chartXAxis {
                AxisMarks(values: .stride(by: .day)) { _ in
                    AxisValueLabel(format: .dateTime.weekday(.narrow), centered: true)
                        .foregroundStyle(Color.ink2)
                }
            }
            .chartXSelection(value: $picked)
            .chartPlotStyle { plot in
                plot.mask {
                    GeometryReader { geo in
                        Rectangle().frame(width: geo.size.width * reveal + 12)
                    }
                }
            }
            .frame(height: 120)
            .padding(.top, 16)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(report.days.map { "\(Self.longDay($0.date)): \($0.steps)" }.joined(separator: ", "))

            HStack(spacing: 8) {
                pill("This week", 0)
                pill("Last week", 1)
                pill("2 weeks ago", 2)
                Spacer(minLength: 0)
            }
            .padding(.top, 16)

            VStack(spacing: 0) {
                row("Projects watered", "\(report.projects.count)")
                row("Bloomed", "\(report.blooms)")
                row("Busiest day", report.busiest.map { Self.weekday($0.date) } ?? "None yet")
            }
            .padding(.top, 24)

        }
        .onChange(of: weeksAgo) { _, _ in
            picked = nil
            drawLine()
        }
        .onAppear(perform: drawLine)
    }

    private func drawLine() {
        guard !reduceMotion else { reveal = 1; return }
        reveal = 0
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(60))
            withAnimation(.easeOut(duration: 0.9)) { reveal = 1 }
        }
    }

    private func pill(_ label: String, _ weeks: Int) -> some View {
        let on = weeksAgo == weeks
        return Button { withAnimation(.snappy) { weeksAgo = weeks } } label: {
            Text(label)
                .font(.subheadline.weight(on ? .semibold : .regular))
                .foregroundStyle(on ? Color.paper : Color.ink2)
                .padding(.horizontal, 14)
                .padding(.vertical, 7)
                .background(on ? Color.ink : Color.clear, in: Capsule())
                .tapArea(5)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func row(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label).foregroundStyle(Color.ink2)
            Spacer()
            Text(value).fontWeight(.semibold).foregroundStyle(Color.ink)
        }
        .padding(.vertical, 14)
        .overlay(alignment: .top) { Rectangle().fill(Color.line).frame(height: 0.5) }
        .accessibilityElement(children: .combine)
    }

    private static func longDay(_ date: Date) -> String {
        let f = DateFormatter(); f.locale = BloomDates.locale; f.dateFormat = "EEEE, MMM d"; return f.string(from: date)
    }

    private static func weekday(_ date: Date) -> String {
        let f = DateFormatter(); f.locale = BloomDates.locale; f.dateFormat = "EEEE"; return f.string(from: date)
    }
}

/// Sending an invite: the garden picture with a short message and a link, by Messages or anything else, or copied
private struct InviteSheet: View {
    @Environment(\.dismiss) private var dismiss
    let team: TeamGarden
    let image: Image?
    @State private var copied = false

    private var link: URL {
        JoinLink.web(site: AppConfig.site, garden: team.name)
    }

    private var message: String {
        "Come grow \(team.name) with me on Bloom, one small step at a time: \(link.absoluteString)"
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 18) {
                    if let image {
                        image.resizable().scaledToFit()
                            .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
                            .frame(maxHeight: 260)
                    }
                    VStack(spacing: 6) {
                        Text("Invite friends to \(team.name)").font(.title3.weight(.semibold)).foregroundStyle(Color.ink)
                        Text(message).font(.subheadline).foregroundStyle(Color.ink2).multilineTextAlignment(.center)
                    }
                    if let image {
                        ShareLink(item: image, subject: Text("Join \(team.name) on Bloom"), message: Text(message),
                                  preview: SharePreview(team.name, image: image)) {
                            Label("Send invite", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.large)
                    } else {
                        ShareLink(item: link, subject: Text("Join \(team.name) on Bloom"), message: Text(message)) {
                            Label("Send invite", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .controlSize(.large)
                    }
                    Button {
                        UIPasteboard.general.string = message
                        copied = true
                    } label: {
                        Label(copied ? "Copied" : "Copy invite link", systemImage: copied ? "checkmark" : "doc.on.doc")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                    .controlSize(.large)
                    .sensoryFeedback(.success, trigger: copied)
                    Text("Team gardens are a preview: the link opens Bloom, where your friends can join \(team.name). Shared gardens aren't connected yet, so you won't see each other's flowers.")
                        .font(.footnote).foregroundStyle(Color.muted).multilineTextAlignment(.center)
                }
                .padding(Layout.margin)
            }
            .background(Color.paper)
            .navigationTitle("Send an invite")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
        }
        .presentationDetents([.large])
    }
}

/// A teammate's flower, opened: how far along it is and how long it's been growing
private struct FlowerPeek: View {
    @Environment(GardenStore.self) private var store
    let flower: SampleFlower

    var body: some View {
        let plant = samplePlant(flower)
        let cheered = store.doc.cheered.contains(flower.id)
        VStack(spacing: 0) {
            PlantView(idea: plant.idea, state: plantState(plant.idea, steps: plant.steps), width: 110)
                .padding(.top, 28)
            Text(flower.title)
                .font(.title3.weight(.semibold)).foregroundStyle(Color.ink)
                .multilineTextAlignment(.center)
                .padding(.top, 12)
            HStack(spacing: 8) {
                PersonAvatar(name: flower.author, size: 24)
                Text(flower.author).foregroundStyle(Color.ink2)
                Text("Sample").font(.caption.weight(.semibold))
                    .padding(.horizontal, 6).padding(.vertical, 1)
                    .background(Color.periSoft, in: Capsule())
            }
            .padding(.top, 6)
            VStack(spacing: 0) {
                fact("Steps done", "\(flower.done) of \(flower.steps)")
                fact(flower.status == .bloomed ? "Bloomed after" : "Growing for", "\(flower.daysGrowing) days")
                fact("Steps this week", "\(flower.stepsThisWeek)")
                fact("Cheers", "\(flower.cheers + (cheered ? 1 : 0))")
            }
            .padding(.top, 20)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, Layout.margin)
        .frame(maxWidth: .infinity)
        .background(Color.paper)
        .presentationDetents([.medium])
        .presentationDragIndicator(.visible)
    }

    private func fact(_ label: String, _ value: String) -> some View {
        HStack {
            Text(label).foregroundStyle(Color.ink2)
            Spacer()
            Text(value).fontWeight(.semibold).foregroundStyle(Color.ink)
        }
        .padding(.vertical, 12)
        .overlay(alignment: .top) { Rectangle().fill(Color.line).frame(height: 0.5) }
        .accessibilityElement(children: .combine)
    }
}

/// Who a profile is about: someone who has joined the garden, or someone invited who hasn't joined yet
enum GardenFriend: Identifiable {
    case member(GardenMember)
    case invited(String)
    /// Asked to join through the link, waiting for the host
    case request(GardenMember)

    var id: String {
        switch self {
        case .member(let person): return "member:" + person.id
        case .request(let person): return "request:" + person.id
        case .invited(let name): return "invited:" + name
        }
    }
    var name: String {
        switch self {
        case .member(let person), .request(let person): return person.name
        case .invited(let name): return name
        }
    }
}

/// A friend's profile, from tapping them in a team garden: who they are, how long they've been in it, what they're
/// growing here, and (for the host) a red Remove from garden
struct FriendSheet: View {
    @Environment(\.dismiss) private var dismiss
    let friend: GardenFriend
    let team: TeamGarden
    let onRemove: (GardenFriend) -> Void
    /// Letting someone who asked to join in
    var onApprove: ((GardenMember) -> Void)? = nil
    @State private var confirmingRemove = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: Layout.section) {
                    VStack(spacing: 10) {
                        if case .member(let person) = friend {
                            PersonAvatar(name: person.name, size: 84, emoji: person.avatarEmoji, image: person.avatarImage, color: person.avatarColor)
                        } else if case .request(let person) = friend {
                            PersonAvatar(name: person.name, size: 84, emoji: person.avatarEmoji, image: person.avatarImage, color: person.avatarColor)
                        } else {
                            PersonAvatar(name: friend.name, size: 84)
                        }
                        Text(friend.name).font(BloomFont.hand(32, relativeTo: .title)).foregroundStyle(Color.ink)
                        if case .invited = friend {
                            Text("Invited · hasn't joined yet").font(.subheadline).foregroundStyle(Color.muted)
                        }
                        if case .request = friend {
                            Text("Asked to join · waiting for you").font(.subheadline).foregroundStyle(Color.muted)
                        }
                    }
                    .frame(maxWidth: .infinity)

                    if case .member(let person) = friend {
                        VStack(spacing: 0) {
                            if let email = person.email { infoRow("Email", email, copyable: true) }
                            Divider().padding(.leading, 16)
                            infoRow("In \(team.name)", "\(person.days()) \(person.days() == 1 ? "day" : "days")")
                            Divider().padding(.leading, 16)
                            infoRow("This week", "\(person.stepsThisWeek) \(person.stepsThisWeek == 1 ? "step" : "steps") done")
                        }
                        .card()

                        if !person.flowers.isEmpty {
                            VStack(alignment: .leading, spacing: 12) {
                                CardTitle(title: "Growing in \(team.name)", detail: "\(person.flowers.count)")
                                VStack(spacing: 0) {
                                    ForEach(Array(person.flowers.enumerated()), id: \.element.id) { index, flower in
                                        if index > 0 { Divider().padding(.leading, 70) }
                                        let plant = flower.plant
                                        HStack(spacing: 14) {
                                            PlantView(idea: plant.idea, state: plantState(plant.idea, steps: plant.steps), width: 40)
                                                .frame(width: 44, height: 54)
                                            VStack(alignment: .leading, spacing: 3) {
                                                Text(flower.title).foregroundStyle(Color.ink).fixedSize(horizontal: false, vertical: true)
                                                Text(flower.status == .bloomed ? "Bloomed" : "\(flower.done) of \(flower.steps) steps")
                                                    .font(.subheadline).foregroundStyle(Color.ink2)
                                            }
                                            Spacer(minLength: 0)
                                        }
                                        .padding(.horizontal, 16)
                                        .padding(.vertical, 10)
                                    }
                                }
                                .card()
                            }
                        }
                    }

                    if case .request(let person) = friend {
                        VStack(spacing: 0) {
                            if let email = person.email { infoRow("Email", email, copyable: true) }
                            Divider().padding(.leading, 16)
                            infoRow("Asked to join", person.joinedAt.formatted(.relative(presentation: .named)))
                            Divider().padding(.leading, 16)
                            infoRow("How", "Opened your invite link to \(team.name)")
                        }
                        .card()
                        if team.youHost {
                            HStack(spacing: 12) {
                                Button(role: .destructive) { onRemove(friend); dismiss() } label: {
                                    Label("Decline", systemImage: "xmark").frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.bordered)
                                .tint(Color.danger)
                                Button { onApprove?(person); dismiss() } label: {
                                    Label("Approve", systemImage: "checkmark").frame(maxWidth: .infinity)
                                }
                                .buttonStyle(.bordered)
                                .tint(Color.success)
                            }
                            .controlSize(.large)
                        }
                    } else if team.youHost {
                        Button(role: .destructive) { confirmingRemove = true } label: {
                            Label("Remove from \(team.name)", systemImage: "person.badge.minus").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .tint(Color.danger)
                        .controlSize(.large)
                    }

                    Text("Team gardens are a preview: shared gardens aren't connected yet, so this is set up on your account.")
                        .font(.footnote).foregroundStyle(Color.muted).multilineTextAlignment(.center)
                }
                .padding(Layout.margin)
            }
            .background(Color.paper)
            .navigationTitle("Friend's profile")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .confirmationDialog("Remove \(friend.name) from \(team.name)?", isPresented: $confirmingRemove, titleVisibility: .visible) {
                Button("Remove", role: .destructive) {
                    onRemove(friend)
                    dismiss()
                }
            } message: {
                Text("They leave this garden. You can invite them again any time.")
            }
        }
        .presentationDetents([.large])
    }

    /// Label above the value, so a long email or date shows in full instead of being cut off
    private func infoRow(_ label: String, _ value: String, copyable: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label).font(.subheadline).foregroundStyle(Color.ink2)
            Text(value).foregroundStyle(Color.ink)
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 16)
        .padding(.vertical, 13)
        .accessibilityElement(children: .combine)
    }
}

/// One line in a garden's recent activity: your flower, or a teammate's
private enum Activity: Identifiable {
    case mine(Idea, at: Date)
    case theirs(GardenMember, MemberFlower, at: Date)

    var id: String {
        switch self {
        case .mine(let idea, _): "you-\(idea.id)"
        case .theirs(let person, let flower, _): "\(person.id)-\(flower.id)"
        }
    }

    var at: Date {
        switch self {
        case .mine(_, let at), .theirs(_, _, let at): at
        }
    }
}

/// A teammate's flower, opened from a garden's recent activity
struct TeamFlower: Identifiable {
    let person: GardenMember
    let flower: MemberFlower
    var id: String { "\(person.id)-\(flower.id)" }
}

/// A teammate's project: the flower, who's growing it, every step and which are done, and a cheer
private struct TeamFlowerSheet: View {
    @Environment(\.dismiss) private var dismiss
    let item: TeamFlower
    var onProfile: (() -> Void)? = nil

    var body: some View {
        let flower = item.flower
        let person = item.person
        let plant = flower.plant
        NavigationStack {
            ScrollView {
                VStack(spacing: Layout.section) {
                    VStack(spacing: 10) {
                        PlantView(idea: plant.idea, state: plantState(plant.idea, steps: plant.steps), width: 100)
                        Text(flower.title)
                            .font(.title3.weight(.semibold)).foregroundStyle(Color.ink)
                            .multilineTextAlignment(.center)
                        Button { onProfile?() } label: {
                            HStack(spacing: 8) {
                                PersonAvatar(name: person.name, size: 26, emoji: person.avatarEmoji, image: person.avatarImage, color: person.avatarColor)
                                Text(person.name).fontWeight(.medium)
                                if onProfile != nil { Image(systemName: "chevron.right").font(.caption.weight(.semibold)) }
                            }
                            .foregroundStyle(Color.ink2)
                        }
                        .buttonStyle(.plain)
                        .disabled(onProfile == nil)
                        .accessibilityLabel(onProfile == nil ? person.name : "See \(person.name)'s profile")
                        Text(flower.status == .bloomed ? "Bloomed · all \(flower.steps) steps done" : "\(flower.done) of \(flower.steps) steps done")
                            .font(.subheadline).foregroundStyle(Color.muted)
                        CheerButton(id: flower.id, base: flower.cheers, who: person.name)
                            .controlSize(.regular)
                            .padding(.top, 4)
                    }
                    .frame(maxWidth: .infinity)

                    if !flower.stepTexts.isEmpty {
                        VStack(alignment: .leading, spacing: 10) {
                            CardTitle(title: "Steps", detail: nil)
                            VStack(spacing: 0) {
                                ForEach(Array(flower.stepTexts.enumerated()), id: \.offset) { index, text in
                                    if index > 0 { Divider().padding(.leading, 48) }
                                    let done = index < flower.done
                                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                                        Image(systemName: done ? "checkmark.circle.fill" : "circle")
                                            .foregroundStyle(done ? Color.cobalt : Color.muted)
                                        Text(text)
                                            .foregroundStyle(done ? Color.muted : Color.ink)
                                            .strikethrough(done, color: Color.muted)
                                            .fixedSize(horizontal: false, vertical: true)
                                        Spacer(minLength: 0)
                                    }
                                    .padding(.horizontal, 16)
                                    .padding(.vertical, 12)
                                    .accessibilityElement(children: .combine)
                                    .accessibilityLabel("\(done ? "Done" : "To do"): \(text)")
                                }
                            }
                            .card()
                        }
                    }
                }
                .padding(Layout.margin)
            }
            .background(Color.paper)
            .navigationTitle("\(person.name)'s project")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
        }
        .presentationDetents([.large])
    }
}

/// A row you can swipe left to reveal a red Remove, as in Mail; a full swipe removes it straight away
private struct SwipeToRemove<Content: View>: View {
    let label: String
    let onTap: () -> Void
    let onRemove: () -> Void
    @ViewBuilder let content: () -> Content

    @State private var offset: CGFloat = 0
    @State private var start: CGFloat = 0
    private let reveal: CGFloat = 96

    var body: some View {
        ZStack(alignment: .trailing) {
            Button(role: .destructive) { remove() } label: {
                VStack(spacing: 4) {
                    Image(systemName: "trash")
                    Text("Remove").font(.footnote.weight(.semibold))
                }
                .foregroundStyle(.white)
                .frame(width: max(reveal, -offset))
                .frame(maxHeight: .infinity)
                .background(Color.dangerFill)
            }
            .buttonStyle(.plain)
            .opacity(offset < 0 ? 1 : 0)
            .accessibilityHidden(true)

            content()
                .background(Color.card)
                .offset(x: offset)
                .contentShape(Rectangle())
                .onTapGesture {
                    if offset != 0 { withAnimation(.snappy) { offset = 0 } } else { onTap() }
                }
                .simultaneousGesture(
                    DragGesture(minimumDistance: 18)
                        .onChanged { drag in
                            // Only sideways drags; up and down still scrolls the page
                            guard abs(drag.translation.width) > abs(drag.translation.height) else { return }
                            offset = min(0, start + drag.translation.width)
                        }
                        .onEnded { drag in
                            let end = start + drag.translation.width
                            if end < -220 {
                                remove()
                            } else {
                                withAnimation(.snappy) { offset = end < -reveal / 2 ? -reveal : 0 }
                            }
                            start = offset
                        }
                )
        }
        .clipped()
        .accessibilityElement(children: .contain)
        .accessibilityAction(named: "Remove") { onRemove() }
        .accessibilityHint("Swipe left to remove")
    }

    private func remove() {
        withAnimation(.snappy) { offset = 0 }
        start = 0
        onRemove()
    }
}

/// Opens a team garden as a full page
struct TeamGardenRoute: Hashable { let id: String }

/// A team garden as a whole page, like your own Garden: everyone's flowers on the plain, growing or bloomed,
/// each with whose it is. Yours open the idea; a friend's opens their project and its steps.
struct TeamGardenPage: View {
    @Environment(GardenStore.self) private var store
    let gardenId: String
    @State private var showing: GardenSection = .growing
    @State private var openFlower: TeamFlower?

    private enum Entry: Identifiable {
        case mine(Idea)
        case theirs(GardenMember, MemberFlower)
        var id: String {
            switch self {
            case .mine(let idea): "you-\(idea.id)"
            case .theirs(let person, let flower): "\(person.id)-\(flower.id)"
            }
        }
    }

    var body: some View {
        if let team = store.doc.teamGardens.first(where: { $0.id == gardenId }) {
            page(team)
        } else {
            ContentUnavailableView("This garden is gone", systemImage: "leaf").background(Color.paper)
        }
    }

    private func page(_ team: TeamGarden) -> some View {
        let mine = store.ideas.filter { $0.status != .composted && team.ideaIds.contains($0.id) }
        let all: [(Entry, IdeaStatus, Date)] =
            mine.map { (.mine($0), $0.status, $0.lastWateredAt ?? $0.createdAt) }
            + team.people.flatMap { person in person.flowers.map { (.theirs(person, $0), $0.status, $0.activeAt ?? person.joinedAt) } }
        let growing = all.filter { $0.1 != .bloomed }.count
        let bloomed = all.filter { $0.1 == .bloomed }.count
        let status: IdeaStatus = showing == .bloomed ? .bloomed : .growing
        let entries = all.filter { status == .bloomed ? $0.1 == .bloomed : $0.1 != .bloomed }
            .sorted { $0.2 > $1.2 }.map(\.0)

        return ScrollView {
            VStack(spacing: 18) {
                VStack(alignment: .leading, spacing: 22) {
                    PageTitle(title: team.name, eyebrow: "\(growing) growing · \(bloomed) bloomed")
                    Picker("Show", selection: $showing) {
                        Text("Growing").tag(GardenSection.growing)
                        Text("Bloomed").tag(GardenSection.bloomed)
                    }
                    .pickerStyle(.segmented)
                }
                .padding(.horizontal, Layout.margin)

                GardenGround(items: entries,
                             empty: showing == .growing ? "Nothing growing in this garden yet."
                                                        : "Nothing has bloomed here yet.") { entry in
                    switch entry {
                    case .mine(let idea):
                        let state = store.state(of: idea)
                        let steps = store.doc.steps(for: idea.id).count
                        NavigationLink(value: IdeaRoute(id: idea.id)) {
                            GardenPlant(idea: idea, state: state, caption: steps > 0 ? "\(state.label) · \(state.done) of \(steps)" : state.label,
                                        who: "You")
                        }
                        .buttonStyle(.plain)
                    case .theirs(let person, let flower):
                        let plant = flower.plant
                        let state = plantState(plant.idea, steps: plant.steps)
                        Button { openFlower = TeamFlower(person: person, flower: flower) } label: {
                            GardenPlant(idea: plant.idea, state: state,
                                        caption: flower.status == .bloomed ? "Bloomed" : "\(state.label) · \(flower.done) of \(flower.steps)",
                                        who: person.name)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.top, 4)
            }
        }
        .background(Color.paper)
        .toolbarTitleDisplayMode(.inline)
        .animation(.snappy, value: showing)
        .sheet(item: $openFlower) { TeamFlowerSheet(item: $0) }
    }
}
