// Redraws a pixel-art style object in another theme's language: swaps the two pixel fonts for the
// theme's faces (scaled to match), and redraws borders, corners and shadows. Pure, so it is testable
// without React Native. Pixel itself passes through untouched.
import type { Theme } from './themes';

export const PIXEL_FACE = 'PressStart2P_400Regular';
export const HAND_FACE = 'VT323_400Regular';

// Pixel-face text at or above this size is a title and uses the theme's display face.
const DISPLAY_FROM = 12;

const BORDER_KEYS = ['borderWidth', 'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderRightWidth'] as const;
const RADIUS_KEYS = ['borderRadius', 'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomLeftRadius', 'borderBottomRightRadius'] as const;

type Style = Record<string, unknown>;

const round = (n: number) => Math.round(n * 2) / 2;
const num = (v: unknown): number | null => (typeof v === 'number' ? v : null);

function isCircle(style: Style): boolean {
  const r = num(style.borderRadius);
  const w = num(style.width);
  const h = num(style.height);
  if (r === null || w === null || h === null) return false;
  return r >= Math.min(w, h) / 2 - 0.5;
}

function adaptType(out: Style, theme: Theme) {
  const family = out.fontFamily;
  if (family !== PIXEL_FACE && family !== HAND_FACE) return;
  const f = theme.fonts;
  const size = num(out.fontSize) ?? 14;
  let face: string;
  let scale: number;
  let minLeading: number;
  let tracking = 0;
  if (family === HAND_FACE) {
    face = f.body;
    scale = f.bodyScale;
    minLeading = 1.28;
  } else if (size >= DISPLAY_FROM) {
    face = f.display;
    scale = f.displayScale;
    minLeading = 1.08;
  } else {
    face = f.label;
    scale = f.labelScale;
    minLeading = 1.3;
    tracking = f.labelTracking;
  }
  const fontSize = round(size * scale);
  out.fontFamily = face;
  out.fontSize = fontSize;
  const lh = num(out.lineHeight);
  if (lh !== null) out.lineHeight = Math.max(round(lh * scale), Math.ceil(fontSize * minLeading));
  if (tracking) out.letterSpacing = round(fontSize * tracking * 10) / 10;
  else if (out.letterSpacing !== undefined) out.letterSpacing = 0;
}

function adaptLines(out: Style, theme: Theme) {
  const circle = isCircle(out);
  const fullBorder = num(out.borderWidth) ?? 0;
  for (const key of BORDER_KEYS) {
    const v = num(out[key]);
    if (v === null || v === 0) continue;
    if (theme.lines === 'rule') out[key] = v > 2.4 ? 2 : 1;
    else out[key] = v >= 4 ? 5 : v >= 2 ? 2.5 : v;
  }
  if (!circle) {
    for (const key of RADIUS_KEYS) {
      const r = num(out[key]);
      if (r === null) continue;
      if (theme.lines === 'rule') out[key] = 0;
      else if (r > 0) out[key] = Math.round(r * 1.3 + 6);
    }
    if (theme.lines === 'chunky' && fullBorder >= 2 && out.borderRadius === undefined) out.borderRadius = 14;
  }
  if (out.shadowOpacity !== undefined || out.elevation !== undefined) {
    if (theme.lines === 'rule') {
      out.shadowOpacity = 0;
      out.elevation = 0;
    } else if (num(out.shadowRadius) === 0) {
      const o = (out.shadowOffset as { width?: number; height?: number } | undefined) ?? {};
      out.shadowOffset = { width: 0, height: Math.max(o.height ?? 0, o.width ?? 0, 2) + 2 };
    }
  }
}

export function adaptStyle<S extends object>(style: S, theme: Theme): S {
  if (theme.lines === 'pixel' || !style || typeof style !== 'object') return style;
  const out: Style = { ...(style as Style) };
  adaptType(out, theme);
  adaptLines(out, theme);
  return out as S;
}

export function adaptSheet<T extends Record<string, object>>(sheet: T, theme: Theme): T {
  if (theme.lines === 'pixel') return sheet;
  const out: Record<string, object> = {};
  for (const key of Object.keys(sheet)) out[key] = adaptStyle(sheet[key], theme);
  return out as T;
}
