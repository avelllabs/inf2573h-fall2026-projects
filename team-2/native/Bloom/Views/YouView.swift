import BloomCore
import PhotosUI
import SwiftUI
import UserNotifications

/// The person, their settings and the way out, laid out like the Settings app. Ported from the web's
/// Profile and Settings pages. Everything that is part of the garden (name, email, photo, home blocks, sound,
/// morning note, AI credits) is saved through GardenEdit with the web's own keys, so the web and this app
/// share it. The look and Light / Dark stay on this device, as they do in each browser.
struct YouView: View {
    @Environment(GardenStore.self) private var store
    @Environment(Navigator.self) private var navigator
    @Environment(ProStore.self) private var pro
    @State private var upgrading = false
    @Environment(ThemeStore.self) private var theme
    @Environment(\.openURL) private var openURL

    @State private var confirmingLeave = false
    @State private var confirmingStartOver = false
    @State private var notificationStatus: UNAuthorizationStatus = .notDetermined
    @State private var testNoteSent = false
    @State private var demoAdded = false
    @State private var showingDevTools = false

    var body: some View {
        @Bindable var theme = theme
        NavigationStack {
            List {
                profile
                home
                looks(theme: theme)
                notifications
                morning
                sound
                plan

                Section {
                    Link(destination: AppConfig.site.appending(path: "privacy")) {
                        Label("Privacy Policy", systemImage: "hand.raised")
                    }
                    Button { showingDevTools = true } label: {
                        Label("Developer tools", systemImage: "wrench.and.screwdriver")
                    }
                } header: {
                    SectionTitle(text: "About")
                }
                .listRowBackground(Color.card)

                Section {
                    Button(store.session == .demo ? "Leave the demo" : "Sign out", role: .destructive) {
                        confirmingLeave = true
                    }
                    .foregroundStyle(Color.danger)
                }
                .listRowBackground(Color.card)
            }
            .bloomList()
            .toolbarTitleDisplayMode(.inline)
            .task { await refreshNotificationStatus() }
            .confirmationDialog(store.session == .demo ? "Leave the demo garden?" : "Sign out of Bloom?",
                                isPresented: $confirmingLeave, titleVisibility: .visible) {
                Button(store.session == .demo ? "Leave the demo" : "Sign out", role: .destructive) { store.leave() }
            } message: {
                Text(store.session == .demo ? "The demo garden isn't saved, so it starts fresh next time." : "Your garden stays saved in your account.")
            }
            .sheet(isPresented: $upgrading) { ProPaywall() }
            .confirmationDialog("Developer tools", isPresented: $showingDevTools, titleVisibility: .visible) {
                Button(demoAdded ? "Load demo data again" : "Load demo data") { loadDemo() }
                Button("Reset AI suggestions (\(freeMonthlyBreakdowns) of \(freeMonthlyBreakdowns))") {
                    withAnimation { store.apply(.resetBreakdowns(now: .now)) }
                }
                #if DEBUG
                Button(pro.demoPro ? "Turn off demo Pro" : "Turn on Pro for demo") { pro.demoPro.toggle() }
                #endif
                Button("Start over", role: .destructive) {
                    // The next question opens once this menu has gone
                    Task { try? await Task.sleep(for: .milliseconds(400)); confirmingStartOver = true }
                }
            }
            .confirmationDialog("Start over?", isPresented: $confirmingStartOver, titleVisibility: .visible) {
                Button("Delete everything", role: .destructive) {
                    withAnimation { store.apply(.clearGarden) }
                    // Back to a fresh Today, as on a new account
                    navigator.startedOver += 1
                    navigator.tab = .today
                }
            } message: {
                Text("Every idea, step, material and team garden is deleted, and Today goes back to its default layout. Your name, photo and other settings stay. This can't be undone.")
            }
        }
    }

    // MARK: Profile

