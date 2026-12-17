import ExpoModulesCore
import Foundation
import UIKit
import WatchConnectivity

private struct WatchTransportError: LocalizedError {
  let errorDescription: String?
  init(_ message: String) { errorDescription = message }
}

/** This object outlives the JS module so background transfers are persisted before JS starts. */
final class FormeWatchTransport: NSObject, WCSessionDelegate {
  static let shared = FormeWatchTransport()
  private let queue = DispatchQueue(label: "com.eddie.form.watch-inbox")
  private var messageHandler: ((String) -> Void)?
  private var statusHandler: (([String: Any]) -> Void)?
  private let maxBytes = 90_000

  private func storageURL() throws -> URL {
    let root = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    return root.appendingPathComponent("forme-watch-inbox-v1.json")
  }
  private func read() throws -> [String: Any] {
    let url = try storageURL()
    if !FileManager.default.fileExists(atPath: url.path) { return ["results": [String: String](), "revokes": [String]()] }
    let data = try Data(contentsOf: url)
    guard data.count <= 800_000, let value = try JSONSerialization.jsonObject(with: data) as? [String: Any], value["results"] is [String: String] else {
      throw WatchTransportError("The watch inbox needs recovery. Its saved data has been retained.")
    }
    return value
  }
  private func write(_ state: [String: Any]) throws {
    var url = try storageURL()
    let data = try JSONSerialization.data(withJSONObject: state, options: [.sortedKeys])
    try data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try url.setResourceValues(values)
  }
  private func envelope(_ raw: String, kind: String) throws -> [String: Any] {
    let data = Data(raw.utf8)
    guard data.count <= maxBytes, let value = try JSONSerialization.jsonObject(with: data) as? [String: Any],
      value["schemaVersion"] as? Int == 1, value["kind"] as? String == kind else {
      throw WatchTransportError("Unsupported watch message.")
    }
    for key in ["ownerId", "pairingId"] + (kind == "revoke" ? [] : ["sessionId"]) {
      guard let string = value[key] as? String, UUID(uuidString: string) != nil else { throw WatchTransportError("Invalid watch identity.") }
    }
    return value
  }
  private func matches(_ first: [String: Any], _ second: [String: Any], session: Bool = true) -> Bool {
    ["ownerId", "pairingId"].allSatisfy { first[$0] as? String == second[$0] as? String } &&
      (!session || first["sessionId"] as? String == second["sessionId"] as? String)
  }
  private func enqueueRevoke(_ raw: String, in state: inout [String: Any]) throws {
    let value = try envelope(raw, kind: "revoke")
    var revokes = state["revokes"] as? [String] ?? []
    for existing in revokes {
      if matches(try envelope(existing, kind: "revoke"), value, session: false) { return }
    }
    guard revokes.count < 8 else { throw WatchTransportError("Reconnect the watch to finish disconnecting previous accounts.") }
    revokes.append(raw)
    state["revokes"] = revokes
  }
  func activate() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }
  func observe(message: @escaping (String) -> Void, status: @escaping ([String: Any]) -> Void) {
    messageHandler = message
    statusHandler = status
  }
  func stopObserving() { messageHandler = nil; statusHandler = nil }

  func state() throws -> [String: Any] {
    let inbox: (pending: [String], pairing: String?) = try queue.sync {
      let state = try read()
      let owner = state["activeOwner"] as? String
      let pending = try (state["results"] as? [String: String] ?? [:]).values.filter {
        let value = try envelope($0, kind: "result")
        return owner != nil && value["ownerId"] as? String == owner
      }
      let binding = state["binding"] as? [String: Any]
      let pairing = owner != nil && binding?["ownerId"] as? String == owner ? binding?["pairingId"] as? String : nil
      return (pending, pairing)
    }
    guard WCSession.isSupported() else { return ["supported": false, "activated": false, "reachable": false, "paired": false, "bindingPairingId": (inbox.pairing as Any?) ?? NSNull(), "pendingResults": inbox.pending] }
    let session = WCSession.default
    return ["supported": true, "activated": session.activationState == .activated,
      "reachable": session.isReachable, "paired": session.isPaired && session.isWatchAppInstalled,
      "bindingPairingId": (inbox.pairing as Any?) ?? NSNull(), "pendingResults": inbox.pending]
  }
  func setOwner(_ owner: String?) throws {
    guard owner == nil || UUID(uuidString: owner!) != nil else { throw WatchTransportError("Invalid account identity.") }
    try queue.sync {
      var state = try read()
      if let binding = state["binding"] as? [String: Any], binding["ownerId"] as? String != owner {
        let value: [String: Any] = ["schemaVersion": 1, "kind": "revoke", "ownerId": binding["ownerId"]!, "pairingId": binding["pairingId"]!]
        try enqueueRevoke(String(decoding: try JSONSerialization.data(withJSONObject: value, options: [.sortedKeys]), as: UTF8.self), in: &state)
        state.removeValue(forKey: "binding")
        state["results"] = [String: String]()
      }
      state["activeOwner"] = (owner as Any?) ?? NSNull()
      try write(state)
    }
    try? flushRevokes()
  }
  func send(_ raw: String, kind: String) throws {
    let value = try envelope(raw, kind: kind)
    if kind == "revoke" {
      try queue.sync {
        var state = try read()
        // Persist the retry with local retirement, including when no active binding remains.
        try enqueueRevoke(raw, in: &state)
        if let binding = state["binding"] as? [String: Any], matches(binding, value, session: false) { state.removeValue(forKey: "binding") }
        var results = state["results"] as? [String: String] ?? [:]
        for (id, existing) in results {
          if matches(try envelope(existing, kind: "result"), value, session: false) { results.removeValue(forKey: id) }
        }
        state["results"] = results
        try write(state)
      }
      try flushRevokes()
      return
    } else {
      try flushRevokes()
      try queue.sync {
        var state = try read()
        guard state["activeOwner"] as? String == value["ownerId"] as? String else { throw WatchTransportError("Watch account changed.") }
        if kind == "plan" {
          if let binding = state["binding"] as? [String: Any], !matches(binding, value, session: false) { throw WatchTransportError("Disconnect the previous watch pairing first.") }
          state["binding"] = ["ownerId": value["ownerId"]!, "pairingId": value["pairingId"]!, "sessionId": value["sessionId"]!]
          try write(state)
        } else {
          guard let binding = state["binding"] as? [String: Any], matches(binding, value) else { throw WatchTransportError("Watch pairing changed.") }
        }
      }
    }
    try transmit(raw, kind: kind)
  }
  private func transmit(_ raw: String, kind: String) throws {
    guard WCSession.isSupported(), WCSession.default.activationState == .activated else { throw WatchTransportError("Watch connection is starting. Try again shortly.") }
    let session = WCSession.default
    guard session.isPaired, session.isWatchAppInstalled else { throw WatchTransportError("Install Forme on your paired Apple Watch first.") }
    let payload: [String: Any] = ["kind": kind, "json": raw]
    try session.updateApplicationContext(payload)
    // Durable OS transport; queue acceptance is not a cloud or device delivery receipt.
    session.transferUserInfo(payload)
    if session.isReachable { session.sendMessage(payload, replyHandler: nil, errorHandler: { _ in }) }
  }
  private func flushRevokes() throws {
    let revokes = try queue.sync { try read()["revokes"] as? [String] ?? [] }
    for raw in revokes {
      try transmit(raw, kind: "revoke")
      try queue.sync {
        var state = try read()
        state["revokes"] = (state["revokes"] as? [String] ?? []).filter { $0 != raw }
        try write(state)
      }
    }
  }
  func clear(_ sessionId: String) throws {
    try queue.sync {
      var state = try read()
      var results = state["results"] as? [String: String] ?? [:]
      results.removeValue(forKey: sessionId)
      state["results"] = results
      if let binding = state["binding"] as? [String: Any], binding["sessionId"] as? String == sessionId { state["acknowledgedSessionId"] = sessionId }
      try write(state)
    }
  }
  private func receive(_ payload: [String: Any]) {
    guard payload["kind"] as? String == "result", let raw = payload["json"] as? String else { return }
    do {
      let value = try envelope(raw, kind: "result")
      let inserted = try queue.sync { () throws -> Bool in
        var state = try read()
        guard state["activeOwner"] as? String == value["ownerId"] as? String,
          let binding = state["binding"] as? [String: Any], matches(binding, value), let id = value["sessionId"] as? String else { return false }
        if state["acknowledgedSessionId"] as? String == id { return false }
        var results = state["results"] as? [String: String] ?? [:]
        if let existing = results[id] {
          guard existing == raw else { throw WatchTransportError("Conflicting watch result; the saved copy was retained.") }
          return false
        }
        guard results.count < 8 else { throw WatchTransportError("Save existing watch results before receiving more.") }
        results[id] = raw
        state["results"] = results
        try write(state)
        return true
      }
      if inserted { DispatchQueue.main.async { self.messageHandler?(raw) } }
    } catch {
      // No acknowledgement on invalid data or storage failure. The watch keeps its frozen result.
    }
  }
  private func publishStatus() {
    DispatchQueue.main.async {
      if let state = try? self.state() { self.statusHandler?(state) }
    }
  }
  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    if activationState == .activated { try? flushRevokes() }
    publishStatus()
  }
  func sessionReachabilityDidChange(_ session: WCSession) { publishStatus() }
  func sessionWatchStateDidChange(_ session: WCSession) { publishStatus() }
  func sessionDidBecomeInactive(_ session: WCSession) { publishStatus() }
  func sessionDidDeactivate(_ session: WCSession) { session.activate() }
  func session(_ session: WCSession, didReceiveMessage message: [String: Any]) { receive(message) }
  func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) { receive(userInfo) }
  func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) { receive(applicationContext) }
}

