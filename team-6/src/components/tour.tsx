'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, Check, X } from 'lucide-react';
import { Button } from './ui/button';
import { useWorkspace } from './workspace';
import { useAskGrid } from './ask-grid';
import { tourKey } from './welcome';
import { LinkedInConnect } from './linkedin-connect';
import { cn, firstName } from '@/lib/utils';
import type { Workspace } from '@/lib/types';
import { TOUR_KEY, type TourPlacements } from '@/lib/design-apply';
import { readJson, writeJson } from '@/lib/storage';
import { GripHorizontal } from 'lucide-react';

/**
 * The walk-through is a set of things to actually do, not things to look at. Each step spotlights
 * the exact field or button to use, lets you use it, and only moves on when the result exists:
 * a name typed, a person saved, a goal written, a chat created, a prep asked for.
 *
 * Placement: on desktop the card sits over the left sidebar so it never covers the page; on phones
 * it sits at the top of the screen, or at the bottom when the spotlighted control is up there.
 * Each step starts with the page scrolled to the top, then brings the control into view if needed.
 */
type Step = {
  id: string;
  /** Pages this step is shown on (prefix match, '/app' is exact). */
  paths: string[];
  /** Element to spotlight; when absent the card floats on its own. */
  target?: string;
  /** The target is something you type or choose in; clicking it must not dismiss the card. */
  field?: boolean;
  /** Dim the page around the target without drawing the blue ring (for whole panels). */
  noRing?: boolean;
  title: (w: Workspace) => string;
  body: (w: Workspace) => string;
  /** When this becomes true, the step is complete. Checked on every frame. */
  done: (w: Workspace, path: string, asked: boolean) => boolean;
  /** Optional shortcut button on the card that performs the step for you. */
  cta?: (w: Workspace) => { label: string; href?: string; ask?: string; linkedin?: boolean } | null;
};

/** First element matching the selector that is actually laid out (some controls exist twice, one per screen size). */
const find = (sel: string) =>
  Array.from(document.querySelectorAll<HTMLElement>(sel)).find(
    (el) => el.getClientRects().length,
  ) || null;
// Inputs report .value; custom pickers (the person picker) report data-value.
const value = (sel: string) => {
  const el = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(sel);
  return (el?.value ?? el?.dataset.value ?? '').trim();
};

/** What you chose at the LinkedIn step: 'manual' to type people in yourself. */
const liKey = (id: string) => `grid:tour-li:${id}`;
const liChoice = (w: Workspace) => {
  try {
    return localStorage.getItem(liKey(w.profile.id));
  } catch {
    return null;
  }
};

