import type { Chat, Person, Workspace } from './types';
import { reflections, TRY_NEXT } from './circle';
import { completedSessions, scenarioById } from './practice';
import { THANKS_WINDOW_DAYS } from './board';

/*
 * Progress as evidence, not points.
 *
 * Each habit is a plain claim ("2 of 3 thank-yous sent") built only from things the user wrote or
 * did, and every instance links back to the record it came from. Nothing is scored, ranked or
 * compared with other people. A habit with no evidence yet is not shown as zero: it waits, and the
 * page says what would count. Instances that cannot be judged yet (a promise made two days ago, a
 * "try next" with no later chat) are left out rather than counted against you.
 */

const DAY = 86_400_000;
/** A promise with no due date is counted once this many days have passed. */
export const PROMISE_GRACE_DAYS = 7;
/** Practice in the week before a chat counts as rehearsing for it. */
export const REHEARSE_WINDOW_DAYS = 7;

export type HabitId = 'tried' | 'promises' | 'thanks' | 'asks' | 'rehearsed';
export type Instance = {
  /** When this instance happened, for ordering. */
  date: string;
  /** Did the habit happen this time? */
  ok: boolean;
  /** What it was, in the user's words where possible. */
  text: string;
  /** Who and when, in plain words. */
  detail: string;
  href: string;
};
export type Habit = {
  id: HabitId;
  title: string;
  /** What counts, said once, so the claim is checkable. */
  counts: string;
  instances: Instance[];
  ok: number;
  /** True when the later half is more consistent than the earlier half. Needs 3+ instances. */
  better: boolean;
};
/** One "try next" the user wrote and the later reflection that shows it happened. */
export type Proof = {
  tried: string;
  proof: string;
  from: { date: string; label: string; href: string };
  to: { date: string; label: string; href: string };
};
export type Trying = { text: string; date: string; href: string; sourceId: string };
export type ProgressEvidence = {
  habits: Habit[];
  /** Habits with nothing to show yet, so the page can say what would count. */
  waiting: { id: HabitId; title: string; counts: string }[];
  /** The newest "try next" that later went well: the clearest sign of getting better. */
  lead: Proof | null;
  proofs: Proof[];
  /** "Try next" notes with no later chat that shows them yet. */
  trying: Trying[];
};

const first = (p?: Person) => p?.name.split(' ')[0] || 'someone';
const chatAt = (c: Chat) => c.scheduled_at || c.debriefed_at || c.created_at;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

function finish(
  id: HabitId,
  title: string,
  counts: string,
  list: Instance[],
): Habit | { waiting: true; id: HabitId; title: string; counts: string } {
  if (!list.length) return { waiting: true, id, title, counts };
  const instances = [...list].sort((a, b) => a.date.localeCompare(b.date));
  const rate = (xs: Instance[]) => (xs.length ? xs.filter((x) => x.ok).length / xs.length : 0);
  const half = Math.floor(instances.length / 2);
  const better =
    instances.length >= 3 && rate(instances.slice(half)) > rate(instances.slice(0, half));
  return {
    id,
    title,
    counts,
    instances,
    ok: instances.filter((x) => x.ok).length,
    better,
  };
}

