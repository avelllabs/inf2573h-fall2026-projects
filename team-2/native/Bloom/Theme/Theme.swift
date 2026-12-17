import BloomCore
import CoreText
import SwiftUI
import UIKit

// Bloom's riso palette, the same values as the web app's :root tokens, with its dark-mode set.
// Every colour follows the system's light or dark appearance.
extension UIColor {
    convenience init(hex: UInt32, alpha: CGFloat = 1) {
        self.init(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255,
                  blue: CGFloat(hex & 0xFF) / 255, alpha: alpha)
    }

    static func bloom(_ light: UInt32, _ dark: UInt32) -> UIColor {
        UIColor { $0.userInterfaceStyle == .dark ? UIColor(hex: dark) : UIColor(hex: light) }
    }
}

// MARK: Looks (the web's four colour themes) and Light / Dark / Match system

/// The web's four looks (lib/look.ts), with the colour values from globals.css :root[data-look=…] and their dark sets.
/// Like the web, the choice is kept on this device only; it is never written to the shared garden.
enum Look: String, CaseIterable, Identifiable {
    case riso, sage, clay, plum
    var id: String { rawValue }

    var name: String {
        switch self {
        case .riso: return "Riso"
        case .sage: return "Sage"
        case .clay: return "Clay"
        case .plum: return "Plum"
        }
    }

    var blurb: String {
        switch self {
        case .riso: return "Cobalt and blush inks on cream paper."
        case .sage: return "Moss and forest green, with a peach blush."
        case .clay: return "Terracotta and sand, with olive leaves."
        case .plum: return "Aubergine and lilac, with a little butter yellow."
        }
    }

    var swatches: [UInt32] {
        switch self {
        case .riso: return [0x1E2A5A, 0x3155C9, 0xEFA8C0, 0xF5EFE4]
        case .sage: return [0x1F3326, 0x3D6B4A, 0xE2A98A, 0xF3F0E6]
        case .clay: return [0x3A2420, 0xA84D35, 0xD9B27C, 0xF6EFE6]
        case .plum: return [0x2E2140, 0x6B3FA0, 0xECC36A, 0xF4F0F5]
        }
    }

    /// (light, dark) for each token that changes between looks
    struct Tokens {
        let paper, card, ink, ink2, muted, line, cobalt, peri, periSoft, blush, blushDeep, leaf, ai, aiSoft: (UInt32, UInt32)
    }

    var tokens: Tokens {
        switch self {
        case .riso:
            return Tokens(paper: (0xF5EFE4, 0x15151F), card: (0xFBF8F2, 0x1E1E2C), ink: (0x1E2A5A, 0xECEBF7), ink2: (0x4A5280, 0xC3C2D6),
                          muted: (0x6C6886, 0xA3A2B8), line: (0xE2D8C8, 0x34344A), cobalt: (0x3155C9, 0xA9A6FF), peri: (0xAAB6EE, 0x5A58A0),
                          periSoft: (0xDFE4FA, 0x2A2950), blush: (0xF4D2DE, 0x3A2534), blushDeep: (0xEFA8C0, 0xF3A9CB), leaf: (0x5E8F62, 0x8FD09A),
                          ai: (0x6D4BC4, 0xC6B3FF), aiSoft: (0xEEE8FB, 0x2B2446))
        case .sage:
            return Tokens(paper: (0xF3F0E6, 0x141814), card: (0xFBFAF4, 0x1C211D), ink: (0x1F3326, 0xE8EDE6), ink2: (0x45584A, 0xC0C9BD),
                          muted: (0x5F6B60, 0xA2AD9E), line: (0xDCD6C4, 0x36403A), cobalt: (0x3D6B4A, 0x9DC3A5), peri: (0xA9C4A8, 0x4A5E4E),
                          periSoft: (0xE1EBDC, 0x243028), blush: (0xF3DCCD, 0x3A2A22), blushDeep: (0xE2A98A, 0xE8B39A), leaf: (0x5E8F62, 0xA6CB88),
                          ai: (0x6F52A3, 0xC9B6EE), aiSoft: (0xECE6F5, 0x2A2535))
        case .clay:
            return Tokens(paper: (0xF6EFE6, 0x1A1412), card: (0xFCF8F3, 0x241C19), ink: (0x3A2420, 0xF3E9E2), ink2: (0x66473F, 0xD2C2B8),
                          muted: (0x7A6259, 0xB3A197), line: (0xE8D8C8, 0x3E322C), cobalt: (0x9A4530, 0xF0A58A), peri: (0xE8B9A0, 0x6B4636),
                          periSoft: (0xF6E2D6, 0x352620), blush: (0xEFE0C4, 0x3A2F20), blushDeep: (0xD9B27C, 0xE3C08A), leaf: (0x6B7D45, 0xB8C48F),
                          ai: (0x2D6C84, 0x8FCDE3), aiSoft: (0xDFEDF1, 0x1D2B30))
        case .plum:
            return Tokens(paper: (0xF4F0F5, 0x17131F), card: (0xFBF9FC, 0x211B2C), ink: (0x2E2140, 0xEFE9F7), ink2: (0x554870, 0xCBC2DC),
                          muted: (0x6C6280, 0xABA2BF), line: (0xE2D9E8, 0x372F47), cobalt: (0x6B3FA0, 0xC9A8FF), peri: (0xC7B5E6, 0x5A4682),
                          periSoft: (0xECE4F7, 0x2C2342), blush: (0xF6E6BD, 0x3A3220), blushDeep: (0xECC36A, 0xF0CF7A), leaf: (0x5E8F62, 0x8FD09A),
                          ai: (0x17696A, 0x7FD6D0), aiSoft: (0xDCEFEE, 0x1A2E2D))
        }
    }
}

