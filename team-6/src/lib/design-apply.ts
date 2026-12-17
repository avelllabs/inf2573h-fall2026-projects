/**
 * Shared between the dev-only editor (design-mode.tsx) and the production applier
 * (design-overrides.tsx): the override shape and how it is painted onto the DOM.
 */
export type Override = {
  sel: string;
  text?: string;
  style?: Record<string, string>;
  hidden?: boolean;
  /** Free move, in px, applied as a transform. */
  dx?: number;
  dy?: number;
  rot?: number;
  scale?: number;
  /** Background gradient, rendered to background-image. null = explicitly solid. */
  grad?: { type: 'linear' | 'radial'; angle: number; from: string; to: string } | null;
  /** New index among siblings. */
  order?: number;
  /** Colours set while in dark mode. Light colours never leak into dark, and vice versa. */
  dark?: { style?: Record<string, string>; grad?: Override['grad'] };
};
/** Properties that are colours and therefore kept separately per theme. */
export const COLOR_PROPS = new Set(['color', 'background-color', 'border-color']);
export const isDark = () =>
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
/** The override as it should look right now: shared props plus this theme's colours only. */
export function forTheme(o: Override): Override {
  const shared: Record<string, string> = {};
  for (const [k, v] of Object.entries(o.style || {})) if (!COLOR_PROPS.has(k)) shared[k] = v;
  if (!isDark()) {
    const light: Record<string, string> = {};
    for (const [k, v] of Object.entries(o.style || {})) if (COLOR_PROPS.has(k)) light[k] = v;
    return { ...o, style: { ...shared, ...light } };
  }
  return { ...o, style: { ...shared, ...(o.dark?.style || {}) }, grad: o.dark?.grad };
}
export const THEME_KEY_LIGHT = 'grid:design:theme';
export const THEME_KEY_DARK = 'grid:design:theme:dark';
export const themeKey = () => (isDark() ? THEME_KEY_DARK : THEME_KEY_LIGHT);
/** Site-wide colours you can repaint: the page, its tiles, cards, and the blue. */
export const THEME_VARS: { v: string; label: string }[] = [
  { v: '--bg', label: 'Page background' },
  { v: '--surface-2', label: 'Tiles and wells' },
  { v: '--card', label: 'Cards' },
  { v: '--card-line', label: 'Card border' },
  { v: '--ai-1', label: 'AI gradient, start (purple)' },
  { v: '--ai-2', label: 'AI gradient, middle (white)' },
  { v: '--ai-3', label: 'AI gradient, end (purple)' },
  { v: '--insight-line', label: 'AI card border' },
  { v: '--accent', label: 'Accent blue' },
  { v: '--brand', label: 'Buttons and nav' },
  { v: '--fg', label: 'Text' },
  { v: '--muted', label: 'Secondary text' },
];
export function applyTheme(t: Record<string, string>) {
  for (const { v } of THEME_VARS) {
    if (t[v]) document.documentElement.style.setProperty(v, t[v]);
    else document.documentElement.style.removeProperty(v);
  }
}
/* Bump when page structure changes so old element overrides do not misfire. */
export const DESIGN_VERSION = '3';
export const pageKey = (path: string) => `grid:design:v${DESIGN_VERSION}:${path}`;
export const OWN = '[data-design-ui]';

/** Direct text nodes of an element, so we can edit a label without destroying its icon. */
export const textNodes = (el: Element) =>
  Array.from(el.childNodes).filter(
    (n): n is Text => n.nodeType === Node.TEXT_NODE && !!n.nodeValue?.trim(),
  );
export const directText = (el: Element) =>
  textNodes(el)
    .map((n) => n.nodeValue || '')
    .join('')
    .trim();