    /// A card to look at; changing anything happens on its own page, behind Edit
    private var profile: some View {
        Section {
            HStack(spacing: 16) {
                Avatar(dataURL: store.doc.avatar, name: store.name, size: 64)
                VStack(alignment: .leading, spacing: 4) {
                    Text(store.name).font(.title3.weight(.semibold)).foregroundStyle(Color.ink)
                    if let email = store.doc.accountEmail {
                        // One line: shrinks to fit, and a very long address is cut in the middle, never split at the dot
                        Text(email).font(.subheadline).foregroundStyle(Color.muted)
                            .lineLimit(1).minimumScaleFactor(0.7).truncationMode(.middle)
                    }
                }
                Spacer(minLength: 8)
                NavigationLink {
                    ProfileEditView()
                } label: {
                    Text("Edit")
                }
                .buttonStyle(.bordered)
                .fixedSize()
            }
            .padding(.vertical, 8)

            stats
        } header: {
            // The page title sits in the first section's header, so there's no empty section's gap under it
            VStack(alignment: .leading, spacing: 20) {
                PageTitle(title: "You")
                SectionTitle(text: "Profile")
            }
        } footer: {
            Text(store.session == .demo ? "Demo garden: nothing here is saved." : "Signed in with Google · syncs with the web.")
        }
        .listRowBackground(Color.card)
    }

    private var stats: some View {
        let growing = store.ideas.filter { $0.status == .growing }.count
        let bloomed = store.ideas.filter { $0.status == .bloomed }.count
        let done = store.steps.filter(\.isDone).count
        return HStack(spacing: 0) {
            // Each number opens the page it counts
            stat("\(growing)", "Growing") { navigator.gardenSection = .growing; navigator.tab = .garden }
            stat("\(bloomed)", "Bloomed") { navigator.gardenSection = .bloomed; navigator.tab = .garden }
            stat("\(done)", "Steps done") { navigator.tab = .growing }
        }
        .padding(.vertical, 6)
    }

