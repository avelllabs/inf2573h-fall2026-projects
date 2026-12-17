import BloomCore
import SwiftUI

/// Bloom's flowers, the same drawings as the web app: brush ink, watercolour washes and pencil grain, drawn by the
/// web's app/src/lib/garden-art/flowers.js and exported as images into Assets.xcassets/Flowers.
/// Each idea grows its own kind (flowerOf in BloomCore: picked when it was planted, or one of the first five from its
/// id for older ideas), the same as on the web, in its own colour. Buds and blooms come in two versions, picked by
/// id, so neighbouring flowers of the same kind aren't identical. A resting plant leans over a little and fades.
struct PlantView: View {
    let idea: Idea
    let state: PlantState
    /// Width of the drawing. The height follows the plant's proportions.
    var width: CGFloat = 72

    /// The box the images were exported from (the web's VIEWBOX_GARDEN): 92 × 124, ground at y = 150
    static let box = CGRect(x: 14, y: 32, width: 92, height: 124)
    /// Where the plant meets the ground, as a fraction of the image's height
    private static let groundY: CGFloat = (150 - box.minY) / box.height

    /// The image for this idea at this stage, e.g. "flower-tulip-bloom-blush-2"
    static func imageName(idea: Idea, stage: Stage) -> String { flowerImageName(idea, stage: stage) }

    var body: some View {
        Image(Self.imageName(idea: idea, stage: state.stage))
            .resizable()
            .interpolation(.high)
            .frame(width: width, height: width * Self.box.height / Self.box.width)
            .rotationEffect(.degrees(state.resting ? 8 : 0), anchor: UnitPoint(x: 0.5, y: Self.groundY))
            .saturation(state.resting ? 0.45 : 1)
            .opacity(state.resting ? 0.8 : 1)
            .accessibilityElement()
            .accessibilityLabel("\(idea.title): \(state.label)")
    }
}

/// A kind of flower on its own, in its natural colours: for the album and the moment a new one is found.
/// `ghost` draws one still to find as a faint pencil outline.
struct FlowerArt: View {
    let kind: String
    var width: CGFloat = 100
    var ghost = false

    var body: some View {
        Image("flower-\(kind)-album")
            .resizable()
            .interpolation(.high)
            .frame(width: width, height: width * PlantView.box.height / PlantView.box.width)
            .saturation(ghost ? 0 : 1)
            .opacity(ghost ? 0.28 : 1)
            .accessibilityHidden(true)
    }
}
