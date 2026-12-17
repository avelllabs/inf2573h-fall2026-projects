import { DAY } from './utils';
import { recommend, type RecHistory, type RecKind, type Recommendation } from './recommend';
import type { Workspace } from './types';

/**
 * Recommendation ≠ notification. The recommender decides what is worth surfacing; this decides
 * where and when, and almost always the answer is "in the app, when the user looks".
 *
 *   home        on demand: what the user sees on Home or asks for. Never pushed.
 *   contextual  inline, right after a meaningful event (saving notes from a conversation),
 *               only items about that event.
 *   interrupt   a push. Off by default; only a chat the user planned in the next 24 hours,
 *               at most one a day, never during quiet hours, never twice for the same item.
 *   digest      opt-in weekly summary. Not sent when there is nothing worth saying.
 */
export type EngagementPrefs = {
  /** Pushes. Default 'off'. 'urgent-only' allows the single prep reminder below. */
  notifications: 'off' | 'urgent-only';
  /** Weekly digest. Default 'off'. */
  digest: 'off' | 'weekly';
  /** 0 = Sunday. */
  digestDay: number;
  /** Local hours, e.g. { start: 21, end: 8 } means no pushes 9pm–8am. */
  quietHours: { start: number; end: number };
  /** Kinds the user turned off. They disappear from every surface. */
  mutedKinds: RecKind[];
};
export const DEFAULT_ENGAGEMENT: EngagementPrefs = {
  notifications: 'off',
  digest: 'off',
  digestDay: 0,
  quietHours: { start: 21, end: 8 },
  mutedKinds: [],
};
import { REC_KINDS as KINDS } from './rec-kinds';
/** Every kind the recommender can produce; the type check keeps the two lists in step. */
export const REC_KINDS: readonly RecKind[] = KINDS;
/** Only these can ever interrupt, and only inside this window. */
export const INTERRUPT_KINDS: RecKind[] = ['prep'];
export const INTERRUPT_WINDOW_HOURS = 24;
export const MAX_INTERRUPTS_PER_DAY = 1;

export type Moment =
  | { type: 'home' }
  | { type: 'after-capture'; chatId: string }
  | { type: 'background' }
  | { type: 'digest' };

export type Plan = {
  home: Recommendation[];
  contextual: Recommendation[];
  interrupt: Recommendation | null;
  digest: Recommendation[] | null;
  /** Why an interrupt or digest did not happen, for transparency and tests. */
  held: string[];
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const weekday = (now: number, tz?: string) =>
  DAYS.indexOf(
    new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: tz || undefined }).format(
      new Date(now),
    ),
  );
function inQuietHours(now: number, tz: string | undefined, q: EngagementPrefs['quietHours']) {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hour12: false,
      timeZone: tz || undefined,
    }).format(new Date(now)),
  );
  return q.start > q.end ? hour >= q.start || hour < q.end : hour >= q.start && hour < q.end;
}

export function plan(
  w: Workspace,
  moment: Moment,
  opts: {
    now?: number;
    history?: RecHistory;
    prefs?: Partial<EngagementPrefs>;
    lastInterruptAt?: string | null;
  } = {},
): Plan {
  const now = opts.now ?? Date.now();
  const prefs = { ...DEFAULT_ENGAGEMENT, ...opts.prefs };
  const history = opts.history ?? {};
  const held: string[] = [];
  const all = recommend(w, { now, history }).shown.filter(
    (r) => !prefs.mutedKinds.includes(r.kind),
  );
  const out: Plan = { home: [], contextual: [], interrupt: null, digest: null, held };

  if (moment.type === 'home') out.home = all;

  if (moment.type === 'after-capture') {
    // Only what this conversation just created: reflect, follow up, the promises made in it.
    const about = (r: Recommendation) =>
      r.evidence.some((e) => e.id === moment.chatId) ||
      r.evidence.some(
        (e) =>
          e.source === 'action' &&
          w.action_items.find((a) => a.id === e.id)?.chat_id === moment.chatId,
      );
    out.contextual = recommend(w, { now, history, limit: 3 })
      .trace.filter(
        (t) =>
          (!t.gate || t.gate === 'same-kind' || t.gate === 'over-limit') &&
          ['reflect', 'follow_up', 'commitment'].includes(t.candidate.kind),
      )
      .map((t) => ({ ...t.candidate, score: t.score }))
      .filter((r) => about(r) && !prefs.mutedKinds.includes(r.kind))
      .slice(0, 2);
  }

  if (moment.type === 'background') {
    const candidate = all.find((r) => {
      if (!INTERRUPT_KINDS.includes(r.kind)) return false;
      const chat = w.chats.find((c) =>
        r.evidence.some((e) => e.source === 'chat' && e.id === c.id),
      );
      if (!chat?.scheduled_at) return false;
      const hours = (new Date(chat.scheduled_at).getTime() - now) / 3600000;
      return hours > 0 && hours <= INTERRUPT_WINDOW_HOURS;
    });
    if (!candidate) held.push('nothing urgent enough to interrupt');
    else if (prefs.notifications === 'off') held.push('notifications are off');
    else if (inQuietHours(now, w.profile.timezone, prefs.quietHours)) held.push('quiet hours');
    else if (
      opts.lastInterruptAt &&
      now - new Date(opts.lastInterruptAt).getTime() < DAY / MAX_INTERRUPTS_PER_DAY
    )
      held.push('already interrupted today');
    else if (history[candidate.key]?.opened) held.push('already opened');
    else out.interrupt = candidate;
  }

  if (moment.type === 'digest') {
    if (prefs.digest === 'off') held.push('digest is off');
    else if (weekday(now, w.profile.timezone) !== prefs.digestDay) held.push('not digest day');
    else if (!all.length) held.push('nothing worth a digest');
    else out.digest = all;
  }
  return out;
}