export function setText(el: HTMLElement, text: string) {
  const nodes = textNodes(el);
  if (!nodes.length) {
    if (!el.children.length) el.textContent = text;
    else el.appendChild(document.createTextNode(text));
    return;
  }
  nodes.forEach((n, k) => (n.nodeValue = k === 0 ? text : ''));
}
export const gradientCss = (g: NonNullable<Override['grad']>) =>
  g.type === 'linear'
    ? `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})`
    : `radial-gradient(circle at ${g.angle}% 50%, ${g.from}, ${g.to})`;

/** Apply saved overrides to the live DOM. Safe to call repeatedly. */
export function applyAll(list: Override[]) {
  for (const raw of list) {
    const o = forTheme(raw);
    let el: HTMLElement | null = null;
    try {
      el = document.querySelector<HTMLElement>(o.sel);
    } catch {
      continue;
    }
    // Saved edits target positions in older layouts; never let them land on onboarding or the
    // walk-through, which mount in the same routes.
    if (!el || el.closest('[data-no-design]')) continue;
    if (o.text !== undefined && directText(el) !== o.text.trim()) setText(el, o.text);
    // Colours from the other theme must not linger on the element.
    for (const k of COLOR_PROPS) if (!o.style?.[k]) el.style.removeProperty(k);
    if (o.style)
      for (const [k, v] of Object.entries(o.style))
        if (v === 'default') el.style.removeProperty(k);
        else if (el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v);
    if (o.grad) el.style.backgroundImage = gradientCss(o.grad);
    else if (o.grad === null) el.style.backgroundImage = 'none';
    else el.style.removeProperty('background-image');
    // A border drawn in light mode without an explicit colour falls back to currentColor, which is
    // white on dark. Give it the theme's line colour instead until a dark colour is chosen.
    if (isDark() && o.style?.['border-width'] && !o.style['border-color'])
      el.style.setProperty('border-color', 'var(--line-strong)');
    if (o.hidden) el.style.display = 'none';
    else if (el.style.display === 'none') el.style.display = '';
    // Moves under 3px are drag noise, not intent; they only make things shimmer between renders.
    // Moves are pixel offsets authored on a desktop layout, so on phones they are not applied at
    // all: the element stays where the responsive layout puts it.
    const desktop = window.innerWidth >= 1024;
    const dx = desktop && Math.abs(o.dx || 0) >= 3 ? o.dx! : 0;
    const dy = desktop && Math.abs(o.dy || 0) >= 3 ? o.dy! : 0;
    const t = [
      dx || dy ? `translate(${dx}px, ${dy}px)` : '',
      o.rot ? `rotate(${o.rot}deg)` : '',
      o.scale && o.scale !== 1 ? `scale(${o.scale})` : '',
    ]
      .filter(Boolean)
      .join(' ');
    // Only own the transform when the override actually moves the element. Otherwise leave it to
    // motion, whose hover, tap and entrance animations also live in the inline transform.
    if (t) {
      if (el.style.transform !== t) el.style.transform = t;
      el.dataset.designMoved = '1';
    } else if (el.dataset.designMoved) {
      el.style.transform = '';
      delete el.dataset.designMoved;
    }
    if (o.order !== undefined && el.parentElement) {
      const kids = Array.from(el.parentElement.children).filter((c) => !c.matches(OWN));
      if (kids.indexOf(el) !== o.order) {
        const ref = kids.filter((k) => k !== el)[o.order] || null;
        el.parentElement.insertBefore(el, ref);
      }
    }
    el.dataset.designEdited = '1';
  }
}

/** Everything published from the editor: per-page overrides plus the two site palettes. */
/** Where a walk-through card was dragged to, as a fraction of the viewport, per screen size. */
export type TourPlacement = { x: number; y: number; w?: number };
export type TourPlacements = Record<string, { desktop?: TourPlacement; phone?: TourPlacement }>;
export const TOUR_KEY = 'grid:design:tour';
export type DesignBundle = {
  pages: Record<string, Override[]>;
  theme: { light: Record<string, string>; dark: Record<string, string> };
  tour?: TourPlacements;
};
