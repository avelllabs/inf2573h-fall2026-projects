// The four app themes. Every theme fills the same palette keys, so screens keep one layout and only
// the look changes. Pixel is the original design and its values are unchanged.
//
// Besides colour, a theme says how type, lines, corners and shadows are drawn. theme.ts applies those
// rules to every stylesheet made with themedStyles(), so most screens need no theme-specific code.

export type ThemeId = 'pixel' | 'paper' | 'play' | 'paperDark';

// Exact tokens from the FridgePal Figma Make prototype (src/index.css), carried over 1:1.
const pixel = {
  background: '#FFF6E5', // --cream
  paper: '#FFFCF4', // --paper
  ink: '#2B2B3A', // --ink
  inkMuted: '#716F78', // --muted

  mint: '#BDE8D4',
  mintDark: '#63BD91',
  sky: '#CDE7F7',

  fridgeBody: '#FFF1D6',
  fridgeShadow: '#E8B923',
  fridgeOutline: '#2B2B3A',
  fridgeTeal: '#63BD91',
  fridgeTealDark: '#4A9470',
  fridgeHandle: '#2B2B3A',

  shelf: '#E7D9BE',

  // Vivid fill/dot/icon colors (--green/--yellow/--orange/--red). Use for small swatches and fills,
  // never as text color (several of these fail 4.5:1 against white/cream).
  green: '#5CC46B',
  yellow: '#FFD447',
  orange: '#FF9A3C',
  red: '#F2545B',

  // Pastel tier backgrounds for badges/pills, always paired with dark ink text.
  freshBadgeBg: '#9EE1A7',
  expiringBadgeBg: '#FFE882',
  urgentBadgeBg: '#FFBD71',
  todayBadgeBg: '#FF8D91',

  // Darkened variants safe as a TEXT color on white/cream.
  fresh: '#3FA350',
  freshBg: '#DCF2DE',
  expiring: '#CC7A00',
  expiringBg: '#FFEEC2',
  expired: '#E8453A',
  expiredBg: '#FFDFDA',

  accentPink: '#F2CBD5',
  accentYellow: '#FFD447',

  // A surface colour (cards, inputs). In the dark theme it is the raised dark surface, not white.
  white: '#FFFFFF',
};

export type Palette = { [K in keyof typeof pixel]: string };

// Paper: white newsprint, black rules, one red accent. Tones that were pastel fills become light greys.
const paper: Palette = {
  background: '#FFFFFF',
  paper: '#FFFFFF',
  ink: '#141414',
  inkMuted: '#7A7A7A',
  mint: '#F1F1F1',
  mintDark: '#141414',
  sky: '#F1F1F1',
  fridgeBody: '#FFFFFF',
  fridgeShadow: '#141414',
  fridgeOutline: '#141414',
  fridgeTeal: '#D9261C',
  fridgeTealDark: '#A81C14',
  fridgeHandle: '#141414',
  shelf: '#E4E4E4',
  green: '#D9261C',
  yellow: '#FFFFFF',
  orange: '#D9261C',
  red: '#D9261C',
  freshBadgeBg: '#F1F1F1',
  expiringBadgeBg: '#F1F1F1',
  urgentBadgeBg: '#FBE3E1',
  todayBadgeBg: '#F8D2CF',
  fresh: '#141414',
  freshBg: '#F1F1F1',
  expiring: '#5C5C5C',
  expiringBg: '#F1F1F1',
  expired: '#C42119',
  expiredBg: '#FBE3E1',
  accentPink: '#F1F1F1',
  accentYellow: '#D9261C',
  white: '#FFFFFF',
};

// Paper Dark: neutral dark grey stock, off-white rules, blue highlight.
const paperDark: Palette = {
  background: '#141414',
  paper: '#1B1B1B',
  ink: '#EDEDED',
  inkMuted: '#8C8C8C',
  mint: '#262626',
  mintDark: '#EDEDED',
  sky: '#262626',
  fridgeBody: '#141414',
  fridgeShadow: '#EDEDED',
  fridgeOutline: '#EDEDED',
  fridgeTeal: '#4D8DFF',
  fridgeTealDark: '#2F6FE0',
  fridgeHandle: '#EDEDED',
  shelf: '#2C2C2C',
  green: '#4D8DFF',
  yellow: '#141414',
  orange: '#4D8DFF',
  red: '#4D8DFF',
  freshBadgeBg: '#262626',
  expiringBadgeBg: '#262626',
  urgentBadgeBg: '#1A2A4D',
  todayBadgeBg: '#1E3566',
  fresh: '#EDEDED',
  freshBg: '#262626',
  expiring: '#B4B4B4',
  expiringBg: '#262626',
  expired: '#7DAAFF',
  expiredBg: '#1E3566',
  accentPink: '#262626',
  accentYellow: '#4D8DFF',
  white: '#1B1B1B',
};

