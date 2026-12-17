import { z } from 'zod';
import { DAY, firstName } from '../utils';
import { lastTogether, latestFocus, reconnects, since } from '../circle';
import { completedSessions, latestPractice, scenarioById, SCENARIOS } from '../practice';
import { opportunitiesFor, recommendSkills } from '../learning';
import type { Chat, Person, PracticeSession, Workspace } from '../types';

/**
 * Ask Grid retrieval. Pure functions over the workspace: understand what is being asked, pull the
 * records that answer it, and build a grounded answer from those records alone. The model (when
 * configured) only rewrites and prioritises; it never sees anything the user could not open.
 */

export type Scope = {
  type: 'home' | 'grow' | 'engage' | 'connect' | 'person' | 'chat' | 'practice';
  id?: string;
};
export type SourceRecord = {
  type: 'person' | 'chat' | 'moment' | 'practice' | 'skill' | 'opportunity' | 'action';
  id: string;
  title: string;
  subtitle?: string;
  href: string;
  date?: string;
  /** Short, verbatim-ish excerpt the answer may draw on. */
  excerpt?: string;
};
export type AskAction = { label: string; href: string; primary?: boolean };
export type Intent =
  | 'practice_review'
  | 'improve_before_chat'
  | 'drifting'
  | 'last_conversation'
  | 'skills'
  | 'opportunities'
  | 'prepare'
  | 'who_knows'
  | 'learned'
  | 'focus'
  | 'person'
  | 'summarize_notes'
  | 'follow_up'
  | 'search';

export const askAnswerSchema = z
  .object({
    title: z.string().min(1).max(160),
    summary: z.string().min(1).max(1200),
    sections: z
      .array(z.object({ heading: z.string().max(80), items: z.array(z.string().max(600)).max(8) }))
      .max(5),
    follow_ups: z.array(z.string().max(140)).max(4),
  })
  .strict();
export type AskAnswerBody = z.infer<typeof askAnswerSchema>;
export type AskAnswer = AskAnswerBody & {
  intent: Intent;
  sources: SourceRecord[];
  actions: AskAction[];
  /** 'live' = model-written from retrieved records; 'grounded' = templated from records, no model. */
  mode: 'live' | 'grounded';
  /** True when no records matched, so the answer explains what is missing instead of guessing. */
  empty: boolean;
};

const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'");
const words = (s: string) =>
  norm(s)
    .split(/[^a-z0-9&+]+/)
    .filter((w) => w.length > 1);
const STOP = new Set([
  'the',
  'and',
  'with',
  'what',
  'who',
  'how',
  'did',
  'my',
  'me',
  'i',
  'to',
  'in',
  'on',
  'of',
  'a',
  'an',
  'for',
  'is',
  'are',
  'was',
  'about',
  'last',
  'time',
  'should',
  'this',
  'that',
  'do',
  'have',
  'has',
  'does',
  'from',
  'our',
  'your',
  'you',
  'can',
  'could',
  'would',
  'tell',
]);
const keywords = (q: string) => words(q).filter((w) => !STOP.has(w));

export function findPeople(w: Workspace, q: string): Person[] {
  const ks = keywords(q);
  return w.people.filter((p) => {
    const parts = words(p.name);
    return ks.some(
      (k) => parts.includes(k) || (k.length > 3 && parts.some((n) => n.startsWith(k))),
    );
  });
}

export function detectIntent(
  q: string,
  w: Workspace,
  scope?: Scope,
): { intent: Intent; people: Person[] } {
  const s = norm(q);
  const people = findPeople(w, q);
  const has = (...res: RegExp[]) => res.some((r) => r.test(s));
  if (
    has(/practi[cs]e|roleplay|rehears|session/) &&
    has(/how did|went|go\b|review|feedback|result|last|latest|recent/)
  )
    return { intent: 'practice_review', people };
  if (has(/improve|better|work on|weak|before (my|the) (next|upcoming)|get ready/) && !has(/skill/))
    return { intent: 'improve_before_chat', people };
  if (
    has(
      /haven'?t|not (talked|spoken|connected|reached)|drift|lost touch|reconnect|out of touch|quiet|neglect|ages/,
    )
  )
    return { intent: 'drifting', people };
  if (
    has(/follow[- ]?up|thank|check[- ]?in message|reach out to|message to/) &&
    (people.length || scope?.type === 'person' || scope?.type === 'chat')
  )
    return { intent: 'follow_up', people };
  if (
    has(/summari[sz]e|sum up|recap|notes/) &&
    (scope?.type === 'chat' || scope?.type === 'person' || people.length)
  )
    return { intent: 'summarize_notes', people };
  if (
    has(/discuss|talk(ed)? about|said|last (chat|conversation|meeting|time)|what did|covered/) &&
    (people.length || scope?.type === 'person')
  )
    return { intent: 'last_conversation', people };
  if (
    has(
      /workshop|course|event|webinar|training|program|bootcamp|conference|meetup|learn(ing)? opportunit/,
    )
  )
    return { intent: 'opportunities', people };
  if (has(/what have i learn|learn(ed|t) from|takeaways?|lessons from|insights? from/))
    return { intent: 'learned', people };
  if (has(/skill|learn|study|trend|should i (know|pick up)|career|grow as|become a/))
    return { intent: 'skills', people };
  if (
    has(
      /prepare|prep|ready for|upcoming|tomorrow|next (meeting|chat|conversation|coffee)|questions to ask/,
    )
  )
    return { intent: 'prepare', people };
  if (has(/who (in|from|of)|who knows|who has|experience with|works? (in|on|at)|anyone/))
    return { intent: 'who_knows', people };
  if (has(/focus|priorit|this week|today|should i do|what next|next step/))
    return { intent: 'focus', people };
  if (people.length) return { intent: 'person', people };
  return { intent: 'search', people };
}