public class FormeWatchAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    FormeWatchTransport.shared.activate()
    return true
  }
}

public class FormeWatchModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FormeWatch")
    Events("onWatchMessage", "onWatchStatus")
    OnCreate { FormeWatchTransport.shared.activate() }
    OnStartObserving {
      FormeWatchTransport.shared.observe(message: { [weak self] raw in self?.sendEvent("onWatchMessage", ["json": raw]) }, status: { [weak self] state in self?.sendEvent("onWatchStatus", state) })
    }
    OnStopObserving { FormeWatchTransport.shared.stopObserving() }
    AsyncFunction("getState") { try FormeWatchTransport.shared.state() }.runOnQueue(.main)
    AsyncFunction("setActiveOwner") { (owner: String?) in try FormeWatchTransport.shared.setOwner(owner) }.runOnQueue(.main)
    AsyncFunction("sendPlan") { (raw: String) in try FormeWatchTransport.shared.send(raw, kind: "plan") }.runOnQueue(.main)
    AsyncFunction("sendAck") { (raw: String) in try FormeWatchTransport.shared.send(raw, kind: "ack") }.runOnQueue(.main)
    AsyncFunction("revoke") { (raw: String) in try FormeWatchTransport.shared.send(raw, kind: "revoke") }.runOnQueue(.main)
    AsyncFunction("clearResult") { (id: String) in try FormeWatchTransport.shared.clear(id) }.runOnQueue(.main)
  }
}
