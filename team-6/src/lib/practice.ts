import type { Person, PracticeFeedback, PracticeSession, PracticeTurn, Workspace } from './types';

/**
 * Practice scenarios for professional conversations. The practice partner plays the other person.
 * Spoken scenarios are rehearsed out loud (or typed); written ones are messages, because a follow-up
 * or a first ask is something you write, not say. Short by design: a few exchanges, then a debrief.
 */
export type Scenario = {
  id: string;
  title: string;
  skill: string;
  description: string;
  /** Who the coach plays. */
  persona: string;
  /** The coach's first line. */
  opener: string;
  /** What good looks like. Used by the coach for feedback and by the mock coach for its replies. */
  rubric: string[];
  /** The same pointers, phrased as things the learner might choose to try. */
  tries: string[];
  /** Scripted coach lines used when no AI model is configured. */
  script: string[];
  turns: number;
  /** Where in the life of a conversation this moment sits. */
  stage: 'before' | 'opening' | 'during' | 'after';
  /** Spoken: a live exchange. Written: a message you draft and they react to. */
  mode: 'spoken' | 'written';
  /** The name the partner goes by in the room, so it feels like a person, not "the AI". */
  partner: string;
  icon: string;
  tint: 'indigo' | 'green' | 'blue' | 'pink' | 'orange' | 'purple' | 'teal' | 'yellow';
};

