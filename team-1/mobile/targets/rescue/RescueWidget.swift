import ActivityKit
import SwiftUI
import WidgetKit

// Tonight's rescue: the food that's due, a countdown to midnight, and one-tap "Used it".
// It wears the app's theme (state.theme), like the home-screen widgets in src/lib/widgetSkin.ts.
@main
struct RescueBundle: WidgetBundle {
  var body: some Widget {
    RescueLiveActivity()
  }
}

extension Color {
  init(hex: UInt32) {
    self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
  }
}

enum Palette {
  static let cream = Color(red: 1, green: 0.965, blue: 0.898) // #FFF6E5
  static let ink = Color(red: 0.169, green: 0.169, blue: 0.227) // #2B2B3A
  static let mint = Color(red: 0.741, green: 0.91, blue: 0.831) // #BDE8D4
  static let mintDark = Color(red: 0.388, green: 0.741, blue: 0.569) // #63BD91
  static let leaf = Color(red: 0.361, green: 0.769, blue: 0.42) // #5CC46B
  static let yellow = Color(red: 1, green: 0.831, blue: 0.278) // #FFD447
  static let pink = Color(red: 1, green: 0.553, blue: 0.569) // #FF8D91
  static let shelf = Color(red: 0.906, green: 0.851, blue: 0.745) // #E7D9BE
  static let muted = Color(red: 0.443, green: 0.435, blue: 0.471) // #716F78
  static let dim = Color(white: 0.62)
  static let tile = Color(white: 0.11)
}

extension Font {
  static func pixel(_ size: CGFloat) -> Font { .custom("PressStart2P-Regular", size: size) }
  static func hand(_ size: CGFloat) -> Font { .custom("VT323-Regular", size: size) }
}

// MARK: - Themes

enum ThemeKind { case pixel, paper, play, paperDark }

// Everything that changes between themes. Pixel is the original design, value for value. The Dynamic
// Island is always black, so it has its own colours.
struct RescueStyle {
  let kind: ThemeKind
  // Lock Screen
  let background: Color
  let ink: Color
  let muted: Color
  let accent: Color // the heading on Paper; the current card's outline
  let currentFill: Color
  let usedFill: Color
  let pendingLine: Color
  let checkFill: Color
  let checkText: Color
  let barUsed: Color
  let barTossed: Color
  let barPending: Color
  let usedButtonFill: Color
  let usedButtonText: Color
  let tossedFill: Color
  let line: CGFloat
  let radius: CGFloat
  // Dynamic Island
  let islandLabel: Color
  let islandHighlight: Color
  let islandText: Color
  let islandTile: Color
  let islandTileLine: Color
  let islandUsedFill: Color
  let islandUsedText: Color
  let islandDone: Color

  static func of(_ theme: String?) -> RescueStyle {
    switch theme {
    case "paper": return .paper
    case "paperDark": return .paperDark
    case "play": return .play
    default: return .pixel
    }
  }

  static let pixel = RescueStyle(
    kind: .pixel, background: Palette.cream, ink: Palette.ink, muted: Palette.muted, accent: Palette.ink,
    currentFill: Palette.yellow, usedFill: Palette.mint.opacity(0.6), pendingLine: Palette.muted,
    checkFill: Palette.mintDark, checkText: Palette.ink,
    barUsed: Palette.mintDark, barTossed: Palette.shelf, barPending: Palette.cream,
    usedButtonFill: Palette.mint, usedButtonText: Palette.ink, tossedFill: Palette.cream,
    line: 2, radius: 0,
    islandLabel: Palette.mint, islandHighlight: Palette.yellow, islandText: Palette.cream, islandTile: Palette.tile, islandTileLine: Color(white: 0.25),
    islandUsedFill: Palette.mintDark, islandUsedText: Palette.ink, islandDone: Palette.mint
  )

  // Newsprint: white page, ink rules, red only for what is due.
  static let paper = RescueStyle(
    kind: .paper, background: .white, ink: Color(hex: 0x141414), muted: Color(hex: 0x7A7A7A), accent: Color(hex: 0xD9261C),
    currentFill: .white, usedFill: Color(hex: 0xF2F2F2), pendingLine: Color(hex: 0xB5B5B5),
    checkFill: Color(hex: 0x141414), checkText: .white,
    barUsed: Color(hex: 0x141414), barTossed: Color(hex: 0xDDDDDD), barPending: .white,
    usedButtonFill: Color(hex: 0x141414), usedButtonText: .white, tossedFill: .white,
    line: 1, radius: 0,
    islandLabel: Color(hex: 0xFF5A4F), islandHighlight: .white, islandText: .white, islandTile: .white, islandTileLine: .clear,
    islandUsedFill: .white, islandUsedText: Color(hex: 0x141414), islandDone: Color(hex: 0xFF5A4F)
  )

