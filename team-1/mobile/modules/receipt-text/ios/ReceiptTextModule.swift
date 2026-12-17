import ExpoModulesCore
import Foundation

public final class ReceiptTextModule: Module {
  #if canImport(MLKitTextRecognition)
  private let reader = ReceiptTextReader()
  private let queue = DispatchQueue(label: "FridgePal.ReceiptText", qos: .userInitiated)
  #endif

  public func definition() -> ModuleDefinition {
    Name("ReceiptText")

    #if canImport(MLKitTextRecognition)
    AsyncFunction("read") { (uri: String) throws -> [[String: Any]] in
      guard let url = URL(string: uri), url.isFileURL else { return [] }
      return try self.reader.read(url)
    }.runOnQueue(queue)
    #endif
  }
}
