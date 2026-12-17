import AVFoundation
import AVKit
import BloomCore
import Combine
import ImageIO
import PDFKit
import PhotosUI
import QuickLook
import SwiftUI
import UniformTypeIdentifiers
import WebKit

/// So a material id can drive a sheet
struct MaterialRef: Identifiable, Hashable {
    let id: String
}

// MARK: - Thumbnails

/// Small pictures for photos and videos, made once from the file and kept in memory
@MainActor
enum MaterialThumbnails {
    private static let cache = NSCache<NSString, UIImage>()

    static func cached(_ m: Material) -> UIImage? { cache.object(forKey: m.id as NSString) }

    static func load(_ m: Material, store: GardenStore) async -> UIImage? {
        if let hit = cached(m) { return hit }
        guard m.isImage || m.isVideo, let url = try? await store.fileURL(for: m) else { return nil }
        let image: UIImage? = m.isImage
            ? await Task.detached { downsample(url, side: 360) }.value
            : await frame(url, side: 360)
        if let image { cache.setObject(image, forKey: m.id as NSString) }
        return image
    }

    nonisolated static func downsample(_ url: URL, side: CGFloat) -> UIImage? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: side,
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary).map { UIImage(cgImage: $0) }
    }

    /// The first frame stands in as the cover, as in a photo library (and on the web)
    private static func frame(_ url: URL, side: CGFloat) async -> UIImage? {
        let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: side, height: side)
        guard let cg = try? await generator.image(at: CMTime(seconds: 0.1, preferredTimescale: 600)).image else { return nil }
        return UIImage(cgImage: cg)
    }
}

// MARK: - Tiles

/// A square preview: the photo or the video's first frame, a microphone for a memo, the first lines of a note, or
/// the kind of file
struct MaterialTile: View {
    @Environment(GardenStore.self) private var store
    let material: Material
    @State private var image: UIImage?

    var body: some View {
        Color.clear
            .aspectRatio(1, contentMode: .fit)
            .overlay { content }
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .task(id: material.id) {
                image = MaterialThumbnails.cached(material)
                if image == nil { image = await MaterialThumbnails.load(material, store: store) }
            }
            .accessibilityElement()
            .accessibilityLabel("\(Self.kindName(material)): \(material.name)")
    }

    @ViewBuilder
    private var content: some View {
        let m = material
        if m.isNote {
            NoteTile(material: m)
        } else if m.isAudio {
            VStack(spacing: 6) {
                Image(systemName: "mic.fill").font(.title2).foregroundStyle(Color.cobalt)
                Text(m.duration.map(mediaClock) ?? "Audio").font(.caption.weight(.semibold)).foregroundStyle(Color.ink)
                    .monospacedDigit()
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.periSoft)
        } else if let image {
            Image(uiImage: image)
                .resizable()
                .scaledToFill()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .clipped()
                .overlay { if m.isVideo { videoMarks } }
        } else if m.isVideo {
            Color.peri.opacity(0.6).overlay { videoMarks }
        } else if m.isImage {
            Color.periSoft.overlay { ProgressView() }
        } else {
            VStack(spacing: 6) {
                Image(systemName: m.isPDF ? "doc.richtext" : "doc").font(.title2).foregroundStyle(Color.cobalt)
                Text(m.isPDF ? "PDF" : "File").font(.caption.weight(.semibold)).foregroundStyle(Color.ink)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.periSoft)
        }
    }

    private var videoMarks: some View {
        ZStack(alignment: .bottomTrailing) {
            Image(systemName: "play.fill")
                .font(.footnote.weight(.bold))
                .foregroundStyle(Color.ink)
                .frame(width: 30, height: 30)
                .background(.white.opacity(0.85), in: Circle())
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            if let d = material.duration {
                Text(mediaClock(d))
                    .font(.caption2.weight(.semibold)).monospacedDigit()
                    .foregroundStyle(.white)
                    .padding(.horizontal, 6).padding(.vertical, 2)
                    .background(.black.opacity(0.55), in: Capsule())
                    .padding(6)
            }
        }
    }