  // Paper at night: dark stock, off-white rules, blue for what is due.
  static let paperDark = RescueStyle(
    kind: .paperDark, background: Color(hex: 0x141414), ink: Color(hex: 0xEDEDED), muted: Color(hex: 0x8C8C8C), accent: Color(hex: 0x4D8DFF),
    currentFill: Color(hex: 0x141414), usedFill: Color(hex: 0x1F1F1F), pendingLine: Color(hex: 0x4A4A4A),
    checkFill: Color(hex: 0xEDEDED), checkText: Color(hex: 0x141414),
    barUsed: Color(hex: 0xEDEDED), barTossed: Color(hex: 0x3A3A3A), barPending: Color(hex: 0x141414),
    usedButtonFill: Color(hex: 0x4D8DFF), usedButtonText: .white, tossedFill: Color(hex: 0x141414),
    line: 1, radius: 0,
    islandLabel: Color(hex: 0x4D8DFF), islandHighlight: .white, islandText: .white, islandTile: Color(hex: 0x1B1B1B), islandTileLine: Color(hex: 0x3A3A3A),
    islandUsedFill: Color(hex: 0x4D8DFF), islandUsedText: .white, islandDone: Color(hex: 0x4D8DFF)
  )

  // Loud colour blocks: cream card, yellow and coral stickers, round heavy type, pills.
  static let play = RescueStyle(
    kind: .play, background: Color(hex: 0xFFF7E8), ink: Color(hex: 0x1A1446), muted: Color(hex: 0x6B6690), accent: Color(hex: 0x1A1446),
    currentFill: Color(hex: 0xFFE27A), usedFill: Color(hex: 0xB9F0C9), pendingLine: Color(hex: 0xA9A5C4),
    checkFill: Color(hex: 0x3DDC84), checkText: Color(hex: 0x1A1446),
    barUsed: Color(hex: 0x3DDC84), barTossed: Color(hex: 0xFFE0DA), barPending: .white,
    usedButtonFill: Color(hex: 0xFF6B57), usedButtonText: .white, tossedFill: .white,
    line: 1.5, radius: 12,
    islandLabel: Color(hex: 0xFFD23F), islandHighlight: Color(hex: 0xFFD23F), islandText: .white, islandTile: Color(hex: 0xFFE27A), islandTileLine: .clear,
    islandUsedFill: Color(hex: 0xFF6B57), islandUsedText: .white, islandDone: Color(hex: 0x3DDC84)
  )

  var isPixel: Bool { kind == .pixel }
  var isPaper: Bool { kind == .paper || kind == .paperDark }

  // Pixel shouts in Press Start; the other themes keep sentence case outside small labels.
  func caps(_ text: String) -> String { isPixel ? text.uppercased() : text }

  // Small labels and buttons. Sizes are given in Press Start points.
  func label(_ size: CGFloat) -> Font {
    switch kind {
    case .pixel: return .pixel(size)
    case .play: return .system(size: size * 1.45, weight: .heavy, design: .rounded)
    case .paper, .paperDark: return .system(size: size * 1.4, weight: .bold)
    }
  }

  // Food names and headlines. Sizes are given in VT323 points.
  func title(_ size: CGFloat) -> Font {
    switch kind {
    case .pixel: return .hand(size)
    case .play: return .system(size: size * 0.78, weight: .heavy, design: .rounded)
    case .paper, .paperDark: return .system(size: size * 0.86, design: .serif)
    }
  }

  // Body text and the countdown. Sizes are given in VT323 points.
  func body(_ size: CGFloat) -> Font {
    switch kind {
    case .pixel: return .hand(size)
    case .play: return .system(size: size * 0.74, weight: .semibold, design: .rounded)
    case .paper, .paperDark: return .system(size: size * 0.74)
    }
  }

  var shape: RoundedRectangle { RoundedRectangle(cornerRadius: radius) }
}

// MARK: - Pieces

// Pixel sprites stay crisp; the Paper and Play prints are smoothed.
struct Sprite: View {
  let key: String
  let size: CGFloat
  var body: some View {
    Image(key).resizable().interpolation(key.hasPrefix("paper-") || key.hasPrefix("play-") ? .high : .none).frame(width: size, height: size)
  }
}