/* ---------- record builders ---------- */
const personRecord = (p: Person, w: Workspace, now: number): SourceRecord => ({
  type: 'person',
  id: p.id,
  title: p.name,
  subtitle: [p.role, p.company].filter(Boolean).join(' · '),
  href: `/app/people/${p.id}`,
  date: lastTogether(p.id, w, now) || undefined,
  excerpt: [
    p.met && `Met: ${p.met}`,
    p.looking_for && `Looking for: ${p.looking_for}`,
    p.can_help_with && `Can help with: ${p.can_help_with}`,
    p.interests?.length && `Interests: ${p.interests.join(', ')}`,
  ]
    .filter(Boolean)
    .join(' · ')
    .slice(0, 400),
});
const chatRecord = (c: Chat, w: Workspace): SourceRecord => {
  const p = w.people.find((x) => x.id === c.person_id);
  return {
    type: 'chat',
    id: c.id,
    title: `${c.status === 'debriefed' ? 'Chat' : 'Upcoming chat'} with ${p?.name || 'someone'}`,
    subtitle: c.goal,
    href: `/app/chats/${c.id}`,
    date: c.debriefed_at || c.scheduled_at || c.created_at,
    excerpt: (c.debrief_json?.summary || c.prep_json?.objective || '').slice(0, 500),
  };
};
const practiceRecord = (s: PracticeSession): SourceRecord => {
  const sc = scenarioById(s.scenario_id);
  return {
    type: 'practice',
    id: s.id,
    title:
      sc?.title ||
      (s.scenario_id.startsWith('chat:') ? 'Rehearsal for a chat' : 'Practice session'),
    subtitle: sc?.skill,
    href: `/app/learn?session=${s.id}`,
    date: s.completed_at || s.created_at,
    excerpt: s.feedback
      ? [
          s.feedback.summary,
          ...s.feedback.strengths.map((x) => `Went well: ${x}`),
          ...s.feedback.improve.map((x) => `Improve: ${x}`),
        ]
          .join(' ')
          .slice(0, 900)
      : `${s.turns.filter((t) => t.role === 'you').length} turns, no feedback yet.`,
  };
};

export type Retrieval = {
  records: SourceRecord[];
  facts: string[];
  actions: AskAction[];
  people: Person[];
};

