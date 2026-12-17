'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Move,
  PenLine,
  RotateCcw,
  Trash2,
  Upload,
  X,
  Check,
} from 'lucide-react';
import { readJson, writeJson } from '@/lib/storage';
import {
  applyAll,
  applyTheme,
  COLOR_PROPS,
  DESIGN_VERSION,
  directText,
  forTheme,
  isDark,
  OWN,
  pageKey,
  textNodes,
  THEME_KEY_DARK,
  THEME_KEY_LIGHT,
  THEME_VARS,
  themeKey,
  type DesignBundle,
  type TourPlacements,
  TOUR_KEY,
  type Override,
} from '@/lib/design-apply';

/**
 * Design mode: edit any page in place, like a design tool. Click an element to select it, then change its
 * text, colours, type, spacing, radius, position and order. Changes save automatically per page and are
 * re-applied every time the page renders. Everything is local to this browser and fully reversible.
 */
const ON_KEY = 'grid:design:on';
function pathFor(el: Element): string {
  const parts: string[] = [];
  let node: Element | null = el;
  while (node && node !== document.body) {
    if (node.id && !/^[«:]|radix|^ask-/.test(node.id)) {
      parts.unshift(`#${CSS.escape(node.id)}`);
      break;
    }
    const parent: Element | null = node.parentElement;
    if (!parent) break;
    const siblings = Array.from(parent.children).filter((c) => !c.matches(OWN));
    const i = siblings.indexOf(node) + 1;
    parts.unshift(`${node.tagName.toLowerCase()}:nth-child(${i})`);
    node = parent;
  }
  return parts.join(' > ');
}
/** Colour with alpha: `#rrggbb` + 0..100 ⇄ CSS rgba(). */
function parseColour(c: string): { hex: string; alpha: number } {
  if (!c || c === 'none' || c === 'transparent') return { hex: '#ffffff', alpha: 0 };
  if (/^#[0-9a-f]{6}$/i.test(c)) return { hex: c, alpha: 100 };
  if (/^#[0-9a-f]{8}$/i.test(c))
    return { hex: c.slice(0, 7), alpha: Math.round((parseInt(c.slice(7), 16) / 255) * 100) };
  const m = c.match(/[\d.]+/g);
  if (!m || m.length < 3) return { hex: '#000000', alpha: 100 };
  const hex =
    '#' +
    m
      .slice(0, 3)
      .map((n) => Math.round(Number(n)).toString(16).padStart(2, '0'))
      .join('');
  return { hex, alpha: m[3] !== undefined ? Math.round(Number(m[3]) * 100) : 100 };
}
function toColour(hex: string, alpha: number) {
  if (alpha >= 100) return hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha / 100})`;
}
export function DesignMode() {
  const path = usePathname();
  const [on, setOn] = useState(false);
  const [list, setList] = useState<Override[]>([]);
  const [selected, setSelected] = useState<HTMLElement | null>(null);
  const [hover, setHover] = useState<DOMRect | null>(null);
  const [box, setBox] = useState<DOMRect | null>(null);
  const [tick, setTick] = useState(0);
  const [theme, setTheme] = useState<Record<string, string>>({});
  const [panelPos, setPanelPos] = useState<{ x: number; y: number } | null>(null);
  const panelDrag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const listRef = useRef(list);
  const [published, setPublished] = useState('');
  /** Gather every page's overrides and both palettes from this browser and write them into the repo. */
  const publish = async () => {
    const bundle: DesignBundle = { pages: {}, theme: { light: {}, dark: {} } };
    const prefix = `grid:design:v${DESIGN_VERSION}:`;
    for (let k = 0; k < localStorage.length; k++) {
      const key = localStorage.key(k) || '';
      if (key.startsWith(prefix)) {
        const v = readJson<Override[]>(key);
        if (v?.length) bundle.pages[key.slice(prefix.length)] = v;
      }
    }
    bundle.theme.light = readJson<Record<string, string>>(THEME_KEY_LIGHT) || {};
    bundle.theme.dark = readJson<Record<string, string>>(THEME_KEY_DARK) || {};
    bundle.tour = readJson<TourPlacements>(TOUR_KEY) || {};
    setPublished('Publishing…');
    try {
      const r = await fetch('/api/dev/design', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(bundle),
      });
      const j = (await r.json()) as { ok?: boolean; pages?: number; error?: string };
      setPublished(
        j.ok ? `Published ${j.pages} page${j.pages === 1 ? '' : 's'}` : j.error || 'Failed',
      );
    } catch {
      setPublished('Failed');
    }
    setTimeout(() => setPublished(''), 2500);
  };
  useEffect(() => {
    listRef.current = list;
  }, [list]);
  const drag = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  // Load state for this page, and keep overrides applied through React re-renders.
  useEffect(() => {
    queueMicrotask(() => {
      setOn(localStorage.getItem(ON_KEY) === '1');
      setList(readJson<Override[]>(pageKey(path)) || []);
      const t = readJson<Record<string, string>>(themeKey()) || {};
      setTheme(t);
      applyTheme(t);
      setSelected(null);
    });
  }, [path]);
  // One-time: restore the Skills and Insights cards on Home to their designed state. Earlier edits
  // had hidden the bar, the hint tiles and some text. Everything else on the page stays as edited.
  useEffect(() => {
    if (path !== '/app') return;
    const RESET = 'grid:design:reset:home-cards:3';
    if (localStorage.getItem(RESET)) return;
    const run = () => {
      const cards = Array.from(
        document.querySelectorAll('[data-tour="skills"], [data-tour="insights"]'),
      );
      if (cards.length < 2) return false;
      const inside = (el: Element) => cards.some((c) => c === el || c.contains(el));
      const next = listRef.current.filter((o) => {
        try {
          const el = document.querySelector(o.sel);
          return !(el && inside(el));
        } catch {
          return true;
        }
      });
      cards.forEach((c) =>
        c.querySelectorAll<HTMLElement>('[data-design-edited]').forEach((el) => {
          el.removeAttribute('style');
          delete el.dataset.designEdited;
        }),
      );
      cards.forEach((c) => {
        const el = c as HTMLElement;
        if (el.dataset.designEdited) {
          el.removeAttribute('style');
          delete el.dataset.designEdited;
        }
      });
      if (next.length !== listRef.current.length) {
        setList(next);
        writeJson(pageKey(path), next);
      }
      localStorage.setItem(RESET, '1');
      return true;
    };
    if (run()) return;
    // The cards arrive after the workspace loads; keep trying for a while.
    let tries = 0;
    const t = setInterval(() => {
      if (run() || ++tries > 60) clearInterval(t);
    }, 250);
    return () => clearInterval(t);
  }, [path]);
  // Light and dark keep separate palettes; switching modes swaps everything over.
  useEffect(() => {
    const mo = new MutationObserver(() => {
      const t = readJson<Record<string, string>>(themeKey()) || {};
      setTheme(t);
      applyTheme(t);
      applyAll(listRef.current);
      setTick((x) => x + 1);
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);
  const saveTheme = (next: Record<string, string>) => {
    setTheme(next);
    writeJson(themeKey(), next);
    applyTheme(next);
  };
  useEffect(() => {
    if (!list.length) return;
    applyAll(list);
    const mo = new MutationObserver(() => applyAll(listRef.current));
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, [list, path]);
  const save = useCallback(
    (next: Override[]) => {
      setList(next);
      writeJson(pageKey(path), next);
      applyAll(next);
    },
    [path],
  );
  const update = useCallback(
    (el: HTMLElement, patch: Partial<Override>) => {
      const sel = pathFor(el);
      const cur = listRef.current.find((o) => o.sel === sel) || { sel };
      let merged: Override;
      if (isDark() && (patch.style || 'grad' in patch)) {
        // In dark mode, colours go to the dark bucket; everything else is shared.
        const shared: Record<string, string> = {};
        const colours: Record<string, string> = {};
        for (const [k, v] of Object.entries(patch.style || {}))
          (COLOR_PROPS.has(k) ? colours : shared)[k] = v;
        const { style: _s, grad: patchGrad, ...rest } = patch;
        void _s;
        merged = {
          ...cur,
          ...rest,
          style: Object.keys(shared).length ? { ...cur.style, ...shared } : cur.style,
          dark: {
            ...cur.dark,
            style: Object.keys(colours).length
              ? { ...cur.dark?.style, ...colours }
              : cur.dark?.style,
            ...('grad' in patch ? { grad: patchGrad } : {}),
          },
        };
      } else {
        merged = {
          ...cur,
          ...patch,
          style: patch.style ? { ...cur.style, ...patch.style } : cur.style,
        };
      }
      let next = [...listRef.current.filter((o) => o.sel !== sel), merged];
      save(next);
      // Reordering changes the element's path; keep the saved record pointing at the same element.
      const after = pathFor(el);
      if (after !== sel) {
        next = next.map((o) => (o.sel === sel ? { ...o, sel: after } : o));
        save(next);
      }
      setTick((t) => t + 1);
    },
    [save],
  );

  // Selection and hover outlines.
  useEffect(() => {
    if (!on) {
      queueMicrotask(() => {
        setSelected(null);
        setHover(null);
      });
      return;
    }
    const pick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest(OWN)) return;
      e.preventDefault();
      e.stopPropagation();
      setSelected(t);
    };
    const over = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest(OWN) || t === document.body) return setHover(null);
      setHover(t.getBoundingClientRect());
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null);
      const el = selected;
      if (!el || (e.target as HTMLElement).closest(OWN)) return;
      const step = e.shiftKey ? 10 : 1;
      const cur: Partial<Override> = listRef.current.find((o) => o.sel === pathFor(el)) || {};
      if (e.key === 'ArrowLeft') update(el, { dx: (cur.dx || 0) - step });
      if (e.key === 'ArrowRight') update(el, { dx: (cur.dx || 0) + step });
      if (e.key === 'ArrowUp') update(el, { dy: (cur.dy || 0) - step });
      if (e.key === 'ArrowDown') update(el, { dy: (cur.dy || 0) + step });
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) e.preventDefault();
    };
    document.addEventListener('click', pick, true);
    document.addEventListener('mouseover', over, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('click', pick, true);
      document.removeEventListener('mouseover', over, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [on, selected, update]);
  useEffect(() => {
    if (!selected) {
      queueMicrotask(() => setBox(null));
      return;
    }
    const upd = () => setBox(selected.getBoundingClientRect());
    const raf = requestAnimationFrame(upd);
    window.addEventListener('scroll', upd, true);
    window.addEventListener('resize', upd);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', upd, true);
      window.removeEventListener('resize', upd);
    };
  }, [selected, tick]);

  // Drag to move the selected element.
  const onDragStart = (e: React.PointerEvent) => {
    if (!selected) return;
    const cur: Partial<Override> = listRef.current.find((o) => o.sel === pathFor(selected)) || {};
    drag.current = { x: e.clientX, y: e.clientY, dx: cur.dx || 0, dy: cur.dy || 0 };
    setDragging(true);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onDrag = (e: React.PointerEvent) => {
    if (!drag.current || !selected) return;
    update(selected, {
      dx: drag.current.dx + e.clientX - drag.current.x,
      dy: drag.current.dy + e.clientY - drag.current.y,
    });
  };
  const onDragEnd = () => {
    drag.current = null;
    setDragging(false);
  };

  const toggle = () => {
    const next = !on;
    setOn(next);
    localStorage.setItem(ON_KEY, next ? '1' : '0');
  };
  const stored = selected ? list.find((o) => o.sel === pathFor(selected)) : undefined;
  const cur = stored ? forTheme(stored) : undefined;
  const cs = selected ? getComputedStyle(selected) : null;
  const rgbToHex = (c: string) => {
    if (/^#[0-9a-f]{6}$/i.test(c)) return c;
    const m = c.match(/\d+(\.\d+)?/g);
    if (!m || m.length < 3) return '#000000';
    if (m[3] !== undefined && Number(m[3]) === 0) return '';
    return (
      '#' +
      m
        .slice(0, 3)
        .map((n) => Math.round(Number(n)).toString(16).padStart(2, '0'))
        .join('')
    );
  };
  const styleOf = (prop: string, fallback: string) => cur?.style?.[prop] ?? fallback;

  return (
    <>
      <button
        data-design-ui
        type="button"
        onClick={toggle}
        aria-pressed={on}
        aria-label={on ? 'Finish editing the page' : 'Edit this page'}
        className={`fixed bottom-24 left-4 z-[200] flex h-11 items-center gap-2 rounded-full px-4 lg:left-[260px] text-ui font-semibold shadow-float transition-colors lg:bottom-5 ${on ? 'bg-fg text-bg' : 'bg-chip text-fg ring-1 ring-chip-line hover:ring-accent'}`}
      >
        {on ? <Check size={16} /> : <PenLine size={16} />} {on ? 'Done' : 'Edit page'}
      </button>
      {on && (
        <>
          <style
            data-design-ui
          >{`body * { cursor: crosshair !important; } [data-design-ui], [data-design-ui] * { cursor: default !important; } [data-design-ui] input, [data-design-ui] button { cursor: pointer !important; }`}</style>
          {hover && !dragging && (
            <div
              data-design-ui
              aria-hidden="true"
              className="pointer-events-none fixed z-[190] rounded-[4px] ring-1 ring-accent/60"
              style={{ left: hover.left, top: hover.top, width: hover.width, height: hover.height }}
            />
          )}
          {box && (
            <div
              data-design-ui
              aria-hidden="true"
              className="pointer-events-none fixed z-[191] rounded-[4px] ring-2 ring-accent"
              style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
            >
              <span className="absolute -top-6 left-0 rounded-[6px] bg-accent px-1.5 py-0.5 font-sans text-caption font-semibold text-accent-fg">
                {selected?.tagName.toLowerCase()} · {Math.round(box.width)}×{Math.round(box.height)}
              </span>
              <button
                data-design-ui
                type="button"
                aria-label="Drag to move"
                onPointerDown={onDragStart}
                onPointerMove={onDrag}
                onPointerUp={onDragEnd}
                className="pointer-events-auto absolute -right-3 -top-3 flex h-6 w-6 cursor-move! items-center justify-center rounded-full bg-accent text-accent-fg shadow"
              >
                <Move size={12} />
              </button>
            </div>
          )}
          <AnimatePresence>
            {selected && cs && (
              <motion.aside
                data-design-ui
                role="dialog"
                aria-label="Edit element"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 16 }}
                className="card fixed z-[201] flex max-h-[calc(100dvh-32px)] w-[300px] flex-col gap-4 overflow-y-auto p-4 text-small"
                style={panelPos ? { left: panelPos.x, top: panelPos.y } : { right: 16, top: 16 }}
              >
                <header
                  className="flex cursor-move! items-center justify-between select-none"
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button')) return;
                    const r = (
                      e.currentTarget.parentElement as HTMLElement
                    ).getBoundingClientRect();
                    panelDrag.current = { x: e.clientX, y: e.clientY, px: r.left, py: r.top };
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (!panelDrag.current) return;
                    setPanelPos({
                      x: Math.max(0, panelDrag.current.px + e.clientX - panelDrag.current.x),
                      y: Math.max(0, panelDrag.current.py + e.clientY - panelDrag.current.y),
                    });
                  }}
                  onPointerUp={() => (panelDrag.current = null)}
                  title="Drag to move this panel"
                >
                  <h2 className="flex items-center gap-2 text-body">
                    <Move size={13} className="text-faint" /> Edit {selected.tagName.toLowerCase()}
                  </h2>
                  <button
                    type="button"
                    aria-label="Dock panel left"
                    onClick={() => setPanelPos({ x: 16, y: 16 })}
                    className="ml-auto mr-1 rounded-full px-2 py-1 text-caption font-semibold text-muted hover:bg-well"
                  >
                    Dock left
                  </button>
                  <button
                    type="button"
                    aria-label="Deselect"
                    onClick={() => setSelected(null)}
                    className="rounded-full p-1 hover:bg-well"
                  >
                    <X size={16} />
                  </button>
                </header>
                {(textNodes(selected).length > 0 || !selected.children.length) && (
                  <Field label="Text content">
                    <textarea
                      className="field min-h-[72px] py-2 text-small"
                      value={cur?.text ?? directText(selected)}
                      onChange={(e) => update(selected, { text: e.target.value })}
                    />
                  </Field>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Text colour">
                    <Colour
                      value={styleOf('color', rgbToHex(cs.color))}
                      onChange={(v) => update(selected, { style: { color: v } })}
                    />
                  </Field>
                  <Field label="Background">
                    <Colour
                      value={styleOf('background-color', rgbToHex(cs.backgroundColor))}
                      onChange={(v) => update(selected, { style: { 'background-color': v } })}
                    />
                  </Field>
                  <Field label="Background type">
                    <select
                      className="field h-9 py-0 text-small"
                      value={cur?.grad ? cur.grad.type : 'solid'}
                      onChange={(e) => {
                        const t = e.target.value;
                        if (t === 'solid') update(selected, { grad: null });
                        else
                          update(selected, {
                            grad: {
                              type: t as 'linear' | 'radial',
                              angle: cur?.grad?.angle ?? (t === 'linear' ? 135 : 50),
                              from: cur?.grad?.from || '#1552d0',
                              to: cur?.grad?.to || '#6a5cff',
                            },
                          });
                      }}
                    >
                      <option value="solid">Solid</option>
                      <option value="linear">Linear gradient</option>
                      <option value="radial">Radial gradient</option>
                    </select>
                  </Field>
                  {cur?.grad && (
                    <>
                      <Field label={cur.grad.type === 'linear' ? 'Angle (deg)' : 'Centre (%)'}>
                        <Num
                          value={cur.grad.angle}
                          onChange={(v) => update(selected, { grad: { ...cur.grad!, angle: v } })}
                        />
                      </Field>
                      <Field label="Gradient from">
                        <Colour
                          value={cur.grad.from}
                          onChange={(v) => update(selected, { grad: { ...cur.grad!, from: v } })}
                        />
                      </Field>
                      <Field label="Gradient to">
                        <Colour
                          value={cur.grad.to}
                          onChange={(v) => update(selected, { grad: { ...cur.grad!, to: v } })}
                        />
                      </Field>
                    </>
                  )}
                  <Field label="Font size">
                    <Num
                      value={parseFloat(styleOf('font-size', cs.fontSize))}
                      onChange={(v) => update(selected, { style: { 'font-size': `${v}px` } })}
                    />
                  </Field>
                  <Field label="Weight">
                    <select
                      className="field h-9 py-0 text-small"
                      value={styleOf('font-weight', cs.fontWeight)}
                      onChange={(e) =>
                        update(selected, { style: { 'font-weight': e.target.value } })
                      }
                    >
                      {['400', '500', '600', '700', '800'].map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Padding (all)">
                    <Num
                      value={parseFloat(styleOf('padding', cs.paddingTop))}
                      onChange={(v) =>
                        update(selected, {
                          style: {
                            padding: `${v}px`,
                            'padding-top': 'default',
                            'padding-right': 'default',
                            'padding-bottom': 'default',
                            'padding-left': 'default',
                          },
                        })
                      }
                    />
                  </Field>
                  <Field label="Padding T / R / B / L" wide>
                    <Sides
                      values={[
                        'padding-top',
                        'padding-right',
                        'padding-bottom',
                        'padding-left',
                      ].map((k, i) =>
                        parseFloat(
                          styleOf(
                            k,
                            [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft][i],
                          ),
                        ),
                      )}
                      onChange={(i, v) =>
                        update(selected, {
                          style: {
                            [['padding-top', 'padding-right', 'padding-bottom', 'padding-left'][i]]:
                              `${v}px`,
                          },
                        })
                      }
                    />
                  </Field>
                  <Field label="Radius">
                    <Num
                      value={parseFloat(styleOf('border-radius', cs.borderTopLeftRadius))}
                      onChange={(v) => update(selected, { style: { 'border-radius': `${v}px` } })}
                    />
                  </Field>
                  <Field label="Width">
                    <div className="flex gap-1">
                      <input
                        className="field h-9 min-w-0 py-0 text-small"
                        placeholder="auto"
                        value={cur?.style?.width || ''}
                        onChange={(e) => update(selected, { style: { width: e.target.value } })}
                      />
                      <SizeMode
                        value={cur?.style?.width}
                        onChange={(v) => update(selected, { style: { width: v } })}
                      />
                    </div>
                  </Field>
                  <Field label="Height">
                    <div className="flex gap-1">
                      <input
                        className="field h-9 min-w-0 py-0 text-small"
                        placeholder="auto"
                        value={cur?.style?.height || ''}
                        onChange={(e) => update(selected, { style: { height: e.target.value } })}
                      />
                      <SizeMode
                        value={cur?.style?.height}
                        onChange={(v) => update(selected, { style: { height: v } })}
                      />
                    </div>
                  </Field>
                  <Field label="Opacity">
                    <Num
                      value={Math.round(parseFloat(styleOf('opacity', cs.opacity)) * 100)}
                      min={0}
                      max={100}
                      onChange={(v) => update(selected, { style: { opacity: String(v / 100) } })}
                    />
                  </Field>
                  <Field label="Border width">
                    <Num
                      value={parseFloat(styleOf('border-width', cs.borderTopWidth))}
                      min={0}
                      onChange={(v) =>
                        update(selected, {
                          style: {
                            'border-width': `${v}px`,
                            'border-style': v
                              ? styleOf(
                                  'border-style',
                                  cs.borderTopStyle === 'none' ? 'solid' : cs.borderTopStyle,
                                )
                              : 'none',
                          },
                        })
                      }
                    />
                  </Field>
                  <Field label="Border colour">
                    <Colour
                      value={styleOf('border-color', rgbToHex(cs.borderTopColor))}
                      onChange={(v) => update(selected, { style: { 'border-color': v } })}
                    />
                  </Field>
                  <Field label="Border style">
                    <select
                      className="field h-9 py-0 text-small"
                      value={styleOf('border-style', cs.borderTopStyle)}
                      onChange={(e) =>
                        update(selected, { style: { 'border-style': e.target.value } })
                      }
                    >
                      {['none', 'solid', 'dashed', 'dotted', 'double'].map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Shadow">
                    <select
                      className="field h-9 py-0 text-small"
                      value={styleOf('box-shadow', 'default')}
                      onChange={(e) =>
                        update(selected, { style: { 'box-shadow': e.target.value } })
                      }
                    >
                      <option value="default">Default</option>
                      <option value="none">None</option>
                      <option value="0 1px 2px rgb(11 21 38 / 0.08)">Subtle</option>
                      <option value="0 8px 24px -12px rgb(11 21 38 / 0.25)">Soft</option>
                      <option value="0 16px 48px -20px rgb(11 21 38 / 0.35)">Floating</option>
                    </select>
                  </Field>
                  <Field label="Margin (all)">
                    <Num
                      value={parseFloat(styleOf('margin', cs.marginTop))}
                      onChange={(v) =>
                        update(selected, {
                          style: {
                            margin: `${v}px`,
                            'margin-top': 'default',
                            'margin-right': 'default',
                            'margin-bottom': 'default',
                            'margin-left': 'default',
                          },
                        })
                      }
                    />
                  </Field>
                  <Field label="Margin T / R / B / L" wide>
                    <Sides
                      values={['margin-top', 'margin-right', 'margin-bottom', 'margin-left'].map(
                        (k, i) =>
                          parseFloat(
                            styleOf(
                              k,
                              [cs.marginTop, cs.marginRight, cs.marginBottom, cs.marginLeft][i],
                            ),
                          ),
                      )}
                      onChange={(i, v) =>
                        update(selected, {
                          style: {
                            [['margin-top', 'margin-right', 'margin-bottom', 'margin-left'][i]]:
                              `${v}px`,
                          },
                        })
                      }
                    />
                  </Field>
                  <Field label="Max width">
                    <input
                      className="field h-9 py-0 text-small"
                      placeholder="none"
                      value={cur?.style?.['max-width'] || ''}
                      onChange={(e) => update(selected, { style: { 'max-width': e.target.value } })}
                    />
                  </Field>
                  <Field label="Line height">
                    <Num
                      value={parseFloat(styleOf('line-height', cs.lineHeight))}
                      onChange={(v) => update(selected, { style: { 'line-height': `${v}px` } })}
                    />
                  </Field>
                  <Field label="Letter spacing">
                    <Num
                      value={parseFloat(
                        styleOf(
                          'letter-spacing',
                          cs.letterSpacing === 'normal' ? '0' : cs.letterSpacing,
                        ),
                      )}
                      onChange={(v) => update(selected, { style: { 'letter-spacing': `${v}px` } })}
                    />
                  </Field>
                  <Field label="Text align">
                    <select
                      className="field h-9 py-0 text-small"
                      value={styleOf('text-align', cs.textAlign)}
                      onChange={(e) =>
                        update(selected, { style: { 'text-align': e.target.value } })
                      }
                    >
                      {['start', 'left', 'center', 'right', 'justify'].map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Font">
                    <select
                      className="field h-9 py-0 text-small"
                      value={styleOf('font-family', 'inherit')}
                      onChange={(e) =>
                        update(selected, { style: { 'font-family': e.target.value } })
                      }
                    >
                      <option value="inherit">Default</option>
                      <option value="var(--font-display)">Display</option>
                      <option value="var(--font-sans)">Sans</option>
                      <option value="Georgia, serif">Serif</option>
                      <option value="ui-monospace, monospace">Mono</option>
                    </select>
                  </Field>
                  <Field label="Transform">
                    <select
                      className="field h-9 py-0 text-small"
                      value={styleOf('text-transform', cs.textTransform)}
                      onChange={(e) =>
                        update(selected, { style: { 'text-transform': e.target.value } })
                      }
                    >
                      {['none', 'uppercase', 'lowercase', 'capitalize'].map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Rotate (deg)">
                    <Num value={cur?.rot || 0} onChange={(v) => update(selected, { rot: v })} />
                  </Field>
                  <Field label="Scale (%)">
                    <Num
                      value={Math.round((cur?.scale ?? 1) * 100)}
                      min={10}
                      max={400}
                      onChange={(v) => update(selected, { scale: v / 100 })}
                    />
                  </Field>
                  <Field label="Move X">
                    <Num value={cur?.dx || 0} onChange={(v) => update(selected, { dx: v })} />
                  </Field>
                  <Field label="Move Y">
                    <Num value={cur?.dy || 0} onChange={(v) => update(selected, { dy: v })} />
                  </Field>
                </div>
                <Field label="Order among siblings">
                  <div className="flex gap-2">
                    <Btn onClick={() => reorder(selected, -1, update)} label="Move earlier">
                      <ArrowUp size={14} /> Earlier
                    </Btn>
                    <Btn onClick={() => reorder(selected, 1, update)} label="Move later">
                      <ArrowDown size={14} /> Later
                    </Btn>
                  </div>
                </Field>
                <div className="flex flex-wrap gap-2 border-t border-line pt-3">
                  <Btn
                    onClick={() => update(selected, { hidden: !cur?.hidden })}
                    label={cur?.hidden ? 'Show' : 'Hide'}
                  >
                    {cur?.hidden ? <Eye size={14} /> : <EyeOff size={14} />}{' '}
                    {cur?.hidden ? 'Show' : 'Hide'}
                  </Btn>
                  <Btn
                    onClick={() => {
                      const sel = pathFor(selected);
                      selected.removeAttribute('style');
                      save(listRef.current.filter((o) => o.sel !== sel));
                      setTick((t) => t + 1);
                    }}
                    label="Reset this element"
                  >
                    <RotateCcw size={14} /> Reset
                  </Btn>
                  <button
                    type="button"
                    onClick={() => {
                      update(selected, { hidden: true });
                      setSelected(null);
                    }}
                    className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-full bg-danger-soft px-3 text-small font-semibold text-danger hover:brightness-95"
                    title="Remove this element from the page. Saved to this browser; restore from the Removed list."
                  >
                    <Trash2 size={13} /> Remove
                  </button>
                </div>
                <p className="text-caption text-faint">
                  Hold Shift while dragging for free movement in one axis. Changes save
                  automatically to this browser and apply to this page only. Arrow keys nudge, Shift
                  for 10px, Esc deselects.
                </p>
              </motion.aside>
            )}
          </AnimatePresence>
          {!selected && (
            <div
              data-design-ui
              className="card fixed z-[201] max-h-[calc(100dvh-32px)] w-[280px] overflow-y-auto p-4 text-small"
              style={panelPos ? { left: panelPos.x, top: panelPos.y } : { right: 16, top: 16 }}
            >
              <div className="flex items-center justify-between">
                <p className="font-semibold">Edit mode</p>
                <button
                  type="button"
                  onClick={() => setPanelPos(panelPos ? null : { x: 16, y: 16 })}
                  className="rounded-full px-2 py-1 text-caption font-semibold text-muted hover:bg-well"
                >
                  {panelPos ? 'Dock right' : 'Dock left'}
                </button>
              </div>
              <p className="mt-1 text-muted">
                Click anything to edit its text, colour, size, spacing, position or order.{' '}
                {list.length
                  ? `${list.length} ${list.length === 1 ? 'change' : 'changes'} saved on this page.`
                  : 'No changes on this page yet.'}
              </p>
              <div className="mt-4 border-t border-line pt-3">
                <p className="font-semibold">Page colours</p>
                <p className="mb-2 mt-0.5 text-muted">
                  Apply everywhere, including the blue and purple tints behind the page.
                </p>
                <div className="flex flex-col gap-2">
                  {THEME_VARS.map(({ v, label }) => {
                    const current =
                      theme[v] ||
                      rgbToHex(
                        getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '',
                      ) ||
                      getComputedStyle(document.documentElement).getPropertyValue(v).trim();
                    return (
                      <label key={v} className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label={label}
                          value={parseColour(current).hex}
                          onChange={(e) =>
                            saveTheme({
                              ...theme,
                              [v]: toColour(e.target.value, parseColour(current).alpha || 100),
                            })
                          }
                          className="h-8 w-8 cursor-pointer rounded-[8px] border border-chip-line bg-chip p-0.5"
                        />
                        <span className="flex-1 text-small">{label}</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          aria-label={`${label} opacity`}
                          value={parseColour(current).alpha}
                          onChange={(e) =>
                            saveTheme({
                              ...theme,
                              [v]: toColour(parseColour(current).hex, Number(e.target.value)),
                            })
                          }
                          className="h-1.5 w-14 accent-[var(--accent)]"
                        />
                        {theme[v] && (
                          <button
                            type="button"
                            aria-label={`Reset ${label}`}
                            onClick={() =>
                              saveTheme(
                                Object.fromEntries(Object.entries(theme).filter(([k]) => k !== v)),
                              )
                            }
                            className="rounded-full p-1 text-faint hover:bg-well hover:text-fg"
                          >
                            <RotateCcw size={12} />
                          </button>
                        )}
                      </label>
                    );
                  })}
                </div>
                {Object.keys(theme).length > 0 && (
                  <button
                    type="button"
                    onClick={() => saveTheme({})}
                    className="mt-2 text-small font-semibold text-accent"
                  >
                    Reset all colours
                  </button>
                )}
              </div>
              {list.length > 0 && (
                <>
                  {list.some((o) => o.hidden) && (
                    <div className="mt-3 border-t border-line pt-3">
                      <p className="eyebrow mb-2">Removed on this page</p>
                      <ul className="flex flex-col gap-1">
                        {list
                          .filter((o) => o.hidden)
                          .map((o) => {
                            const el = document.querySelector<HTMLElement>(o.sel);
                            const label =
                              (el?.getAttribute('aria-label') || el?.textContent || o.sel)
                                .trim()
                                .slice(0, 40) || o.sel;
                            return (
                              <li
                                key={o.sel}
                                className="flex items-center justify-between gap-2 rounded-[10px] bg-surface-2 px-2.5 py-1.5 text-caption"
                              >
                                <span className="truncate text-muted">{label}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    save(
                                      list.map((x) =>
                                        x.sel === o.sel ? { ...x, hidden: false } : x,
                                      ),
                                    );
                                    setTick((t) => t + 1);
                                  }}
                                  className="shrink-0 font-semibold text-accent transition-colors hover:text-accent-strong"
                                >
                                  Restore
                                </button>
                              </li>
                            );
                          })}
                      </ul>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!confirm('Reset all changes on this page?')) return;
                      document
                        .querySelectorAll<HTMLElement>('[data-design-edited]')
                        .forEach((el) => el.removeAttribute('style'));
                      save([]);
                      location.reload();
                    }}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-danger-soft px-3 py-1.5 font-semibold text-danger"
                  >
                    <Trash2 size={13} /> Reset this page
                  </button>
                  <button
                    type="button"
                    onClick={() => void publish()}
                    className="ml-2 mt-3 inline-flex items-center gap-1.5 rounded-full bg-fg px-3 py-1.5 font-semibold text-bg"
                    title="Write every page's edits and both palettes into the code, so deployed builds show them."
                  >
                    <Upload size={13} /> {published || 'Publish to code'}
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}

function reorder(
  el: HTMLElement,
  dir: -1 | 1,
  update: (el: HTMLElement, p: Partial<Override>) => void,
) {
  const parent = el.parentElement;
  if (!parent) return;
  const kids = Array.from(parent.children).filter((c) => !c.matches(OWN));
  const i = kids.indexOf(el);
  const next = Math.max(0, Math.min(kids.length - 1, i + dir));
  if (next === i) return;
  update(el, { order: next });
}
function Btn({
  onClick,
  label,
  children,
}: {
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="chip-surface inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-small font-semibold hover:border-accent"
    >
      {children}
    </button>
  );
}
function Field({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className={wide ? 'col-span-2 flex flex-col gap-1' : 'flex flex-col gap-1'}
      role="group"
      aria-label={label}
    >
      <span className="text-caption font-semibold uppercase tracking-wide text-faint">{label}</span>
      {children}
    </div>
  );
}
function Colour({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { hex, alpha } = parseColour(value);
  return (
    <span className="flex flex-col gap-1.5">
      <span className="flex items-center gap-2">
        <input
          type="color"
          value={hex}
          onChange={(e) => onChange(toColour(e.target.value, alpha || 100))}
          className="h-9 w-9 shrink-0 cursor-pointer rounded-[8px] border border-chip-line bg-chip p-0.5"
          aria-label="Pick colour"
        />
        <input
          className="field h-9 min-w-0 flex-1 py-0 text-caption"
          value={value}
          placeholder="none"
          onChange={(e) => onChange(e.target.value)}
        />
      </span>
      <span className="flex items-center gap-2">
        <input
          type="range"
          min={0}
          max={100}
          value={alpha}
          onChange={(e) => onChange(toColour(hex, Number(e.target.value)))}
          className="h-1.5 flex-1 accent-[var(--accent)]"
          aria-label="Opacity"
        />
        <span className="w-8 shrink-0 text-right text-caption tabular-nums text-muted">
          {alpha}%
        </span>
      </span>
    </span>
  );
}

function Sides({
  values,
  onChange,
}: {
  values: number[];
  onChange: (i: number, v: number) => void;
}) {
  return (
    <span className="grid grid-cols-4 gap-1">
      {values.map((v, i) => (
        <input
          key={i}
          type="number"
          aria-label={['Top', 'Right', 'Bottom', 'Left'][i]}
          className="field h-9 px-1.5 py-0 text-center text-caption"
          value={Number.isFinite(v) ? v : 0}
          onChange={(e) => onChange(i, Number(e.target.value))}
        />
      ))}
    </span>
  );
}
function Num({
  value,
  onChange,
  min,
  max,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <input
      type="number"
      className="field h-9 py-0 text-small"
      value={Number.isFinite(value) ? value : 0}
      min={min}
      max={max}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

/**
 * Hug / Fill / Fixed, like a design tool. Hug shrinks to the content (fit-content), Fill stretches to
 * the parent (100%), Fixed keeps whatever number is typed in the box.
 */
function SizeMode({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  const mode =
    value === 'fit-content' ? 'hug' : value === '100%' ? 'fill' : value ? 'fixed' : 'auto';
  const opts: { id: 'hug' | 'fill'; label: string; title: string; css: string }[] = [
    { id: 'hug', label: 'Hug', title: 'Hug contents (fit-content)', css: 'fit-content' },
    { id: 'fill', label: 'Fill', title: 'Fill container (100%)', css: '100%' },
  ];
  return (
    <div className="flex shrink-0 overflow-hidden rounded-[10px] border border-line text-caption font-semibold">
      {opts.map((o) => (
        <button
          key={o.id}
          type="button"
          title={o.title}
          aria-pressed={mode === o.id}
          onClick={() => onChange(mode === o.id ? '' : o.css)}
          className={
            mode === o.id
              ? 'bg-fg px-2 text-bg'
              : 'bg-card px-2 text-muted hover:bg-surface-2 hover:text-fg'
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
