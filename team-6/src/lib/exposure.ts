/* What "shown" means for a recommendation (used by repeat suppression, MAX_REPEATS).

   A recommendation counts as shown when the user had a reasonable chance to perceive it:
   - at least EXPOSURE_MIN_RATIO of its element is inside the viewport,
   - continuously for EXPOSURE_MIN_MS,
   - while the tab is visible (a background tab never counts).
   It counts at most once per recommendation per browser-tab session (sessionStorage), so reloads,
   re-renders, scrolling back and returning to Home in the same session do not add impressions.
   Loading Home is not an impression: an item below the fold that is never scrolled to is not shown.
   Opened, acted, dismissed and snoozed are separate events and are recorded on their own.

   Consequence: MAX_REPEATS = 3 now means "seen in three separate sessions without a response",
   not "Home loaded three times". */
export const EXPOSURE_MIN_RATIO = 0.5;
export const EXPOSURE_MIN_MS = 1000;

const storageKey = (scope: string) => `grid:rec-exposed:${scope}`;

/** Keys already counted in this tab session. Storage failures fall back to this page only. */
export function readSessionSeen(scope: string, store?: Pick<Storage, 'getItem'>): Set<string> {
  try {
    const raw = (store ?? sessionStorage).getItem(storageKey(scope));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(
      Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [],
    );
  } catch {
    return new Set();
  }
}
export function writeSessionSeen(
  scope: string,
  seen: Set<string>,
  store?: Pick<Storage, 'setItem'>,
) {
  try {
    (store ?? sessionStorage).setItem(storageKey(scope), JSON.stringify([...seen]));
  } catch {
    /* Counting still holds for this page; it just will not survive a reload. */
  }
}

/**
 * Pure bookkeeping for exposure, separate from the browser APIs so it can be tested.
 * Feed it visibility changes; it calls `onExposed` once per key when the dwell time is met.
 */
export function createExposure(opts: {
  seen: Set<string>;
  onExposed: (key: string) => void;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (t: unknown) => void;
}) {
  const visible = new Set<string>();
  const timers = new Map<string, unknown>();
  let pageVisible = true;
  const arm = (key: string) => {
    if (opts.seen.has(key) || timers.has(key) || !pageVisible || !visible.has(key)) return;
    timers.set(
      key,
      opts.setTimer(() => {
        timers.delete(key);
        if (!visible.has(key) || !pageVisible || opts.seen.has(key)) return;
        opts.seen.add(key);
        opts.onExposed(key);
      }, EXPOSURE_MIN_MS),
    );
  };
  const disarm = (key: string) => {
    const t = timers.get(key);
    if (t !== undefined) opts.clearTimer(t);
    timers.delete(key);
  };
  return {
    /** An element's visible share changed. */
    ratio(key: string, r: number) {
      if (r >= EXPOSURE_MIN_RATIO) {
        visible.add(key);
        arm(key);
      } else {
        visible.delete(key);
        disarm(key);
      }
    },
    /** The tab became visible or hidden. */
    page(isVisible: boolean) {
      pageVisible = isVisible;
      if (!isVisible) [...timers.keys()].forEach(disarm);
      else visible.forEach(arm);
    },
    /** The element left the page (unmounted). */
    gone(key: string) {
      visible.delete(key);
      disarm(key);
    },
  };
}