export function retrieve(
  w: Workspace,
  q: string,
  intent: Intent,
  people: Person[],
  scope?: Scope,
  now = Date.now(),
): Retrieval {
  const records: SourceRecord[] = [];
  const facts: string[] = [];
  const actions: AskAction[] = [];
  const byPerson = (p: Person) =>
    w.chats
      .filter((c) => c.person_id === p.id)
      .sort((a, b) =>
        (b.debriefed_at || b.scheduled_at || b.created_at).localeCompare(
          a.debriefed_at || a.scheduled_at || a.created_at,
        ),
      );
  const scopedPerson =
    scope?.type === 'person'
      ? w.people.find((p) => p.id === scope.id)
      : scope?.type === 'chat'
        ? w.people.find((p) => p.id === w.chats.find((c) => c.id === scope.id)?.person_id)
        : undefined;
  const scopedChat = scope?.type === 'chat' ? w.chats.find((c) => c.id === scope.id) : undefined;
  const focusPeople = people.length ? people : scopedPerson ? [scopedPerson] : [];

  switch (intent) {
    case 'practice_review': {
      const latest = latestPractice(w);
      if (latest) {
        records.push(practiceRecord(latest));
        const sc = scenarioById(latest.scenario_id);
        facts.push(
          `Latest completed practice: "${sc?.title || latest.scenario_id}" on ${latest.completed_at || latest.created_at}, ${latest.turns.filter((t) => t.role === 'you').length} turns by the user.`,
        );
        if (latest.feedback) facts.push(`Coach feedback: ${JSON.stringify(latest.feedback)}`);
        latest.turns
          .filter((t) => t.role === 'you')
          .slice(0, 6)
          .forEach((t, i) => facts.push(`User turn ${i + 1}: "${t.text.slice(0, 300)}"`));
        actions.push(
          {
            label: 'Practice again',
            href: `/app/learn?practice=${sc ? sc.id : 'start-coffee-chat'}`,
            primary: true,
          },
          { label: 'View session', href: `/app/learn?session=${latest.id}` },
        );
        const others = completedSessions(w).slice(1, 3);
        others.forEach((s) => records.push(practiceRecord(s)));
        if (others.length)
          facts.push(
            `Earlier sessions: ${others.map((s) => scenarioById(s.scenario_id)?.title || s.scenario_id).join('; ')}.`,
          );
      } else {
        facts.push('No completed practice sessions exist.');
        actions.push({
          label: 'Start a practice session',
          href: '/app/learn?practice=start-coffee-chat',
          primary: true,
        });
      }
      break;
    }
    case 'improve_before_chat': {
      const next = upcoming(w, now)[0];
      if (next) {
        records.push(chatRecord(next, w));
        facts.push(
          `Next conversation: ${chatRecord(next, w).title} on ${next.scheduled_at}, goal "${next.goal}".`,
        );
        actions.push({
          label: 'Rehearse it',
          href: `/app/chats/${next.id}?tab=practice`,
          primary: true,
        });
      }
      const focus = latestFocus(w);
      if (focus)
        facts.push(
          `From the user's latest reflection (${focus.date}) they wanted to try next: ${focus.items.join('; ')}.`,
        );
      const latest = latestPractice(w);
      if (latest?.feedback) {
        records.push(practiceRecord(latest));
        facts.push(
          `Latest practice feedback, areas to improve: ${latest.feedback.improve.join('; ') || 'none noted'}.`,
        );
      }
      const scores = w.chat_scores.slice(0, 3);
      for (const sc of scores) {
        const weakest = Object.entries(sc.scores)
          .filter(([, v]) => v.score !== null)
          .sort((a, b) => (a[1].score || 0) - (b[1].score || 0))[0];
        if (weakest)
          facts.push(
            `Chat score (${sc.created_at}): lowest dimension ${weakest[0]} = ${weakest[1].score}/5. Tip: ${weakest[1].tip}`,
          );
      }
      if (!facts.length) facts.push('No reflections, practice sessions or scored chats exist yet.');
      actions.push({
        label: 'Practise asking questions',
        href: '/app/learn?practice=thoughtful-questions',
      });
      break;
    }
    case 'drifting': {
      const list = reconnects(w, 6, now);
      for (const r of list) {
        records.push(personRecord(r.person, w, now));
        const last = byPerson(r.person).find((c) => c.status === 'debriefed');
        facts.push(
          `${r.person.name}: last recorded interaction ${since(r.last, now)} (${r.last}), ${r.overdue} days past their ${r.person.rhythm_days ?? 45}-day rhythm.${last?.debrief_json ? ` Last chat summary: ${last.debrief_json.summary.slice(0, 240)}` : ''}`,
        );
      }
      if (!list.length) {
        const never = w.people.filter((p) => !lastTogether(p.id, w, now));
        facts.push(
          never.length
            ? `Nobody is past their rhythm, but ${never.length} ${never.length === 1 ? 'person has' : 'people have'} no recorded conversation: ${never.map((p) => p.name).join(', ')}.`
            : 'Everyone is within the rhythm the user set. Nobody is due for a check-in.',
        );
        never.slice(0, 4).forEach((p) => records.push(personRecord(p, w, now)));
      }
      actions.push({
        label: 'See who is due',
        href: '/app/connect?view=list&sort=drifting',
        primary: true,
      });
      if (list[0])
        actions.push({
          label: `Draft a check-in to ${firstName(list[0].person.name)}`,
          href: `/app/people/${list[0].person.id}?compose=check_in`,
        });
      break;
    }
    case 'last_conversation':
    case 'summarize_notes':
    case 'follow_up':
    case 'person': {
      for (const p of focusPeople.slice(0, 2)) {
        records.push(personRecord(p, w, now));
        const chats = scopedChat && scopedChat.person_id === p.id ? [scopedChat] : byPerson(p);
        const last = chats.find((c) => c.status === 'debriefed') || chats[0];
        chats.slice(0, 3).forEach((c) => records.push(chatRecord(c, w)));
        const mem = w.person_memory.find((m) => m.person_id === p.id);
        facts.push(
          `${p.name}: ${[p.role, p.company].filter(Boolean).join(' at ') || 'no role recorded'}. Met: ${p.met || 'not recorded'}. Notes: ${p.notes || 'none'}.`,
        );
        if (mem)
          facts.push(
            `Relationship memory for ${p.name}: ${mem.summary} Open loops: ${mem.open_loops.join('; ') || 'none'}.`,
          );
        if (last?.debrief_json)
          facts.push(
            `Last debriefed chat with ${p.name} (${last.debriefed_at}): summary "${last.debrief_json.summary}". Takeaways: ${last.debrief_json.takeaways.join('; ')}. Action items: ${last.debrief_json.action_items.map((a) => `${a.owner}: ${a.text}`).join('; ')}.`,
          );
        else if (last)
          facts.push(
            `There is a prepped but not yet debriefed chat with ${p.name}: goal "${last.goal}".`,
          );
        else facts.push(`No conversations have been recorded with ${p.name}.`);
        if (last?.notes_raw && intent === 'summarize_notes')
          facts.push(`Raw notes: ${last.notes_raw.slice(0, 1500)}`);
        const moments = (w.moments || [])
          .filter((m) => m.person_ids.includes(p.id))
          .sort((a, b) => b.happened_at.localeCompare(a.happened_at))
          .slice(0, 3);
        moments.forEach((m) => {
          records.push({
            type: 'moment',
            id: m.id,
            title: m.title,
            subtitle: m.kind.replace('_', ' '),
            href: `/app/people/${p.id}`,
            date: m.happened_at,
            excerpt: m.note.slice(0, 300),
          });
          facts.push(`Moment (${m.kind}, ${m.happened_at}): ${m.title}. ${m.note}`);
        });
        const open = w.action_items.filter((a) => a.person_id === p.id && !a.done);
        if (open.length)
          facts.push(
            `Open next steps with ${p.name}: ${open.map((a) => `${a.owner === 'me' ? 'you' : 'they'}: ${a.text}`).join('; ')}.`,
          );
        if (intent === 'follow_up' && last?.debrief_json?.follow_up_draft)
          facts.push(
            `Existing follow-up draft: ${(last.follow_up_draft_edit || last.debrief_json.follow_up_draft).slice(0, 800)}`,
          );
        actions.push({
          label: `Open ${firstName(p.name)}'s profile`,
          href: `/app/people/${p.id}`,
          primary: intent === 'person',
        });
        if (last && intent === 'follow_up')
          actions.push({
            label: 'Open follow-up draft',
            href: `/app/chats/${last.id}?tab=follow-up`,
            primary: true,
          });
        else actions.push({ label: 'Plan a chat', href: `/app/chats/new?person=${p.id}` });
      }
      if (!focusPeople.length)
        facts.push(
          `No person in the network matches the question. People in the network: ${w.people.map((p) => p.name).join(', ') || 'none'}.`,
        );
      break;
    }
    case 'skills': {
      const recs = recommendSkills(w.profile, 5);
      facts.push(
        `User profile: stage "${w.profile.prefs?.stage || 'unset'}", goals ${JSON.stringify(w.profile.prefs?.goals || [])}, interests ${JSON.stringify(w.profile.prefs?.interests || [])}, stated goal "${w.profile.goal}".`,
      );
      for (const r of recs) {
        records.push({
          type: 'skill',
          id: r.skill.id,
          title: r.skill.title,
          subtitle: r.why,
          href: `/app/learn?skill=${r.skill.id}`,
          excerpt: r.skill.blurb,
        });
        facts.push(
          `Skill "${r.skill.title}": ${r.skill.blurb} ${r.why} Resources: ${r.skill.resources.map((x) => `${x.title} (${x.source})`).join(', ')}.`,
        );
      }
      facts.push('Grid has no live data on market trends. Do not claim any skill is trending.');
      actions.push({
        label: 'See recommended skills',
        href: '/app/learn?tab=skills',
        primary: true,
      });
      break;
    }
    case 'opportunities': {
      const o = opportunitiesFor(w.profile, 5);
      for (const it of o.items) {
        records.push({
          type: 'opportunity',
          id: it.url,
          title: it.title,
          subtitle: `${it.org} · ${it.type}`,
          href: it.url,
          excerpt: it.why,
        });
        facts.push(`Starting point: ${it.title} by ${it.org} (${it.type}), ${it.url}. ${it.why}`);
      }
      facts.push(
        'IMPORTANT: no live events source is connected. These are evergreen programmes and communities, not dated events. Say so plainly.',
      );
      actions.push({
        label: 'Browse opportunities',
        href: '/app/learn?tab=growth',
        primary: true,
      });
      break;
    }
    case 'prepare': {
      const next = focusPeople.length
        ? byPerson(focusPeople[0]).find((c) => c.status === 'prepped')
        : upcoming(w, now)[0];
      if (next) {
        const p = w.people.find((x) => x.id === next.person_id)!;
        records.push(chatRecord(next, w), personRecord(p, w, now));
        facts.push(
          `Upcoming chat with ${p.name} (${[p.role, p.company].filter(Boolean).join(' at ')}) on ${next.scheduled_at || 'no date'}, goal "${next.goal}".`,
        );
        if (next.prep_json)
          facts.push(
            `Prep brief: opener "${next.prep_json.opener}". Questions: ${next.prep_json.questions.map((x) => x.text).join(' | ')}. Close with ask: ${next.prep_json.close_with_ask}. Callbacks: ${next.prep_json.callbacks_to_last_chat.join(' | ') || 'none'}.`,
          );
        const mem = w.person_memory.find((m) => m.person_id === p.id);
        if (mem) facts.push(`Memory of ${p.name}: ${mem.summary}`);
        const focus = latestFocus(w, next.scheduled_at || undefined);
        if (focus) facts.push(`User's own focus from last reflection: ${focus.items.join('; ')}.`);
        actions.push(
          { label: 'Open your plan', href: `/app/chats/${next.id}`, primary: true },
          { label: 'Rehearse it', href: `/app/chats/${next.id}?tab=practice` },
        );
      } else {
        facts.push('No upcoming conversation is scheduled.');
        actions.push({ label: 'Plan a chat', href: '/app/chats/new', primary: true });
      }
      break;
    }
    case 'who_knows': {
      const ks = keywords(q).filter(
        (k) => !/who|knows|experience|anyone|network|works|people/.test(k),
      );
      const scored = w.people
        .map((p) => {
          const hay = norm(
            [
              p.role,
              p.company,
              p.notes,
              p.can_help_with,
              p.looking_for,
              (p.interests || []).join(' '),
              p.met,
            ].join(' '),
          );
          const hits = ks.filter((k) => hay.includes(k));
          return { p, hits };
        })
        .filter((x) => x.hits.length)
        .sort((a, b) => b.hits.length - a.hits.length)
        .slice(0, 5);
      for (const { p, hits } of scored) {
        records.push(personRecord(p, w, now));
        facts.push(
          `${p.name} (${[p.role, p.company].filter(Boolean).join(' at ')}) matches "${hits.join(', ')}". ${p.can_help_with ? `Can help with: ${p.can_help_with}.` : ''} ${p.interests?.length ? `Interests: ${p.interests.join(', ')}.` : ''}`,
        );
      }
      if (!scored.length)
        facts.push(
          `Nobody in the network mentions ${ks.join(', ') || 'that'} in their role, company, notes or interests.`,
        );
      actions.push({ label: 'Open My Connections', href: '/app/connect', primary: true });
      break;
    }
    case 'learned': {
      const chats = w.chats
        .filter((c) => c.status === 'debriefed')
        .sort((a, b) => (b.debriefed_at || '').localeCompare(a.debriefed_at || ''))
        .slice(0, 4);
      for (const c of chats) {
        records.push(chatRecord(c, w));
        facts.push(
          `${chatRecord(c, w).title} (${c.debriefed_at}): takeaways ${c.debrief_json?.takeaways.join('; ')}.${c.reflection ? ` Reflection: felt ${c.reflection.feeling}; went well ${c.reflection.went_well.join(', ')}; try next ${c.reflection.try_next.join(', ')}.` : ''}`,
        );
      }
      if (!chats.length) facts.push('No debriefed conversations exist yet.');
      actions.push({
        label: 'Open past conversations',
        href: '/app/engage?view=past',
        primary: true,
      });
      break;
    }
    case 'focus': {
      const next = upcoming(w, now).slice(0, 2);
      next.forEach((c) => {
        records.push(chatRecord(c, w));
        facts.push(`Upcoming: ${chatRecord(c, w).title} on ${c.scheduled_at}.`);
      });
      const open = w.action_items.filter((a) => a.owner === 'me' && !a.done).slice(0, 5);
      open.forEach((a) => {
        const p = w.people.find((x) => x.id === a.person_id);
        records.push({
          type: 'action',
          id: a.id,
          title: a.text,
          subtitle: p ? `With ${p.name}` : undefined,
          href: `/app/chats/${a.chat_id}?tab=follow-up`,
        });
        facts.push(
          `Open next step${p ? ` with ${p.name}` : ''}: ${a.text}${a.due_hint ? ` (${a.due_hint})` : ''}.`,
        );
      });
      const unsent = w.chats
        .filter(
          (c) => c.status === 'debriefed' && !c.follow_up_sent && c.debrief_json?.follow_up_draft,
        )
        .slice(0, 2);
      unsent.forEach((c) => facts.push(`Follow-up not yet sent for ${chatRecord(c, w).title}.`));
      const drift = reconnects(w, 2, now);
      drift.forEach((r) => facts.push(`${r.person.name} is ${r.overdue} days past their rhythm.`));
      if (!facts.length)
        facts.push(
          'Nothing is scheduled, no next steps are open and nobody is due for a check-in.',
        );
      actions.push({ label: 'Open Home', href: '/app', primary: true });
      break;
    }
    case 'search':
    default: {
      const ks = keywords(q);
      const score = (hay: string) => ks.filter((k) => norm(hay).includes(k)).length;
      w.people
        .map((p) => ({
          p,
          s: score(
            [
              p.name,
              p.role,
              p.company,
              p.notes,
              p.met,
              p.can_help_with,
              p.looking_for,
              (p.interests || []).join(' '),
            ].join(' '),
          ),
        }))
        .filter((x) => x.s)
        .sort((a, b) => b.s - a.s)
        .slice(0, 3)
        .forEach(({ p }) => {
          records.push(personRecord(p, w, now));
          facts.push(
            `Person: ${p.name}, ${[p.role, p.company].filter(Boolean).join(' at ')}. ${p.notes}`,
          );
        });
      w.chats
        .map((c) => ({
          c,
          s: score(
            [
              c.goal,
              c.notes_raw,
              c.debrief_json?.summary,
              c.debrief_json?.takeaways.join(' '),
            ].join(' '),
          ),
        }))
        .filter((x) => x.s)
        .sort((a, b) => b.s - a.s)
        .slice(0, 3)
        .forEach(({ c }) => {
          records.push(chatRecord(c, w));
          facts.push(`${chatRecord(c, w).title}: ${c.debrief_json?.summary || c.goal}`);
        });
      (w.moments || [])
        .map((m) => ({ m, s: score(`${m.title} ${m.note}`) }))
        .filter((x) => x.s)
        .sort((a, b) => b.s - a.s)
        .slice(0, 3)
        .forEach(({ m }) => {
          records.push({
            type: 'moment',
            id: m.id,
            title: m.title,
            subtitle: m.kind.replace('_', ' '),
            href: `/app/people/${m.person_ids[0]}`,
            date: m.happened_at,
            excerpt: m.note.slice(0, 300),
          });
          facts.push(`Moment: ${m.title}. ${m.note}`);
        });
      completedSessions(w)
        .map((s) => ({
          s,
          sc: score(`${scenarioById(s.scenario_id)?.title || ''} ${s.feedback?.summary || ''}`),
        }))
        .filter((x) => x.sc)
        .slice(0, 2)
        .forEach(({ s }) => records.push(practiceRecord(s)));
      if (!records.length)
        facts.push(
          `Nothing in the user's people, conversations, moments or practice sessions matches "${q}".`,
        );
      break;
    }
  }
  // Scope: always include the thing the user is looking at.
  if (scopedChat && !records.some((r) => r.id === scopedChat.id))
    records.unshift(chatRecord(scopedChat, w));
  if (scopedPerson && !records.some((r) => r.id === scopedPerson.id))
    records.unshift(personRecord(scopedPerson, w, now));
  return {
    records: dedupe(records),
    facts,
    actions: dedupe(actions, (a) => a.href),
    people: focusPeople,
  };
}

