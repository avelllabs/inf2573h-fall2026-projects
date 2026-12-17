// How the iPhone widgets look in each app theme. Plain JSON, because it travels inside the widget props
// to the widget's own JavaScript runtime (see widgets/layout.js), which can't import the app's theme.
// Pixel is the original widget design, value for value.
import { THEMES, type ThemeId } from '@/theme/themes';

// SwiftUI font designs the widget runtime understands.
type FontDesign = 'default' | 'serif' | 'rounded' | 'monospaced';

export interface WidgetSkin {
  id: ThemeId;
  // Colour around the card (shows as the widget's edge) and the card itself, per widget mood.
  frame: string;
  tints: { cream: string; pink: string; sky: string; butter: string; fridge: string; shopOn: string };
  cardRadius: number;
  ink: string;
  muted: string;
  // Surfaces inside the card: day cells, shop columns, switch.
  surface: string;
  // Thin rule under the label row (Paper's newspaper look); 0 for none.
  rule: number;
  // Outline width for tags, tiles and cells; 0 draws them flat.
  line: number;
  lineColor: string;
  radius: number;
  // Outline round tags (0 = a single filled shape) and round food stickers/cards.
  tagLine: number;
  tileLine: number;
  // Corner radius of tags and the Shopping mode switch (Play makes them pills).
  tagRadius: number;
  // Tag fills and the text on them.
  hot: string;
  // Tag for a recipe that still needs something.
  urgent: string;
  warm: string;
  info: string;
  tagText: string;
  hotText: string;
  // Card behind a food picture: Pixel and Play draw one, Paper lets the print sit on the page.
  tile: 'card' | 'bare' | 'sticker';
  tileBg: { today: string; soon: string; fresh: string; past: string };
  bars: { today: string; soon: string; fresh: string; past: string };
  freshSurface: string;
  // Card behind the finished dish in Cook tonight.
  dishBg: string;
  switchOn: string;
  // Type: labels (small caps), titles (food and dish names), body.
  labelFont: FontDesign;
  labelWeight: 'heavy' | 'bold' | 'semibold';
  titleFont: FontDesign;
  titleWeight: 'bold' | 'regular' | 'heavy';
  bodyFont: FontDesign;
  titleScale: number;
}

const pixel = THEMES.pixel.colors;

