/**
 * Circle logic: everything here is deterministic rules over the user's own data.
 * Nothing scores a person. "Recency" describes the thread between you, not them.
 */
import { lowerTitle } from './linkedin';
import type { Workspace, Person, Moment, MomentKind, Prefs, Reflection, Chat } from './types';

export type Tint = 'indigo' | 'green' | 'blue' | 'pink' | 'orange' | 'purple' | 'teal' | 'yellow';
export type Badge = { id: string; label: string; icon: string; tint: Tint; hint?: string };
const b = (label: string, icon: string, tint: Tint, hint?: string): Badge => ({
  id: label.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  label,
  icon,
  tint,
  hint,
});

export const STAGES = [
  b('Student', 'GraduationCap', 'blue'),
  b('New grad', 'Rocket', 'purple'),
  b('Early career', 'Sprout', 'green'),
  b('Switching fields', 'Shuffle', 'orange'),
  b('Building something', 'Hammer', 'pink'),
  b('Freelancing', 'Feather', 'teal'),
];
export const GOALS = [
  b('Find mentors', 'Compass', 'indigo', 'People a few steps ahead'),
  b('Grow in my field', 'TrendingUp', 'green', 'Get sharper at what you do'),
  b('Switch careers', 'Shuffle', 'orange', 'Learn how others made the jump'),
  b('Find collaborators', 'Users', 'pink', 'Side projects, startups, co-creating'),
  b('Land a role', 'Briefcase', 'blue', 'Referrals and insider context'),
  b('Build community', 'HeartHandshake', 'purple', 'Your people, in one place'),
  b('Give back', 'HandHeart', 'teal', 'Help someone behind you'),
];
export const INTERESTS = [
  b('Design', 'PenTool', 'pink'),
  b('Product', 'Boxes', 'indigo'),
  b('Engineering', 'Code', 'blue'),
  b('Data & AI', 'Brain', 'purple'),
  b('Marketing', 'Megaphone', 'orange'),
  b('Finance', 'LineChart', 'green'),
  b('Startups', 'Rocket', 'yellow'),
  b('Climate', 'Leaf', 'green'),
  b('Health', 'HeartPulse', 'pink'),
  b('Research', 'Microscope', 'teal'),
  b('Content', 'Clapperboard', 'orange'),
  b('Music', 'Music', 'purple'),
  b('Policy', 'Landmark', 'blue'),
  b('Gaming', 'Gamepad2', 'indigo'),
];
export const OFFERS = [
  b('Portfolio feedback', 'LayoutGrid', 'pink'),
  b('Resume review', 'FileText', 'blue'),
  b('Mock interviews', 'Mic', 'purple'),
  b('Intros', 'Link', 'indigo'),
  b('Coding help', 'Code', 'teal'),
  b('Brainstorming', 'Lightbulb', 'yellow'),
  b('Mentoring', 'Compass', 'green'),
  b('Co-working', 'Laptop', 'orange'),
  b('Sharing my story', 'BookOpen', 'purple'),
];
export const STYLES = [
  b('Coffee', 'Coffee', 'orange'),
  b('Video call', 'Video', 'blue'),
  b('Walk and talk', 'Footprints', 'green'),
  b('Events', 'Ticket', 'pink'),
  b('Async messages', 'MessageCircle', 'purple'),
  b('Co-working', 'Laptop', 'teal'),
];
export const MOMENT_KINDS: Record<MomentKind | 'chat', Badge & { verb: string }> = {
  chat: { ...b('Chat', 'MessagesSquare', 'indigo'), verb: 'Had a chat' },
  win: { ...b('Win', 'PartyPopper', 'yellow'), verb: 'Celebrated a win' },
  intro: { ...b('Intro', 'Link', 'pink'), verb: 'Made an intro' },
  check_in: { ...b('Check-in', 'Send', 'blue'), verb: 'Checked in' },
  event: { ...b('Event', 'Ticket', 'purple'), verb: 'Met at an event' },
  help: { ...b('Helped out', 'HandHeart', 'green'), verb: 'Helped out' },
};
export const WENT_WELL = [
  'Strong opener',
  'Asked good follow-ups',
  'Listened more than I talked',
  'Shared my story clearly',
  'Made a clear ask',
  'Found common ground',
  'Ended with a next step',
  'Kept it to time',
];
/** Each "try next" maps to the "went well" that shows you followed through. */
export const TRY_NEXT: { label: string; proof: string }[] = [
  { label: 'Ask more follow-ups', proof: 'Asked good follow-ups' },
  { label: 'Prepare a clearer ask', proof: 'Made a clear ask' },
  { label: 'Talk a little less', proof: 'Listened more than I talked' },
  { label: 'Tell my story in 30 seconds', proof: 'Shared my story clearly' },
  { label: 'Leave with a next step', proof: 'Ended with a next step' },
  { label: 'Find something in common early', proof: 'Found common ground' },
  { label: 'Open with more energy', proof: 'Strong opener' },
  { label: 'Watch the time', proof: 'Kept it to time' },
];
export const FEELINGS = [
  { id: 'tough', label: 'Tough', icon: 'CloudRain', tint: 'blue' },
  { id: 'okay', label: 'Okay', icon: 'Cloud', tint: 'purple' },
  { id: 'good', label: 'Good', icon: 'Sun', tint: 'orange' },
  { id: 'great', label: 'Great', icon: 'Sparkles', tint: 'yellow' },
] as const;

