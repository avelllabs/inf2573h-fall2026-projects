import BloomCore
import Foundation
import UniformTypeIdentifiers

/// The files behind materials, in the same private Supabase Storage bucket the web uses: bloom-materials, one
/// folder per person (`<user id>/<material id>`). The bucket's rules only let a signed-in person reach their own
/// folder, so a photo uploaded here shows up on the web for the same account, and the other way round.
enum MaterialStorage {
    static let bucket = "bloom-materials"

    enum StorageError: LocalizedError {
        case upload, download, delete, signedOut
        var errorDescription: String? {
            switch self {
            case .upload: return "That file couldn't be uploaded. Check your connection and try again."
            case .download: return "That file couldn't be opened. Check your connection and try again."
            case .delete: return "Some removed files couldn't be deleted from storage yet."
            case .signedOut: return "Please sign in again to keep your materials in sync."
            }
        }
    }

    private static func path(_ id: String, user: CloudUser) -> String { "\(user.id)/\(id)" }

    /// Uploads a file from disk, so a long video never has to sit in memory
    static func upload(file: URL, id: String, type: String, user: CloudUser, token: String) async throws {
        var request = await SupabaseAuth.shared.authRequest(path: "storage/v1/object/\(bucket)/\(path(id, user: user))", method: "POST")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue(type, forHTTPHeaderField: "Content-Type")
        request.setValue("true", forHTTPHeaderField: "x-upsert")
        request.setValue("max-age=3600", forHTTPHeaderField: "Cache-Control")
        // How long the connection may sit with nothing moving. A long video still goes up, as long as it keeps moving;
        // a stalled one fails within a minute instead of spinning.
        request.timeoutInterval = 60
        debugLog("upload start \(id) \(type) \((try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? -1) bytes")
        do {
            let (data, response) = try await URLSession.shared.upload(for: request, fromFile: file)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            debugLog("upload status \(status) \(String(decoding: data.prefix(300), as: UTF8.self))")
            if status == 401 || status == 403 { throw StorageError.signedOut }
            guard (200..<300).contains(status) else { throw StorageError.upload }
        } catch let error as StorageError {
            throw error
        } catch {
            debugLog("upload failed \(error)")
            throw StorageError.upload
        }
    }

    /// Downloads a file to `destination`
    static func download(id: String, to destination: URL, user: CloudUser, token: String) async throws {
        var request = await SupabaseAuth.shared.authRequest(path: "storage/v1/object/authenticated/\(bucket)/\(path(id, user: user))", method: "GET")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.timeoutInterval = 120
        do {
            let (temp, response) = try await URLSession.shared.download(for: request)
            guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { throw StorageError.download }
            try? FileManager.default.removeItem(at: destination)
            try FileManager.default.moveItem(at: temp, to: destination)
        } catch {
            throw StorageError.download
        }
    }

    /// Deletes files, 100 at a time as the web does
    static func delete(ids: [String], user: CloudUser, token: String) async throws {
        for start in stride(from: 0, to: ids.count, by: 100) {
            let batch = ids[start..<min(start + 100, ids.count)].map { path($0, user: user) }
            var request = await SupabaseAuth.shared.authRequest(path: "storage/v1/object/\(bucket)", method: "DELETE")
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
            request.httpBody = try JSONValue.object(["prefixes": .array(batch.map { .string($0) })]).encoded()
            guard let result = try? await URLSession.shared.data(for: request),
                  let http = result.1 as? HTTPURLResponse, (200..<300).contains(http.statusCode) else { throw StorageError.delete }
        }
    }
}

/// Where material files are kept on the phone: a cache for the cloud garden (cleared when you sign out) and a
/// separate folder for the demo, which starts empty every time, as the web's demo does.
enum MaterialCache {
    static var cloudFolder: URL { folder("Materials", in: FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]) }
    static var demoFolder: URL { folder("DemoMaterials", in: FileManager.default.temporaryDirectory) }

    private static func folder(_ name: String, in parent: URL) -> URL {
        let url = parent.appending(path: name, directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    static func url(for m: Material, demo: Bool) -> URL {
        (demo ? demoFolder : cloudFolder).appending(path: "\(m.id).\(fileExtension(type: m.type, name: m.name))")
    }

    static func clear(demo: Bool) {
        try? FileManager.default.removeItem(at: demo ? demoFolder : cloudFolder)
    }

    /// A file extension that lets Quick Look, the video player and the PDF view recognise the file
    static func fileExtension(type: String, name: String) -> String {
        let mime = type.split(separator: ";").first.map { String($0).trimmingCharacters(in: .whitespaces) } ?? type
        switch mime {
        case "audio/webm", "video/webm": return "webm"
        case "audio/ogg": return "ogg"
        case "audio/mp4", "audio/x-m4a", "audio/aac": return "m4a"
        case "image/jpeg": return "jpg"
        default: break
        }
        if let ext = UTType(mimeType: mime)?.preferredFilenameExtension { return ext }
        let fromName = (name as NSString).pathExtension.lowercased()
        return fromName.isEmpty ? "bin" : fromName
    }
}

/// Prints a line in debug builds only, to follow an upload from the Mac (devicectl --console)
func debugLog(_ line: @autoclosure () -> String) {
    #if DEBUG
    print("[Bloom] \(line())")
    #endif
}

/// Bloom's Material (a photo, note or memo on the shelf), not SwiftUI's background blur of the same name
typealias Material = BloomCore.Material