export const SCENARIOS: Scenario[] = [
  {
    id: 'introduce-yourself',
    title: 'Introducing yourself professionally',
    skill: 'Telling your story',
    description: 'Say who you are and what you are working toward in under thirty seconds.',
    persona: 'a senior designer you have just been introduced to at a meetup',
    opener: 'Hi, nice to meet you. So, what do you do?',
    rubric: [
      'Name, current focus and direction in two or three sentences',
      'One specific detail that makes it memorable',
      'Ends by turning the conversation back to them',
    ],
    tries: [
      "Say who you are and where you're heading in two or three sentences",
      'Include one specific, memorable detail',
      'End by turning it back to them',
    ],
    script: [
      'That sounds interesting. What drew you to that in the first place?',
      'And what are you hoping to do next?',
      'Got it. If you had to sum up what you want people to remember about you, what would it be?',
    ],
    turns: 4,
    stage: 'opening',
    mode: 'spoken',
    partner: 'Dana',
    icon: 'Mic',
    tint: 'indigo',
  },
  {
    id: 'start-coffee-chat',
    title: 'Starting a coffee chat',
    skill: 'Opening a conversation',
    description:
      'Open a conversation you asked for, set the purpose, and make it easy for the other person.',
    persona: 'a product manager who agreed to a 20-minute chat',
    opener: 'Hey! Thanks for reaching out. I have about twenty minutes. How can I help?',
    rubric: [
      'Thanks them and names why you asked for the time',
      'States a clear purpose in one sentence',
      'Asks an open first question rather than launching into your story',
    ],
    tries: [
      'Thank them and say why you asked for the time',
      "Say what you're hoping to learn in one sentence",
      'Ask an open first question before telling your story',
    ],
    script: [
      'Sure, happy to talk about that. Where would you like to start?',
      'Good question. Honestly, the biggest shift for me was learning to say no to good ideas. Does that resonate with where you are?',
      'We have a few minutes left. Is there anything specific I can point you to?',
    ],
    turns: 4,
    stage: 'opening',
    mode: 'spoken',
    partner: 'Sam',
    icon: 'Coffee',
    tint: 'teal',
  },
  {
    id: 'thoughtful-questions',
    title: 'Asking thoughtful questions',
    skill: 'Following your curiosity',
    description:
      'Ask questions that build on what the person just said instead of running down a list.',
    persona: 'an engineering manager describing how they hire',
    opener:
      'When I hire, I care less about the resume and more about how someone thinks through a messy problem.',
    rubric: [
      'Follow-up questions reference something they actually said',
      'Mix of "how" and "why" over yes/no',
      'Leaves room for them to go deeper',
    ],
    tries: [
      'Ask about something they just said',
      'Ask how or why, not yes-or-no',
      'Leave room for them to go deeper',
    ],
    script: [
      'Right. Last month we had a candidate who asked us what we would do differently about the role. That stuck with me.',
      'It is less about the right answer and more about whether they are curious. Why do you ask?',
      'That is a good one. I would say the people who grow fastest ask for feedback before they need it.',
    ],
    turns: 4,
    stage: 'during',
    mode: 'spoken',
    partner: 'Leo',
    icon: 'MessageCircle',
    tint: 'blue',
  },
  {
    id: 'awkward-pause',
    title: 'Handling an awkward pause',
    skill: 'Staying present',
    description: 'The conversation stalls. Recover without filling the space with your own story.',
    persona: 'a founder who has gone quiet after a short answer',
    opener: 'Yeah. It was fine, I guess. [silence]',
    rubric: [
      'Does not panic-fill with a monologue',
      'Reflects something back or asks a gentle, specific question',
      'Comfortable naming the pause with light humour if it fits',
    ],
    tries: [
      'Let the pause sit for a moment instead of filling it',
      'Reflect back something they said, or ask one gentle question',
      'Name the pause lightly if it fits',
    ],
    script: [
      'Ha, sorry, long week. What were you asking about again?',
      'Honestly? The hardest part was letting go of a product we had spent a year on.',
      'Thanks for asking that. Most people skip past it.',
    ],
    turns: 4,
    stage: 'during',
    mode: 'spoken',
    partner: 'Rae',
    icon: 'Cloud',
    tint: 'purple',
  },
  {
    id: 'follow-up-after-meeting',
    title: 'Following up after a meeting',
    skill: 'Closing the loop',
    description: 'Write the message you would send the day after a good conversation.',
    persona: 'the person you met yesterday, reading your message',
    opener:
      'Write the follow-up message you would send me after our chat yesterday about moving into product design.',
    rubric: [
      'Thanks them for something specific they said',
      'Mentions one thing you did or will do because of the conversation',
      'Makes the next step easy, or none at all',
    ],
    tries: [
      'Thank them for one specific thing they said',
      "Mention one thing you'll do because of the chat",
      'Make any next step easy, or skip it',
    ],
    script: [
      'Thanks for this. One thing I would add: which part of what we discussed are you actually going to try first?',
      'That is a good note. If you wanted to make the next step easy for me, what would you ask for?',
      'Nice. That is a message I would reply to.',
    ],
    turns: 3,
    stage: 'after',
    mode: 'written',
    partner: 'Mira',
    icon: 'Send',
    tint: 'green',
  },
  {
    id: 'reach-out-to-mentor',
    title: 'Reaching out to a potential mentor',
    skill: 'Making a clear ask',
    description: 'Ask someone senior for a first conversation without asking for too much.',
    persona: 'a design director you admire but have never met',
    opener: 'Write me the message you would send to ask for a first conversation.',
    rubric: [
      'Says why them specifically, with evidence you did your homework',
      'Asks for something small and time-boxed',
      'Gives them an easy way to say no',
    ],
    tries: [
      'Say why them, specifically',
      'Ask for something small and time-boxed',
      'Give them an easy way to say no',
    ],
    script: [
      'Thanks. Why me, though? What about my work made you reach out?',
      'Twenty minutes is doable. What would you want to get out of it?',
      'Okay, I am in. Send me two times that work for you.',
    ],
    turns: 3,
    stage: 'before',
    mode: 'written',
    partner: 'Ines',
    icon: 'Compass',
    tint: 'orange',
  },
  {
    id: 'maintain-relationship',
    title: 'Maintaining a professional relationship',
    skill: 'Keeping the thread',
    description:
      'Reconnect with someone you have not spoken to in a few months without it feeling transactional.',
    persona: 'someone you met six months ago who helped you once',
    opener: 'Write the message you would send to reconnect after six months.',
    rubric: [
      'References something specific from last time',
      'Offers something or shares something useful before asking',
      'No guilt, no apology spiral',
    ],
    tries: [
      'Mention something specific from last time',
      'Share or offer something before asking',
      'Skip the apology for the gap',
    ],
    script: [
      'Oh hey! Good to hear from you. How did that project turn out?',
      'That is great. Is there something I can help with, or is this just a hello?',
      'Either is fine, honestly. Let us catch up properly soon.',
    ],
    turns: 3,
    stage: 'before',
    mode: 'written',
    partner: 'Theo',
    icon: 'RefreshCw',
    tint: 'pink',
  },
];

