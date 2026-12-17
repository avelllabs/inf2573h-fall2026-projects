import Foundation

/// A garden invite. The link someone sends is the web page `<site>/join?garden=<name>`; its "Open in the Bloom app"
/// button opens `bloom://join?garden=<name>`, which the iPhone app handles. Bloom is signed for free, so there are
/// no Universal Links: the web page is the bridge from Messages to the app.
public enum JoinLink {
    /// The longest garden name, as when making one
    public static let maxName = 40

    /// Letters, digits and `-._~` stay as they are; everything else (spaces, `&`, `+`, emoji) is percent-encoded,
    /// so the web page and the app read back exactly the name that was sent
    private static let unreserved = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")

    /// The invite link for the web: `<site>/join?garden=<name>`
    public static func web(site: URL, garden: String) -> URL {
        link(base: site.appending(path: "join"), garden: garden)
    }

    /// The link that opens the app: `bloom://join?garden=<name>`
    public static func app(garden: String) -> URL {
        link(base: URL(string: "bloom://join")!, garden: garden)
    }

    /// The garden name from `bloom://join?garden=…` (or the web form of the same link), cleaned up; nil for any other link
    public static func garden(from url: URL) -> String? {
        guard let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        let isApp = parts.scheme == "bloom" && (parts.host == "join" || parts.path == "join" || parts.path == "/join")
        let isWeb = (parts.scheme == "https" || parts.scheme == "http") && parts.path == "/join"
        guard isApp || isWeb else { return nil }
        let raw = parts.queryItems?.first { $0.name == "garden" }?.value ?? ""
        let name = String(raw.trimmingCharacters(in: .whitespacesAndNewlines).prefix(maxName))
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return name.isEmpty ? nil : name
    }

    private static func link(base: URL, garden: String) -> URL {
        var parts = URLComponents(url: base, resolvingAgainstBaseURL: false)!
        let encoded = garden.addingPercentEncoding(withAllowedCharacters: unreserved) ?? ""
        parts.percentEncodedQuery = "garden=\(encoded)"
        return parts.url!
    }
}