    static func kindName(_ m: Material) -> String {
        if m.isNote { return "Note" }
        if m.kind == .voice { return "Voice memo" }
        if m.isAudio { return "Audio" }
        if m.isVideo { return "Video" }
        if m.isImage { return "Photo" }
        return m.isPDF ? "PDF" : "File"
    }
}

/// A tile with its name and one line under it, for the shelf's grid
struct MaterialGridItem: View {
    let material: Material
    let ideaTitle: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            MaterialTile(material: material)
            VStack(alignment: .leading, spacing: 1) {
                Text(material.name).font(.footnote.weight(.medium)).foregroundStyle(Color.ink).lineLimit(1)
                Text(ideaTitle ?? materialMeta(material)).font(.caption).foregroundStyle(Color.muted).lineLimit(1)
            }
            .padding(.horizontal, 2)
        }
        .contentShape(Rectangle())
    }
}

// MARK: - Adding

/// The ways to add a material, and everything behind them: the camera, Photos, Files, a voice memo and a note.
/// What's added is filed under `ideaId` (or left loose), and uploaded before it shows, so the web sees it too.
struct MaterialAddBar: View {
    enum Style { case shelf, idea }

    @Environment(GardenStore.self) private var store
    let ideaId: String?
    let style: Style

    @State private var showCamera = false
    @State private var showPhotos = false
    @State private var showFiles = false
    @State private var showMemo = false
    @State private var showNote = false
    @State private var picks: [PhotosPickerItem] = []
    @State private var working: String?
    @State private var problem: String?

    private var cameraAvailable: Bool { UIImagePickerController.isSourceTypeAvailable(.camera) }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            switch style {
            case .shelf:
                HStack(spacing: 10) {
                    Menu { photoChoices } label: { tile("Photos & files", "photo.on.rectangle.angled") }
                    Button { showMemo = true } label: { tile("Voice memo", "mic.fill") }
                    Button { showNote = true } label: { tile("Note", "square.and.pencil") }
                }
                .buttonStyle(.plain)
                .disabled(working != nil)
            case .idea:
                Menu {
                    photoChoices
                    Divider()
                    Button { showMemo = true } label: { Label("Record a voice memo", systemImage: "mic") }
                    Button { showNote = true } label: { Label("Write a note", systemImage: "square.and.pencil") }
                } label: {
                    Label("Add a photo, file or note", systemImage: "plus")
                        .font(.body.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 4)
                }
                .buttonStyle(.bordered)
                .tint(Color.cobalt)
                .disabled(working != nil)
            }

            if let working {
                HStack(spacing: 8) {
                    ProgressView()
                    Text(working).font(.footnote).foregroundStyle(Color.muted)
                }
            }
            if let problem {
                Text(problem).font(.footnote).foregroundStyle(Color.due).fixedSize(horizontal: false, vertical: true)
            }
        }
        .photosPicker(isPresented: $showPhotos, selection: $picks, maxSelectionCount: 10, matching: .any(of: [.images, .videos]))
        .onChange(of: picks) { _, items in
            guard !items.isEmpty else { return }
            picks = []
            Task { await add(items.map { item in { try await MaterialImport.picked(item, ideaId: ideaId) } }) }
        }
        .fileImporter(isPresented: $showFiles, allowedContentTypes: [.image, .movie, .pdf, .audio], allowsMultipleSelection: true) { result in
            guard case .success(let urls) = result else { return }
            Task { await add(urls.map { url in { try await MaterialImport.file(at: url, ideaId: ideaId) } }) }
        }
        .fullScreenCover(isPresented: $showCamera) {
            CameraPicker { image in
                Task { await add([{ try await MaterialImport.photo(image, ideaId: ideaId) }]) }
            }
            .ignoresSafeArea()
        }
        .sheet(isPresented: $showMemo) { VoiceMemoSheet(ideaId: ideaId) }
        .sheet(isPresented: $showNote) { NoteComposer(ideaId: ideaId) }
    }

    @ViewBuilder
    private var photoChoices: some View {
        if cameraAvailable {
            Button { showCamera = true } label: { Label("Take a photo", systemImage: "camera") }
        }
        Button { showPhotos = true } label: { Label("Choose photos or videos", systemImage: "photo.on.rectangle") }
        Button { showFiles = true } label: { Label("Choose a file (PDF, audio…)", systemImage: "folder") }
    }

    private func tile(_ title: String, _ icon: String) -> some View {
        VStack(spacing: 8) {
            Image(systemName: icon).font(.title3.weight(.semibold)).foregroundStyle(Color.cobalt)
            Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(Color.ink)
                .lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 16)
        .background(Color.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 18, style: .continuous).stroke(Color.cobalt.opacity(0.25), lineWidth: 1))
        .contentShape(Rectangle())
    }

    private func add(_ jobs: [() async throws -> PreparedMaterial]) async {
        problem = nil
        var problems: [String] = []
        for (index, job) in jobs.enumerated() {
            let count = jobs.count > 1 ? " \(index + 1) of \(jobs.count)" : ""
            working = "Getting\(count) ready…"
            do {
                let prepared = try await job()
                debugLog("prepared \(prepared.material.type) \(prepared.material.size) bytes")
                if store.isCloud { working = "Uploading\(count)…" }
                try await store.addMaterial(prepared.material, file: prepared.file)
                debugLog("added \(prepared.material.id)")
            } catch {
                debugLog("add failed \(error)")
                problems.append(error.localizedDescription)
            }
        }
        working = nil
        if !problems.isEmpty { problem = problems.joined(separator: " ") }
    }
}