// Sprout, drawn like Buddy.tsx (64×70 at scale 1).
struct Sprout: View {
  var scale: CGFloat = 0.5
  var body: some View {
    ZStack(alignment: .top) {
      Rectangle().fill(Palette.ink).frame(width: 4, height: 14)
      UnevenRoundedRectangle(topLeadingRadius: 0, bottomLeadingRadius: 8, bottomTrailingRadius: 0, topTrailingRadius: 8)
        .fill(Palette.leaf)
        .overlay(UnevenRoundedRectangle(topLeadingRadius: 0, bottomLeadingRadius: 8, bottomTrailingRadius: 0, topTrailingRadius: 8).stroke(Palette.ink, lineWidth: 2))
        .frame(width: 14, height: 9)
        .offset(x: 9)
      VStack(spacing: 2) {
        ZStack {
          RoundedRectangle(cornerRadius: 14).fill(Palette.mint)
          RoundedRectangle(cornerRadius: 14).stroke(Palette.ink, lineWidth: 2.5)
          VStack(spacing: 3) {
            HStack(spacing: 10) { Rectangle().fill(Palette.ink).frame(width: 5, height: 5); Rectangle().fill(Palette.ink).frame(width: 5, height: 5) }
            HStack(spacing: 4) {
              Rectangle().fill(Palette.pink).frame(width: 5, height: 3)
              UnevenRoundedRectangle(topLeadingRadius: 0, bottomLeadingRadius: 4, bottomTrailingRadius: 4, topTrailingRadius: 0).fill(Palette.ink).frame(width: 12, height: 4)
              Rectangle().fill(Palette.pink).frame(width: 5, height: 3)
            }
          }
        }
        .frame(width: 50, height: 42)
        HStack(spacing: 16) { Rectangle().fill(Palette.ink).frame(width: 4, height: 7); Rectangle().fill(Palette.ink).frame(width: 4, height: 7) }
      }
      .padding(.top, 19)
    }
    .frame(width: 64, height: 70)
    .scaleEffect(scale)
    .frame(width: 64 * scale, height: 70 * scale)
  }
}

// Sprout in the theme's style: the drawn pixel Sprout, or the Paper / Play print.
struct ThemedSprout: View {
  let style: RescueStyle
  var scale: CGFloat = 0.5
  var body: some View {
    switch style.kind {
    case .pixel: Sprout(scale: scale)
    case .play: Sprite(key: "play-sprout", size: 70 * scale)
    case .paper, .paperDark: Sprite(key: "paper-sprout", size: 70 * scale)
    }
  }
}

// The streak flame: the pixel sprite, or a plain flame in the theme's accent.
struct Flame: View {
  let style: RescueStyle
  var size: CGFloat = 14
  var body: some View {
    if style.isPixel {
      Sprite(key: "ui_flame", size: size)
    } else {
      Image(systemName: "flame.fill").font(.system(size: size * 0.9, weight: .bold))
        .foregroundStyle(style.kind == .play ? style.usedButtonFill : style.accent)
    }
  }
}

struct Countdown: View {
  let endsAt: Date
  var body: some View {
    Text(timerInterval: Date()...max(endsAt, Date()), countsDown: true, showsHours: true)
      .monospacedDigit()
  }
}

func dueLabel(_ item: RescueAttributes.Item) -> String {
  item.daysLeft <= 0 ? "best by today" : item.daysLeft == 1 ? "best by tomorrow" : "best in \(item.daysLeft) days"
}

struct UsedButton: View {
  let style: RescueStyle
  let item: RescueAttributes.Item
  let label: String
  var onDark = false
  var body: some View {
    Button(intent: UseRescueItemIntent(itemId: item.id)) {
      Text(label)
        .font(style.label(8))
        .lineLimit(1)
        .minimumScaleFactor(0.7)
        .foregroundStyle(onDark ? style.islandUsedText : style.usedButtonText)
        .frame(maxWidth: .infinity)
        .padding(.vertical, onDark ? 7 : 8)
        .background(onDark ? style.islandUsedFill : style.usedButtonFill, in: style.shape)
        .overlay(style.shape.stroke(style.ink, lineWidth: onDark || !style.isPixel ? 0 : 2.5))
    }
    .buttonStyle(.plain)
  }
}

struct TossedButton: View {
  let style: RescueStyle
  let item: RescueAttributes.Item
  var onDark = false
  var body: some View {
    Link(destination: URL(string: "fridgepal:///?toss=\(item.id)")!) {
      Text(style.caps("Tossed"))
        .font(style.label(8))
        .foregroundStyle(onDark ? style.islandText : style.ink)
        .frame(maxWidth: .infinity)
        .padding(.vertical, onDark ? 7 : 8)
        .background(onDark ? Color.clear : style.tossedFill, in: style.shape)
        .overlay(style.shape.stroke(onDark ? Color(white: 0.3) : style.ink, lineWidth: style.isPixel ? 2.5 : style.line))
    }
  }
}