// Play: cream base, ink-navy outlines, electric blue, coral, yellow, pink, purple.
const play: Palette = {
  background: '#FFF7E8',
  paper: '#FFFFFF',
  ink: '#1A1446',
  inkMuted: '#6B6690',
  mint: '#B9F0C9',
  mintDark: '#2FAE5C',
  sky: '#C2D3FF',
  fridgeBody: '#FFF7E8',
  fridgeShadow: '#FF9F1C',
  fridgeOutline: '#1A1446',
  fridgeTeal: '#2B59FF',
  fridgeTealDark: '#1E3FC2',
  fridgeHandle: '#1A1446',
  shelf: '#FFE7A8',
  green: '#3DDC84',
  yellow: '#FFD23F',
  orange: '#FF9F1C',
  red: '#FF6B57',
  freshBadgeBg: '#B9F0C9',
  expiringBadgeBg: '#FFE27A',
  urgentBadgeBg: '#FFB36B',
  todayBadgeBg: '#FF8C7A',
  fresh: '#1F8A4C',
  freshBg: '#DDF7E6',
  expiring: '#B86E00',
  expiringBg: '#FFF0C2',
  expired: '#E2412E',
  expiredBg: '#FFE0DA',
  accentPink: '#FF7AC6',
  accentYellow: '#FFD23F',
  white: '#FFFFFF',
};

// Font files each role can use. 'label' is for the small pixel-face text (badges, tabs, buttons),
// 'display' for the large pixel-face text (titles), 'body' for everything set in VT323.
export interface ThemeFonts {
  label: string;
  display: string;
  body: string;
  // Size multipliers: Press Start 2P is very wide and VT323 very condensed, so other faces need scaling.
  labelScale: number;
  displayScale: number;
  bodyScale: number;
  // Extra tracking for labels, as a fraction of the font size.
  labelTracking: number;
}

export interface Theme {
  id: ThemeId;
  name: string;
  blurb: string;
  dark: boolean;
  colors: Palette;
  fonts: ThemeFonts;
  // How borders, corners and shadows from the pixel stylesheets are redrawn.
  lines: 'pixel' | 'rule' | 'chunky';
  // Small swatches for the theme picker.
  swatches: string[];
}

const PIXEL_FONTS: ThemeFonts = {
  label: 'PressStart2P_400Regular',
  display: 'PressStart2P_400Regular',
  body: 'VT323_400Regular',
  labelScale: 1,
  displayScale: 1,
  bodyScale: 1,
  labelTracking: 0,
};

const PAPER_FONTS: ThemeFonts = {
  label: 'Inter_700Bold',
  display: 'InstrumentSerif_400Regular',
  body: 'Inter_500Medium',
  labelScale: 1.38,
  displayScale: 1.9,
  bodyScale: 0.72,
  labelTracking: 0.1,
};

const PLAY_FONTS: ThemeFonts = {
  label: 'Nunito_900Black',
  display: 'BricolageGrotesque_800ExtraBold',
  body: 'Nunito_700Bold',
  labelScale: 1.45,
  displayScale: 1.5,
  bodyScale: 0.78,
  labelTracking: 0.02,
};

export const THEMES: Record<ThemeId, Theme> = {
  pixel: {
    id: 'pixel',
    name: 'Pixel Art',
    blurb: 'The original arcade look.',
    dark: false,
    colors: pixel,
    fonts: PIXEL_FONTS,
    lines: 'pixel',
    swatches: ['#FFF6E5', '#2B2B3A', '#FFD447', '#CDE7F7', '#FF8D91'],
  },
  paper: {
    id: 'paper',
    name: 'Paper',
    blurb: 'Newsprint, rules and riso prints.',
    dark: false,
    colors: paper,
    fonts: PAPER_FONTS,
    lines: 'rule',
    swatches: ['#FFFFFF', '#141414', '#D9261C', '#E7B947', '#4E9E6E'],
  },
  play: {
    id: 'play',
    name: 'Play Mode',
    blurb: 'Loud colour and chunky buttons.',
    dark: false,
    colors: play,
    fonts: PLAY_FONTS,
    lines: 'chunky',
    swatches: ['#2B59FF', '#FF6B57', '#FFD23F', '#FF7AC6', '#8B5CF6'],
  },
  paperDark: {
    id: 'paperDark',
    name: 'Paper Dark',
    blurb: 'Paper at night, with blue.',
    dark: true,
    colors: paperDark,
    fonts: PAPER_FONTS,
    lines: 'rule',
    swatches: ['#141414', '#EDEDED', '#4D8DFF', '#2C2C2C', '#8C8C8C'],
  },
};

export const THEME_ORDER: ThemeId[] = ['pixel', 'paper', 'play', 'paperDark'];

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && value in THEMES;
}