export const scenarioById = (id: string) => SCENARIOS.find((s) => s.id === id);

/** A scenario tailored to a specific upcoming conversation. Built on the fly, never stored in the catalogue. */
export function scenarioForChat(person: Person, goal: string): Scenario {
  const first = person.name.split(' ')[0];
  return {
    id: `chat:${person.id}`,
    title: `Rehearse your chat with ${first}`,
    skill: 'Opening a conversation',
    description: `Practise the first few minutes with ${first}${person.role ? `, ${person.role}` : ''}${person.company ? ` at ${person.company}` : ''}.`,
    persona: `${person.name}${person.role ? `, ${person.role}` : ''}${person.company ? ` at ${person.company}` : ''}`,
    opener: `Hey, good to see you. So, what did you want to talk about today?`,
    rubric: [
      `Opens by naming the goal: "${goal}"`,
      'Asks about their experience before sharing yours',
      'Ends the exchange with a clear next step or ask',
    ],
    tries: [
      `Open by saying what you want from the chat: "${goal}"`,
      'Ask about their experience before sharing yours',
      'End with a clear next step or ask',
    ],
    script: [
      'Sure. Where would you like to start?',
      'That is a fair question. Honestly, I learned most of it by getting it wrong first. What is prompting this for you?',
      'We should wrap up soon. What would be most useful for you to leave with?',
    ],
    turns: 4,
    stage: 'opening',
    mode: 'spoken',
    partner: first,
    icon: 'Coffee',
    tint: 'teal',
  };
}

export const STAGE_LABEL: Record<Scenario['stage'], string> = {
  before: 'Reaching out',
  opening: 'Opening a conversation',
  during: 'In the middle of it',
  after: 'Afterwards',
};

export const userTurns = (s: PracticeSession) => s.turns.filter((t) => t.role === 'you');
export const completedSessions = (w: Workspace) =>
  (w.practice_sessions || [])
    .filter((s) => s.status === 'completed')
    .sort((a, b) => (b.completed_at || b.created_at).localeCompare(a.completed_at || a.created_at));
export const latestPractice = (w: Workspace) => completedSessions(w)[0];
export const activePractice = (w: Workspace) =>
  (w.practice_sessions || []).find((s) => s.status === 'active');

/** Skills the user has practised, with counts. Derived from completed sessions only. */
export function practisedSkills(w: Workspace) {
  const counts = new Map<string, number>();
  for (const s of completedSessions(w)) {
    const sc =
      scenarioById(s.scenario_id) ||
      (s.scenario_id.startsWith('chat:') ? { skill: 'Opening a conversation' } : null);
    if (sc) counts.set(sc.skill, (counts.get(sc.skill) || 0) + 1);
  }
  return Array.from(counts, ([skill, n]) => ({ skill, n })).sort((a, b) => b.n - a.n);
}

/* ---------- Mock partner (no model configured). Deterministic, and honest about what it can see. ---------- */
/** The partner's next line. No mid-conversation coaching: interrupting practice to grade it made the
    room feel like a test, and the pattern-based nudges were often wrong (see the practice audit). */
/** After the script: open, neutral lines so the conversation never ends itself. The learner finishes. */
const ONGOING = [
  'Mm, say a bit more about that?',
  'That makes sense. What else is on your mind?',
  'Interesting. How are you thinking about it now?',
];
/**
 * Topics the partner listens for. When the learner raises one, the partner answers it and asks one
 * follow-up, the way a person who has done the job would. Each topic is answered once.
 */
type Topic = { id: string; re: RegExp; reply: (said: string) => string; again?: string };
const ROLE = /\b(role|position|job|researcher|designer|manager|engineer|analyst|intern(ship)?)\b/i;
const WHEN =
  /\b(today|tomorrow|next week|this week|monday|tuesday|wednesday|thursday|friday|weekend|in \w+ days?)\b/i;
