import UIKit

@main
final class ReplayApp: UIResponder, UIApplicationDelegate {}

final class ReplayScene: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    guard let scene = scene as? UIWindowScene else { return }
    let window = UIWindow(windowScene: scene)
    let controller = UIViewController()
    controller.view.backgroundColor = .systemBackground
    window.rootViewController = controller
    window.makeKeyAndVisible()
    self.window = window

    DispatchQueue.global(qos: .userInitiated).async {
      let folder = Bundle.main.resourceURL!.appendingPathComponent("fixtures")
      guard let paths = try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) else {
        print("RECEIPT_REPLAY_ERROR missing fixtures folder")
        return
      }
      let photos = paths.filter { $0.pathExtension == "jpg" }.sorted { $0.lastPathComponent < $1.lastPathComponent }
      let reader = ReceiptTextReader()
      var samples: [[String: Any]] = []
      for pass in 1...3 {
        for url in photos {
          let started = ProcessInfo.processInfo.systemUptime
          let outcome = Result { try reader.read(url) }
          let elapsed = 1000 * (ProcessInfo.processInfo.systemUptime - started)
          var sample: [String: Any] = ["id": url.deletingPathExtension().lastPathComponent, "pass": pass, "ocrMs": elapsed]
          switch outcome {
          case .success(let lines): sample["lines"] = lines
          case .failure(let error): sample["error"] = error.localizedDescription
          }
          samples.append(sample)
        }
      }
      do {
        let documents = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let data = try JSONSerialization.data(withJSONObject: samples)
        try data.write(to: documents.appendingPathComponent("receipt-replay.json"), options: .atomic)
        print("RECEIPT_REPLAY_DONE")
      } catch {
        print("RECEIPT_REPLAY_ERROR", error.localizedDescription)
      }
      fflush(stdout)
    }
  }
}
