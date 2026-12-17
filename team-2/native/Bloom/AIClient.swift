import BloomCore
import Foundation

/// Bloom's AI suggestions, from the same routes the web uses (/api/suggest and /api/breakdown on the live site).
/// When the phone is offline or the route fails, Bloom's built-in rules stand in, marked "Rules", as on the web.
enum AIClient {
    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 10
        return URLSession(configuration: config)
    }()

    /// The smallest next step for an idea
    static func suggest(idea: String, existing: [String] = []) async -> Suggestion {
        struct Reply: Decodable { let step: String; let reminder: String?; let reason: String?; let source: String? }
        if let reply: Reply = await post("api/suggest", ["idea": .string(idea), "existing": .array(existing.map { .string($0) })]),
           !reply.step.trimmingCharacters(in: .whitespaces).isEmpty {
            return Suggestion(step: reply.step,
                              reminder: ReminderPreset(rawValue: reply.reminder ?? "") ?? .tomorrow,
                              reason: reply.reason ?? "",
                              source: reply.source == "gemini" ? .gemini : .rules)
        }
        return ruleSuggestion(idea, existing: existing)
    }

    /// Small steps, or (when `allowClarify`) one question asking for more because the idea is too vague to break down
    enum Breakdown: Equatable {
        case steps([String], SuggestedBy)
        case question(String)
    }

    /// Three to five small steps in order. With `allowClarify`, a vague idea may get one question first ("Tell me a
    /// bit more"); send the answer back as `details` and Bloom gives steps without asking again.
    static func breakdown(idea: String, details: String? = nil, allowClarify: Bool = false) async -> Breakdown {
        struct Reply: Decodable { let steps: [String]?; let source: String?; let needs_more: Bool?; let question: String? }
        var body: [String: JSONValue] = ["idea": .string(idea)]
        if let details, !details.isEmpty { body["details"] = .string(details) } else if allowClarify { body["allowClarify"] = .bool(true) }
        if let reply: Reply = await post("api/breakdown", body) {
            if allowClarify, reply.needs_more == true, let question = reply.question?.trimmingCharacters(in: .whitespacesAndNewlines), !question.isEmpty {
                return .question(question)
            }
            if let steps = reply.steps, steps.count >= 2 { return .steps(steps, reply.source == "gemini" ? .gemini : .rules) }
        }
        let text = [idea, details ?? ""].joined(separator: " ")
        return .steps(rulePlan(text), .rules)
    }

    private static func post<T: Decodable>(_ path: String, _ body: [String: JSONValue]) async -> T? {
        var request = URLRequest(url: AppConfig.site.appending(path: path))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        guard let data = try? JSONValue.object(body).encoded() else { return nil }
        request.httpBody = data
        guard let (reply, response) = try? await session.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200 else { return nil }
        return try? JSONDecoder().decode(T.self, from: reply)
    }
}