export function progressEvidence(w: Workspace, now = Date.now()): ProgressEvidence {
  const person = (id: string) => w.people.find((p) => p.id === id);
  const nowIso = new Date(now).toISOString();

  /* What a reflection was about, for labels and links. */
  const refs = reflections(w).map((x) => {
    if (x.kind === 'chat') {
      const c = w.chats.find((y) => y.id === x.id);
      return {
        ...x,
        label: `your chat with ${first(person(c?.person_id || ''))}`,
        href: `/app/chats/${x.id}`,
      };
    }
    const m = (w.moments || []).find((y) => y.id === x.id);
    const pid = m?.person_ids[0];
    return {
      ...x,
      label: m?.title ? `“${m.title}”` : 'a moment',
      href: pid ? `/app/people/${pid}` : '/app/people',
    };
  });

  /* 1. What you said you'd try, and whether a later reflection shows it. */
  const proofs: Proof[] = [];
  const trying: Trying[] = [];
  const tried: Instance[] = [];
  refs.forEach((x, i) =>
    x.r.try_next.forEach((t) => {
      const proof = TRY_NEXT.find((p) => p.label === t)?.proof;
      const later = refs.slice(i + 1);
      const hit = proof ? later.find((y) => y.r.went_well.includes(proof)) : undefined;
      if (hit && proof) {
        proofs.push({
          tried: t,
          proof,
          from: { date: x.date, label: x.label, href: x.href },
          to: { date: hit.date, label: hit.label, href: hit.href },
        });
        tried.push({
          date: hit.date,
          ok: true,
          text: t,
          detail: `Then “${proof}” in ${hit.label}`,
          href: hit.href,
        });
      } else if (proof && later.length) {
        // A later reflection exists and did not mark it: an honest "not yet".
        tried.push({
          date: later.at(-1)!.date,
          ok: false,
          text: t,
          detail: `Not marked in ${later.length === 1 ? 'the reflection' : 'the reflections'} since`,
          href: later.at(-1)!.href,
        });
        trying.push({ text: t, date: x.date, href: x.href, sourceId: x.id });
      } else {
        trying.push({ text: t, date: x.date, href: x.href, sourceId: x.id });
      }
    }),
  );
  // Newest wording wins when the same note was written twice.
  const seen = new Set<string>();
  const openTrying = [...trying]
    .reverse()
    .filter((t) => !proofs.some((p) => p.tried === t.text && p.from.date >= t.date))
    .filter((t) => (seen.has(t.text) ? false : (seen.add(t.text), true)));

  /* 2. Promises you made: kept, or still open once they are due. */
  const promises: Instance[] = w.action_items
    .filter((a) => a.owner === 'me')
    .flatMap((a): Instance[] => {
      const c = w.chats.find((y) => y.id === a.chat_id);
      const made = c ? c.debriefed_at || chatAt(c) : null;
      if (!made) return [];
      const who = first(person(a.person_id));
      if (a.done) {
        return [
          {
            date: a.completed_at || made,
            ok: true,
            text: a.text,
            detail: a.completed_at
              ? `For ${who}, kept ${Math.max(0, days(made, a.completed_at))} days after the chat`
              : `For ${who}, kept`,
            href: `/app/people/${a.person_id}`,
          },
        ];
      }
      const due = a.due_at ? Date.parse(a.due_at) : Date.parse(made) + PROMISE_GRACE_DAYS * DAY;
      if (due > now) return [];
      return [
        {
          date: made,
          ok: false,
          text: a.text,
          detail: `For ${who}, still open after ${days(made, nowIso)} days`,
          href: `/app/people/${a.person_id}`,
        },
      ];
    });

  /* 3. Thank-yous after a chat you wrote up. */
  const thanks: Instance[] = w.chats
    .filter((c) => c.status === 'debriefed')
    .flatMap((c): Instance[] => {
      const at = chatAt(c);
      const who = first(person(c.person_id));
      const sentAt = c.follow_up?.sent_at || null;
      if (c.follow_up_sent || sentAt) {
        const d = sentAt ? Math.max(0, days(at, sentAt)) : null;
        return [
          {
            date: sentAt || at,
            ok: true,
            text: `Thanked ${who}`,
            detail:
              d === null
                ? 'Sent'
                : d === 0
                  ? 'Sent the same day'
                  : `Sent ${d} ${d === 1 ? 'day' : 'days'} after`,
            href: `/app/chats/${c.id}`,
          },
        ];
      }
      if (Date.parse(at) + THANKS_WINDOW_DAYS * DAY > now) return [];
      return [
        {
          date: at,
          ok: false,
          text: `No thank-you to ${who} yet`,
          detail: `${days(at, nowIso)} days since the chat`,
          href: `/app/chats/${c.id}?tab=follow-up`,
        },
      ];
    });

  /* 4. Asking for what you came for, as you recorded it. */
  const asks: Instance[] = refs
    .filter((x) => x.r.made_ask !== null)
    .map((x) => ({
      date: x.date,
      ok: !!x.r.made_ask,
      text: x.r.made_ask ? 'Made your ask' : 'Held back on the ask',
      detail: `In ${x.label}`,
      href: x.href,
    }));

  /* 5. Rehearsing before a chat: linked practice, or any practice in the week before. */
  const sessions = completedSessions(w);
  const rehearsed: Instance[] = w.chats
    .filter((c) => c.scheduled_at && Date.parse(c.scheduled_at) < now)
    .map((c) => {
      const at = Date.parse(c.scheduled_at!);
      const s = sessions.find((p) => {
        const done = Date.parse(p.completed_at || p.created_at);
        if (done > at) return false;
        if (p.chat_id === c.id) return true;
        return done > at - REHEARSE_WINDOW_DAYS * DAY;
      });
      const who = first(person(c.person_id));
      const skill = s
        ? scenarioById(s.scenario_id)?.title ||
          (s.scenario_id.startsWith('chat:') ? 'this chat' : 'a scenario')
        : null;
      const before = s ? days(s.completed_at || s.created_at, c.scheduled_at!) : 0;
      return {
        date: c.scheduled_at!,
        ok: !!s,
        text: `Before ${who}`,
        detail: s
          ? `Practised “${skill}” ${before === 0 ? 'the same day' : `${before} ${before === 1 ? 'day' : 'days'} before`}`
          : 'No practice in the week before',
        href: s ? `/app/learn?session=${s.id}` : `/app/chats/${c.id}`,
      };
    });

  const built = [
    finish(
      'tried',
      'Doing what you said you’d try',
      'A “try next time” that a later reflection marks as gone well.',
      tried,
    ),
    finish(
      'promises',
      'Keeping your word',
      `Things you said you’d do, once they are due (or ${PROMISE_GRACE_DAYS} days have passed).`,
      promises,
    ),
    finish(
      'thanks',
      'Saying thank you',
      `Chats you wrote up, once ${THANKS_WINDOW_DAYS} days have passed.`,
      thanks,
    ),
    finish('asks', 'Asking for what you came for', 'Reflections where you noted the ask.', asks),
    finish(
      'rehearsed',
      'Rehearsing first',
      `Chats with practice in the ${REHEARSE_WINDOW_DAYS} days before.`,
      rehearsed,
    ),
  ];
  const habits = built.filter((h): h is Habit => !('waiting' in h));
  const waiting = built
    .filter(
      (h): h is { waiting: true; id: HabitId; title: string; counts: string } => 'waiting' in h,
    )
    .map(({ id, title, counts }) => ({ id, title, counts }));
  // Newest result first; on a tie, the newest note, so the lead shows the shortest loop.
  const ordered = [...proofs].sort(
    (a, b) => b.to.date.localeCompare(a.to.date) || b.from.date.localeCompare(a.from.date),
  );
  return { habits, waiting, lead: ordered[0] || null, proofs: ordered, trying: openTrying };
}

/**
 * The "try next time" notes a new reflection's "went well" would prove, oldest first. Used to tell
 * the user at the moment it happens, instead of waiting for them to find the progress page.
 */
export function wouldProve(w: Workspace, wentWell: string[], sourceId?: string): string[] {
  return progressEvidence(w)
    .trying.filter((t) => {
      // Editing a reflection never proves its own note.
      if (t.sourceId === sourceId) return false;
      const proof = TRY_NEXT.find((p) => p.label === t.text)?.proof;
      return !!proof && wentWell.includes(proof);
    })
    .map((t) => t.text)
    .reverse();
}