const STEPS: Step[] = [
  {
    id: 'insight',
    paths: ['/app'],
    target: '[data-tour="insights"]',
    title: () => 'Your first insight',
    body: () =>
      'Grid Insights always shows your next best action. Right now that is adding one connection. Click “Add a person” on the card.',
    done: (w, path) => w.people.length > 0 || path.startsWith('/app/connect'),
  },
  {
    id: 'linkedin',
    paths: ['/app/connect'],
    title: () => 'Start with your LinkedIn connections',
    body: () =>
      'Connect LinkedIn and pick the people you talk to about work. Or add someone by hand below.',
    done: (w) => w.people.length > 0 || liChoice(w) === 'manual',
    cta: () => ({ label: 'Connect LinkedIn', linkedin: true }),
  },
  {
    id: 'person-name',
    paths: ['/app/connect'],
    target: '[data-tour="person-name"]',
    field: true,
    title: () => 'Who do you talk to about work?',
    body: () =>
      'Type their name. Role, company and how you met are optional, but they make Grid’s prep much sharper.',
    done: (w) => w.people.length > 0 || value('[data-tour="person-name"]').length > 1,
  },
  {
    id: 'person-save',
    paths: ['/app/connect'],
    target: '[data-tour="person-save"]',
    title: () => 'Save them',
    body: () => 'Add anything else you know, then press Save person.',
    done: (w) => w.people.length > 0,
  },
  {
    id: 'plan',
    paths: ['/app/connect', '/app'],
    target: '[data-tour="first-person"]',
    title: (w) => `Plan a chat with ${firstName(w.people[0]?.name || 'them')}`,
    body: () =>
      'Now give the connection a purpose. Pick one thing you want to learn from them and Grid will build a prep brief.',
    done: (w, path) => w.chats.length > 0 || path.startsWith('/app/chats/new'),
    cta: (w) =>
      w.people[0]
        ? {
            label: `Plan a chat with ${firstName(w.people[0].name)}`,
            href: `/app/chats/new?mode=prep&person=${w.people[0].id}`,
          }
        : null,
  },
  {
    id: 'prep-person',
    paths: ['/app/chats/new'],
    target: '[data-tour="prep-person"]',
    field: true,
    title: (w) => `Choose ${firstName(w.people[0]?.name || 'your person')}`,
    body: () =>
      'Every chat is tied to a person, so Grid can prepare you with what you already know about them.',
    done: (w) => {
      const v = value('[data-tour="prep-person"]');
      return w.chats.length > 0 || (v.length > 0 && v !== 'new');
    },
  },
  {
    id: 'prep-goal',
    paths: ['/app/chats/new'],
    target: '[data-tour="prep-goal"]',
    field: true,
    title: () => 'Set one clear goal',
    body: () =>
      'What do you want out of this conversation? Write it in your own words or start from a suggestion below the box.',
    done: (w) => w.chats.length > 0 || value('[data-tour="prep-goal-input"]').length >= 8,
  },
  {
    id: 'prep-submit',
    paths: ['/app/chats/new'],
    target: '[data-tour="prep-submit"]',
    title: () => 'Draft your plan',
    body: () => 'Pick a time if you have one, then draft. You can change every line after.',
    done: (w) => w.chats.length > 0,
  },
  {
    id: 'ask',
    paths: ['/app/chats/'],
    target: '[data-tour="ask"]',
    field: true,
    title: (w) => `Ask Grid to prep you for ${firstName(w.people[0]?.name || 'them')}`,
    body: () =>
      'This is how you work with Grid day to day. Open Ask Grid and ask it to help you prepare; it answers from what you just recorded.',
    done: (_w, _p, asked) => asked,
    cta: (w) =>
      w.people[0]
        ? {
            label: 'Ask Grid for me',
            ask: `Help me prep for my meeting with ${firstName(w.people[0].name)}`,
          }
        : null,
  },
  {
    id: 'done',
    paths: ['/app'],
    target: '[data-tour="ask-panel"]',
    noRing: true,
    title: () => 'You are set up',
    body: (w) =>
      `One connection (${firstName(w.people[0]?.name || 'added')}), one chat planned, and Grid has your prep. Home will keep showing the next best action from here.`,
    done: () => false,
  },
];

const CARD_W = 340;

const EDITABLE = process.env.NODE_ENV === 'development';

