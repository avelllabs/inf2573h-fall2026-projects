import ActivityKit
import AppIntents
import Foundation

// Shared by the app and the Live Activity widget. Keep the shape in step with
// modules/tonight-rescue/ios/TonightRescueModule.swift and src/lib/tonightRescue.ts.
struct RescueAttributes: ActivityAttributes {
  struct Item: Codable, Hashable {
    var id: String
    var name: String
    var sprite: String
    var xp: Int
    var daysLeft: Int
    var status: String // pending, used or tossed
    var category: String? // so the picture can be redrawn in another theme
  }

  struct ContentState: Codable, Hashable {
    var items: [Item]
    var endsAt: Date
    var streak: Int
    var theme: String? // pixel, paper, play or paperDark; nil draws pixel
    var selected: String? // the item picked on the Lock Screen; nil means the first one still to do
  }

  var day: String
}

extension RescueAttributes.ContentState {
  // The item the buttons act on: the one picked, if it's still to do, else the first one still to do.
  var current: RescueAttributes.Item? {
    items.first { $0.id == selected && $0.status == "pending" } ?? items.first { $0.status == "pending" }
  }
  var upNext: [RescueAttributes.Item] { items.filter { $0.status == "pending" && $0.id != current?.id } }
  var rescued: Int { items.filter { $0.status == "used" }.count }
  var earnedXp: Int { items.filter { $0.status == "used" }.reduce(0) { $0 + $1.xp } }
  var finished: Bool { current == nil }
}

// Taps on the Live Activity are queued here; the app applies them to the fridge the next time it runs.
enum RescueQueue {
  static let key = "fridgepal.rescue.actions"

  static func add(itemId: String, action: String) {
    var queue = UserDefaults.standard.array(forKey: key) as? [[String: String]] ?? []
    queue.append(["itemId": itemId, "action": action, "at": ISO8601DateFormatter().string(from: Date())])
    UserDefaults.standard.set(queue, forKey: key)
  }
}

// Tapping an item picks it, so Used and Tossed work on any item in any order.
@available(iOS 17.0, *)
struct SelectRescueItemIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Pick item"
  static var isDiscoverable: Bool = false

  @Parameter(title: "Item")
  var itemId: String

  init() {}
  init(itemId: String) { self.itemId = itemId }

  func perform() async throws -> some IntentResult {
    for activity in Activity<RescueAttributes>.activities {
      var state = activity.content.state
      guard state.items.contains(where: { $0.id == itemId && $0.status == "pending" }), state.current?.id != itemId else { continue }
      state.selected = itemId
      await activity.update(ActivityContent(state: state, staleDate: state.endsAt))
    }
    return .result()
  }
}

// "Used it" on the Lock Screen or in the Dynamic Island. It runs in the app's process, so the
// fridge is updated without opening FridgePal.
@available(iOS 17.0, *)
struct UseRescueItemIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Used it"
  static var isDiscoverable: Bool = false

  @Parameter(title: "Item")
  var itemId: String

  init() {}
  init(itemId: String) { self.itemId = itemId }

  func perform() async throws -> some IntentResult {
    RescueQueue.add(itemId: itemId, action: "used")
    for activity in Activity<RescueAttributes>.activities {
      var state = activity.content.state
      guard let index = state.items.firstIndex(where: { $0.id == itemId && $0.status == "pending" }) else { continue }
      state.items[index].status = "used"
      if state.selected == itemId { state.selected = nil }
      if state.finished {
        await activity.end(ActivityContent(state: state, staleDate: nil), dismissalPolicy: .after(Date().addingTimeInterval(5 * 60)))
      } else {
        await activity.update(ActivityContent(state: state, staleDate: state.endsAt))
      }
    }
    return .result()
  }
}