    private func stat(_ value: String, _ label: String, open: @escaping () -> Void) -> some View {
        Button(action: open) {
            VStack(spacing: 2) {
                Text(value).font(.title3.weight(.semibold)).foregroundStyle(Color.ink)
                HStack(spacing: 2) {
                    Text(label)
                    Image(systemName: "chevron.right").imageScale(.small)
                }
                .font(.caption)
                .foregroundStyle(Color.muted)
            }
            .frame(maxWidth: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
        .accessibilityElement(children: .combine)
        .accessibilityHint("Opens \(label)")
    }

    // MARK: Home

    private var home: some View {
        Section {
            NavigationLink {
                HomeEditorView()
            } label: {
                HStack(spacing: 14) {
                    Image(systemName: "square.grid.2x2")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Color.onCobalt)
                        .frame(width: 30, height: 30)
                        .background(Color.cobalt, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Customize Today").foregroundStyle(Color.ink)
                        Text("Pick what shows on your Today page, and in what order")
                            .font(.footnote).foregroundStyle(Color.muted)
                    }
                    Spacer(minLength: 8)
                    Text("\(store.doc.homeShown.filter(\.on).count) of \(store.doc.homeShown.count)").foregroundStyle(Color.muted)
                }
                .padding(.vertical, 2)
            }
        } header: {
            SectionTitle(text: "Settings")
        } footer: {
            Text("The same layout shows on your Today page on the web.")
        }
        .listRowBackground(Color.card)
    }

    // MARK: Theme

    private func looks(theme: ThemeStore) -> some View {
        Section {
            ForEach(Look.allCases) { look in
                Button { theme.look = look } label: {
                    HStack(spacing: 14) {
                        HStack(spacing: -6) {
                            ForEach(look.swatches, id: \.self) { hex in
                                Circle().fill(Color(UIColor(hex: hex))).frame(width: 22, height: 22)
                                    .overlay(Circle().stroke(Color.card, lineWidth: 2))
                            }
                        }
                        VStack(alignment: .leading, spacing: 2) {
                            Text(look.name).foregroundStyle(Color.ink)
                            Text(look.blurb).font(.footnote).foregroundStyle(Color.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        Spacer(minLength: 0)
                        if theme.look == look {
                            Image(systemName: "checkmark").font(.body.weight(.semibold)).foregroundStyle(Color.cobalt)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(look.name) theme. \(look.blurb)")
                .accessibilityAddTraits(theme.look == look ? [.isButton, .isSelected] : .isButton)
            }
            Picker("Appearance", selection: Binding(get: { theme.appearance }, set: { theme.appearance = $0 })) {
                ForEach(AppearanceMode.allCases) { Text($0.name).tag($0) }
            }
            .pickerStyle(.segmented)
            .padding(.vertical, 4)
        } header: {
            SectionTitle(text: "Theme")
        } footer: {
            Text("Kept on this phone only, like each browser on the web.")
        }
        .listRowBackground(Color.card)
    }

    // MARK: Notifications and the morning note

    private var notifications: some View {
        Section {
            LabeledContent("Status", value: statusText)
            switch notificationStatus {
            case .notDetermined:
                Button("Allow notifications") { Task { await requestNotifications() } }
                    .buttonStyle(.borderedProminent)
            case .denied:
                Button("Open Settings") {
                    if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
                }
                .buttonStyle(.bordered)
            default:
                EmptyView()
            }
        } header: {
            SectionTitle(text: "Notifications")
        } footer: {
            Text(notificationStatus == .denied
                 ? "Notifications are off for Bloom. Turn them on in Settings to get reminders and the morning note."
                 : "Bloom only asks when you choose to allow them.")
        }
        .listRowBackground(Color.card)
    }

    private var statusText: String {
        switch notificationStatus {
        case .authorized, .provisional, .ephemeral: return "Allowed"
        case .denied: return "Off"
        default: return "Not asked yet"
        }
    }

    private var morning: some View {
        Section {
            Toggle("Morning note", isOn: morningOn)
            DatePicker("Time", selection: morningTime, in: morningRange, displayedComponents: .hourAndMinute)
                .environment(\.locale, Locale(identifier: "en_GB"))
                .disabled(!store.doc.morningEnabled)
            Button(testNoteSent ? "Test note on its way…" : "Send a test morning note") {
                Task { await sendTestMorningNote() }
            }
            .disabled(testNoteSent || notificationStatus == .denied)
        } header: {
            SectionTitle(text: "Morning note")
        } footer: {
            Text("One quiet note each morning with the steps that are due. The test arrives in a few seconds.")
        }
        .listRowBackground(Color.card)
    }

    private func refreshNotificationStatus() async {
        notificationStatus = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
    }

    private func requestNotifications() async {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
        await refreshNotificationStatus()
    }

    /// A real local notification a few seconds from now, with what tomorrow morning's note would say
    private func sendTestMorningNote() async {
        if notificationStatus == .notDetermined { await requestNotifications() }
        guard notificationStatus == .authorized || notificationStatus == .provisional || notificationStatus == .ephemeral else { return }
        let digest = morningDigest(ideas: store.ideas, steps: store.steps, now: .now)
        let content = UNMutableNotificationContent()
        content.title = digest.title
        content.body = digest.body
        content.sound = .default
        let request = UNNotificationRequest(identifier: "bloom.test-morning", content: content,
                                            trigger: UNTimeIntervalNotificationTrigger(timeInterval: 4, repeats: false))
        try? await UNUserNotificationCenter.current().add(request)
        testNoteSent = true
        try? await Task.sleep(for: .seconds(5))
        testNoteSent = false
    }

    private var morningOn: Binding<Bool> {
        Binding(get: { store.doc.morningEnabled },
                set: { store.apply(.setMorning(enabled: $0, time: store.doc.morningTime)) })
    }

    /// "HH:MM" in the garden, a Date for the picker
    private var morningTime: Binding<Date> {
        Binding(
            get: {
                let parts = store.doc.morningTime.split(separator: ":").compactMap { Int($0) }
                return BloomDates.calendar.date(bySettingHour: parts.first ?? 8, minute: parts.count > 1 ? parts[1] : 0, second: 0, of: .now) ?? .now
            },
            set: {
                let c = BloomDates.calendar.dateComponents([.hour, .minute], from: $0)
                store.apply(.setMorning(enabled: store.doc.morningEnabled, time: String(format: "%02d:%02d", c.hour ?? 8, c.minute ?? 0)))
            }
        )
    }

    /// The morning note only goes out before noon
    private var morningRange: ClosedRange<Date> {
        let cal = BloomDates.calendar
        let start = cal.date(bySettingHour: 5, minute: 0, second: 0, of: .now) ?? .now
        let end = cal.date(bySettingHour: 11, minute: 45, second: 0, of: .now) ?? .now
        return start...end
    }

    // MARK: Sound

    private var sound: some View {
        Section {
            Toggle("Sound effects", isOn: Binding(get: { !store.doc.soundOff }, set: { store.apply(.setSoundOff(!$0)) }))
            Toggle("Garden sounds", isOn: Binding(get: { SoundEngine.shared.ambientOn }, set: { SoundEngine.shared.setAmbient($0) }))
        } header: {
            SectionTitle(text: "Sound")
        } footer: {
            Text("Garden sounds is soft wind with an occasional note, to focus with. It always starts off.")
        }
        .listRowBackground(Color.card)
    }

    // MARK: Plan and garden

    private var plan: some View {
        let left = store.doc.breakdownsLeft()
        return Section {
            LabeledContent("Plan", value: pro.isPro ? "Bloom Pro" : "Free")
            if pro.isPro {
                Label("Unlimited AI step suggestions", systemImage: "sparkles").foregroundStyle(Color.ink)
                Link(destination: URL(string: "https://apps.apple.com/account/subscriptions")!) {
                    Label("Manage subscription", systemImage: "creditcard")
                }
            } else {
                VStack(alignment: .leading, spacing: 8) {
                    Text("\(left) of \(freeMonthlyBreakdowns) AI suggestions left this month")
                        .foregroundStyle(Color.ink)
                    ProgressView(value: Double(left), total: Double(freeMonthlyBreakdowns))
                        .tint(.cobalt)
                    Text("Resets on \(resetDay)").font(.footnote).foregroundStyle(Color.muted)
                }
                .padding(.vertical, 4)
                Button { upgrading = true } label: {
                    HStack {
                        Label("Get Bloom Pro", systemImage: "sparkles")
                        Spacer()
                        Text("Unlimited").font(.subheadline).foregroundStyle(Color.muted)
                    }
                }
            }
        } header: {
            SectionTitle(text: "Your plan")
        }
        .listRowBackground(Color.card)
    }

    private var resetDay: String {
        let cal = BloomDates.calendar
        let start = cal.date(from: cal.dateComponents([.year, .month], from: .now)) ?? .now
        let next = cal.date(byAdding: .month, value: 1, to: start) ?? .now
        return next.formatted(.dateTime.month(.wide).day())
    }

    /// The demo profile photo (Assets/Avatars/avatar-you) as the app saves avatars: 256 × 256 JPEG in a data URL
    private static func demoPhoto() -> String? {
        guard let image = UIImage(named: "avatar-you") else { return nil }
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let out = UIGraphicsImageRenderer(size: CGSize(width: 256, height: 256), format: format).jpegData(withCompressionQuality: 0.88) { _ in
            image.draw(in: CGRect(x: 0, y: 0, width: 256, height: 256))
        }
        return "data:image/jpeg;base64," + out.base64EncodedString()
    }

    /// For demos and testing: the sample ideas plus Sylvia, Nora, Wendy and Esther in a team garden, in one tap.
    /// Fixed ids, so loading again doesn't add copies.
    private func loadDemo() {
        let demo = sampleGarden(now: .now)
        withAnimation {
            store.apply(.addDemo(ideas: demo.ideas, steps: demo.steps))
            let people = demoTeammates()
            // Blithe asked to join through the link, waiting for you to approve or decline
            let asking = demoJoinRequests()
            if var team = store.doc.teamGardens.first {
                team.people = team.people.filter { person in
                    !people.contains { $0.id == person.id } && !retiredDemoTeammateIDs.contains(person.id)
                } + people
                team.requests = team.requests.filter { r in !asking.contains { $0.id == r.id } } + asking
                store.apply(.updateTeamGarden(team))
            } else {
                var team = TeamGarden(name: "INF2573 team", startedAt: Calendar.current.date(byAdding: .day, value: -14, to: .now) ?? .now)
                team.ideaIds = Array(store.ideas.filter { $0.status == .growing }.prefix(2).map(\.id))
                team.people = people
                team.requests = asking
                store.apply(.addTeamGarden(team))
            }
        }
        // Your demo photo, saved to the account the same way Edit → photo saves one
        if let photo = Self.demoPhoto() { store.apply(.setAvatar(photo)) }
        // Photos, a PDF and notes on the Materials shelf, filed under the sample ideas
        Task { await DemoMaterials.load(into: store) }
        demoAdded = true
    }
}

/// You → Edit: photo, name and email. Nothing changes until Save; the keyboard goes away with Done,
/// Return or a drag down the page.
struct ProfileEditView: View {
    @Environment(GardenStore.self) private var store
    @Environment(\.dismiss) private var dismiss

    private enum Field { case name, email }

    @State private var name = ""
    @State private var email = ""
    @State private var avatar: String?
    @State private var photoItem: PhotosPickerItem?
    @State private var loaded = false
    @State private var viewingPhoto = false
    @FocusState private var focus: Field?

    private var cleanName: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var cleanEmail: String { email.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var changed: Bool {
        cleanName != store.name || cleanEmail != (store.doc.accountEmail ?? "") || avatar != store.doc.avatar
    }

    var body: some View {
        List {
            Section {
                VStack(spacing: 14) {
                    Button { viewingPhoto = true } label: {
                        Avatar(dataURL: avatar, name: cleanName.isEmpty ? store.name : cleanName, size: 96)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("See your photo larger")
                    HStack(spacing: 10) {
                        PhotosPicker(selection: $photoItem, matching: .images) {
                            Text(avatar == nil ? "Add a photo" : "Change photo")
                        }
                        .buttonStyle(.bordered)
                        if avatar != nil {
                            Button("Remove", role: .destructive) { avatar = nil }
                                .buttonStyle(.bordered)
                                .tint(Color.danger)
                        }
                    }
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 8)
            }
            .listRowBackground(Color.clear)

            Section {
                TextField("Name", text: $name)
                    .textContentType(.name)
                    .focused($focus, equals: .name)
                    .submitLabel(.next)
                    .onSubmit { focus = .email }
                TextField("Email", text: $email)
                    .textContentType(.emailAddress)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .focused($focus, equals: .email)
                    .submitLabel(.done)
                    .onSubmit { focus = nil }
            } header: {
                SectionTitle(text: "Name and email")
            }
            .listRowBackground(Color.card)
        }
        .bloomList()
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle("Edit profile")
        .toolbarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Save") { save() }
                    .disabled(cleanName.isEmpty || !changed)
            }
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Done") { focus = nil }
            }
        }
        .onAppear {
            guard !loaded else { return }
            loaded = true
            name = store.name
            email = store.doc.accountEmail ?? ""
            avatar = store.doc.avatar
        }
        .fullScreenCover(isPresented: $viewingPhoto) {
            PhotoViewer(dataURL: avatar, name: cleanName.isEmpty ? store.name : cleanName)
        }
        .onChange(of: photoItem) { _, item in
            guard let item else { return }
            Task {
                if let photo = await Self.photo(from: item) { avatar = photo }
                photoItem = nil
            }
        }
    }

    private func save() {
        focus = nil
        store.apply(.setName(cleanName))
        store.apply(.setEmail(cleanEmail.isEmpty ? nil : cleanEmail))
        if avatar != store.doc.avatar { store.apply(.setAvatar(avatar)) }
        dismiss()
    }

    /// The web's PhotoCropper: a centred square, 256 × 256 px, JPEG at quality 0.88, kept as a data URL
    private static func photo(from item: PhotosPickerItem) async -> String? {
        guard let data = try? await item.loadTransferable(type: Data.self), let image = UIImage(data: data) else { return nil }
        let side = min(image.size.width, image.size.height)
        let crop = CGRect(x: (image.size.width - side) / 2, y: (image.size.height - side) / 2, width: side, height: side)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let out = UIGraphicsImageRenderer(size: CGSize(width: 256, height: 256), format: format).jpegData(withCompressionQuality: 0.88) { _ in
            let scale = 256 / side
            image.draw(in: CGRect(x: -crop.minX * scale, y: -crop.minY * scale, width: image.size.width * scale, height: image.size.height * scale))
        }
        return "data:image/jpeg;base64," + out.base64EncodedString()
    }
}

/// The photo shown large on its own, from the Edit profile page. Tap anywhere or Done to close.
private struct PhotoViewer: View {
    @Environment(\.dismiss) private var dismiss
    let dataURL: String?
    let name: String

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Color.paper.ignoresSafeArea()
            GeometryReader { geo in
                Avatar(dataURL: dataURL, name: name, size: min(geo.size.width, geo.size.height) - 2 * Layout.margin)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            Button("Done") { dismiss() }
                .buttonStyle(.bordered)
                .padding(Layout.margin)
        }
        .contentShape(Rectangle())
        .onTapGesture { dismiss() }
        .accessibilityAction(.escape) { dismiss() }
    }
}

/// The person's photo, or the first letter of their name on a blush circle
struct Avatar: View {
    let dataURL: String?
    let name: String
    var size: CGFloat = 40

    var body: some View {
        Group {
            if let image = Self.image(from: dataURL) {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Text(String(name.prefix(1)).uppercased())
                    .font(.system(size: size * 0.42, weight: .semibold))
                    .foregroundStyle(Color.ink)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color.blushDeep)
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityHidden(true)
    }

    static func image(from dataURL: String?) -> UIImage? {
        guard let dataURL, let comma = dataURL.firstIndex(of: ",") else { return nil }
        return Data(base64Encoded: String(dataURL[dataURL.index(after: comma)...])).flatMap(UIImage.init(data:))
    }
}

/// You → Home: which blocks show on Today, and in what order (settings.home, shared with the web)
struct HomeEditorView: View {
    @Environment(GardenStore.self) private var store

    var body: some View {
        List {
            // A small live copy of Today, so each change shows straight away
            Section {
                TodayPreview()
            } header: {
                SectionTitle(text: "Preview")
            }
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets())

            Section {
                ForEach(store.doc.homeShown, id: \.id) { module in
                    Toggle(isOn: Binding(get: { module.on }, set: { on in
                        store.apply(.setHome(store.doc.home.map { $0.id == module.id ? HomeModule(id: $0.id, on: on) : $0 }))
                    })) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(module.id.name).foregroundStyle(Color.ink)
                            Text(module.id.blurb).font(.footnote).foregroundStyle(Color.muted)
                        }
                    }
                }
                .onMove { from, to in
                    // Reorder what's shown; the web-only "Today's steps" keeps its place at the end
                    var modules = store.doc.homeShown
                    modules.move(fromOffsets: from, toOffset: to)
                    store.apply(.setHome(modules + store.doc.home.filter { $0.id == .steps }))
                }
            } footer: {
                Text("Tap Edit, then drag to reorder. The same order shows on your home page on the web.")
            }
            .listRowBackground(Color.card)
        }
        .bloomList()
        .navigationTitle("Customize Today")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { EditButton() }
    }
}

/// Today, drawn at under half size in a phone-shaped frame. It shows the top of the page; the fade says there's more.
private struct TodayPreview: View {
    private let scale: CGFloat = 0.45
    private let pageWidth: CGFloat = 402

    var body: some View {
        TodayView(preview: true)
            .frame(width: pageWidth)
            .fixedSize(horizontal: false, vertical: true)
            .background(Color.paper)
            .scaleEffect(scale, anchor: .top)
            .frame(width: pageWidth * scale, height: 500, alignment: .top)
            .clipped()
            .overlay(alignment: .bottom) {
                LinearGradient(colors: [Color.paper.opacity(0), Color.paper], startPoint: .top, endPoint: .bottom)
                    .frame(height: 60)
            }
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Color.line, lineWidth: 1))
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Preview of Today with these blocks")
    }
}
