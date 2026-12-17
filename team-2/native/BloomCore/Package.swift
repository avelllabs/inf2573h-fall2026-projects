// swift-tools-version: 5.10
import PackageDescription

// Bloom's rules, without any screens: the garden document, how plants grow, dates, reminders and the demo garden.
// Kept apart from the app so `swift test` can check it on a Mac without a simulator.
let package = Package(
    name: "BloomCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "BloomCore", targets: ["BloomCore"])],
    targets: [
        .target(name: "BloomCore"),
        .testTarget(name: "BloomCoreTests", dependencies: ["BloomCore"]),
    ]
)
