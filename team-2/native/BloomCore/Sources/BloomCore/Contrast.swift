import Foundation

/// WCAG contrast between two sRGB colours (0xRRGGBB), and what a colour becomes under a see-through layer.
/// Used to keep text on the garden picture readable: at least 4.5:1, the WCAG AA level for normal text.
public enum Contrast {
    public static let minimumForText = 4.5

    /// How strongly the night layer covers the garden picture in dark mode. Chosen so near-white text stays at
    /// 4.5:1 or more over the palest part of the picture in every look (tested in BloomCoreTests).
    public static let darkScrim = 0.78

    public static func ratio(_ a: UInt32, _ b: UInt32) -> Double {
        let (x, y) = (luminance(a), luminance(b))
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    /// `top` laid over `bottom` at `alpha` (0 to 1)
    public static func blend(_ top: UInt32, over bottom: UInt32, alpha: Double) -> UInt32 {
        func channel(_ shift: UInt32) -> UInt32 {
            let t = Double((top >> shift) & 0xFF), b = Double((bottom >> shift) & 0xFF)
            return UInt32((alpha * t + (1 - alpha) * b).rounded()) << shift
        }
        return channel(16) | channel(8) | channel(0)
    }

    static func luminance(_ hex: UInt32) -> Double {
        func linear(_ shift: UInt32) -> Double {
            let c = Double((hex >> shift) & 0xFF) / 255
            return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * linear(16) + 0.7152 * linear(8) + 0.0722 * linear(0)
    }
}