const DAY = 86400000;
export const tintFor = (label: string): Tint =>
  [...INTERESTS, ...OFFERS, ...GOALS, ...STYLES, ...STAGES].find((x) => x.label === label)?.tint ||
  (['indigo', 'green', 'blue', 'pink', 'orange', 'purple', 'teal', 'yellow'] as Tint[])[
    [...label].reduce((n, c) => n + c.charCodeAt(0), 0) % 8
  ];
export const iconFor = (label: string) =>
  [...INTERESTS, ...OFFERS, ...GOALS, ...STYLES, ...STAGES].find((x) => x.label === label)?.icon ||
  'Hash';

function chatDate(c: Chat) {
  return c.debriefed_at || c.scheduled_at || c.created_at;
}
/** The most recent thing you did together. */
export function lastTogether(personId: string, s: Workspace, now = Date.now()): string | null {
  const dates = [
    ...s.chats
      .filter((c) => c.person_id === personId && (c.status === 'debriefed' || !c.scheduled_at))
      .map(chatDate),
    ...(s.moments || [])
      .filter((m) => m.person_ids.includes(personId) && m.intro_status !== 'idea')
      .map((m) => m.happened_at),
  ].filter((d) => new Date(d).getTime() <= now);
  return dates.sort().at(-1) || null;
}
export function since(iso: string | null, now = Date.now()) {
  if (!iso) return 'Not yet';
  const diff = now - new Date(iso).getTime();
  if (diff < 0) {
    const ahead = Math.ceil(-diff / DAY);
    return ahead <= 1
      ? 'Tomorrow'
      : ahead < 14
        ? `In ${ahead} days`
        : `In ${Math.round(ahead / 7)} weeks`;
  }
  const d = Math.floor(diff / DAY);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 14) return `${d} days ago`;
  if (d < 60) return `${Math.round(d / 7)} weeks ago`;
  if (d < 365) return `${Math.round(d / 30)} months ago`;
  return 'Over a year ago';
}
export type Orbit = 'recent' | 'season' | 'drifting' | 'new';
export const ORBITS: Record<Orbit, { label: string; blurb: string }> = {
  recent: { label: 'Recently', blurb: 'In the last 3 weeks' },
  season: { label: 'This season', blurb: '3 weeks to 2 months' },
  drifting: { label: 'Gone quiet', blurb: 'Over 2 months. A hello goes a long way.' },
  new: { label: 'Not yet', blurb: 'Added, nothing shared yet' },
};
export function orbit(personId: string, s: Workspace, now = Date.now()): Orbit {
  const last = lastTogether(personId, s, now);
  if (!last) return 'new';
  const d = (now - new Date(last).getTime()) / DAY;
  return d <= 21 ? 'recent' : d <= 60 ? 'season' : 'drifting';
}
export function rhythmOf(p: Person) {
  return p.rhythm_days ?? 45;
}
export function daysOverdue(p: Person, s: Workspace, now = Date.now()) {
  const last = lastTogether(p.id, s, now);
  if (!last || p.rhythm_days === null) return 0;
  return Math.floor((now - new Date(last).getTime()) / DAY) - rhythmOf(p);
}