function dedupe<T>(
  xs: T[],
  key: (x: T) => string = (x) => `${(x as { type?: string }).type}:${(x as { id?: string }).id}`,
) {
  const seen = new Set<string>();
  return xs.filter((x) => (seen.has(key(x)) ? false : (seen.add(key(x)), true)));
}
export function upcoming(w: Workspace, now = Date.now()) {
  return w.chats
    .filter(
      (c) =>
        c.status === 'prepped' && c.scheduled_at && new Date(c.scheduled_at).getTime() > now - DAY,
    )
    .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!));
}

/* ---------- Grounded answer with no model: honest, templated, and only from the records above. ---------- */
export function composeGrounded(
  w: Workspace,
  q: string,
  intent: Intent,
  r: Retrieval,
  now = Date.now(),
): AskAnswerBody & { empty: boolean } {
  const fmt = (iso?: string) =>
    iso
      ? new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(iso))
      : '';
  const empty = r.records.length === 0;
  const sections: AskAnswerBody['sections'] = [];
  let title = 'Here is what Grid found';
  let summary = '';
  const follow_ups: string[] = [];
  switch (intent) {
    case 'practice_review': {
      const s = latestPractice(w);
      if (s) {
        const sc = scenarioById(s.scenario_id);
        title = `Your latest practice session: ${sc?.title || 'Rehearsal'}`;
        summary = `Completed ${fmt(s.completed_at || s.created_at)} with ${s.turns.filter((t) => t.role === 'you').length} turns from you.${s.feedback ? ` ${s.feedback.summary}` : ' No feedback was recorded.'}`;
        if (s.feedback) {
          sections.push(
            { heading: 'What went well', items: s.feedback.strengths },
            { heading: 'Areas to improve', items: s.feedback.improve },
            { heading: 'Recommended next steps', items: s.feedback.next },
          );
        }
        follow_ups.push(
          'What should I practise next?',
          'How does this compare with my earlier sessions?',
        );
      } else {
        title = 'No practice sessions yet';
        summary =
          'You have not completed a practice session, so there is nothing to review. A session takes about five minutes.';
        follow_ups.push('Which scenario should I start with?');
      }
      break;
    }
    case 'improve_before_chat': {
      title = 'Before your next conversation';
      summary = r.facts[0] || 'There is not enough recorded history to suggest improvements yet.';
      const items = r.facts.slice(1).map((f) =>
        f
          .replace(
            /^From the user's latest reflection \([^)]*\) they wanted to try next: /,
            'Your own note from last time: ',
          )
          .replace(/^Latest practice feedback, areas to improve: /, 'From practice: ')
          .replace(
            /^Chat score \([^)]*\): lowest dimension (\w+) = (\d)\/5\. Tip: /,
            (_m, d, n) => `Scored ${n}/5 on ${d.replace('_', ' ')}. Tip: `,
          ),
      );
      if (items.length) sections.push({ heading: 'Worth working on', items });
      follow_ups.push('Help me prepare for that chat', 'Which practice scenario fits this?');
      break;
    }
    case 'drifting': {
      title =
        r.records.some((x) => x.type === 'person') && reconnects(w, 1, now).length
          ? 'Due for a check-in'
          : 'Nobody is due for a check-in right now';
      summary = reconnects(w, 1, now).length
        ? 'These people are past the check-in rhythm you set, based on recorded conversations only.'
        : r.facts[0] || '';
      if (reconnects(w, 1, now).length)
        sections.push({ heading: 'Due for a check-in', items: r.facts });
      follow_ups.push(
        r.people[0]
          ? `What did I discuss with ${firstName(r.people[0].name)} last time?`
          : 'Who should I reconnect with first?',
        'Draft a check-in message',
      );
      break;
    }
    case 'last_conversation':
    case 'summarize_notes':
    case 'person':
    case 'follow_up': {
      const p = r.people[0];
      if (!p) {
        title = 'I could not find that person';
        summary = r.facts[0] || 'Nobody in your network matches that name.';
        break;
      }
      const chats = w.chats
        .filter((c) => c.person_id === p.id && c.status === 'debriefed')
        .sort((a, b) => (b.debriefed_at || '').localeCompare(a.debriefed_at || ''));
      const last = chats[0];
      title =
        intent === 'follow_up'
          ? `Following up with ${firstName(p.name)}`
          : `${p.name}${last ? `: last conversation ${fmt(last.debriefed_at || undefined)}` : ''}`;
      summary = last?.debrief_json
        ? last.debrief_json.summary
        : `No debriefed conversation with ${p.name} yet.${p.met ? ` You met ${p.met.charAt(0).toLowerCase()}${p.met.slice(1)}` : ''}`;
      if (last?.debrief_json?.takeaways.length)
        sections.push({ heading: 'Takeaways', items: last.debrief_json.takeaways });
      const open = w.action_items.filter((a) => a.person_id === p.id && !a.done);
      if (open.length)
        sections.push({
          heading: 'Open next steps',
          items: open.map((a) => `${a.owner === 'me' ? 'You' : 'They'}: ${a.text}`),
        });
      if (intent === 'follow_up') {
        const draft = last ? last.follow_up_draft_edit || last.debrief_json?.follow_up_draft : null;
        sections.push({
          heading: 'Suggested approach',
          items: [
            last
              ? `Thank ${firstName(p.name)} for something specific from ${fmt(last.debriefed_at || undefined)}.`
              : `Reference how you met: ${p.met || 'add this to their profile'}.`,
            open.length
              ? `Mention progress on: ${open[0].text}`
              : 'Share one thing you did because of the conversation.',
            'Keep it to four sentences and make the next step easy or optional.',
          ],
        });
        if (draft) sections.push({ heading: 'Your existing draft', items: [draft.slice(0, 600)] });
      }
      follow_ups.push(
        intent === 'follow_up'
          ? `What did ${firstName(p.name)} say they were looking for?`
          : `How should I follow up with ${firstName(p.name)}?`,
        `Who else in my network is like ${firstName(p.name)}?`,
      );
      break;
    }
    case 'skills': {
      title = 'Skills that fit your goals';
      summary = w.profile.prefs?.interests.length
        ? `Based on your interests (${w.profile.prefs.interests.slice(0, 3).join(', ')}) and goals. Grid has no live market data, so these are not ranked by what is "trending".`
        : 'Add interests and goals in Settings and these suggestions will get sharper.';
      sections.push({
        heading: 'Recommended',
        items: r.records
          .filter((x) => x.type === 'skill')
          .map((x) => `${x.title}: ${x.excerpt} ${x.subtitle}`),
      });
      follow_ups.push(
        'Find learning opportunities for these',
        'Which of these can I practise in Grid?',
      );
      break;
    }
    case 'opportunities': {
      title = 'Starting points, not live listings';
      summary =
        'Grid is not connected to a live events source, so it cannot show dated workshops. These are programmes and communities that match your interests.';
      sections.push({
        heading: 'Matches your profile',
        items: r.records.map((x) => `${x.title} (${x.subtitle}). ${x.excerpt}`),
      });
      follow_ups.push('What skills should I learn first?');
      break;
    }
    case 'prepare': {
      const c = r.records.find((x) => x.type === 'chat');
      title = c ? `Preparing: ${c.title}` : 'Nothing scheduled yet';
      summary = c
        ? `${c.subtitle} · ${fmt(c.date)}`
        : 'Plan a chat first and Grid will build a prep brief, suggested questions, and a rehearsal.';
      const chat = c ? w.chats.find((x) => x.id === c.id) : undefined;
      if (chat?.prep_json) {
        sections.push({
          heading: 'Questions to ask',
          items: chat.prep_json.questions.map((x) => x.text),
        });
        if (chat.prep_json.callbacks_to_last_chat.length)
          sections.push({
            heading: 'Pick up the thread',
            items: chat.prep_json.callbacks_to_last_chat,
          });
        sections.push({ heading: 'Close with', items: [chat.prep_json.close_with_ask] });
      }
      follow_ups.push(
        'What should I improve before this chat?',
        'Summarise what I know about them',
      );
      break;
    }
    case 'who_knows': {
      title = r.records.length ? 'People in your network who match' : 'No one matches that yet';
      summary = r.records.length
        ? 'Matched on role, company, notes, interests and what they can help with.'
        : r.facts[0] || '';
      if (r.records.length) sections.push({ heading: 'Matches', items: r.facts });
      follow_ups.push(
        r.people[0]
          ? `What did I discuss with ${firstName(r.records[0].title)} last time?`
          : 'Who should I add to my network?',
      );
      break;
    }
    case 'learned': {
      title = r.records.length
        ? 'From your recent conversations'
        : 'No debriefed conversations yet';
      summary = r.records.length
        ? `Takeaways from your last ${r.records.length} debriefed ${r.records.length === 1 ? 'conversation' : 'conversations'}.`
        : 'Debrief a conversation and Grid will keep the takeaways here.';
      r.records.forEach((x) => {
        const c = w.chats.find((y) => y.id === x.id);
        if (c?.debrief_json)
          sections.push({
            heading: `${x.title} · ${fmt(x.date)}`,
            items: c.debrief_json.takeaways.slice(0, 4),
          });
      });
      follow_ups.push('What patterns do you see across these?');
      break;
    }
    case 'focus': {
      title = 'What to focus on';
      summary =
        r.facts.length && !/Nothing is scheduled/.test(r.facts[0])
          ? 'In order: upcoming conversations, open next steps, then people drifting.'
          : r.facts[0] || '';
      if (r.facts.length > 1 || !/Nothing is scheduled/.test(r.facts[0] || ''))
        sections.push({ heading: 'This week', items: r.facts });
      follow_ups.push('Help me prepare for my next chat', 'Who is due for a check-in?');
      break;
    }
    default: {
      title = r.records.length ? `Results for "${q}"` : `Nothing matched "${q}"`;
      summary = r.records.length
        ? `${r.records.length} ${r.records.length === 1 ? 'record' : 'records'} in your people, conversations and moments mention this.`
        : 'Try a person’s name, a topic from a conversation, or ask a question like "who haven’t I connected with recently?"';
      if (r.records.length)
        sections.push({
          heading: 'Matches',
          items: r.records.map(
            (x) =>
              `${x.title}${x.subtitle ? ` · ${x.subtitle}` : ''}${x.excerpt ? `: ${x.excerpt.slice(0, 160)}` : ''}`,
          ),
        });
      follow_ups.push(
        'Who haven’t I connected with recently?',
        'What should I focus on this week?',
      );
    }
  }
  return {
    title,
    summary,
    // The answer schema allows 8 items a section; a busy network must not break the answer.
    sections: sections
      .filter((s) => s.items.length)
      .map((s) => ({ ...s, items: s.items.slice(0, 8) })),
    follow_ups: follow_ups.slice(0, 3),
    empty,
  };
}