/// The camera, with iOS's own Retake / Use Photo screen
struct CameraPicker: UIViewControllerRepresentable {
    @Environment(\.dismiss) private var dismiss
    let onPhoto: (UIImage) -> Void

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let parent: CameraPicker
        init(_ parent: CameraPicker) { self.parent = parent }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            if let image = info[.originalImage] as? UIImage { parent.onPhoto(image) }
            parent.dismiss()
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { parent.dismiss() }
    }
}

/// "Write a note": text only, nothing goes into file storage. Voice typing works here too.
struct NoteComposer: View {
    @Environment(GardenStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let ideaId: String?
    @State private var text = ""
    @State private var speech = SpeechInput()
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            // A blank page, as in Notes: the date, then a title line and the rest
            ScrollView {
                NotePage(text: $text, date: .now, focused: $focused)
                    .padding(.horizontal, Layout.margin)
                    .padding(.top, 4)
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Color.card)
            .safeAreaInset(edge: .bottom) {
                HStack(spacing: 10) {
                    MicStatus(speech: speech, field: "note")
                    Spacer()
                    MicButton(speech: speech, field: "note", text: $text)
                }
                .padding(.horizontal, Layout.margin)
                .padding(.vertical, 8)
                .background(Color.card)
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { speech.stop(); dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        speech.stop()
                        let prepared = MaterialImport.note(text, ideaId: ideaId)
                        Task { try? await store.addMaterial(prepared.material, file: nil) }
                        dismiss()
                    }
                    .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .onAppear { focused = true }
        }
        .presentationDetents([.large])
    }
}