const words = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .split(/[^a-z0-9&]+/)
      .filter((w) => w.length > 3),
  );
function overlap(a: string, b: string) {
  const A = words(a);
  return [...words(b)].filter((w) => A.has(w));
}
export type IntroIdea = { a: Person; b: Person; reason: string; strength: number };
/** Pairs of your people who might like to meet. Only uses what you wrote about them. */
export function introIdeas(s: Workspace, limit = 3): IntroIdea[] {
  const done = new Set(
    (s.moments || [])
      .filter((m) => m.kind === 'intro')
      .map((m) => [...m.person_ids].sort().join(':')),
  );
  const ideas: IntroIdea[] = [];
  const ppl = s.people;
  for (let i = 0; i < ppl.length; i++)
    for (let j = i + 1; j < ppl.length; j++) {
      const a = ppl[i],
        b = ppl[j];
      if (done.has([a.id, b.id].sort().join(':'))) continue;
      const shared = (a.interests || []).filter((x) => (b.interests || []).includes(x));
      const aNeeds = overlap(a.looking_for || '', `${b.can_help_with || ''} ${b.role}`);
      const bNeeds = overlap(b.looking_for || '', `${a.can_help_with || ''} ${a.role}`);
      const strength = shared.length + aNeeds.length * 2 + bNeeds.length * 2;
      if (!strength) continue;
      const first = (p: Person) => p.name.split(' ')[0];
      const reason = aNeeds.length
        ? // The user's own words, as typed: "SQL", "Figma" and "PM" keep their capitals.
          `${first(a)} is looking for: ${a.looking_for}. ${first(b)} ${b.can_help_with ? `can help with: ${b.can_help_with}` : `works as ${lowerTitle(b.role)}`}.`
        : bNeeds.length
          ? `${first(b)} is looking for: ${b.looking_for}. ${first(a)} ${a.can_help_with ? `can help with: ${a.can_help_with}` : `works as ${lowerTitle(a.role)}`}.`
          : `You’ve noted they both like ${shared.slice(0, 2).join(' and ')}.`;
      ideas.push({ a, b, reason, strength });
    }
  return ideas.sort((x, y) => y.strength - x.strength).slice(0, limit);
}
export function introDraft(a: Person, b: Person, reason: string, me: string) {
  const fa = a.name.split(' ')[0],
    fb = b.name.split(' ')[0];
  return {
    ask: `Hey ${fa}! Would you be up for an intro to ${b.name}${b.role ? ` (${b.role}${b.company ? ` at ${b.company}` : ''})` : ''}? ${reason} No pressure at all, just say the word.\n\n${me || 'Me'}`,
    connect: `${fa}, meet ${fb}. ${fb}, meet ${fa}.\n\n${reason} I think you two would have a great conversation. I'll let you take it from here!\n\n${me || 'Me'}`,
  };
}
export function reconnects(s: Workspace, limit = 3, now = Date.now()) {
  return s.people
    .map((p) => ({ person: p, overdue: daysOverdue(p, s, now), last: lastTogether(p.id, s, now) }))
    .filter((x) => x.last && x.overdue > 0)
    .sort((a, b) => b.overdue - a.overdue)
    .slice(0, limit);
}