/** Prompts shown before the user types, tuned to what exists. */
export function suggestedPrompts(w: Workspace, scope?: Scope, now = Date.now()): string[] {
  const out: string[] = [];
  const p =
    scope?.type === 'person'
      ? w.people.find((x) => x.id === scope.id)
      : scope?.type === 'chat'
        ? w.people.find((x) => x.id === w.chats.find((c) => c.id === scope.id)?.person_id)
        : undefined;
  if (scope?.type === 'chat')
    out.push(
      'Summarise my notes',
      'What should I improve before this chat?',
      `How should I follow up with ${firstName(p?.name || 'them')}?`,
    );
  else if (scope?.type === 'person' && p)
    out.push(
      `What did I discuss with ${firstName(p.name)} last time?`,
      `How should I follow up with ${firstName(p.name)}?`,
      `Who else in my network is like ${firstName(p.name)}?`,
    );
  else if (scope?.type === 'practice')
    out.push(
      'How did my last practice session go?',
      'What could I improve?',
      'What should I practise next?',
    );
  else {
    if (upcoming(w, now).length) out.push('Help me prepare for my next chat');
    if (completedSessions(w).length) out.push('How did my last practice session go?');
    if (reconnects(w, 1, now).length) out.push('Who haven’t I connected with recently?');
    const recent = w.chats.find((c) => c.status === 'debriefed');
    if (recent)
      out.push(
        `What did I discuss with ${firstName(w.people.find((x) => x.id === recent.person_id)?.name || 'them')} last time?`,
      );
    out.push(
      'What skills should I learn next?',
      'What should I focus on this week?',
      'Who in my network has experience with design?',
    );
  }
  return Array.from(new Set(out)).slice(0, 4);
}
export { SCENARIOS as PRACTICE_SCENARIOS };
