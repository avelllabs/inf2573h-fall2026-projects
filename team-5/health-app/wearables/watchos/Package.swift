// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "FormeWatchCore",
    platforms: [.macOS(.v13), .watchOS(.v10)],
    products: [.library(name: "FormeWatchCore", targets: ["FormeWatchCore"])],
    targets: [
        .target(name: "FormeWatchCore", path: "Sources",
                exclude: ["FormeWatchApp.swift", "WorkoutView.swift", "WorkoutStore.swift", "HeartRateTracker.swift", "MotionRepTracker.swift"],
                sources: ["WorkoutModel.swift", "MotionRepDetector.swift"]),
        .testTarget(name: "FormeWatchCoreTests", dependencies: ["FormeWatchCore"], path: "Tests")
    ]
)
