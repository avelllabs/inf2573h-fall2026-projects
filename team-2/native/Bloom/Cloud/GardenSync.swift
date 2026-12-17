import BloomCore
import Foundation

/// Reads and saves the shared garden: the same `bloom_gardens` row the web uses (one JSON document per person,
/// with a revision number), written only through `save_bloom_garden`, which refuses a save made against an old
/// revision. On that refusal Bloom re-reads the garden, replays its own unsaved edits on top, and tries again,
/// so a change made on the web at the same moment is never thrown away.
enum GardenSync {
    struct Remote {
        let document: GardenDocument?
        let revision: Int
    }

    enum SyncError: LocalizedError {
        case conflict, signedOut, offline, unreadable
        var errorDescription: String? {
            switch self {
            case .conflict: return "Your garden changed somewhere else at the same time."
            case .signedOut: return "Please sign in again to keep saving."
            case .offline: return "Your changes haven't reached the cloud yet. Check your connection."
            case .unreadable: return "Your cloud garden couldn't be read."
            }
        }
    }

    /// Reads the garden, or nil (revision 0) if this person has never saved one
    static func read(user: CloudUser, token: String) async throws -> Remote {
        var request = await SupabaseAuth.shared.authRequest(path: "rest/v1/bloom_gardens", method: "GET", query: [
            URLQueryItem(name: "select", value: "document,revision"),
            URLQueryItem(name: "user_id", value: "eq.\(user.id)"),
        ])
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (data, response) = try await send(request)
        try check(response)
        guard let rows = try? JSONValue.decode(data).array else { throw SyncError.unreadable }
        guard let row = rows.first else { return Remote(document: nil, revision: 0) }
        guard let doc = row["document"].flatMap({ try? GardenDocument(json: $0) }) else { throw SyncError.unreadable }
        return Remote(document: doc, revision: Int(row["revision"]?.number ?? 0))
    }

    /// Saves against `revision`; returns the new revision. Throws `.conflict` if the garden moved on meanwhile.
    static func save(_ doc: GardenDocument, user: CloudUser, token: String, revision: Int) async throws -> Int {
        var request = await SupabaseAuth.shared.authRequest(path: "rest/v1/rpc/save_bloom_garden", method: "POST")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.httpBody = try JSONValue.object([
            "garden_user_id": .string(user.id),
            "garden_document": doc.json,
            "expected_revision": .number(Double(revision)),
        ]).encoded()
        let (data, response) = try await send(request)
        if let http = response as? HTTPURLResponse, http.statusCode >= 400 {
            if String(decoding: data, as: UTF8.self).contains("garden_revision_conflict") { throw SyncError.conflict }
        }
        try check(response)
        guard let value = try? JSONValue.decode(data).number else { throw SyncError.unreadable }
        return Int(value)
    }

    /// A first garden for someone new, made the same way the web makes it (store.tsx): their Google name,
    /// email and join date, and empty lists
    static func newGarden(for user: CloudUser) -> GardenDocument {
        var account: [String: JSONValue] = [:]
        if let email = user.email { account["email"] = .string(email) }
        if let joined = user.createdAt { account["joinedAt"] = .string(joined) }
        return .empty(name: user.name ?? "Your garden", account: account)
    }

    private static func send(_ request: URLRequest) async throws -> (Data, URLResponse) {
        do { return try await URLSession.shared.data(for: request) } catch { throw SyncError.offline }
    }

    private static func check(_ response: URLResponse) throws {
        guard let http = response as? HTTPURLResponse else { throw SyncError.offline }
        if http.statusCode == 401 { throw SyncError.signedOut }
        if !(200..<300).contains(http.statusCode) { throw SyncError.offline }
    }
}
