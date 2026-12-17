#if canImport(MLKitTextRecognition)
import ImageIO
import MLKitTextRecognition
import MLKitVision
import UIKit

// Call from a background queue. Downsampling keeps camera photos cheap to decode and
// applies EXIF orientation before ML Kit measures the positions of the text.
final class ReceiptTextReader {
  private lazy var recognizer = TextRecognizer.textRecognizer(options: TextRecognizerOptions())

  func read(_ url: URL) throws -> [[String: Any]] {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let thumbnail = CGImageSourceCreateThumbnailAtIndex(source, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 2400,
          ] as CFDictionary) else { return [] }

    let width = CGFloat(thumbnail.width)
    let height = CGFloat(thumbnail.height)
    let scale = min(1024 / min(width, height), 2400 / max(width, height))
    let original = UIImage(cgImage: thumbnail)
    let image: UIImage
    if scale > 1 {
      let size = CGSize(width: (width * scale).rounded(), height: (height * scale).rounded())
      let format = UIGraphicsImageRendererFormat()
      format.scale = 1
      format.opaque = true
      image = UIGraphicsImageRenderer(size: size, format: format).image { context in
        context.cgContext.interpolationQuality = .high
        original.draw(in: CGRect(origin: .zero, size: size))
      }
    } else {
      image = original
    }
    let visionImage = VisionImage(image: image)
    visionImage.orientation = .up
    let result = try recognizer.results(in: visionImage)
    return result.blocks.flatMap { block in
      block.lines.map { line in
        let frame = line.frame
        let points = line.cornerPoints
        let start = points.first?.cgPointValue ?? .zero
        let end = points.dropFirst().first?.cgPointValue ?? .zero
        let dx = end.x - start.x
        return [
          "text": line.text,
          "x": Double(frame.midX / image.size.width), "y": Double(frame.midY / image.size.height),
          "width": Double(frame.width / image.size.width), "height": Double(frame.height / image.size.height),
          "slope": dx > 0 ? Double((end.y - start.y) / image.size.height / (dx / image.size.width)) : 0,
        ]
      }
    }
  }
}
#endif