// MARK: - Lock Screen

struct LockScreenView: View {
  let state: RescueAttributes.ContentState
  let isStale: Bool
  var style: RescueStyle { .of(state.theme) }

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack(spacing: 8) {
        if !state.finished && !isStale { ThemedSprout(style: style, scale: 0.26) }
        Text("TONIGHT'S RESCUE").font(style.label(8)).tracking(style.isPixel ? 0 : 0.8).foregroundStyle(style.accent)
        Spacer()
        if !state.finished && !isStale {
          Countdown(endsAt: state.endsAt).font(style.body(22)).foregroundStyle(style.ink)
            .multilineTextAlignment(.trailing).frame(width: 84, alignment: .trailing)
        }
      }
      if style.isPaper {
        Rectangle().fill(style.ink).frame(height: 1.5) // Paper's rule under the heading
      }
      if state.finished || isStale {
        finishedBody
      } else {
        cards
        progress
        if let current = state.current {
          HStack(spacing: 10) {
            UsedButton(style: style, item: current, label: style.isPixel ? "USED \(current.name.uppercased())" : "Used \(current.name.lowercased())")
            TossedButton(style: style, item: current).frame(width: 104)
          }
        }
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
    .activityBackgroundTint(style.background)
    .activitySystemActionForegroundColor(style.ink)
  }

  var cards: some View {
    HStack(spacing: 8) {
      ForEach(state.items, id: \.id) { item in
        if item.status == "pending" && item.id != state.current?.id {
          // Any item still to do can be picked; Used and Tossed then act on it.
          Button(intent: SelectRescueItemIntent(itemId: item.id)) { card(item) }.buttonStyle(.plain)
        } else {
          card(item)
        }
      }
    }
  }

  func card(_ item: RescueAttributes.Item) -> some View {
    let isCurrent = item.id == state.current?.id
    let waiting = item.status == "pending" && !isCurrent
    return HStack(spacing: 6) {
      Sprite(key: item.sprite, size: 24).opacity(waiting ? 0.55 : 1)
      Text(item.name).font(style.title(17)).lineLimit(1).minimumScaleFactor(0.7)
        .foregroundStyle(item.status == "tossed" ? style.muted : style.ink)
        .strikethrough(item.status == "tossed")
    }
    .frame(maxWidth: .infinity)
    .padding(.vertical, 5)
    .padding(.horizontal, 4)
    .background(isCurrent ? style.currentFill : item.status == "used" ? style.usedFill : Color.clear, in: style.shape)
    .overlay(
      style.shape.strokeBorder(isCurrent ? style.accent : waiting ? style.pendingLine : style.ink,
                               style: StrokeStyle(lineWidth: isCurrent ? style.line + 1 : style.line, dash: waiting ? [4, 3] : []))
    )
    .overlay(alignment: .topTrailing) {
      if item.status == "used" {
        Text("✓").font(style.label(7)).foregroundStyle(style.checkText).padding(3)
          .background(style.checkFill, in: style.kind == .play ? AnyShape(Circle()) : AnyShape(Rectangle()))
          .overlay(Rectangle().stroke(style.ink, lineWidth: style.isPixel ? 2 : 0)).offset(x: 6, y: -6)
      }
    }
  }

  var progress: some View {
    HStack(spacing: 3) {
      ForEach(state.items, id: \.id) { item in
        style.shape.fill(item.status == "used" ? style.barUsed : item.status == "tossed" ? style.barTossed : style.barPending)
          .frame(height: style.isPixel ? 8 : 6)
          .overlay(style.shape.stroke(style.ink, lineWidth: style.isPixel ? 2 : style.line))
      }
      HStack(spacing: 4) {
        Flame(style: style)
        Text("\(state.streak)").font(style.body(20)).foregroundStyle(style.ink)
      }
      .padding(.leading, 6)
    }
  }

  var finishedBody: some View {
    HStack(spacing: 14) {
      ThemedSprout(style: style, scale: 0.6)
      VStack(alignment: .leading, spacing: 4) {
        Text(headline).font(style.isPixel ? style.label(11) : style.title(26)).foregroundStyle(style.ink)
        Text(summary).font(style.body(20)).foregroundStyle(style.ink)
        HStack(spacing: 6) {
          Flame(style: style)
          Text("\(state.streak)-day streak").font(style.body(18)).foregroundStyle(style.muted)
        }
      }
    }
  }

