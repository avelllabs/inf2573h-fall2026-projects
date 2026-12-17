/* What counts as "shown". Repeat suppression (MAX_REPEATS) depends on this definition, and the V3
   app counted every Home render as an impression, so it is pinned down here and in the browser. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createExposure,
  readSessionSeen,
  writeSessionSeen,
  EXPOSURE_MIN_MS,
  EXPOSURE_MIN_RATIO,
} from '../src/lib/exposure';

let exposed: string[] = [];
const make = (seen = new Set<string>()) =>
  createExposure({
    seen,
    onExposed: (k) => exposed.push(k),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  });
beforeEach(() => {
  exposed = [];
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('a recommendation is shown only when it could be perceived', () => {
  it(`counts after ${EXPOSURE_MIN_RATIO * 100}% on screen for ${EXPOSURE_MIN_MS} ms`, () => {
    const e = make();
    e.ratio('a', 0.6);
    vi.advanceTimersByTime(EXPOSURE_MIN_MS - 1);
    expect(exposed).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(exposed).toEqual(['a']);
  });
  it('a glance shorter than the dwell time does not count', () => {
    const e = make();
    e.ratio('a', 0.9);
    vi.advanceTimersByTime(EXPOSURE_MIN_MS - 100);
    e.ratio('a', 0.1);
    vi.advanceTimersByTime(5000);
    expect(exposed).toEqual([]);
  });
  it('mostly off screen does not count; an item below the fold that is never reached never counts', () => {
    const e = make();
    e.ratio('a', EXPOSURE_MIN_RATIO - 0.01);
    vi.advanceTimersByTime(10000);
    expect(exposed).toEqual([]);
  });
  it('a background tab does not count; coming back starts the dwell again', () => {
    const e = make();
    e.page(false);
    e.ratio('a', 1);
    vi.advanceTimersByTime(5000);
    expect(exposed).toEqual([]);
    e.page(true);
    vi.advanceTimersByTime(EXPOSURE_MIN_MS);
    expect(exposed).toEqual(['a']);
  });
  it('hiding the tab mid-dwell cancels it', () => {
    const e = make();
    e.ratio('a', 1);
    vi.advanceTimersByTime(EXPOSURE_MIN_MS / 2);
    e.page(false);
    vi.advanceTimersByTime(5000);
    expect(exposed).toEqual([]);
  });
  it('scrolling away and back, or seeing it again, does not count twice', () => {
    const e = make();
    e.ratio('a', 1);
    vi.advanceTimersByTime(EXPOSURE_MIN_MS);
    e.ratio('a', 0);
    e.ratio('a', 1);
    vi.advanceTimersByTime(EXPOSURE_MIN_MS * 3);
    expect(exposed).toEqual(['a']);
  });
  it('already counted earlier in this tab session: not counted again', () => {
    const e = make(new Set(['a']));
    e.ratio('a', 1);
    vi.advanceTimersByTime(EXPOSURE_MIN_MS * 3);
    expect(exposed).toEqual([]);
  });
  it('removed from the page mid-dwell: not counted', () => {
    const e = make();
    e.ratio('a', 1);
    e.gone('a');
    vi.advanceTimersByTime(EXPOSURE_MIN_MS * 3);
    expect(exposed).toEqual([]);
  });
  it('each recommendation is counted on its own', () => {
    const e = make();
    e.ratio('a', 1);
    e.ratio('b', 0.2);
    vi.advanceTimersByTime(EXPOSURE_MIN_MS);
    expect(exposed).toEqual(['a']);
  });
});

describe('session memory', () => {
  const store = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
  };
  it('round-trips the keys counted in this tab session', () => {
    const s = store();
    writeSessionSeen('u1', new Set(['a', 'b']), s);
    expect([...readSessionSeen('u1', s)]).toEqual(['a', 'b']);
    expect(readSessionSeen('u2', s).size).toBe(0);
  });
  it('corrupt or unavailable storage is treated as empty, never as an error', () => {
    expect(readSessionSeen('u1', { getItem: () => '{not json' }).size).toBe(0);
    expect(
      readSessionSeen('u1', {
        getItem: () => {
          throw new Error('blocked');
        },
      }).size,
    ).toBe(0);
  });
});