enum AppearanceMode: String, CaseIterable, Identifiable {
    case light, dark, system
    var id: String { rawValue }
    var name: String {
        switch self {
        case .light: return "Light"
        case .dark: return "Dark"
        case .system: return "Match system"
        }
    }
    var scheme: ColorScheme? {
        switch self {
        case .light: return .light
        case .dark: return .dark
        case .system: return nil
        }
    }
}

/// The look and appearance chosen on this device. The palette below reads the look, and the root view is rebuilt
/// when it changes (RootView uses `.id(theme.look)`), so every colour, Canvas included, redraws in the new look.
@Observable
@MainActor
final class ThemeStore {
    static let shared = ThemeStore()
    nonisolated(unsafe) static var currentLook: Look = Look(rawValue: UserDefaults.standard.string(forKey: "bloom.look") ?? "") ?? .riso

    var look: Look {
        didSet {
            UserDefaults.standard.set(look.rawValue, forKey: "bloom.look")
            ThemeStore.currentLook = look
            Appearance.apply()
        }
    }

    var appearance: AppearanceMode {
        didSet { UserDefaults.standard.set(appearance.rawValue, forKey: "bloom.appearance") }
    }

    private init() {
        look = ThemeStore.currentLook
        appearance = AppearanceMode(rawValue: UserDefaults.standard.string(forKey: "bloom.appearance") ?? "") ?? .system
    }
}

enum Palette {
    /// A colour that follows both the look and light or dark
    private static func themed(_ pick: @escaping (Look.Tokens) -> (UInt32, UInt32)) -> UIColor {
        UIColor { traits in
            let pair = pick(ThemeStore.currentLook.tokens)
            return UIColor(hex: traits.userInterfaceStyle == .dark ? pair.1 : pair.0)
        }
    }

    static let paper = themed { $0.paper }
    static let card = themed { $0.card }
    static let ink = themed { $0.ink }
    static let ink2 = themed { $0.ink2 }
    static let muted = themed { $0.muted }
    static let line = themed { $0.line }
    static let cobalt = themed { $0.cobalt }
    static let peri = themed { $0.peri }
    static let periSoft = themed { $0.periSoft }
    static let blush = themed { $0.blush }
    static let blushDeep = themed { $0.blushDeep }
    static let leaf = themed { $0.leaf }
    static let leafInk = UIColor.bloom(0x5E8F62, 0x7FB07F)
    static let leaf2 = UIColor.bloom(0xA9C9A0, 0x3E5E44)
    static let soil = UIColor.bloom(0xE3D6C1, 0x2A2A3A)
    static let seed = UIColor.bloom(0x8A6A4A, 0xC9A27A)
    static let center = UIColor.bloom(0xE9A23B, 0xE9A23B)
    static let due = UIColor.bloom(0x8C2F4F, 0xF7BFD6)
    /// Text and icons on delete and decline buttons: system red is under 3:1 on a bordered button's light tint,
    /// this passes 4.5:1 on paper, card and that tint in every look
    static let danger = UIColor.bloom(0xB3261E, 0xFF8A80)
    /// The fill behind white text on a swiped Delete or Remove: 6.5:1 in light and dark
    static let dangerFill = UIColor.bloom(0xB3261E, 0xB3261E)
    /// Green text and Approve: leaf green is only 3.3:1 as text, this passes 4.5:1
    static let success = UIColor.bloom(0x2E6B3A, 0x8FD09A)
    static let ai = themed { $0.ai }
    static let aiSoft = themed { $0.aiSoft }
    static let onCobalt = themed { $0.paper }
    // The hills behind a garden: leaf green mixed into the card colour, as on the web's team garden
    static let hillBack = UIColor.bloom(0xBFD0BB, 0x43554C)
    static let hillFront = UIColor.bloom(0xD5DFCF, 0x354140)
    /// Halfway between the far hill and the near one
    static let hillMid = UIColor.bloom(0xCAD8C5, 0x3C4B46)