export const WIDGET_SKINS: Record<ThemeId, WidgetSkin> = {
  pixel: {
    id: 'pixel',
    frame: pixel.ink,
    tints: { cream: pixel.background, pink: '#FCE7EE', sky: '#E3F1FB', butter: '#FFF0C9', fridge: pixel.fridgeBody, shopOn: '#E3F1FB' },
    cardRadius: 21,
    ink: pixel.ink,
    muted: pixel.inkMuted,
    surface: pixel.paper,
    rule: 0,
    line: 1.5,
    lineColor: pixel.ink,
    radius: 1,
    tagRadius: 2,
    tagLine: 1.5,
    tileLine: 1.5,
    hot: pixel.todayBadgeBg,
    urgent: pixel.urgentBadgeBg,
    warm: pixel.expiringBadgeBg,
    info: pixel.sky,
    tagText: pixel.ink,
    hotText: pixel.ink,
    tile: 'card',
    tileBg: { today: pixel.todayBadgeBg, soon: pixel.expiringBadgeBg, fresh: pixel.freshBadgeBg, past: pixel.expiredBg },
    bars: { today: pixel.red, soon: pixel.orange, fresh: pixel.green, past: pixel.red },
    freshSurface: '#DCF2DE',
    dishBg: '#F2CBD5',
    switchOn: '#9EE1A7',
    labelFont: 'monospaced',
    labelWeight: 'heavy',
    titleFont: 'monospaced',
    titleWeight: 'bold',
    bodyFont: 'monospaced',
    titleScale: 1,
  },
  // Newsprint: plain white page, a black rule under the heading, red only for what is due.
  paper: {
    id: 'paper',
    frame: '#FFFFFF',
    tints: { cream: '#FFFFFF', pink: '#FFFFFF', sky: '#FFFFFF', butter: '#FFFFFF', fridge: '#FFFFFF', shopOn: '#FFFFFF' },
    cardRadius: 0,
    ink: '#141414',
    muted: '#7A7A7A',
    surface: '#FFFFFF',
    rule: 1.5,
    line: 1,
    lineColor: '#141414',
    radius: 0,
    tagRadius: 0,
    tagLine: 0,
    tileLine: 1,
    hot: '#D9261C',
    urgent: '#D9261C',
    warm: '#141414',
    info: '#141414',
    tagText: '#FFFFFF',
    hotText: '#FFFFFF',
    tile: 'bare',
    tileBg: { today: '#FFFFFF', soon: '#FFFFFF', fresh: '#FFFFFF', past: '#FFFFFF' },
    bars: { today: '#D9261C', soon: '#D9261C', fresh: '#141414', past: '#D9261C' },
    freshSurface: '#FFFFFF',
    dishBg: '#FFFFFF',
    switchOn: '#D9261C',
    labelFont: 'default',
    labelWeight: 'bold',
    titleFont: 'serif',
    titleWeight: 'regular',
    bodyFont: 'default',
    titleScale: 1.2,
  },
  // Loud colour blocks: electric-blue edge, coral and yellow stickers, round heavy type.
  play: {
    id: 'play',
    frame: '#2B59FF',
    tints: { cream: '#FFF7E8', pink: '#FFE1F1', sky: '#E1E8FF', butter: '#FFF1BF', fridge: '#FFF7E8', shopOn: '#E1E8FF' },
    cardRadius: 26,
    ink: '#1A1446',
    muted: '#6B6690',
    surface: '#FFFFFF',
    rule: 0,
    line: 1.25,
    lineColor: '#1A1446',
    radius: 1.6,
    tagRadius: 99,
    tagLine: 0,
    tileLine: 1.25,
    hot: '#FF6B57',
    urgent: '#FFB36B',
    warm: '#FFD23F',
    info: '#C2D3FF',
    tagText: '#1A1446',
    hotText: '#FFFFFF',
    tile: 'sticker',
    tileBg: { today: '#FF8C7A', soon: '#FFE27A', fresh: '#B9F0C9', past: '#FFE0DA' },
    bars: { today: '#FF6B57', soon: '#FF9F1C', fresh: '#3DDC84', past: '#FF6B57' },
    freshSurface: '#DDF7E6',
    dishBg: '#FF7AC6',
    switchOn: '#3DDC84',
    labelFont: 'rounded',
    labelWeight: 'heavy',
    titleFont: 'rounded',
    titleWeight: 'heavy',
    bodyFont: 'rounded',
    titleScale: 1.05,
  },
  // Paper at night: neutral dark stock, off-white rules, blue for what is due.
  paperDark: {
    id: 'paperDark',
    frame: '#141414',
    tints: { cream: '#141414', pink: '#141414', sky: '#141414', butter: '#141414', fridge: '#141414', shopOn: '#141414' },
    cardRadius: 0,
    ink: '#EDEDED',
    muted: '#8C8C8C',
    surface: '#1B1B1B',
    rule: 1.5,
    line: 1,
    lineColor: '#EDEDED',
    radius: 0,
    tagRadius: 0,
    tagLine: 0,
    tileLine: 1,
    hot: '#4D8DFF',
    urgent: '#4D8DFF',
    warm: '#EDEDED',
    info: '#EDEDED',
    tagText: '#141414',
    hotText: '#FFFFFF',
    tile: 'bare',
    tileBg: { today: '#141414', soon: '#141414', fresh: '#141414', past: '#141414' },
    bars: { today: '#4D8DFF', soon: '#4D8DFF', fresh: '#EDEDED', past: '#4D8DFF' },
    freshSurface: '#1B1B1B',
    dishBg: '#141414',
    switchOn: '#4D8DFF',
    labelFont: 'default',
    labelWeight: 'bold',
    titleFont: 'serif',
    titleWeight: 'regular',
    bodyFont: 'default',
    titleScale: 1.2,
  },
};

export function widgetSkin(id: ThemeId): WidgetSkin {
  return WIDGET_SKINS[id] ?? WIDGET_SKINS.pixel;
}
