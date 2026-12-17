import ActivityKit
import ExpoModulesCore
import Foundation

// Same shape as targets/rescue/_shared/RescueShared.swift; ActivityKit matches the two by name.
struct RescueAttributes: ActivityAttributes {
  struct Item: Codable, Hashable {
    var id: String
    var name: String
    var sprite: String
    var xp: Int
    var daysLeft: Int
    var status: String
    var category: String? // so the picture can be redrawn in another theme
  }

  struct ContentState: Codable, Hashable {
    var items: [Item]
    var endsAt: Date
    var streak: Int
    var theme: String? // pixel, paper, play or paperDark; nil draws pixel
    var selected: String? // the item picked on the Lock Screen
  }

  var day: String
}

private let queueKey = "fridgepal.rescue.actions"

private func decode(_ json: String) throws -> RescueAttributes.ContentState {
  let decoder = JSONDecoder()
  decoder.dateDecodingStrategy = .millisecondsSince1970
  return try decoder.decode(RescueAttributes.ContentState.self, from: Data(json.utf8))
}

private func encode(_ state: RescueAttributes.ContentState, day: String) -> String? {
  let encoder = JSONEncoder()
  encoder.dateEncodingStrategy = .millisecondsSince1970
  guard let data = try? encoder.encode(state), var object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
  object["day"] = day
  guard let out = try? JSONSerialization.data(withJSONObject: object) else { return nil }
  return String(data: out, encoding: .utf8)
}

public class TonightRescueModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TonightRescue")

    // The widget's buttons need iOS 17, so older systems get notifications only.
    Function("isSupported") { () -> Bool in
      guard #available(iOS 17.0, *) else { return false }
      return ActivityAuthorizationInfo().areActivitiesEnabled
    }

    Function("current") { () -> String? in
      guard #available(iOS 17.0, *), let activity = Activity<RescueAttributes>.activities.first(where: { $0.activityState == .active || $0.activityState == .stale }) else { return nil }
      return encode(activity.content.state, day: activity.attributes.day)
    }

    AsyncFunction("start") { (day: String, json: String) async throws -> Bool in
      guard #available(iOS 17.0, *) else { return false }
      let state = try decode(json)
      for activity in Activity<RescueAttributes>.activities {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
      _ = try Activity.request(attributes: RescueAttributes(day: day), content: ActivityContent(state: state, staleDate: state.endsAt))
      return true
    }

    AsyncFunction("update") { (json: String) async throws in
      guard #available(iOS 17.0, *) else { return }
      let state = try decode(json)
      for activity in Activity<RescueAttributes>.activities {
        await activity.update(ActivityContent(state: state, staleDate: state.endsAt))
      }
    }

    // `linger` keeps the final "All rescued!" card up for a few minutes before it goes.
    AsyncFunction("end") { (json: String, linger: Bool) async throws in
      guard #available(iOS 17.0, *) else { return }
      let state = try decode(json)
      for activity in Activity<RescueAttributes>.activities {
        await activity.end(ActivityContent(state: state, staleDate: nil), dismissalPolicy: linger ? .after(Date().addingTimeInterval(5 * 60)) : .immediate)
      }
    }

    // Taps made on the Lock Screen or in the Dynamic Island since the app last looked.
    Function("takeActions") { () -> [[String: String]] in
      let queue = UserDefaults.standard.array(forKey: queueKey) as? [[String: String]] ?? []
      UserDefaults.standard.removeObject(forKey: queueKey)
      return queue
    }
  }
}