const TOPICS: Topic[] = [
  {
    id: 'interview',
    re: /\binterview/i,
    reply: (t) =>
      `Oh, congratulations on the interview. ${
        !ROLE.test(t)
          ? 'What’s the role?'
          : !WHEN.test(t)
            ? 'When is it?'
            : 'How are you preparing so far?'
      }`,
  },
  {
    id: 'round',
    re: /\b(first|second|third|final|next|last) (round|stage)|phone screen|recruiter|hiring manager|panel\b/i,
    reply: () =>
      'At that stage they mostly want to hear how you think, not perfect answers. Which part feels least ready?',
  },
  {
    id: 'challenge',
    again:
      'Ask a clarifying question first. It shows how you frame a problem, which is most of what they’re looking at.',
    re: /\b(take[- ]home|whiteboard|challenge|exercise|assignment|presentation|case interview)\b/i,
    reply: () =>
      'For the exercise, say your plan before your answer: the question, who you’d talk to, and what you’d do with what you learn. How much time do they give you?',
  },
  {
    id: 'portfolio',
    again:
      'One project is enough. Start with the question you were answering, then what you did, then what changed. Skip the process slides nobody asked about.',
    re: /\b(portfolio|case stud(y|ies)|project)/i,
    reply: () =>
      'Lead with one project where your work changed a decision, and keep the walkthrough to about three minutes. Which one would you pick?',
  },
  {
    id: 'stories',
    again:
      'Keep each story short: the situation in a sentence, what you did, and what happened. Then stop and let them ask.',
    re: /\b(behaviou?ral|star method|stories|story|tell me about a time|examples?)\b/i,
    reply: () =>
      'Have two stories ready: one where your work changed a decision, and one where something went sideways and what you did next. Do you have the second one?',
  },
  {
    id: 'methods',
    re: /\b(usability|methods?|surveys?|participants|synthesis|synthesi[sz]e|interviews? with users|user interviews?)\b/i,
    reply: () =>
      'They’ll likely ask why you chose a method. Could you explain your reasoning for one study in a sentence or two?',
  },
  {
    id: 'company',
    again:
      'Use the product as a customer for twenty minutes before the interview. You’ll have something real to say when they ask why them.',
    re: /\b(the company|their product|the product|the team|research(ing)? (them|the company)|read(ing)? up|their app|website|mission)\b/i,
    reply: () =>
      'Good. Spend some time in the product itself and come with one question you’d want to research there. What stood out to you so far?',
  },
  {
    id: 'questions',
    again:
      'Two good ones: what does a strong first three months look like, and how do research findings change the roadmap here? Pick the one you actually want answered.',
    re: /\b(questions? (to|for) (ask|them)|ask them|what should i ask|my questions)\b/i,
    reply: () =>
      'Bring two questions for them. I like asking how research and design decide what to build next. What would yours be?',
  },
  {
    id: 'nerves',
    again: 'Everyone gets nervous. A pause before you answer reads as thoughtful, not stuck.',
    re: /\b(nervous|anxious|anxiety|stress(ed)?|scared|worried|imposter|blank|overwhelmed)\b/i,
    reply: () =>
      'That’s normal, honestly. Saying your answers out loud a few times helps more than rereading notes. Have you done a timed run-through yet?',
  },
  {
    id: 'practice',
    again: 'Record one answer on your phone and listen back once. You’ll hear what to cut.',
    re: /\b(practi[sc](e|ing)|mock interview|rehears(e|ing)|run[- ]through|out loud|record(ing)? myself)\b/i,
    reply: () =>
      'Practising out loud is the right call. Time yourself, and stop each answer at about two minutes. What answer do you most want to tighten?',
  },
  {
    id: 'prep',
    re: /\b(prep|prepar|getting ready|ready for)/i,
    reply: () => 'How are you preparing so far? What have you done, and what’s left?',
  },
];
/** When nothing new comes up mid-interview-prep, the partner moves to the next thing worth covering. */
const PREP_ORDER = ['prep', 'portfolio', 'company', 'stories', 'questions', 'practice'];
const ACK = ['That’s a good one.', 'That makes sense.', 'Nice.', 'Okay, good.'];
const WRAP = /\b(thanks|thank you|appreciate|that helps|that’s helpful|that's helpful|bye)\b/i;
const preparingFor = (turns: PracticeTurn[]) =>
  turns.some((t) => t.role === 'you' && /\binterview/i.test(t.text)) ? 'interview' : null;

/** Replays the conversation so each topic is answered once, in the order the learner raised them. */
function partnerTurns(scenario: Scenario, turns: PracticeTurn[]) {
  const done = new Set<string>();
  const lines: string[] = [];
  let scripted = 0;
  const mine = turns.filter((t) => t.role === 'you');
  mine.forEach((t, i) => {
    const said = t.text;
    const context = preparingFor(mine.slice(0, i + 1).map((x) => ({ ...x })));
    const hit = TOPICS.find((x) => x.re.test(said) && !done.has(x.id));
    if (hit) {
      done.add(hit.id);
      const r = hit.reply(said);
      if (/how are you preparing/i.test(r)) done.add('prep');
      lines.push(r);
      return;
    }
    // Asked again about something already covered: answer it from a new angle, don't change topic.
    const repeat = TOPICS.find(
      (x) =>
        x.again &&
        x.re.test(said) &&
        (asksQuestion(said) || /^\s*(so\s+)?(what|how|should|do|can|which|any)\b/i.test(said)),
    );
    if (repeat?.again) {
      lines.push(repeat.again);
      return;
    }
    if (context && WRAP.test(said) && i > 1) {
      lines.push(
        `Of course. You’re in better shape than you think. Good luck, and tell me how it goes.`,
      );
      return;
    }
    if (context) {
      // Something raised earlier and not answered yet comes first, then the next thing worth covering.
      const raised = TOPICS.find(
        (x) => !done.has(x.id) && mine.slice(0, i + 1).some((m) => x.re.test(m.text)),
      );
      const nextTopic =
        raised || TOPICS.find((x) => x.id === PREP_ORDER.find((id) => !done.has(id)));
      if (nextTopic) {
        done.add(nextTopic.id);
        lines.push(`${ACK[i % ACK.length]} ${nextTopic.reply(said).replace(/^Good\. /, '')}`);
        return;
      }
      lines.push('Anything else on your mind before the interview?');
      return;
    }
    scripted += 1;
    lines.push(
      scripted <= scenario.script.length
        ? scenario.script[scripted - 1]
        : ONGOING[(scripted - scenario.script.length - 1) % ONGOING.length],
    );
  });
  return { lines, done };
}
/** The interview-prep script: what a good prep conversation covers, in order, and what's been covered. */
const AGENDA: [string, string][] = [
  ['interview', 'the role, the round and when it is'],
  ['prep', 'how they are preparing so far'],
  ['portfolio', 'one project where their work changed a decision'],
  ['company', 'what they know about the company and product'],
  ['stories', 'two short behavioural stories (one that went well, one that went sideways)'],
  ['questions', 'questions they will ask the interviewers'],
  ['practice', 'a timed run-through out loud'],
];
export function interviewAgenda(scenario: Scenario, turns: PracticeTurn[]) {
  if (!preparingFor(turns)) return null;
  const { done } = partnerTurns(scenario, turns);
  return AGENDA.map(([id, topic]) => ({ topic, covered: done.has(id) }));
}
export function mockReply(scenario: Scenario, turns: PracticeTurn[]) {
  const { lines } = partnerTurns(scenario, turns);
  return { reply: lines[lines.length - 1] || 'Tell me more.', hint: null as string | null };
}

/** Next steps for an interview, from what was discussed. Topics you raised come first. */
const PREP_STEPS: Record<string, string> = {
  stories:
    'Write two short stories: a time your work changed a decision, and a time something went sideways. Say each out loud in under two minutes.',
  portfolio:
    'Pick one portfolio project and rehearse a three-minute walkthrough: the question, what you did, and what changed because of it.',
  company:
    'Spend 30 minutes in their product. Note one thing you’d want to research there, and why.',
  questions:
    'Write two questions to ask them, such as how research and design decide what to build next.',
  challenge:
    'For the exercise, practise saying your plan out loud first: the question, who you’d talk to, and what you’d do with the answers.',
  methods: 'For one study, write a sentence on why you chose that method over another.',
  nerves: 'The day before, do one timed run-through out loud, then stop and rest.',
  practice: 'Do one timed run-through out loud the day before, then stop and rest.',
};
export function prepSteps(scenario: Scenario, turns: PracticeTurn[]) {
  if (!preparingFor(turns)) return null;
  const { done } = partnerTurns(scenario, turns);
  const raised = TOPICS.filter((t) => turns.some((x) => x.role === 'you' && t.re.test(x.text)))
    .map((t) => t.id)
    .filter((id) => PREP_STEPS[id]);
  const order = [
    ...raised,
    ...[...done].filter((id) => PREP_STEPS[id]),
    'stories',
    'portfolio',
    'company',
    'questions',
    'practice',
  ];
  const steps = order
    .map((id) => PREP_STEPS[id])
    .filter((x, i, a) => x && a.indexOf(x) === i)
    .slice(0, 5);
  return { for: 'your interview', steps };
}

/* ---------- Debrief: observations tied to what the learner actually said ---------- */
const STOP = new Set(
  (
    'about after again also because been being could does doing done from have just know like more much really should some than that their them then there they this those very want what when where which while with would your yours youre thats were will into just only over such' +
    // Conversational glue: sharing these is not "picking up" what someone said.
    ' anything something thing things point think make sure good great talk start happy honestly sense time maybe kind okay yeah well right'
  ).split(' '),
);
const content = (t: string) =>
  new Set((t.toLowerCase().match(/[a-z’']{4,}/g) || []).filter((w) => !STOP.has(w)));
const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean);
const clip = (t: string, n = 14) => {
  const w = t.trim().split(/\s+/);
  return w.length <= n ? t.trim() : `${w.slice(0, n).join(' ')}…`;
};
/**
 * The grounding check: is this quote really the learner's words? Whitespace is ignored, because
 * quotes are clipped onto one line while written messages have paragraphs.
 */
export const isQuoteFrom = (turnText: string, quote: string) => {
  const flat = (t: string) => t.replace(/\s+/g, ' ').trim();
  const q = flat(quote.replace(/…$/, ''));
  return q.length > 0 && flat(turnText).includes(q);
};
/** A question, including the indirect kind people actually use ("I'd love to hear how…"). */
export const asksQuestion = (t: string) =>
  /\?/.test(t) ||
  /\b(i('|’)?d love to (hear|know)|wanted to (hear|ask|know)|i('|’)?m curious|i was wondering|tell me (about|how|more))\b/i.test(
    t,
  );
const questionOf = (t: string) => sentences(t).find((x) => /\?/.test(x) || asksQuestion(x)) || t;

/**
 * Notices, it does not grade. Every moment quotes the learner’s own words from that turn, and says
 * what can be observed about it. Nothing is a score; nothing says whether they "passed". Things the
 * patterns cannot see (tone, warmth, whether it would land) are left to the learner.
 */
export function observe(
  scenario: Scenario,
  turns: PracticeTurn[],
  focus: string | null = null,
): PracticeFeedback {
  type Moment = NonNullable<PracticeFeedback['moments']>[number];
  const moments: Moment[] = [];
  const mine = turns.map((t, i) => ({ t, i })).filter((x) => x.t.role === 'you');
  const before = (i: number) =>
    [...turns.slice(0, i)].reverse().find((t) => t.role === 'coach')?.text || '';
  const after = (i: number) => turns.slice(i + 1).find((t) => t.role === 'coach')?.text || '';
  const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
  const first = mine[0];
  if (first) {
    const thanks = /\b(thank|thanks|appreciate)/i.test(first.t.text);
    // Two different things a first turn can do: say why you asked for the conversation, or say
    // where you are heading. Only the first is "why you wanted to talk".
    const why = /\b(because|wanted to|hoping to|i('|’)?d love to)\b/i.test(first.t.text);
    const heading = /\bi('|’)?m (moving|switching|trying|looking|transitioning)\b/i.test(
      first.t.text,
    );
    const written = scenario.mode === 'written';
    // When none of the patterns above fit, still say something checkable about the opener:
    // whether it says who you are, how long it is, and whether it asks them anything.
    const n = words(first.t.text);
    const intro = /\b(i('|’)?m|i am|my name is|this is)\b/i.test(first.t.text);
    const says = intro ? 'says who you are' : 'doesn’t say who you are yet';
    const asks = asksQuestion(first.t.text)
      ? 'asks them something'
      : 'doesn’t ask them anything yet';
    const plain = `${says}${intro === asksQuestion(first.t.text) ? ' and ' : ', but '}${asks}`;
    const fallback =
      n <= 3
        ? `${written ? 'Your message' : 'Your opener'} is ${n === 1 ? 'one word' : `${n} words`}, so they have little to reply to.`
        : `${written ? 'Your message' : 'Your opener'} ${plain}.`;
    moments.push({
      turn: first.i,
      quote: clip(first.t.text),
      // A message is not a conversation opener: only say what is plainly there.
      note: written
        ? thanks
          ? 'Your message starts by thanking them.'
          : fallback
        : thanks && why
          ? 'You opened by thanking them and saying why you wanted to talk.'
          : why
            ? 'You opened by saying why you wanted to talk.'
            : heading
              ? thanks
                ? 'You opened by thanking them and saying where you’re heading.'
                : 'You opened by saying where you’re heading.'
              : thanks
                ? 'You opened by thanking them.'
                : fallback,
      kind: 'noticed',
    });
  }
  const echo = mine.find((x) => {
    const prev = content(before(x.i));
    return x !== first && [...content(x.t.text)].some((w) => prev.has(w));
  });
  if (echo) {
    const prev = content(before(echo.i));
    const shared = [...content(echo.t.text)].filter((w) => prev.has(w)).slice(0, 2);
    moments.push({
      turn: echo.i,
      quote: clip(echo.t.text),
      note: `You picked up “${shared.join('”, “')}” from what they had just said.`,
      kind: 'noticed',
    });
  }
  // Prefer a question after the opener, so the same words are not quoted twice.
  const asked = mine.filter((x) => asksQuestion(x.t.text) && x !== echo && words(x.t.text) <= 70);
  const q = asked.find((x) => x !== first) || asked[0];
  if (q) {
    // Only what is checkable: did their next line take up a word from the question?
    const took = [...content(questionOf(q.t.text))].filter((w) => content(after(q.i)).has(w));
    moments.push({
      turn: q.i,
      quote: clip(questionOf(q.t.text)),
      note: took.length
        ? `This handed the conversation to them, and their reply took up “${took[0]}”.`
        : 'This handed the conversation to them.',
      kind: 'noticed',
    });
  }
  // Where it got harder: only what is visible in the words, which here means length. Whether a
  // reply "answered" their question needs meaning, not word overlap (it misread "What did you have
  // to unlearn?" as ignoring "Where would you like to start?"), so the offline version does not try.
  const long = mine.find((x) => words(x.t.text) > 70);
  if (long)
    moments.push({
      turn: long.i,
      quote: clip(long.t.text),
      note: `This turn ran to about ${words(long.t.text)} words. Long turns can leave the other person less room to come in.`,
      kind: 'harder',
    });
  // When what you set out to try is about length or time, the length is the evidence: say it
  // plainly for your longest turn, with an estimated speaking time (about 150 words a minute).
  if (
    focus &&
    /second|minute|short|brief|concise|story|sentence|ramble|long/i.test(focus) &&
    !long
  ) {
    const longest = [...mine].sort((a, b) => words(b.t.text) - words(a.t.text))[0];
    if (longest) {
      const n = words(longest.t.text);
      const note = `Your longest turn ran to about ${n} words, roughly ${Math.max(5, Math.round(n / 2.5 / 5) * 5)} seconds at an easy speaking pace.`;
      // This is the evidence for what you set out to try, so it wins over a general note on the
      // same turn rather than being dropped by the one-note-per-turn rule.
      const same = moments.find((m) => m.turn === longest.i);
      if (same) same.note = note;
      else moments.push({ turn: longest.i, quote: clip(longest.t.text), note, kind: 'noticed' });
    }
  }
  const text = mine.map((x) => x.t.text).join(' ');
  const seen = {
    question: mine.some((x) => asksQuestion(x.t.text)),
    specific: /\b(\d|because|when i|last (week|month|year)|project|you said|you mentioned)\b/i.test(
      text,
    ),
    short: mine.every((x) => words(x.t.text) <= 70),
    thanks: /\b(thank|thanks|appreciate)/i.test(text),
    purpose:
      /\b(because|wanted to|hoping to|i('|’)?m (moving|trying|looking)|i('|’)?d love to)\b/i.test(
        text,
      ),
  };
  // Things to try: the learner’s own focus first, then rubric points the words do not show yet.
  // Offered as options; the learner keeps what they want.
  const next = [
    ...(focus ? [focus] : []),
    // Never suggest what the words already show the learner did.
    ...scenario.tries.filter((r) =>
      /\bthank/i.test(r)
        ? !(seen.thanks && seen.purpose)
        : /hoping to learn|what you want from/i.test(r)
          ? !seen.purpose
          : /\bask\b|question|how or why/i.test(r)
            ? !seen.question
            : /specific|detail|mention/i.test(r)
              ? !seen.specific
              : /two or three sentences|turning it back/i.test(r)
                ? !seen.short
                : true,
    ),
  ]
    .filter((x, i, a) => a.indexOf(x) === i)
    .slice(0, 2);
  const noQuestion =
    mine.length > 0 && !seen.question && scenario.mode !== 'written'
      ? [
          `You didn’t ask ${scenario.partner} a question. One question hands the conversation back to them.`,
        ]
      : [];
  return {
    prep: prepSteps(scenario, turns),
    summary: preparingFor(turns)
      ? `${mine.length} ${mine.length === 1 ? 'turn' : 'turns'} with ${scenario.partner} about preparing for your interview.`
      : scenario.mode === 'written'
        ? `${mine.length} ${mine.length === 1 ? 'message' : 'messages'} to ${scenario.partner}.`
        : `${mine.length} ${mine.length === 1 ? 'turn' : 'turns'} with ${scenario.partner}.`,
    strengths: [],
    improve: noQuestion,
    next,
    // One observation per turn: the same words quoted twice reads as padding.
    moments: moments
      .filter((m, i, all) => all.findIndex((o) => o.turn === m.turn) === i)
      .slice(0, 4),
    focus,
  };
}
/** Kept for older sessions and callers: the debrief is now `observe`. */
export const mockFeedback = (scenario: Scenario, turns: PracticeTurn[]) => observe(scenario, turns);

/* ---------- Reply rhythm: how the partner takes their turn ---------- *
 * A person doesn't answer the instant you stop talking: they take in what you said, think, then
 * reply. GRID gives the partner that beat on purpose (a "thinking floor" that grows a little with
 * how much you said), shows what is happening at each stage, and then reveals the reply as it is
 * spoken or typed. The floor is bounded and short; real latency beyond it is shown honestly.
 */
/** How long "Got it" / "Sent" shows before the partner starts visibly thinking. */
export const RECEIPT_MS = 450;
/** Until this, the partner is shown taking in what you said. */
export const READING_MS = 1300;
/** After this, the wait is described as slower than usual. */
export const SLOW_MS = 5000;
/** After this, offer to send again. */
export const STALLED_MS = 13000;
/** After this, stop waiting and say so. */
export const REPLY_TIMEOUT_MS = 30000;
export type ReplyPhase = 'received' | 'reading' | 'thinking' | 'slow' | 'stalled';
export const replyPhase = (elapsedMs: number): ReplyPhase =>
  elapsedMs < RECEIPT_MS
    ? 'received'
    : elapsedMs < READING_MS
      ? 'reading'
      : elapsedMs < SLOW_MS
        ? 'thinking'
        : elapsedMs < STALLED_MS
          ? 'slow'
          : 'stalled';
const wordCount = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
/**
 * The least time before the partner replies: a human beat to take in what you said. 1.6 s, plus a
 * little per word you said (as a listener would), capped at 2.8 s.
 */
export const thinkingFloor = (yourText: string) => Math.min(2800, 1600 + 25 * wordCount(yourText));
/** Extra time to hold a reply that is already back, so the partner's beat is never skipped. */
export const holdFor = (elapsedMs: number, floorMs = RECEIPT_MS) =>
  Math.max(0, floorMs - elapsedMs);
/** Reveal pace when the partner's line isn't spoken: a quick, readable typing rhythm. */
export const TYPE_MS_PER_WORD = 85;
/** Estimated speaking pace, used only when the voice doesn't report its progress. */
export const SPOKEN_WORDS_PER_SEC = 2.6;