export function Tour() {
  const path = usePathname();
  const router = useRouter();
  const reduce = useReducedMotion();
  const { state, ready } = useWorkspace();
  const askGrid = useAskGrid();
  const onboarded = ready && state.profile.onboarded;
  const [active, setActive] = useState(false);
  const [i, setI] = useState(0);
  const [askedViaCta, setAskedViaCta] = useState(false);
  const [liOpen, setLiOpen] = useState(false);
  const [liAsked, setLiAsked] = useState(false);
  const [box, setBox] = useState<DOMRect | null>(null);
  const [cardH, setCardH] = useState(200);
  const cardRef = useRef<HTMLDivElement>(null);
  // Which step has been completed (by id), so a stale frame cannot advance the wrong step.
  const [doneFor, setDoneFor] = useState<string | null>(null);
  const [, setPlaceTick] = useState(0);
  // Whether a step's dragged card position would sit on its spotlight. Decided once per step, the
  // first time the control is measured, so the card does not hop around as the page scrolls.
  // Set the moment you click a button inside the spotlight (or a card CTA): the card and ring fade
  // out at once instead of trailing the control while the page changes underneath.
  const [clicked, setClicked] = useState<string | null>(null);
  const asked = askedViaCta || askGrid.thread.some((t) => t.answer);
  // Latest values for the frame loop, which must not re-subscribe on every change.
  const live = useRef({ state, path, asked });
  useEffect(() => {
    live.current = { state, path, asked };
  }, [state, path, asked]);

  // Start when onboarding hands over; resume where you left off if you reload.
  useEffect(() => {
    if (!onboarded) return;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(tourKey(state.profile.id));
    } catch {}
    if (!saved || saved === 'done') return;
    // The walkthrough is for a brand-new, empty account only: never for the sample/demo
    // workspace or an account that already has people in it.
    const sample = live.current.state.subscription?.status === 'demo';
    if (saved === 'pending' && (sample || live.current.state.people.length > 0)) {
      try {
        localStorage.setItem(tourKey(state.profile.id), 'done');
      } catch {}
      return;
    }
    const at = saved === 'pending' ? 0 : Number(saved.replace('step:', '')) || 0;
    const t = setTimeout(
      () => {
        setI(at);
        setActive(true);
      },
      saved === 'pending' ? 1200 : 300,
    );
    return () => clearTimeout(t);
  }, [onboarded, state.profile.id]);

  const step = STEPS[i];
  const onPage =
    !!step && step.paths.some((p) => (p === '/app' ? path === '/app' : path.startsWith(p)));

  // Advance half a second after the step's result exists (set by the frame loop below).
  useEffect(() => {
    if (!active || !step || doneFor !== step.id) return;
    const next = i + 1;
    const t = setTimeout(() => {
      setDoneFor(null);
      setI(next);
      try {
        localStorage.setItem(tourKey(state.profile.id), `step:${next}`);
      } catch {}
      if (STEPS[next]?.id === 'done' && live.current.path !== '/app') router.push('/app');
    }, 500);
    return () => clearTimeout(t);
  }, [active, i, step, doneFor, router, state.profile.id]);

  // Every step starts at the top of the page, then the spotlighted control is brought into view.
  // The control may mount a moment later (forms, panels), so keep looking for it for a couple of seconds.
  useEffect(() => {
    if (!active || !step || !onPage) return;
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (!step.target) return;
    let tries = 0;
    const t = setInterval(() => {
      const el = find(step.target!);
      if (!el || ++tries > 20) {
        if (tries > 20) clearInterval(t);
        return;
      }
      clearInterval(t);
      const r = el.getBoundingClientRect();
      const phone = window.innerWidth < 1024;
      if (phone) {
        // The card sits at the top (~240px) when the control is lower down, or at the bottom
        // (~270px incl. nav) when the control is near the top. Pick whichever lets the whole
        // control show without the card covering it.
        const h = r.height;
        const free = window.innerHeight - 240 - 270;
        const top = h <= free ? 252 : 16; // tall controls: pin to top, card drops to the bottom
        window.scrollTo({
          top: Math.max(0, r.top + window.scrollY - top),
          behavior: reduce ? 'auto' : 'smooth',
        });
      } else if (!(r.top >= 0 && r.bottom <= window.innerHeight - 24)) {
        window.scrollTo({
          top: Math.max(0, r.top + window.scrollY - 120),
          behavior: reduce ? 'auto' : 'smooth',
        });
      }
    }, 100);
    return () => clearInterval(t);
  }, [active, step, onPage, path, reduce]);

  // Clicking a button or link inside the spotlight hides the card straight away. Typing steps
  // (fields) are left alone.
  useEffect(() => {
    if (!active || !step || !onPage || !step.target || step.field) return;
    const sel = step.target;
    const onDown = (e: PointerEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest(sel) && el.closest('button, a')) setClicked(step.id);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [active, step, onPage]);

  // If the click did not complete the step (say, a validation message appeared), bring the card back.
  useEffect(() => {
    if (!clicked || !step || clicked !== step.id || doneFor === step.id) return;
    const t = setTimeout(() => setClicked(null), 2000);
    return () => clearTimeout(t);
  }, [clicked, step, doneFor]);

  // Every frame: spotlight the control (when on its page) and check whether the step is complete.
  // Completion is checked even off-page, since some steps finish by navigating away.
  const askOpen = askGrid.open;
  useEffect(() => {
    if (!active || !step) return;
    const sel = step.id === 'ask' && askOpen ? '[data-tour="ask-input"]' : step.target;
    let raf = 0;
    const measure = () => {
      const el = onPage && sel ? find(sel) : null;
      const r = el ? el.getBoundingClientRect() : null;
      setBox(r);
      const h = cardRef.current?.offsetHeight;
      if (h) setCardH((o) => (Math.abs(o - h) > 1 ? h : o));
      const { state: w, path: p, asked: a } = live.current;
      setDoneFor(step.done(w, p, a) ? step.id : null);
      raf = requestAnimationFrame(measure);
    };
    raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [active, step, onPage, askOpen]);

  useEffect(() => {
    if (!active || step?.id !== 'linkedin' || !onPage || liAsked) return;
    if (state.people.length > 0 || liChoice(state) === 'manual') return;
    const t = setTimeout(() => {
      setLiAsked(true);
      setLiOpen(true);
    }, 500);
    return () => clearTimeout(t);
  }, [active, step, onPage, liAsked, state]);
  const chooseManual = () => {
    try {
      localStorage.setItem(liKey(state.profile.id), 'manual');
    } catch {}
    setLiOpen(false);
  };

  const finish = () => {
    try {
      localStorage.setItem(tourKey(state.profile.id), 'done');
    } catch {}
    setActive(false);
    setBox(null);
    // The last step leaves Ask Grid open beside the card; finishing tidies it away too.
    if (askGrid.open) askGrid.closePanel();
  };
  const cta = useMemo(() => (step?.cta ? step.cta(state) : null), [step, state]);
  if (!active || !step || !onPage) return null;
  const last = step.id === 'done';
  // Once the step's result exists, the card and spotlight fade out straight away; the next step
  // fades in after the short hold below. Nothing lingers or follows controls that are leaving.
  const settled = (liOpen || doneFor === step.id || clicked === step.id) && !last;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const phone = vw < 1024;

  // Where the card goes: right next to the control it points at, never on top of it. Below when
  // there is room, else above, else beside. Computed from the control's live position, so it holds
  // its place on any screen size and follows the control as the page scrolls.
  const GAP = 12;
  const cw = Math.min(CARD_W, vw - 24);
  const ch = cardH;
  const clampX = (x: number) => Math.min(Math.max(12, x), vw - cw - 12);
  const clampY = (y: number) => Math.min(Math.max(12, y), vh - ch - 12);
  let place: React.CSSProperties;
  const askInput =
    (step.id === 'ask' || step.id === 'done') && askGrid.open
      ? document.querySelector('[data-tour="ask-input"]')?.getBoundingClientRect()
      : null;
  if (askInput && !phone && askInput.left > CARD_W + 32) {
    // Beside the Ask Grid panel, bottom-aligned with its input, so the chat is never covered.
    place = {
      right: vw - askInput.left + GAP,
      bottom: Math.max(16, vh - askInput.bottom),
      width: CARD_W,
    };
  } else if (step.id === 'ask' && askGrid.open) {
    place = askInput
      ? {
          left: clampX(askInput.left),
          bottom: vh - askInput.top + GAP,
          width: Math.min(cw, askInput.width),
        }
      : { right: 16, bottom: 96, width: cw };
  } else if (box && !step.noRing) {
    const ring = 6; // the spotlight ring sits 6px outside the control
    const below = box.bottom + ring + GAP;
    const above = box.top - ring - GAP - ch;
    const right = box.right + ring + GAP;
    const left = box.left - ring - GAP - cw;
    if (below + ch <= vh - 12) place = { left: clampX(box.left), top: below, width: cw };
    else if (above >= 12) place = { left: clampX(box.left), top: above, width: cw };
    else if (right + cw <= vw - 12) place = { left: right, top: clampY(box.top), width: cw };
    else if (left >= 12) place = { left, top: clampY(box.top), width: cw };
    else place = { left: clampX(box.left), bottom: 12, width: cw };
  } else {
    // Nothing to point at: bottom right, above the Ask Grid button, clear of the page content.
    place = phone
      ? { left: 12, right: 12, bottom: 'calc(84px + env(safe-area-inset-bottom))' }
      : { right: 24, bottom: 104, width: cw };
  }
  return (
    <>
      <AnimatePresence>
        <motion.div
          key="tour"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="pointer-events-none fixed inset-0 z-[150]"
          data-no-design
          aria-live="polite"
        >
          {/* The page around the control is blurred and tinted; the control itself stays sharp. */}
          <AnimatePresence>
            {box && !settled && (
              <motion.div
                key="blur"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                aria-hidden="true"
              >
                {(() => {
                  const pad = step.noRing ? 0 : 6;
                  const l = box.left - pad;
                  const t = box.top - pad;
                  const r = box.right + pad;
                  const b = box.bottom + pad;
                  const panel = 'absolute bg-[rgb(7_26_49/0.16)] backdrop-blur-[3px]';
                  return (
                    <>
                      <div
                        className={panel}
                        style={{ left: 0, top: 0, right: 0, height: Math.max(0, t) }}
                      />
                      <div className={panel} style={{ left: 0, top: b, right: 0, bottom: 0 }} />
                      <div
                        className={panel}
                        style={{ left: 0, top: t, width: Math.max(0, l), height: b - t }}
                      />
                      <div className={panel} style={{ left: r, top: t, right: 0, height: b - t }} />
                    </>
                  );
                })()}
              </motion.div>
            )}
          </AnimatePresence>
          {/* Blue spotlight on the exact control; the page underneath stays fully usable. */}
          <AnimatePresence>
            {box && !settled && (
              <motion.div
                key="spot"
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                aria-hidden="true"
                className={cn(
                  'absolute',
                  step.noRing ? 'rounded-[22px]' : 'rounded-[14px] ring-[3px] ring-accent',
                )}
                style={
                  step.noRing
                    ? { left: box.left, top: box.top, width: box.width, height: box.height }
                    : {
                        left: box.left - 6,
                        top: box.top - 6,
                        width: box.width + 12,
                        height: box.height + 12,
                      }
                }
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              />
            )}
          </AnimatePresence>
          {/* Steps cross-fade in place: the old card fades out before the new one fades in where it
            belongs, instead of the new card sliding in from another position. */}
          <AnimatePresence mode="wait" initial={false}>
            {!settled && (
              <motion.div
                key={step.id}
                role="dialog"
                aria-label={step.title(state)}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduce ? 0 : 0.22, ease: 'easeOut' }}
                ref={cardRef}
                data-no-design
                className="card pointer-events-auto absolute max-w-[calc(100vw-24px)] p-4"
                style={place}
                onPointerDown={(e) => {
                  // Development only: drag the card to where you want it for this step and screen size.
                  if (!EDITABLE || !(e.target as HTMLElement).closest('[data-tour-grip]')) return;
                  const card = e.currentTarget as HTMLElement;
                  const r = card.getBoundingClientRect();
                  const dx = e.clientX - r.left,
                    dy = e.clientY - r.top;
                  card.setPointerCapture(e.pointerId);
                  const move = (ev: PointerEvent) => {
                    card.style.left = `${ev.clientX - dx}px`;
                    card.style.top = `${ev.clientY - dy}px`;
                    card.style.right = 'auto';
                    card.style.bottom = 'auto';
                  };
                  const up = (ev: PointerEvent) => {
                    card.removeEventListener('pointermove', move);
                    card.removeEventListener('pointerup', up);
                    const all = readJson<TourPlacements>(TOUR_KEY) || {};
                    const size = phone ? 'phone' : 'desktop';
                    all[step.id] = {
                      ...all[step.id],
                      [size]: {
                        x: (ev.clientX - dx) / window.innerWidth,
                        y: (ev.clientY - dy) / window.innerHeight,
                        w: r.width,
                      },
                    };
                    writeJson(TOUR_KEY, all);
                    setPlaceTick((t) => t + 1);
                  };
                  card.addEventListener('pointermove', move);
                  card.addEventListener('pointerup', up);
                }}
              >
                {EDITABLE && (
                  <div
                    data-tour-grip
                    title="Drag to move this card. Double-click to reset. Publish to code from Edit page to keep it."
                    onDoubleClick={() => {
                      const all = readJson<TourPlacements>(TOUR_KEY) || {};
                      if (all[step.id]) {
                        delete all[step.id][phone ? 'phone' : 'desktop'];
                        writeJson(TOUR_KEY, all);
                        setPlaceTick((t) => t + 1);
                      }
                    }}
                    className="-mt-2 mb-1 flex h-5 cursor-grab items-center justify-center text-faint active:cursor-grabbing"
                  >
                    <GripHorizontal size={16} />
                  </div>
                )}
                <div className="flex items-start justify-between gap-3">
                  <p className="text-caption font-semibold text-muted">
                    {last ? 'Done' : `Step ${i + 1} of ${STEPS.length - 1}`}
                  </p>
                  <button
                    type="button"
                    onClick={finish}
                    aria-label="End the walk-through"
                    className="-mr-1.5 -mt-1 rounded-full p-1 text-faint hover:bg-well hover:text-fg"
                  >
                    <X size={16} />
                  </button>
                </div>
                <h2 className="mt-0.5 text-title">{step.title(state)}</h2>
                <p className="mt-1 text-ui leading-snug text-muted">{step.body(state)}</p>
                <div className="mt-3 flex items-center justify-between gap-3">
                  {last ? (
                    <>
                      <span />
                      <Button size="sm" onClick={finish}>
                        <Check size={14} /> Finish
                      </Button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={finish}
                        className="text-small font-semibold text-muted hover:text-fg"
                      >
                        Skip
                      </button>
                      {cta ? (
                        <Button
                          size="sm"
                          onClick={() => {
                            setClicked(step.id);
                            if (cta.linkedin) {
                              setClicked(null);
                              setLiOpen(true);
                              return;
                            }
                            if (cta.href) router.push(cta.href);
                            if (cta.ask) {
                              askGrid.openPanel();
                              void askGrid.ask(cta.ask);
                              setAskedViaCta(true);
                            }
                          }}
                        >
                          {cta.label} <ArrowRight size={14} />
                        </Button>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-small text-muted">
                          <span className="h-2 w-2 rounded-full bg-accent" /> Waiting for you
                        </span>
                      )}
                    </>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </AnimatePresence>
      <AnimatePresence>
        {liOpen && (
          <LinkedInConnect
            onManual={chooseManual}
            onClose={(n) => {
              setLiOpen(false);
              if (n > 0) router.replace('/app/connect');
              else chooseManual();
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
}