  var headline: String {
    if state.rescued == state.items.count { return style.caps("All rescued!") }
    if state.rescued == 0 { return style.caps(isStale ? "Time's up" : "Done for tonight") }
    return style.caps("\(state.rescued) of \(state.items.count) rescued")
  }

  var summary: String {
    state.rescued > 0 ? "Used in time · +\(state.earnedXp) XP" : "Tomorrow's a new day"
  }
}

// MARK: - Dynamic Island

struct RescueLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: RescueAttributes.self) { context in
      LockScreenView(state: context.state, isStale: context.isStale)
    } dynamicIsland: { context in
      let state = context.state
      let current = state.current
      let style = RescueStyle.of(state.theme)
      return DynamicIsland {
        // Icon and title share the leading region so they stay together; the centre region
        // sits under the camera and would leave a gap between them.
        DynamicIslandExpandedRegion(.leading) {
          HStack(spacing: 10) {
            if let current {
              Sprite(key: current.sprite, size: 30)
                .padding(5)
                .background(style.islandTile, in: style.shape)
                .overlay(style.shape.stroke(style.islandTileLine, lineWidth: 2))
              VStack(alignment: .leading, spacing: 2) {
                Text("TONIGHT'S RESCUE").font(style.label(7)).tracking(style.isPixel ? 0 : 0.6).foregroundStyle(style.islandLabel).lineLimit(1).fixedSize()
                Text(current.name).font(style.title(22)).foregroundStyle(style.islandText).lineLimit(1).minimumScaleFactor(0.7)
                Text(dueLabel(current)).font(style.body(15)).foregroundStyle(Palette.dim).lineLimit(1)
              }
            } else {
              ThemedSprout(style: style, scale: 0.55)
              VStack(alignment: .leading, spacing: 2) {
                Text(style.caps(state.rescued == state.items.count ? "All rescued!" : "\(state.rescued) of \(state.items.count) rescued"))
                  .font(style.isPixel ? style.label(9) : style.title(22)).foregroundStyle(style.isPixel ? Palette.yellow : style.islandDone).fixedSize()
                Text("+\(state.earnedXp) XP · \(state.streak)-day streak").font(style.body(18)).foregroundStyle(style.islandText).lineLimit(1)
              }
            }
          }
          .padding(.leading, 4)
          .dynamicIsland(verticalPlacement: .belowIfTooWide)
        }
        DynamicIslandExpandedRegion(.trailing) {
          if current != nil {
            VStack(alignment: .trailing, spacing: 4) {
              Countdown(endsAt: state.endsAt).font(style.body(22)).foregroundStyle(style.islandHighlight)
                .multilineTextAlignment(.trailing).frame(width: 84, alignment: .trailing)
              // Tap another item to switch to it.
              HStack(spacing: 6) {
                ForEach(state.upNext, id: \.id) { item in
                  Button(intent: SelectRescueItemIntent(itemId: item.id)) {
                    Sprite(key: item.sprite, size: 20)
                      .padding(3)
                      .background(style.islandTile, in: style.shape)
                      .overlay(style.shape.stroke(style.islandTileLine, lineWidth: 1.5))
                  }
                  .buttonStyle(.plain)
                }
              }
            }
          }
        }
        DynamicIslandExpandedRegion(.bottom) {
          if let current {
            HStack(spacing: 10) {
              UsedButton(style: style, item: current, label: style.isPixel ? "USED IT +\(current.xp)" : "Used it · +\(current.xp)", onDark: true)
              TossedButton(style: style, item: current, onDark: true).frame(width: 92)
            }
            // The island's bottom corners are deeply rounded; keep the buttons clear of them.
            .padding(.horizontal, 18)
            .padding(.bottom, 10)
          }
        }
      } compactLeading: {
        if let current {
          HStack(spacing: 4) {
            Sprite(key: current.sprite, size: 20)
            Text("\(state.items.filter { $0.status == "pending" }.count)")
              .font(style.label(7)).foregroundStyle(style.islandHighlight)
          }
        } else {
          ThemedSprout(style: style, scale: 0.3)
        }
      } compactTrailing: {
        if current != nil {
          Countdown(endsAt: state.endsAt).font(style.body(17)).foregroundStyle(style.islandHighlight)
            .multilineTextAlignment(.trailing).frame(width: 62, alignment: .trailing)
        } else {
          Text("+\(state.earnedXp)").font(style.body(20)).foregroundStyle(style.islandDone)
        }
      } minimal: {
        if let current {
          Sprite(key: current.sprite, size: 20)
        } else {
          ThemedSprout(style: style, scale: 0.28)
        }
      }
      .widgetURL(URL(string: "fridgepal:///"))
      .keylineTint(style.islandDone)
    }
  }
}