/* Weekly challenges. Chosen by week and prefs; completion is derived from what you did. */
export type Challenge = { id: string; title: string; detail: string; icon: string; tint: Tint };
const POOL: (Challenge & { goals?: string[] })[] = [
  {
    id: 'reconnect',
    title: 'Check in with someone you haven’t talked to in a while',
    detail: 'A two-line hello to someone you haven’t talked to in 2+ months.',
    icon: 'RefreshCw',
    tint: 'blue',
  },
  {
    id: 'celebrate',
    title: 'Celebrate someone’s win',
    detail: 'New job, launch, grad? Say congrats and log the moment.',
    icon: 'PartyPopper',
    tint: 'yellow',
    goals: ['Build community', 'Give back'],
  },
  {
    id: 'intro',
    title: 'Make one warm intro',
    detail: 'Two people who should know each other. Ask first, then connect.',
    icon: 'Link',
    tint: 'pink',
    goals: ['Build community', 'Find collaborators', 'Give back'],
  },
  {
    id: 'reflect',
    title: 'Reflect on a conversation',
    detail: 'Sixty seconds: what went well, one thing to try next.',
    icon: 'Sparkles',
    tint: 'purple',
    goals: ['Grow in my field', 'Find mentors'],
  },
  {
    id: 'new',
    title: 'Add someone new to your circle',
    detail: 'Met someone interesting? Keep the thread before it fades.',
    icon: 'UserPlus',
    tint: 'green',
    goals: ['Find mentors', 'Land a role', 'Switch careers', 'Find collaborators'],
  },
  {
    id: 'help',
    title: 'Offer a small favour',
    detail: 'Feedback, a resource, a referral. Giving builds trust fastest.',
    icon: 'HandHeart',
    tint: 'teal',
    goals: ['Give back', 'Build community'],
  },
];
export function weekStart(now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
export function weeklyChallenges(prefs: Prefs | null | undefined, now = Date.now()) {
  const week = Math.floor(weekStart(now) / (7 * DAY));
  const goals = prefs?.goals || [];
  const ranked = [...POOL].sort((x, y) => {
    const fx = x.goals?.some((g) => goals.includes(g)) ? 0 : 1;
    const fy = y.goals?.some((g) => goals.includes(g)) ? 0 : 1;
    return (
      fx - fy || ((POOL.indexOf(x) + week) % POOL.length) - ((POOL.indexOf(y) + week) % POOL.length)
    );
  });
  return ranked.slice(0, 3);
}
export function challengeDone(id: string, s: Workspace, now = Date.now()) {
  const from = weekStart(now);
  const inWeek = (d?: string | null) =>
    !!d && new Date(d).getTime() >= from && new Date(d).getTime() <= now;
  const moments = (s.moments || []).filter((m) => inWeek(m.created_at) || inWeek(m.happened_at));
  switch (id) {
    case 'reconnect':
      return moments.some((m) =>
        m.person_ids.some((pid) => {
          const before = lastTogether(
            pid,
            { ...s, moments: (s.moments || []).filter((x) => x.id !== m.id) },
            from,
          );
          return !before || (from - new Date(before).getTime()) / DAY > 60;
        }),
      );
    case 'celebrate':
      return moments.some((m) => m.kind === 'win');
    case 'intro':
      return moments.some((m) => m.kind === 'intro' && m.intro_status !== 'idea');
    case 'reflect':
      return (
        s.chats.some((c) => inWeek(c.reflection?.created_at)) ||
        moments.some((m) => inWeek(m.reflection?.created_at))
      );
    case 'new':
      return s.people.some((p) => inWeek(p.created_at));
    case 'help':
      return moments.some((m) => m.kind === 'help');
  }
  return false;
}
/** Activity per week for the last n weeks, oldest first. Grace: one quiet week per four is fine. */
/** Activity per day for the last `days` days, oldest first. Counts chats, moments and people added. */
export function dailyActivity(s: Workspace, days = 84, now = Date.now()) {
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  const start = end.getTime() - days * DAY;
  const counts = new Array<number>(days).fill(0);
  [
    ...s.chats.map((c) => c.debriefed_at || c.created_at),
    ...(s.moments || []).map((m) => m.happened_at),
    ...s.people.map((p) => p.created_at),
  ].forEach((d) => {
    const i = Math.floor((new Date(d).getTime() - start) / DAY);
    if (i >= 0 && i < days) counts[i]++;
  });
  return counts;
}
export function rhythm(s: Workspace, n = 8, now = Date.now()) {
  const start = weekStart(now);
  const dates = [
    ...s.chats.map((c) => c.debriefed_at || c.created_at),
    ...(s.moments || []).map((m) => m.happened_at),
    ...s.people.map((p) => p.created_at),
  ].map((d) => new Date(d).getTime());
  const weeks = Array.from({ length: n }, (_, i) => {
    const from = start - (n - 1 - i) * 7 * DAY;
    return dates.filter((t) => t >= from && t < from + 7 * DAY).length;
  });
  let run = 0,
    graceLeft = 1,
    sinceGrace = 0;
  for (let i = weeks.length - 1; i >= 0; i--) {
    if (weeks[i] > 0) {
      run++;
      sinceGrace++;
      if (sinceGrace >= 4) graceLeft = 1;
    } else if (i === weeks.length - 1)
      continue; // this week isn't over yet
    else if (graceLeft > 0) {
      graceLeft--;
      sinceGrace = 0;
    } else break;
  }
  return { weeks, run };
}

export type FeedItem = {
  id: string;
  kind: MomentKind | 'chat';
  date: string;
  people: Person[];
  title: string;
  note: string;
  reflection?: Reflection | null;
  href: string;
  upcoming?: boolean;
  intro_status?: Moment['intro_status'];
  moment?: Moment;
};
export function feed(s: Workspace, now = Date.now()): FeedItem[] {
  const person = (id: string) => s.people.find((p) => p.id === id);
  const items: FeedItem[] = [
    ...s.chats.map((c) => {
      const p = person(c.person_id);
      const date = chatDate(c);
      return {
        id: c.id,
        kind: 'chat' as const,
        date,
        people: p ? [p] : [],
        title: c.goal || `Chat with ${p?.name.split(' ')[0] || 'someone'}`,
        note: c.debrief_json?.takeaways[0] || c.debrief_json?.summary || c.prep_json?.opener || '',
        reflection: c.reflection,
        href: `/app/chats/${c.id}`,
        upcoming: c.status === 'prepped' && new Date(date).getTime() > now,
      };
    }),
    ...(s.moments || []).map((m) => ({
      id: m.id,
      kind: m.kind,
      date: m.happened_at,
      people: m.person_ids.map(person).filter(Boolean) as Person[],
      title: m.title,
      note: m.note,
      reflection: m.reflection,
      href: `/app/people/${m.person_ids[0]}`,
      intro_status: m.intro_status,
      moment: m,
    })),
  ];
  return items.sort((a, b) => b.date.localeCompare(a.date));
}

/* Reflection insights: about your practice, never about the other person. */
export function reflections(s: Workspace) {
  return [
    ...s.chats
      .filter((c) => c.reflection)
      .map((c) => ({
        date: c.reflection!.created_at,
        r: c.reflection!,
        kind: 'chat' as const,
        id: c.id,
      })),
    ...(s.moments || [])
      .filter((m) => m.reflection)
      .map((m) => ({ date: m.reflection!.created_at, r: m.reflection!, kind: m.kind, id: m.id })),
  ].sort((a, b) => a.date.localeCompare(b.date));
}
export function latestFocus(s: Workspace, before?: string) {
  const list = reflections(s).filter((x) => !before || x.date < before);
  const last = [...list].reverse().find((x) => x.r.try_next.length || x.r.note);
  return last ? { items: last.r.try_next, date: last.date } : null;
}
export function insights(s: Workspace) {
  const list = reflections(s);
  const count = (key: 'went_well' | 'try_next') => {
    const m = new Map<string, number>();
    list.forEach((x) => x.r[key].forEach((k) => m.set(k, (m.get(k) || 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  // Follow-through: a "try next" that later shows up as its matching "went well".
  const followed: { label: string; date: string }[] = [];
  list.forEach((x, i) =>
    x.r.try_next.forEach((t) => {
      const proof = TRY_NEXT.find((p) => p.label === t)?.proof;
      const later = list.slice(i + 1).find((y) => proof && y.r.went_well.includes(proof));
      if (later) followed.push({ label: t, date: later.date });
    }),
  );
  const asks = list.filter((x) => x.r.made_ask !== null);
  return {
    total: list.length,
    wentWell: count('went_well'),
    tryNext: count('try_next'),
    followed,
    feelings: list.map((x) => x.r.feeling),
    askRate: asks.length ? asks.filter((x) => x.r.made_ask).length / asks.length : null,
  };
}

/* Discover preview: illustrative profiles until the opt-in network exists. */
export type Sample = {
  id: string;
  name: string;
  role: string;
  company: string;
  location: string;
  interests: string[];
  offers: string[];
  styles: string[];
  line: string;
};
export const SAMPLES: Sample[] = [
  {
    id: 's1',
    company: 'Hopper Health',
    location: 'Toronto',
    name: 'Priya N.',
    role: 'UX researcher',
    interests: ['Design', 'Research', 'Health'],
    offers: ['Portfolio feedback', 'Sharing my story'],
    styles: ['Video call', 'Coffee'],
    line: 'Moved from psych to UX two years ago. Happy to talk about the jump.',
  },
  {
    id: 's2',
    company: 'Faire',
    location: 'Waterloo',
    name: 'Marcus T.',
    role: 'Backend engineer',
    interests: ['Engineering', 'Startups', 'Gaming'],
    offers: ['Coding help', 'Mock interviews'],
    styles: ['Async messages', 'Co-working'],
    line: 'Building a tiny indie game on weekends. Always down to pair.',
  },
  {
    id: 's3',
    company: 'Clean Prosperity',
    location: 'Toronto',
    name: 'Lena K.',
    role: 'Climate analyst',
    interests: ['Climate', 'Data & AI', 'Policy'],
    offers: ['Intros', 'Brainstorming'],
    styles: ['Walk and talk', 'Events'],
    line: 'Know half the climate-tech scene in Toronto. Ask me for an intro.',
  },
  {
    id: 's4',
    company: 'Ada',
    location: 'Toronto',
    name: 'Dev P.',
    role: 'Product manager',
    interests: ['Product', 'Startups', 'Finance'],
    offers: ['Resume review', 'Mentoring'],
    styles: ['Coffee', 'Video call'],
    line: 'First PM at a seed startup. Love helping new grads find their footing.',
  },
  {
    id: 's5',
    company: 'Substack',
    location: 'Remote',
    name: 'Aisha R.',
    role: 'Content strategist',
    interests: ['Content', 'Marketing', 'Music'],
    offers: ['Brainstorming', 'Sharing my story'],
    styles: ['Async messages', 'Events'],
    line: 'Grew a newsletter to 20k. Ask me anything about writing online.',
  },
  {
    id: 's6',
    company: 'Cohere',
    location: 'Toronto',
    name: 'Tom W.',
    role: 'Data scientist',
    interests: ['Data & AI', 'Research', 'Engineering'],
    offers: ['Mock interviews', 'Coding help'],
    styles: ['Video call', 'Co-working'],
    line: 'Ex-academic, now in ML. Happy to demystify the industry switch.',
  },
  {
    id: 's7',
    company: 'Independent',
    location: 'Toronto',
    name: 'Sofia M.',
    role: 'Brand designer',
    interests: ['Design', 'Content', 'Startups'],
    offers: ['Portfolio feedback', 'Co-working'],
    styles: ['Coffee', 'Co-working'],
    line: 'Freelance brand designer. Co-working Fridays are my thing.',
  },
  {
    id: 's8',
    company: 'Wealthsimple',
    location: 'Ottawa',
    name: 'Jae L.',
    role: 'Policy associate',
    interests: ['Policy', 'Climate', 'Finance'],
    offers: ['Mentoring', 'Intros'],
    styles: ['Walk and talk', 'Coffee'],
    line: 'Public sector to fintech policy. Big believer in long walks.',
  },
];
export function discover(prefs: Prefs | null | undefined) {
  const want = new Set(prefs?.interests || []);
  const goals = prefs?.goals || [];
  const wantsHelp = goals.some((g) =>
    ['Find mentors', 'Switch careers', 'Land a role'].includes(g),
  );
  return SAMPLES.map((p) => {
    const shared = p.interests.filter((i) => want.has(i));
    const style = p.styles.filter((x) => prefs?.styles.includes(x));
    const helps = wantsHelp
      ? p.offers.filter((o) =>
          [
            'Mentoring',
            'Resume review',
            'Mock interviews',
            'Portfolio feedback',
            'Sharing my story',
          ].includes(o),
        )
      : [];
    const score = shared.length * 2 + style.length + helps.length;
    const reasons = [
      shared.length && `You’re both into ${shared.slice(0, 2).join(' & ')}`,
      helps[0] && `Open to ${helps[0].toLowerCase()}`,
      style[0] && `Likes ${style[0].toLowerCase()} too`,
    ].filter(Boolean) as string[];
    return { ...p, score, reasons, shared, helps };
  }).sort((a, b) => b.score - a.score);
}
/** People in your circle who share interests with a suggested connection. */
export function mutualInterests(sample: Sample, s: Workspace, limit = 2) {
  return s.people
    .map((p) => ({ p, n: (p.interests || []).filter((i) => sample.interests.includes(i)).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, limit)
    .map((x) => x.p);
}
