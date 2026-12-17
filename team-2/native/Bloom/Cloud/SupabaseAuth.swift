import AuthenticationServices
import CryptoKit
import Foundation
import Security
import UIKit

/// Who is signed in, from Supabase Auth
struct CloudUser: Equatable, Codable {
    let id: String
    let email: String?
    let name: String?
    let createdAt: String?
}

/// Google sign-in through Supabase, the same project and the same `bloom://auth-callback` redirect as the web and
/// the Capacitor app. PKCE: a one-time verifier stays on the phone, Google sends back a code, and the code plus
/// the verifier become a session. Tokens live in the Keychain and are refreshed before they expire.
/// Nothing here ever logs a code or a token.
@MainActor
final class SupabaseAuth: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = SupabaseAuth()

    struct Session: Codable {
        var accessToken: String
        var refreshToken: String
        var expiresAt: Date
        var user: CloudUser
    }

    enum AuthError: LocalizedError {
        case notConfigured, cancelled, failed(String)
        var errorDescription: String? {
            switch self {
            case .notConfigured: return "Google sign-in isn't set up in this build. You can still try the demo garden."
            case .cancelled: return nil
            case .failed(let message): return message
            }
        }
    }

    private(set) var session: Session?
    private var base: URL { URL(string: "https://\(AppConfig.supabaseHost)")! }
    private var webSession: ASWebAuthenticationSession?

    override private init() {
        super.init()
        session = Keychain.load()
    }

    // MARK: Signing in and out

    func signInWithGoogle() async throws -> Session {
        guard AppConfig.cloudConfigured else { throw AuthError.notConfigured }
        let verifier = Self.randomVerifier()
        let challenge = Self.challenge(for: verifier)
        var url = URLComponents(url: base.appending(path: "auth/v1/authorize"), resolvingAgainstBaseURL: false)!
        url.queryItems = [
            .init(name: "provider", value: "google"),
            .init(name: "redirect_to", value: "bloom://auth-callback"),
            .init(name: "code_challenge", value: challenge),
            .init(name: "code_challenge_method", value: "s256"),
        ]

        let callback: URL = try await withCheckedThrowingContinuation { continuation in
            let web = ASWebAuthenticationSession(url: url.url!, callbackURLScheme: "bloom") { url, error in
                if let url { continuation.resume(returning: url) }
                else if let error = error as? ASWebAuthenticationSessionError, error.code == .canceledLogin {
                    continuation.resume(throwing: AuthError.cancelled)
                } else {
                    continuation.resume(throwing: AuthError.failed("Google sign-in didn't finish. Please try again."))
                }
            }
            web.presentationContextProvider = self
            web.prefersEphemeralWebBrowserSession = false
            webSession = web
            web.start()
        }

        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        if let message = items.first(where: { $0.name == "error_description" })?.value {
            throw AuthError.failed(message.replacingOccurrences(of: "+", with: " "))
        }
        guard let code = items.first(where: { $0.name == "code" })?.value else {
            throw AuthError.failed("Google sign-in didn't return to Bloom. Please try again.")
        }
        let new = try await token(grant: "pkce", body: ["auth_code": code, "code_verifier": verifier])
        store(new)
        return new
    }

    func signOut() async {
        if let session {
            var request = authRequest(path: "auth/v1/logout", method: "POST")
            request.setValue("Bearer \(session.accessToken)", forHTTPHeaderField: "Authorization")
            _ = try? await URLSession.shared.data(for: request)
        }
        session = nil
        Keychain.clear()
    }

    /// A valid access token, refreshed if it's about to expire. Nil means the person needs to sign in again.
    func validSession() async -> Session? {
        guard let current = session else { return nil }
        if current.expiresAt.timeIntervalSinceNow > 60 { return current }
        guard let refreshed = try? await token(grant: "refresh_token", body: ["refresh_token": current.refreshToken]) else {
            // Offline: keep the old one; the next request will retry. A rejected refresh token signs out.
            return current.expiresAt > .now ? current : nil
        }
        store(refreshed)
        return refreshed
    }

    // MARK: Supabase Auth API

    private func token(grant: String, body: [String: String]) async throws -> Session {
        var request = authRequest(path: "auth/v1/token", method: "POST", query: [URLQueryItem(name: "grant_type", value: grant)])
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200,
              let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let access = json["access_token"] as? String, let refresh = json["refresh_token"] as? String,
              let expiresIn = json["expires_in"] as? Double, let user = json["user"] as? [String: Any],
              let id = user["id"] as? String
        else {
            if grant == "refresh_token" { session = nil; Keychain.clear() }
            throw AuthError.failed("Google sign-in couldn't be completed. Please try again.")
        }
        let meta = user["user_metadata"] as? [String: Any] ?? [:]
        let name = (meta["full_name"] as? String) ?? (meta["name"] as? String)
        return Session(accessToken: access, refreshToken: refresh, expiresAt: Date.now.addingTimeInterval(expiresIn),
                       user: CloudUser(id: id, email: user["email"] as? String, name: name, createdAt: user["created_at"] as? String))
    }

    func authRequest(path: String, method: String, query: [URLQueryItem] = []) -> URLRequest {
        var url = URLComponents(url: base.appending(path: path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { url.queryItems = query }
        var request = URLRequest(url: url.url!)
        request.httpMethod = method
        request.timeoutInterval = 15
        request.setValue(AppConfig.supabaseKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        return request
    }

    private func store(_ new: Session) {
        session = new
        Keychain.save(new)
    }

    // MARK: PKCE

    private static func randomVerifier() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return base64URL(Data(bytes))
    }

    private static func challenge(for verifier: String) -> String {
        base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
    }

    private static func base64URL(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    // MARK: ASWebAuthenticationPresentationContextProviding

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap(\.windows).first { $0.isKeyWindow } ?? ASPresentationAnchor()
    }
}

/// The session in the Keychain, readable only on this device and only when it's unlocked
private enum Keychain {
    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "ca.inf2573.bloom.native.session",
        kSecAttrAccount as String: "supabase",
    ]

    static func save(_ session: SupabaseAuth.Session) {
        guard let data = try? JSONEncoder().encode(session) else { return }
        SecItemDelete(query as CFDictionary)
        var add = query
        add[kSecValueData as String] = data
        add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(add as CFDictionary, nil)
    }

    static func load() -> SupabaseAuth.Session? {
        var read = query
        read[kSecReturnData as String] = true
        read[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(read as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return try? JSONDecoder().decode(SupabaseAuth.Session.self, from: data)
    }

    static func clear() { SecItemDelete(query as CFDictionary) }
}
