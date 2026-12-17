/* Turns a scenario workspace into the short record list a reviewer reads. This is everything GRID
   is allowed to know, so reviewers can judge groundedness against it. */
import { SKILLS } from '../src/lib/learning';
import { candidates, type RecHistory } from './baselines/recommend-v2';
import type { Workspace } from '../src/lib/types';

const DAY = 86400000;
function rel(iso: string, now: number) {
  const d = Math.round((new Date(iso).getTime() - now) / DAY);
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d === -1) return 'yesterday';
  return d > 0 ? `in ${d} days` : `${-d} days ago`;
}

export function describe(w: Workspace, now: number, history: RecHistory): string[] {
  const out: string[] = [];
  const p = w.profile;
  const name = (id: string) => w.people.find((x) => x.id === id)?.name.split(' ')[0] || 'someone';
  const focus = SKILLS.filter((s) => p.learning?.goals.includes(s.id)).map((s) => s.title);
  out.push(
    `Profile: ${p.prefs?.stage}. Goals: ${p.prefs?.goals.join(', ')}. In their words: “${p.goal}”.` +
      (p.prefs?.interests.length ? ` Interests: ${p.prefs.interests.join(', ')}.` : '') +
      (focus.length ? ` Working on: ${focus.join(', ')}.` : ''),
  );
  for (const x of w.people)
    out.push(
      `Person: ${x.name}, ${x.role} at ${x.company}.` +
        (x.met ? ` Met: ${x.met}.` : '') +
        (x.looking_for ? ` Looking for: “${x.looking_for}”.` : '') +
        (x.can_help_with ? ` Can help with: “${x.can_help_with}”.` : '') +
        (x.rhythm_days
          ? ` Reminder set: talk about every ${x.rhythm_days} days.`
          : ' No reconnect reminder set.') +
        ` Added ${rel(x.created_at, now)}.`,
    );
  for (const c of w.chats) {
    const kind = c.kind === 'mentorship' ? 'Mentorship conversation' : 'Coffee chat';
    if (c.status === 'prepped') {
      out.push(
        `${kind} with ${name(c.person_id)} planned ${rel(c.scheduled_at!, now)}. Goal: “${c.goal}”.`,
      );
      continue;
    }
    const bits = [
      `${kind} with ${name(c.person_id)} ${rel(c.debriefed_at!, now)}. Goal: “${c.goal}”.`,
    ];
    if (c.debrief_json?.summary && c.debrief_json.summary !== c.goal)
      bits.push(`Notes: “${c.debrief_json.summary}”.`);
    bits.push(
      c.reflection
        ? c.reflection.try_next.length
          ? `Reflected; wants to try: “${c.reflection.try_next.join('”, “')}”.`
          : 'Reflected.'
        : 'No reflection yet.',
    );
    if (c.debrief_json?.follow_up_draft)
      bits.push(c.follow_up_sent ? 'Follow-up marked sent.' : 'Follow-up drafted, not sent.');
    out.push(bits.join(' '));
  }
  for (const a of w.action_items)
    out.push(
      `${a.owner === 'me' ? 'Your promise' : `${name(a.person_id)}’s promise`} (from the chat with ${name(a.person_id)}): “${a.text}”${a.due_hint ? `, due ${a.due_hint}` : ''}. ${a.done ? `Done ${rel(a.completed_at!, now)}.` : 'Open.'}`,
    );
  for (const s of w.practice_sessions || [])
    out.push(
      `Practice session “${s.scenario_id.replace(/-/g, ' ')}” ${rel(s.completed_at || s.created_at, now)}. Coach feedback: “${s.feedback?.improve.join(' ')}”.`,
    );
  for (const m of w.moments || [])
    out.push(
      `Event: “${m.title}” ${rel(m.happened_at, now)} with ${m.person_ids.map(name).join(', ')}.`,
    );
  // Past responses, described by the suggestion's title so a reviewer knows what was rejected.
  const titles = new Map(candidates(w, now, {}).map((c) => [c.key, c.title]));
  for (const [key, until] of Object.entries(p.dismissed || {}))
    out.push(
      until === 'never'
        ? `You hid the suggestion “${titles.get(key) || key.split(':')[0]}”.`
        : `You snoozed “${titles.get(key) || key.split(':')[0]}” until ${rel(until, now)}.`,
    );
  for (const [key, h] of Object.entries(history))
    out.push(
      `The app showed “${titles.get(key) || key.split(':')[0]}” ${h.shown} times${h.acted || h.opened ? '' : ' and you did not open it'}.`,
    );
  if (out.length === 1) out.push('No people, conversations or notes yet.');
  return out;
}