/// "Record a voice memo": one big button to start and stop, the words appearing as you talk, then Save
struct VoiceMemoSheet: View {
    @Environment(GardenStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let ideaId: String?
    @State private var recorder = MemoRecorder()
    @State private var saving = false
    @State private var problem: String?
    @State private var saved = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 22) {
                    VStack(spacing: 4) {
                        Text(mediaClock(recorder.elapsed))
                            .font(.system(size: 52, weight: .semibold, design: .rounded))
                            .monospacedDigit()
                            .foregroundStyle(Color.ink)
                            .contentTransition(.numericText())
                        Text("Up to 10 minutes").font(.footnote).foregroundStyle(Color.muted)
                    }
                    .padding(.top, 16)

                    if recorder.phase != .done { recordButton }

                    transcriptArea

                    if let message = problem ?? recorder.problem {
                        Text(message).font(.footnote).foregroundStyle(Color.due).multilineTextAlignment(.center)
                    }
                }
                .frame(maxWidth: .infinity)
                .padding(Layout.margin)
            }
            .background(Color.paper)
            .navigationTitle("Voice memo")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { recorder.discard(); dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    if saving { ProgressView() } else {
                        Button("Save") { Task { await save() } }.disabled(recorder.phase != .done)
                    }
                }
            }
        }
        .interactiveDismissDisabled(recorder.phase == .recording || saving)
        .onDisappear { if !saved { recorder.discard() } }
    }

    private var recordButton: some View {
        let on = recorder.phase == .recording
        return Button {
            if on { recorder.stop() } else { Task { await recorder.start() } }
        } label: {
            Image(systemName: on ? "stop.fill" : "mic.fill")
                .font(.system(size: 32, weight: .semibold))
                .foregroundStyle(Color.onCobalt)
                .frame(width: 92, height: 92)
                .background(on ? Color.due : Color.cobalt, in: Circle())
                .overlay {
                    if on && !reduceMotion {
                        Circle().stroke(Color.due.opacity(0.35), lineWidth: 6).scaleEffect(1.18)
                            .phaseAnimator([false, true]) { ring, grown in ring.opacity(grown ? 0 : 1).scaleEffect(grown ? 1.15 : 1) }
                    }
                }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(on ? "Stop recording" : "Start recording")
        .sensoryFeedback(.impact, trigger: on)
    }

    @ViewBuilder
    private var transcriptArea: some View {
        switch recorder.phase {
        case .idle:
            Text("Tap the microphone and talk. Your words appear here as you speak.")
                .foregroundStyle(Color.ink2).multilineTextAlignment(.center)
        case .recording:
            Text(recorder.transcript.isEmpty ? "Listening…" : recorder.transcript)
                .foregroundStyle(recorder.transcript.isEmpty ? Color.muted : Color.ink)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(16)
                .background(Color.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        case .done:
            VStack(alignment: .leading, spacing: 8) {
                Text("Note (from your recording)").font(.subheadline.weight(.semibold)).foregroundStyle(Color.ink2)
                TextEditor(text: Bindable(recorder).transcript)
                    .scrollContentBackground(.hidden)
                    .frame(minHeight: 140)
                    .padding(10)
                    .background(Color.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                Button { recorder.discard() } label: { Label("Record again", systemImage: "arrow.counterclockwise") }
                    .buttonStyle(.bordered)
                    .tint(Color.ink2)
            }
        }
    }

    private func save() async {
        guard let file = recorder.takeFile() else { return }
        saving = true
        problem = nil
        let prepared = MaterialImport.voiceMemo(file, transcript: recorder.transcript, duration: recorder.elapsed, ideaId: ideaId)
        do {
            try await store.addMaterial(prepared.material, file: prepared.file)
            saved = true
            dismiss()
        } catch {
            problem = error.localizedDescription
        }
        saving = false
    }
}

// MARK: - Viewing one

/// One material, full size, with its note, tags, which idea it's filed under, Share, and Delete
struct MaterialViewer: View {
    @Environment(GardenStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let materialId: String

    @State private var url: URL?
    @State private var failed = false
    @State private var note = ""
    @State private var noteLoaded = false
    @State private var tagDraft = ""
    @State private var confirmingDelete = false
    @State private var quickLook: URL?
    @FocusState private var noteFocused: Bool

    private var material: Material? { store.materials.first { $0.id == materialId } }

    var body: some View {
        NavigationStack {
            Group {
                if let m = material { content(m) } else {
                    ContentUnavailableView("This material is gone", systemImage: "photo.on.rectangle.angled",
                                           description: Text("It may have been deleted on another device."))
                }
            }
            .background(material?.isNote == true ? Color.card : Color.paper)
            .navigationTitle(material?.isNote == true ? "" : (material.map(MaterialTile.kindName) ?? "Material"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    if let url, let m = material {
                        ShareLink(item: url, preview: SharePreview(m.name)) { Image(systemName: "square.and.arrow.up") }
                            .accessibilityLabel("Share")
                    }
                }
                ToolbarItem(placement: .confirmationAction) { Button("Done") { saveNote(); dismiss() } }
            }
        }
        .quickLookPreview($quickLook)
        .task(id: materialId) { await load() }
        .onDisappear { saveNote() }
    }

    private func load() async {
        guard let m = material else { return }
        if !noteLoaded { note = m.note ?? ""; noteLoaded = true }
        guard m.hasFile else { return }
        failed = false
        do { url = try await store.fileURL(for: m) } catch { failed = true }
    }

    private func saveNote() {
        guard noteLoaded, let m = material, note != (m.note ?? "") else { return }
        store.apply(.setMaterialNote(id: m.id, note: note))
    }

    @ViewBuilder
    private func content(_ m: Material) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                if m.isNote {
                    // The note itself, as a page in Notes; where it's filed and its tags sit underneath
                    NotePage(text: $note, date: m.createdAt, focused: $noteFocused)
                    Divider()
                } else {
                    preview(m)

                    VStack(alignment: .leading, spacing: 4) {
                        Text(m.name).font(.title3.weight(.semibold)).foregroundStyle(Color.ink)
                            .fixedSize(horizontal: false, vertical: true)
                        Text("Added \(m.createdAt.formatted(.dateTime.month(.abbreviated).day().year())) · \(materialMeta(m))")
                            .font(.subheadline).foregroundStyle(Color.muted)
                    }
                }

                filedUnder(m)

                if !m.isNote {
                    noteEditor(label: m.kind == .voice ? "Note (from your recording)" : "Note",
                               placeholder: m.kind == .voice ? "No transcript yet. Write what this memo is about." : "Write anything you want to remember about this.",
                               minHeight: 110)
                }

                tags(m)

                Button(role: .destructive) { confirmingDelete = true } label: {
                    Label("Delete for good", systemImage: "trash").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
                .tint(Color.due)
                .padding(.top, 6)
            }
            .padding(Layout.margin)
            .padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .onChange(of: noteFocused) { _, focused in if !focused { saveNote() } }
        .confirmationDialog("Delete \"\(m.name)\"?", isPresented: $confirmingDelete, titleVisibility: .visible) {
            Button("Delete for good", role: .destructive) {
                noteLoaded = false
                store.removeMaterial(m)
                dismiss()
            }
        } message: {
            Text("It leaves your shelf on every device, the web included. This can't be undone.")
        }
    }

    // MARK: The file itself

    @ViewBuilder
    private func preview(_ m: Material) -> some View {
        if failed {
            VStack(spacing: 12) {
                Text("This file couldn't be opened. Check your connection and try again.")
                    .foregroundStyle(Color.ink2).multilineTextAlignment(.center)
                Button("Try again") { Task { await load() } }.buttonStyle(.bordered)
            }
            .frame(maxWidth: .infinity, minHeight: 180)
            .card()
        } else if let url {
            if m.isImage, let image = UIImage(contentsOfFile: url.path) {
                Button { quickLook = url } label: {
                    Image(uiImage: image)
                        .resizable()
                        .scaledToFit()
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .frame(maxWidth: .infinity, maxHeight: 440)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Open \(m.name) full screen")
                .accessibilityHint("Pinch to zoom there")
            } else if m.isVideo || m.isAudio, Self.needsWebPlayer(m) {
                // WebM and Ogg, as some browsers record them, play through the web view instead
                WebMediaView(url: url, video: m.isVideo)
                    .frame(height: m.isVideo ? 240 : 70)
                    .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            } else if m.isVideo {
                InlineVideo(url: url)
            } else if m.isAudio {
                AudioClipView(url: url)
            } else if m.isPDF {
                VStack(spacing: 10) {
                    PDFPreview(url: url)
                        .frame(height: 420)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    Button { quickLook = url } label: { Label("Open full screen", systemImage: "arrow.up.left.and.arrow.down.right") }
                        .buttonStyle(.bordered)
                }
            } else {
                Button { quickLook = url } label: { Label("Open", systemImage: "doc") }.buttonStyle(.bordered)
            }
        } else {
            ProgressView().frame(maxWidth: .infinity, minHeight: 180)
        }
    }

    static func needsWebPlayer(_ m: Material) -> Bool {
        m.type.contains("webm") || m.type.contains("ogg")
    }

    // MARK: Details

    private func filedUnder(_ m: Material) -> some View {
        let ideas = store.ideas.filter { $0.status != .composted }
        let current = m.ideaId.flatMap { store.idea($0) }
        return HStack {
            Text("Filed under").foregroundStyle(Color.ink2)
            Spacer(minLength: 12)
            Menu {
                Button { store.apply(.fileMaterial(id: m.id, ideaId: nil)) } label: {
                    if m.ideaId == nil { Label("Not filed", systemImage: "checkmark") } else { Text("Not filed") }
                }
                Divider()
                ForEach(ideas) { idea in
                    Button { store.apply(.fileMaterial(id: m.id, ideaId: idea.id)) } label: {
                        if m.ideaId == idea.id { Label(idea.title, systemImage: "checkmark") } else { Text(idea.title) }
                    }
                }
            } label: {
                HStack(spacing: 4) {
                    Text(current?.title ?? "Not filed").lineLimit(1)
                    Image(systemName: "chevron.up.chevron.down").font(.caption.weight(.semibold))
                }
                .font(.body.weight(.medium))
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .card()
    }

    private func noteEditor(label: String, placeholder: String, minHeight: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(label).font(.subheadline.weight(.semibold)).foregroundStyle(Color.ink2)
            ZStack(alignment: .topLeading) {
                if note.isEmpty {
                    Text(placeholder).foregroundStyle(Color.muted)
                        .padding(.horizontal, 5).padding(.vertical, 8)
                        .allowsHitTesting(false)
                }
                TextEditor(text: $note)
                    .focused($noteFocused)
                    .scrollContentBackground(.hidden)
                    .frame(minHeight: minHeight)
            }
            .padding(10)
            .background(Color.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
    }

    private func tags(_ m: Material) -> some View {
        let known = store.doc.materialTags.filter { t in !m.tags.contains { $0.caseInsensitiveCompare(t) == .orderedSame } }
        return VStack(alignment: .leading, spacing: 10) {
            Text("Tags").font(.subheadline.weight(.semibold)).foregroundStyle(Color.ink2)
            if !m.tags.isEmpty {
                ChipFlow {
                    ForEach(m.tags, id: \.self) { tag in
                        Button {
                            store.apply(.setMaterialTags(id: m.id, tags: m.tags.filter { $0 != tag }))
                        } label: {
                            HStack(spacing: 6) {
                                Text(tag)
                                Image(systemName: "xmark").font(.caption2.weight(.bold))
                            }
                            .font(.subheadline)
                            .foregroundStyle(Color.ink)
                            .padding(.horizontal, 12).padding(.vertical, 7)
                            .background(Color.periSoft, in: Capsule())
                            .tapArea(5)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Remove tag \(tag)")
                    }
                }
            }
            HStack(spacing: 10) {
                TextField("Add a tag", text: $tagDraft)
                    .submitLabel(.done)
                    .onSubmit { addTag(to: m) }
                    .padding(.horizontal, 14).padding(.vertical, 10)
                    .background(Color.card, in: Capsule())
                Button("Add") { addTag(to: m) }
                    .buttonStyle(.bordered)
                    .disabled(cleanTag(tagDraft).isEmpty)
            }
            if !known.isEmpty {
                ChipFlow {
                    ForEach(known.prefix(8), id: \.self) { tag in
                        Button { tagDraft = tag; addTag(to: m) } label: {
                            Label(tag, systemImage: "plus").font(.subheadline)
                                .padding(.horizontal, 12).padding(.vertical, 7)
                                .overlay(Capsule().stroke(Color.line, lineWidth: 1))
                                .tapArea(5)
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(Color.ink2)
                        .accessibilityLabel("Add tag \(tag)")
                    }
                }
            }
        }
    }

    private func addTag(to m: Material) {
        let tag = cleanTag(tagDraft)
        tagDraft = ""
        guard !tag.isEmpty, !m.tags.contains(where: { $0.caseInsensitiveCompare(tag) == .orderedSame }) else { return }
        store.apply(.setMaterialTags(id: m.id, tags: m.tags + [tag]))
    }
}

// MARK: - Players and previews

struct InlineVideo: View {
    let url: URL
    @State private var player: AVPlayer?

    var body: some View {
        VideoPlayer(player: player)
            .aspectRatio(16 / 9, contentMode: .fit)
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .onAppear { if player == nil { player = AVPlayer(url: url) } }
            .onDisappear { player?.pause() }
    }
}

/// Play and pause, with a bar to scrub, for a voice memo or a sound file
struct AudioClipView: View {
    let url: URL
    @State private var player: AVPlayer?
    @State private var playing = false
    @State private var position: Double = 0
    @State private var length: Double = 0
    @State private var scrubbing = false
    private let tick = Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()

    var body: some View {
        HStack(spacing: 14) {
            Button {
                guard let player else { return }
                if playing { player.pause() } else {
                    if length > 0, position >= length - 0.2 { player.seek(to: .zero) }
                    try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
                    player.play()
                }
                playing.toggle()
            } label: {
                Image(systemName: playing ? "pause.fill" : "play.fill")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(Color.onCobalt)
                    .frame(width: 52, height: 52)
                    .background(Color.cobalt, in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(playing ? "Pause" : "Play")

            VStack(spacing: 2) {
                Slider(value: $position, in: 0...max(length, 0.1)) { editing in
                    scrubbing = editing
                    if !editing { player?.seek(to: CMTime(seconds: position, preferredTimescale: 600)) }
                }
                .tint(Color.cobalt)
                HStack {
                    Text(mediaClock(position)); Spacer(); Text(mediaClock(length))
                }
                .font(.caption).monospacedDigit().foregroundStyle(Color.muted)
            }
        }
        .padding(16)
        .card()
        .task {
            let p = AVPlayer(url: url)
            player = p
            if let d = try? await p.currentItem?.asset.load(.duration).seconds, d.isFinite { length = d }
        }
        .onReceive(tick) { _ in
            guard let player, !scrubbing else { return }
            position = player.currentTime().seconds.isFinite ? player.currentTime().seconds : 0
            if playing, length > 0, position >= length - 0.05 { playing = false }
        }
        .onDisappear { player?.pause() }
    }
}

struct PDFPreview: UIViewRepresentable {
    let url: URL

    func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.backgroundColor = .secondarySystemBackground
        view.document = PDFDocument(url: url)
        return view
    }

    func updateUIView(_ uiView: PDFView, context: Context) {}
}

/// A web view with the browser's own player, for sound and video recorded as WebM or Ogg by a desktop browser
struct WebMediaView: UIViewRepresentable {
    let url: URL
    let video: Bool

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.isScrollEnabled = false
        let tag = video ? "video" : "audio"
        let html = """
        <!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
        <style>html,body{margin:0;height:100%;background:transparent}body{display:flex;align-items:center}\(tag){width:100%}</style>
        <\(tag) controls playsinline preload="metadata" src="\(url.lastPathComponent)"></\(tag)>
        """
        let page = url.deletingLastPathComponent().appending(path: "\(url.lastPathComponent).html")
        try? html.write(to: page, atomically: true, encoding: .utf8)
        web.loadFileURL(page, allowingReadAccessTo: url.deletingLastPathComponent())
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

/// Chips that wrap onto as many rows as they need
struct ChipFlow: SwiftUI.Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, row: CGFloat = 0, widest: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > 0, x + size.width > width { x = 0; y += row + spacing; row = 0 }
            x += size.width + spacing
            row = max(row, size.height)
            widest = max(widest, x - spacing)
        }
        return CGSize(width: proposal.width ?? widest, height: y + row)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, row: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(.unspecified)
            if x > bounds.minX, x + size.width > bounds.maxX { x = bounds.minX; y += row + spacing; row = 0 }
            view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
            x += size.width + spacing
            row = max(row, size.height)
        }
    }
}