    static func petal(_ color: PetalColor) -> UIColor {
        switch color {
        case .cobalt: return .bloom(0x3155C9, 0x8F99FF)
        case .blush: return .bloom(0xEFA8C0, 0xF3A9CB)
        case .periwinkle: return .bloom(0x8E9DEB, 0xB3BCF7)
        case .plum: return .bloom(0x7258B8, 0xBDA2F5)
        case .butter: return .bloom(0xF2C45A, 0xF2C45A)
        }
    }

    /// The second ink each petal colour is printed with (stripes, centres, bell rims)
    static func petalShade(_ color: PetalColor) -> UIColor {
        switch color {
        case .cobalt: return .bloom(0xF2B8CC, 0xF3A9CB)
        case .blush: return .bloom(0x8C9BE8, 0x8F99FF)
        case .periwinkle, .plum: return .bloom(0xF2B8CC, 0xF2B8CC)
        case .butter: return .bloom(0xEFA8C0, 0xEFA8C0)
        }
    }
}

extension View {
    /// A tap area `by` points bigger on every side than the control looks, so small controls still reach the
    /// 44×44 pt Apple asks for (and WCAG 2.5.8's 24) without changing the layout
    func tapArea(_ by: CGFloat) -> some View { contentShape(Rectangle().inset(by: -by)) }
}

extension Color {
    static let paper = Color(Palette.paper)
    static let card = Color(Palette.card)
    static let ink = Color(Palette.ink)
    static let ink2 = Color(Palette.ink2)
    static let muted = Color(Palette.muted)
    static let line = Color(Palette.line)
    static let cobalt = Color(Palette.cobalt)
    static let peri = Color(Palette.peri)
    static let periSoft = Color(Palette.periSoft)
    static let blush = Color(Palette.blush)
    static let blushDeep = Color(Palette.blushDeep)
    static let leaf = Color(Palette.leaf)
    static let due = Color(Palette.due)
    static let danger = Color(Palette.danger)
    static let dangerFill = Color(Palette.dangerFill)
    static let success = Color(Palette.success)
    static let ai = Color(Palette.ai)
    static let aiSoft = Color(Palette.aiSoft)
    static let onCobalt = Color(Palette.onCobalt)
}

/// Gaegu, Bloom's handwriting, is only for big titles. Everything else is the system font (SF Pro).
enum BloomFont {
    static let handName = "Gaegu-Bold"

    static func registerFonts() {
        guard let url = Bundle.main.url(forResource: "Gaegu-Bold", withExtension: "ttf") else { return }
        CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    }

    /// The handwriting at a size that follows the person's text size setting
    static func hand(_ size: CGFloat, relativeTo style: Font.TextStyle = .largeTitle) -> Font {
        .custom(handName, size: size, relativeTo: style)
    }

    static func handUIFont(_ size: CGFloat, style: UIFont.TextStyle) -> UIFont {
        let base = UIFont(name: handName, size: size) ?? .systemFont(ofSize: size, weight: .bold)
        return UIFontMetrics(forTextStyle: style).scaledFont(for: base)
    }
}

enum Layout {
    /// Side margin for content, as in Apple's own apps
    static let margin: CGFloat = 20
    /// Space between sections
    static let section: CGFloat = 32
}

/// Navigation bars stay quiet: page titles are drawn in Bloom's handwriting inside each page (see PageTitle),
/// because iOS 27 doesn't show a custom large-title font. Inline titles on pushed pages use the system font.
enum Appearance {
    static func apply() {
        let atTop = UINavigationBarAppearance()
        atTop.configureWithTransparentBackground()
        atTop.titleTextAttributes = [.font: UIFont.systemFont(ofSize: 17, weight: .semibold), .foregroundColor: Palette.ink]

        let scrolled = UINavigationBarAppearance()
        scrolled.configureWithDefaultBackground()
        scrolled.titleTextAttributes = atTop.titleTextAttributes

        let bar = UINavigationBar.appearance()
        bar.standardAppearance = scrolled
        bar.compactAppearance = scrolled
        bar.scrollEdgeAppearance = atTop
        bar.tintColor = Palette.cobalt
    }
}
