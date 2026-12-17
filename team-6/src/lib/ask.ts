/*
 * Asking for a chat: the step before the loop starts.
 *
 * For students and career-switchers the ask is the hardest message to write: a 300-character
 * LinkedIn invitation note, or a short message, to someone who owes them nothing. Grid drafts it
 * from what is on record only: what you share (your LinkedIn details and their pasted profile),
 * their path, your one-line background, and what you want to learn. You edit it, copy it, and send
 * it yourself. Grid records the ask only when you say you sent it.
 */
import { article, latestMove, lowerTitle, sharedGround } from './linkedin';
import type { Ask, Person, Profile, Workspace } from './types';

export type AskFormat = 'invite' | 'message' | 'nudge';
export type Basis = { label: string; source: 'linkedin' | 'profile' | 'you' };
/** LinkedIn's limit for a note on a connection request. */
export const INVITE_LIMIT = 300;
/** After this long with no reply, a short nudge is reasonable. */
export const NUDGE_AFTER_DAYS = 10;
const DAY = 86400000;

/** Lowercase the first letter, unless the first word is an acronym (UX, PM). */
const lowerFirst = (s: string) => (s && !/^[A-Z]{2}/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const sentence = (s: string) => {
  const t = s.trim().replace(/\s+/g, ' ');
  return t && !/[.!?]$/.test(t) ? `${t}.` : t;
};

/** Your background in a few words, from the start of your one-line background. */
function aboutMe(p: Profile) {
  const first = (p.background || '').split(/[·.\n]/)[0].trim();
  return first.length >= 4 && first.length <= 80 ? lowerFirst(first) : '';
}

/** What to ask about, from their pasted path and role. Suggestions only; the user picks or types. */
export function askTopics(person: Person) {
  const out: string[] = [];
  const move = latestMove(person.background);
  if (move)
    out.push(`how you moved from ${lowerTitle(move.from.text)} to ${lowerTitle(move.to.text)}`);
  if (person.role)
    out.push(`what your work as ${article(person.role)} ${lowerTitle(person.role)} is really like`);
  // Never "how to get into {company}": that is a referral ask, too soon for a first message.
  if (person.company) out.push(`what you look for in people starting out in your field`);
  return out.slice(0, 3);
}

export function draftAsk(o: { me: Profile; person: Person; topic: string; format: AskFormat }): {
  text: string;
  basis: Basis[];
} {
  const first = o.person.name.trim().split(' ')[0];
  const mine = (o.me.name || '').trim().split(' ')[0];
  const basis: Basis[] = [];

  if (o.format === 'nudge')
    return {
      text: `Hi ${first}, floating this back up in case it got buried. Would 15 minutes in the next few weeks work? Totally fine if not.${mine ? ` Thanks, ${mine}` : ' Thanks!'}`,
      basis: [{ label: 'Your earlier ask', source: 'you' }],
    };

  // The hook: the strongest true thing that connects you, else a true thing about them.
  const shared = sharedGround(o.me.professional || [], o.person.background || []);
  const move = latestMove(o.person.background);
  let hook = '';
  const school = shared.find((c) => c.kind === 'school');
  const company = shared.find((c) => c.kind === 'company');
  if (school) {
    hook = `We both studied at ${school.label}.`;
    basis.push({ label: school.detail, source: 'linkedin' });
  } else if (company) {
    hook = `We’ve both worked at ${company.label}.`;
    basis.push({ label: company.detail, source: 'linkedin' });
  } else if (move && !/\bmoved\b/i.test(o.topic)) {
    hook = `I saw you moved from ${lowerTitle(move.from.text)}${move.from.org ? ` at ${move.from.org}` : ''} to ${move.to.org || lowerTitle(move.to.text)}.`;
    basis.push({ label: 'Their path, from the profile you pasted', source: 'linkedin' });
  } else if (
    o.person.role &&
    o.person.company &&
    !o.topic.toLowerCase().includes(lowerTitle(o.person.role).toLowerCase())
  ) {
    hook = `Your work as ${article(o.person.role)} ${lowerTitle(o.person.role)} at ${o.person.company} stood out to me.`;
    basis.push({ label: 'Their role and company', source: 'linkedin' });
  }

  const me = aboutMe(o.me);
  const intro = mine ? (me ? `I’m ${mine}, ${me}.` : `I’m ${mine}.`) : me ? `I’m ${me}.` : '';
  if (me) basis.push({ label: 'Your background', source: 'profile' });

  const topic = o.topic.trim().replace(/[.?!]+$/, '');
  const ask = topic
    ? `Would you be open to a 15-minute chat about ${lowerFirst(topic)}?`
    : 'Would you be open to a quick 15-minute chat?';
  if (topic) basis.push({ label: 'What you want to learn', source: 'you' });

  if (o.format === 'message') {
    const text = [
      `Hi ${first},`,
      [sentence(hook), sentence(intro)].filter(Boolean).join(' '),
      `${ask} I’ll keep it short and come with specific questions.`,
      `Thanks,\n${mine || ''}`.trim(),
    ]
      .filter(Boolean)
      .join('\n\n');
    return { text, basis };
  }

  // An invitation note must fit in 300 characters: drop the least important part first.
  const sign = mine ? ` Thanks, ${mine}` : ' Thanks!';
  // After "Hi Sam," the sentence runs on, so it starts lowercase (except "I").
  const open = (parts: string[]) => {
    const t = parts.filter(Boolean).join(' ');
    return /^I\b/.test(t) ? t : lowerFirst(t);
  };
  const tries = [
    `Hi ${first}, ${open([hook, intro, ask])}${sign}`,
    `Hi ${first}, ${open([hook, ask])}${sign}`,
    `Hi ${first}, ${open([intro, ask])}${sign}`,
    `Hi ${first}, ${open([ask])}${sign}`,
  ];
  const text = tries.find((t) => t.length <= INVITE_LIMIT) || tries[tries.length - 1];
  // Only credit the sources that made it into the note.
  const used = basis.filter((b) =>
    b.source === 'linkedin'
      ? !!hook && text.toLowerCase().includes(hook.toLowerCase())
      : b.source === 'profile'
        ? !!me && text.includes(me)
        : true,
  );
  return { text, basis: used };
}

export type Asked = {
  person: Person;
  ask: Ask;
  days: number;
  /** waiting: no reply yet; nudge: long enough to follow up once; yes: plan the chat. */
  stage: 'waiting' | 'nudge' | 'yes';
};

/**
 * People you've asked and who haven't moved on to a planned chat. Declined asks drop out; a chat
 * created after the ask means it moved to Coming up.
 */
export function askedPeople(w: Workspace, now = Date.now()): Asked[] {
  const out: Asked[] = [];
  for (const p of w.people) {
    const a = p.ask;
    if (!a || a.status === 'declined') continue;
    const planned = w.chats.some((c) => c.person_id === p.id && c.created_at >= a.at);
    if (planned) continue;
    const since = a.nudged_at || a.at;
    const days = Math.max(0, Math.floor((now - new Date(a.at).getTime()) / DAY));
    const quiet = Math.max(0, Math.floor((now - new Date(since).getTime()) / DAY));
    out.push({
      person: p,
      ask: a,
      days,
      stage:
        a.status === 'yes'
          ? 'yes'
          : quiet >= NUDGE_AFTER_DAYS && !a.nudged_at
            ? 'nudge'
            : 'waiting',
    });
  }
  const rank = { yes: 0, nudge: 1, waiting: 2 };
  return out.sort((x, y) => rank[x.stage] - rank[y.stage] || y.days - x.days);
}
