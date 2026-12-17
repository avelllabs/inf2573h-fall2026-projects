import AVFoundation
import BloomCore
import CoreTransferable
import ImageIO
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// A material ready to go on the shelf, with its file in a temporary place
struct PreparedMaterial {
    let material: Material
    let file: URL?
}

/// Turns what the phone hands over (a camera photo, picks from Photos, a file from Files) into materials the web can
/// show too: iPhone photos (HEIC) become JPEG and videos become MP4, since a desktop browser can't always open the
/// formats an iPhone saves in.
enum MaterialImport {
    enum ImportError: LocalizedError {
        case unreadable(String), tooBig(String), notKept(String)
        var errorDescription: String? {
            switch self {
            case .unreadable(let name): return "\(name) couldn't be read."
            case .tooBig(let name): return "\(name) is too big. \(MaterialLimits.keeps)"
            case .notKept(let name): return "\(name) isn't a photo, video, PDF or sound file. \(MaterialLimits.keeps)"
            }
        }
    }

    private static func temp(_ ext: String) -> URL {
        FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).\(ext)")
    }

    /// "Photo · Nov 19, 14:02", the way the web names a voice memo
    static func stampedName(_ what: String, at date: Date = .now) -> String {
        "\(what) · \(date.formatted(.dateTime.month(.abbreviated).day())), \(BloomDates.time(date))"
    }

    private static func size(of url: URL) -> Int {
        (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
    }

    private static func make(_ file: URL, name: String, type: String, ideaId: String?, duration: Double? = nil) throws -> PreparedMaterial {
        let bytes = size(of: file)
        guard MaterialLimits.canKeep(type: type, size: bytes) else {
            try? FileManager.default.removeItem(at: file)
            throw MaterialLimits.canKeep(type: type, size: 0) ? ImportError.tooBig(name) : ImportError.notKept(name)
        }
        let m = Material(ideaId: ideaId, name: name, type: type, size: bytes, createdAt: .now, kind: .file, duration: duration)
        return PreparedMaterial(material: m, file: file)
    }

    // MARK: Photos

    /// A JPEG at most 3000 points on its long side: sharp on a laptop screen, a few MB at most
    static func jpeg(from image: UIImage) -> Data? {
        let longest = max(image.size.width, image.size.height)
        let scale = min(1, 3000 / max(longest, 1))
        let size = CGSize(width: (image.size.width * scale).rounded(), height: (image.size.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        let drawn = UIGraphicsImageRenderer(size: size, format: format).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
        return drawn.jpegData(compressionQuality: 0.85)
    }

    /// The same picture with its GPS location taken out, copied without compressing it again. A photo's location
    /// says where someone lives or goes, and nothing on the shelf needs it.
    static func withoutLocation(_ data: Data) -> Data {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil), let type = CGImageSourceGetType(source) else { return data }
        let out = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(out, type, 1, nil) else { return data }
        let options: [CFString: Any] = [kCGImageMetadataShouldExcludeGPS: true]
        guard CGImageDestinationCopyImageSource(destination, source, options as CFDictionary, nil) else { return data }
        return out as Data
    }

    static func photo(_ image: UIImage, ideaId: String?) async throws -> PreparedMaterial {
        let name = stampedName("Photo")
        let data = await Task.detached { jpeg(from: image) }.value
        guard let data else { throw ImportError.unreadable("The photo") }
        let file = temp("jpg")
        try data.write(to: file)
        return try make(file, name: name, type: "image/jpeg", ideaId: ideaId)
    }

    /// Image data from Photos or Files. JPEG, PNG and GIF go up as they are (without where the photo was taken);
    /// anything else becomes a JPEG.
    static func image(_ data: Data, name: String, type: UTType?, ideaId: String?) async throws -> PreparedMaterial {
        if let type, let mime = type.preferredMIMEType, [UTType.jpeg, .png, .gif].contains(where: { type.conforms(to: $0) }) {
            let file = temp(type.preferredFilenameExtension ?? "img")
            let kept = type.conforms(to: .gif) ? data : await Task.detached { withoutLocation(data) }.value
            try kept.write(to: file)
            return try make(file, name: name, type: mime, ideaId: ideaId)
        }
        let jpeg = await Task.detached { UIImage(data: data).flatMap(jpeg(from:)) }.value
        guard let jpeg else { throw ImportError.unreadable(name) }
        let file = temp("jpg")
        try jpeg.write(to: file)
        let base = (name as NSString).deletingPathExtension
        return try make(file, name: name.contains(".") ? "\(base).jpg" : name, type: "image/jpeg", ideaId: ideaId)
    }

    // MARK: Videos

    /// An MP4 (H.264) that any browser plays, with its length, small enough for the shelf's 50 MB. It starts at the
    /// size likely to fit (1080p for a short clip, 720p up to a minute, 540p beyond) and steps down when the result is
    /// still too big, so a minute or two from the camera still goes up.
    static func video(at source: URL, name: String, ideaId: String?) async throws -> PreparedMaterial {
        let asset = AVURLAsset(url: source)
        let seconds = (try? await asset.load(.duration).seconds).flatMap { $0.isFinite ? $0 : nil }
        let sizes = [AVAssetExportPreset1920x1080, AVAssetExportPreset1280x720, AVAssetExportPreset960x540]
        let start = seconds.map { $0 <= 30 ? 0 : $0 <= 60 ? 1 : 2 } ?? 0
        let base = (name as NSString).deletingPathExtension
        let finalName = name.contains(".") ? "\(base).mp4" : name
        var exported = false
        for preset in sizes[start...] {
            let file = temp("mp4")
            guard await export(asset, preset: preset, to: file) else {
                try? FileManager.default.removeItem(at: file)
                continue
            }
            exported = true
            if size(of: file) <= MaterialLimits.maxVideoBytes {
                return try make(file, name: finalName, type: "video/mp4", ideaId: ideaId, duration: seconds)
            }
            try? FileManager.default.removeItem(at: file)
        }
        throw exported ? ImportError.tooBig(name) : ImportError.unreadable(name)
    }

    private static func export(_ asset: AVURLAsset, preset: String, to file: URL) async -> Bool {
        guard let export = AVAssetExportSession(asset: asset, presetName: preset) else { return false }
        export.shouldOptimizeForNetworkUse = true
        // Leaves out where it was filmed, like a photo's location
        export.metadataItemFilter = .forSharing()
        if #available(iOS 18, *) {
            do { try await export.export(to: file, as: .mp4); return true } catch { return false }
        } else {
            export.outputURL = file
            export.outputFileType = .mp4
            await export.export()
            return export.status == .completed
        }
    }

    // MARK: Picks from Photos

    static func picked(_ item: PhotosPickerItem, ideaId: String?) async throws -> PreparedMaterial {
        let types = item.supportedContentTypes
        debugLog("picked types \(types.map(\.identifier))")
        if types.contains(where: { $0.conforms(to: .movie) }) {
            guard let movie = try await item.loadTransferable(type: PickedMovie.self) else { throw ImportError.unreadable("That video") }
            defer { try? FileManager.default.removeItem(at: movie.url) }
            return try await video(at: movie.url, name: stampedName("Video"), ideaId: ideaId)
        }
        guard let data = try await item.loadTransferable(type: Data.self) else { throw ImportError.unreadable("That photo") }
        return try await image(data, name: stampedName("Photo"), type: types.first { $0.conforms(to: .image) }, ideaId: ideaId)
    }

    // MARK: Files

    /// A file chosen in Files: a photo, video, PDF or sound file, keeping its own name
    static func file(at url: URL, ideaId: String?) async throws -> PreparedMaterial {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let name = url.lastPathComponent
        let type = (try? url.resourceValues(forKeys: [.contentTypeKey]).contentType) ?? UTType(filenameExtension: url.pathExtension)
        guard let type else { throw ImportError.notKept(name) }

        if type.conforms(to: .image) {
            guard let data = try? Data(contentsOf: url) else { throw ImportError.unreadable(name) }
            return try await image(data, name: name, type: type, ideaId: ideaId)
        }
        if type.conforms(to: .movie) {
            // An MP4 that already fits goes up as it is; a bigger one is made smaller first
            if type.conforms(to: .mpeg4Movie), size(of: url) <= MaterialLimits.maxVideoBytes {
                return try copied(url, name: name, mime: "video/mp4", ideaId: ideaId, duration: await duration(of: url))
            }
            let local = temp(url.pathExtension.isEmpty ? "mov" : url.pathExtension)
            try FileManager.default.copyItem(at: url, to: local)
            defer { try? FileManager.default.removeItem(at: local) }
            return try await video(at: local, name: name, ideaId: ideaId)
        }
        if type.conforms(to: .pdf) { return try copied(url, name: name, mime: "application/pdf", ideaId: ideaId) }
        if type.conforms(to: .audio) {
            return try copied(url, name: name, mime: type.preferredMIMEType ?? "audio/mpeg", ideaId: ideaId, duration: await duration(of: url))
        }
        throw ImportError.notKept(name)
    }

    private static func copied(_ url: URL, name: String, mime: String, ideaId: String?, duration: Double? = nil) throws -> PreparedMaterial {
        let local = temp(url.pathExtension.isEmpty ? "bin" : url.pathExtension.lowercased())
        do { try FileManager.default.copyItem(at: url, to: local) } catch { throw ImportError.unreadable(name) }
        return try make(local, name: name, type: mime, ideaId: ideaId, duration: duration)
    }

    private static func duration(of url: URL) async -> Double? {
        guard let seconds = try? await AVURLAsset(url: url).load(.duration).seconds, seconds.isFinite, seconds > 0 else { return nil }
        return seconds
    }

    // MARK: Notes and voice memos

    static func note(_ text: String, ideaId: String?) -> PreparedMaterial {
        let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
        let m = Material(ideaId: ideaId, name: noteName(clean), type: "text/plain", size: clean.utf8.count,
                         createdAt: .now, kind: .note, note: clean)
        return PreparedMaterial(material: m, file: nil)
    }

    static func voiceMemo(_ file: URL, transcript: String, duration: Double, ideaId: String?) -> PreparedMaterial {
        let m = Material(ideaId: ideaId, name: stampedName("Voice memo"), type: "audio/mp4", size: size(of: file),
                         createdAt: .now, kind: .voice, note: transcript.trimmingCharacters(in: .whitespacesAndNewlines),
                         duration: duration)
        return PreparedMaterial(material: m, file: file)
    }
}

/// A video from Photos, copied out to a file Bloom can read
struct PickedMovie: Transferable {
    let url: URL

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(contentType: .movie) { movie in
            SentTransferredFile(movie.url)
        } importing: { received in
            let ext = received.file.pathExtension.isEmpty ? "mov" : received.file.pathExtension
            let copy = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).\(ext)")
            try FileManager.default.copyItem(at: received.file, to: copy)
            return Self(url: copy)
        }
    }
}
