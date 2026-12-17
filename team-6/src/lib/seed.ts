import type {
  Workspace,
  Prep,
  Debrief,
  Moment,
  Reflection,
  Scores,
  PracticeFeedback,
  PracticeSession,
  PracticeTurn,
} from './types';
import { scorePractice } from './practice-score';
export function emptyWorkspace(id: string): Workspace {
  return {
    profile: { id, name: '', background: '', goal: '', timezone: 'UTC', onboarded: false },
    people: [],
    chats: [],
    chat_usage: [],
    action_items: [],
    person_memory: [],
    chat_scores: [],
    moments: [],
    subscription: {
      user_id: id,
      plan: 'free',
      status: 'inactive',
      stripe_customer_id: null,
      stripe_subscription_id: null,
      current_period_end: null,
    },
  };
}
const pid = (n: number) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
export const DEFAULT_NAME = 'Alex';
/** Chats added only to the in-app sample, so its week looks full. Tests use the base seed. */
export const WEEK_CHAT_IDS = [11, 12, 13].map((n) => `00000000-0000-4000-9000-0000000000${n}`);
export function demoWorkspace(
  id: string,
  name = DEFAULT_NAME,
  opts: { fullWeek?: boolean } = {},
): Workspace {
  const s = emptyWorkspace(id);
  s.subscription = { ...s.subscription, plan: 'pro', status: 'demo' };
  s.profile = {
    ...s.profile,
    name,
    background: 'Switching fields · Design, Product, Startups',
    goal: 'Switch careers, Find mentors, Build community',
    timezone: 'America/Toronto',
    onboarded: true,
    prefs: {
      stage: 'Switching fields',
      goals: ['Switch careers', 'Find mentors', 'Build community'],
      interests: ['Design', 'Product', 'Startups'],
      offers: ['Brainstorming', 'Sharing my story'],
      styles: ['Coffee', 'Video call', 'Walk and talk'],
      rhythm: 2,
      open_to_new: true,
    },
  };
  const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
  s.people = [
    ['Sam Kim', 'Senior product designer', 'Fable Studio', 'Design community meetup'],
    ['Maya Patel', 'Design lead', 'Notion', 'Introduced by a friend'],
    ['Jordan Lee', 'Product manager', 'Linear', 'University alumni network'],
  ].map(([name, role, company, met], i) => ({
    id: `00000000-0000-4000-8000-00000000000${i + 1}`,
    user_id: id,
    name,
    role,
    company,
    met,
    notes: [
      'Warm, direct feedback. Mentioned a side project on design systems for small teams.',
      'Runs the junior portfolio reviews at Notion. Prefers one deep case study over many shallow ones.',
      'Thinks in problem statements. Offered to review my next draft. Loves Linear’s writing culture.',
    ][i],
    created_at: ago(20 - i),
    ...[
      {
        interests: ['Design', 'Startups'],
        looking_for: 'A junior designer to mentor',
        can_help_with: 'Portfolio feedback and design critiques',
        rhythm_days: 45,
      },
      {
        interests: ['Design', 'Product'],
        looking_for: 'PMs to run design-PM rituals with',
        can_help_with: 'How design teams review junior portfolios',
        rhythm_days: 45,
      },
      {
        interests: ['Product', 'Startups'],
        looking_for: 'Designers who think in problem statements',
        can_help_with: 'Writing problem statements and PM interviews',
        rhythm_days: 45,
      },
    ][i],
  }));
  const notes = [
    'Sam recommended showing the decisions behind a portfolio project. I will share my portfolio draft next week. Sam offered to give feedback once I send it.',
    'Maya described how her team reviews junior portfolios. She recommended one detailed case study over several superficial projects. I will rewrite the introduction to my case study.',
    'Jordan explained how product managers work with designers. I asked what makes a strong collaboration. I will try writing a one-page problem statement for my redesign project.',
  ];
  s.chats = s.people.map((p, i) => {
    const prep: Prep = {
      objective: 'Learn how to prepare for my first product design role',
      why_this_person: `${p.name} works as ${p.role} at ${p.company}.`,
      opener: `Thanks for taking the time, ${p.name.split(' ')[0]}. I’m exploring a move into product design.`,
      questions: [
        {
          text: 'What do you look for in someone making a career change?',
          why: 'Understand which experiences translate.',
        },
        {
          text: 'What does a strong first portfolio project show?',
          why: 'Get a concrete next step.',
        },
      ],
      topics_to_avoid: ['Asking for a referral before building a connection.'],
      close_with_ask: 'May I send you an update after I try your advice?',
      callbacks_to_last_chat: [],
    };
    const debrief: Debrief = {
      summary: notes[i],
      takeaways: [notes[i].split('. ')[0] + '.'],
      action_items: [
        {
          text: notes[i].split('. ').find((t) => t.startsWith('I will')) || 'Review my notes',
          owner: 'me',
          due_hint: i === 0 ? 'next week' : null,
        },
        // What they offered, so the record shows both sides of the next step.
        ...notes[i]
          .split('. ')
          .filter((t) => /\b(offered|will send|said (she|he|they)('d| would))\b/.test(t))
          .slice(0, 1)
          .map((t) => ({ text: t.replace(/\.$/, ''), owner: 'them' as const, due_hint: null })),
      ],
      follow_up_draft: `Hi ${p.name.split(' ')[0]},\n\nThank you for your thoughtful advice. ${notes[i].split('. ')[0]}. I appreciated hearing about your experience.\n\nThanks again,\n${name}`,
      relationship_note: `Show ${p.name.split(' ')[0]} what you changed since this chat, and ask what to look at next.`,
    };
    return {
      id: `00000000-0000-4000-9000-00000000000${i + 1}`,
      user_id: id,
      person_id: p.id,
      goal: prep.objective,
      duration: 30,
      nerves: 'Not knowing what to ask',
      scheduled_at: ago(5 + i * 4),
      status: 'debriefed' as const,
      prep_json: prep,
      debrief_json: debrief,
      notes_raw: notes[i],
      created_at: ago(5 + i * 4),
      debriefed_at: ago(5 + i * 4),
      checked_questions: [],
      ai_mode: 'mock' as const,
      follow_up_sent: i !== 0,
    };
  });
  s.chat_usage = s.chats.map((c) => ({ chat_id: c.id, user_id: id, created_at: c.created_at }));
  s.action_items = s.chats.map((c, i) => ({
    id: `00000000-0000-4000-a000-00000000000${i + 1}`,
    user_id: id,
    person_id: c.person_id,
    chat_id: c.id,
    text: c.debrief_json!.action_items[0].text,
    owner: 'me',
    due_hint: i === 0 ? 'next week' : null,
    due_at: null,
    done: i === 2,
    completed_at: i === 2 ? ago(10) : null,
  }));
  s.person_memory = s.chats.map((c) => ({
    person_id: c.person_id,
    user_id: id,
    summary: c.debrief_json!.summary,
    open_loops: s.action_items
      .filter((a) => a.person_id === c.person_id && !a.done)
      .map((a) => a.text),
    edited: false,
    updated_at: c.created_at,
  }));
  const reflect = (days: number, r: Partial<Reflection>): Reflection => ({
    feeling: null,
    went_well: [],
    try_next: [],
    note: '',
    made_ask: null,
    created_at: ago(days),
    ...r,
  });
  s.chats[2].reflection = reflect(13, {
    feeling: 'okay',
    went_well: ['Found common ground'],
    try_next: ['Ask more follow-ups'],
    note: 'I moved on too quickly from his answers.',
    made_ask: false,
  });
  s.chats[1].reflection = reflect(9, {
    feeling: 'great',
    went_well: ['Asked good follow-ups', 'Made a clear ask', 'Ended with a next step'],
    try_next: ['Tell my story in 30 seconds'],
    made_ask: true,
  });
  // Scores per chat, oldest (Jordan) to newest (Sam), so the skills charts show a visible climb.
  // Every number points at something written in the notes above, the way the live scorer does.
  const scoreSets: Scores[] = [
    {
      goal_clarity: {
        score: 3,
        rationale: 'You had a direction but it was broad: a first product design role.',
        evidence: 'prepare for my first product design role',
        tip: 'Name the decision you want to make next.',
      },
      question_quality: {
        score: 4,
        rationale: 'You asked an open question that invited a story, not a yes or no.',
        evidence: 'I asked what makes a strong collaboration.',
        tip: 'Follow a good answer with “what made that work?”',
      },
      follow_through: {
        score: 3,
        rationale: 'One commitment from this chat, picked up but not yet closed.',
        evidence: 'I will try writing a one-page problem statement',
        tip: 'Mark previous commitments done before your next chat.',
      },
      continuity: {
        score: 2,
        rationale: 'First conversation with Jordan, so there was little to bring back.',
        evidence: 'Jordan explained how product managers work with designers.',
        tip: 'Bring a detail from a previous conversation into the next.',
      },
    },
    {
      goal_clarity: {
        score: 4,
        rationale: 'You narrowed the ask to portfolio feedback from a hiring manager.',
        evidence: 'how her team reviews junior portfolios',
        tip: 'Say which project you want reviewed before the chat.',
      },
      question_quality: {
        score: 3,
        rationale: 'Good questions, mostly from your prep list rather than the conversation.',
        evidence: 'one detailed case study over several superficial projects',
        tip: 'Write down a question you actually asked.',
      },
      follow_through: {
        score: 4,
        rationale: '1 of 1 previous commitments marked done before this chat.',
        evidence: 'I will rewrite the introduction to my case study.',
        tip: 'Tell the person when you have done the thing they suggested.',
      },
      continuity: {
        score: 3,
        rationale: 'You referenced the problem statement from your chat with Jordan.',
        evidence: 'She recommended one detailed case study',
        tip: 'Open with one line about what changed since last time.',
      },
    },
    {
      goal_clarity: {
        score: 5,
        rationale: `You named a specific direction and a concrete artefact: “${notes[0].split('. ')[1]}”.`,
        evidence: 'I will share my portfolio draft next week.',
        tip: 'Keep pairing the goal with the thing you will send.',
      },
      question_quality: {
        score: 4,
        rationale: 'You asked about the decisions behind a project, which drew out specifics.',
        evidence: 'showing the decisions behind a portfolio project',
        tip: 'Ask one question you could not have prepared in advance.',
      },
      follow_through: {
        score: 4,
        rationale: '2 of 2 previous commitments marked done before this chat.',
        evidence: 'Sam offered to give feedback once I send it.',
        tip: 'Put a date on the next commitment, not “next week”.',
      },
      continuity: {
        score: 4,
        rationale: 'You carried the case study thread from Maya into this chat.',
        evidence: 'Sam recommended showing the decisions behind a portfolio project.',
        tip: 'Mention what you tried from their last piece of advice.',
      },
    },
  ];
  s.chat_scores = s.chats.map((c, i) => ({
    chat_id: c.id,
    user_id: id,
    created_at: c.created_at,
    scores: scoreSets[s.chats.length - 1 - i] || scoreSets[0],
  }));
  // Learning: two skills being tracked, one saved for later, so the Learn page is not blank.
  s.profile.learning = {
    goals: ['storytelling', 'product-discovery'],
    saved: ['interviewing'],
  };
  // Three short practice sessions already done, so Practice history and the counts have substance.
  const session = (
    n: number,
    scenario_id: string,
    days: number,
    you: string[],
    coach: string[],
    feedback: PracticeFeedback,
  ): PracticeSession => {
    const start = Date.now() - days * 86400000;
    const turns: PracticeTurn[] = [];
    coach.forEach((text, i) => {
      turns.push({ role: 'coach', text, at: new Date(start + i * 120000).toISOString() });
      if (you[i])
        turns.push({
          role: 'you',
          text: you[i],
          at: new Date(start + i * 120000 + 60000).toISOString(),
        });
    });
    return {
      id: `00000000-0000-4000-9000-0000000000${n < 10 ? `a${n}` : `b${n - 10}`}`,
      user_id: id,
      scenario_id,
      turns,
      feedback,
      status: 'completed',
      created_at: new Date(start).toISOString(),
      completed_at: new Date(start + coach.length * 120000).toISOString(),
    };
  };
  s.practice_sessions = [
    session(
      1,
      'introduce-yourself',
      11,
      [
        'Hi, I’m Alex. I spent six years in operations and I’m moving into product design, so I’m talking to people who have made a similar switch.',
        'The part I enjoyed most was redesigning our onboarding flow with the design team. That is what made me want to do this full time.',
        'I’d love to hear how you decided what to put in your first portfolio.',
        'That’s helpful. Could I send you my first case study once it’s drafted?',
      ],
      [
        'Hi! Great to meet you. So, tell me a bit about yourself.',
        'Interesting. What drew you to design from operations?',
        'That makes sense. Is there anything I can help with?',
        'Of course. I look at a lot of portfolios, so send it over.',
        'Sounds like a plan. Nice to meet you, Alex.',
      ],
      {
        summary:
          'A clear, warm introduction. You named where you are coming from, where you are going, and why, in under a minute.',
        strengths: [
          'You anchored your story in one concrete project (the onboarding redesign) instead of a list of roles.',
          'You closed with a specific, easy-to-say-yes-to ask.',
        ],
        improve: [
          'Lead with the design move, then the operations background, so the headline lands first.',
        ],
        next: ['Try the same intro in two sentences.', 'Practise Starting a coffee chat.'],
      },
    ),
    session(
      2,
      'thoughtful-questions',
      7,
      [
        'You mentioned the team reviews portfolios together. What usually makes one stand out in that room?',
        'When you say “the thinking”, what does that look like on the page?',
        'What is a mistake you see career changers make that is easy to fix?',
      ],
      [
        'So we review a lot of junior portfolios as a team.',
        'Honestly, it’s the thinking more than the visuals.',
        'Showing the options you rejected and why. Most people only show the final screen.',
        'Treating their old career as something to hide. It’s usually their advantage.',
      ],
      {
        summary:
          'You listened and built on what was said rather than running down a list. Two of your three questions came directly from the previous answer.',
        strengths: [
          'You asked “what does that look like on the page?”, turning an abstract answer into something you can act on.',
        ],
        improve: [
          'Leave a beat after the answer before the next question; you moved on quickly twice.',
        ],
        next: ['Write down one question you actually asked after your next real chat.'],
      },
    ),
    session(
      3,
      'follow-up-after-meeting',
      3,
      [
        'Hi Maya, thank you for yesterday. Your point about one detailed case study instead of several thin ones changed how I’m planning the portfolio.',
        'I’ve started rewriting the introduction to the checkout case study. Would it be alright if I sent it to you next Thursday?',
        'Perfect, thank you. Thursday it is.',
      ],
      [
        'Hey Alex, good to hear from you.',
        'Glad it was useful. What are you working on next?',
        'Thursday works. Keep it short and I’ll turn it around quickly.',
      ],
      {
        summary:
          'A tight follow-up that referenced one specific piece of advice, said what you did with it, and proposed a date.',
        strengths: [
          'You quoted Maya’s advice back accurately, which shows you were listening.',
          'You asked for a specific day rather than “sometime”.',
        ],
        improve: ['Add one line about what you want feedback on, so the review is easy for her.'],
        next: ['Send the real follow-up to Maya.'],
      },
    ),
  ];
  const more = [
    {
      name: 'Priya Shah',
      role: 'UX researcher',
      company: 'Shopify',
      met: 'Toronto Design Week',
      interests: ['Design', 'Research'],
      looking_for: '',
      can_help_with: 'Running user interviews',
      rhythm_days: 60,
      created_at: ago(82),
    },
    {
      name: 'Leo Martins',
      role: 'Founder',
      company: 'Tidewater',
      met: 'Startup mixer',
      interests: ['Climate', 'Startups', 'Design'],
      looking_for: 'A product designer for a side project',
      can_help_with: 'Intros to early-stage founders',
      rhythm_days: 30,
      created_at: ago(2),
    },
    {
      name: 'Nina Okafor',
      role: 'Data analyst',
      company: 'RBC',
      met: 'University friend',
      interests: ['Finance', 'Data & AI'],
      looking_for: '',
      can_help_with: 'SQL and dashboards',
      rhythm_days: 30,
      created_at: ago(120),
    },
    {
      name: 'Omar Haddad',
      role: 'Engineering manager',
      company: 'Wealthsimple',
      met: 'Introduced by Nina',
      interests: ['Engineering', 'Finance', 'Product'],
      looking_for: 'Designers who can prototype in code',
      can_help_with: 'How eng and design pair on fintech products',
      rhythm_days: 60,
      created_at: ago(34),
      // Asked for a chat by connection note; no reply yet, so it's time for one nudge.
      ask: { at: ago(12), channel: 'invite' as const, status: 'waiting' as const },
    },
    {
      name: 'Grace Chen',
      role: 'Design director',
      company: 'Shopify',
      met: 'Priya’s team',
      interests: ['Design', 'Research', 'Leadership'],
      looking_for: '',
      can_help_with: 'Design career ladders and hiring',
      rhythm_days: 90,
      created_at: ago(60),
    },
    {
      name: 'Daniel Osei',
      role: 'Product designer',
      company: 'Fable Studio',
      met: 'Sam’s teammate · design meetup',
      interests: ['Design', 'Startups', 'Gaming'],
      looking_for: 'Co-working buddies',
      can_help_with: 'Figma prototyping and motion',
      rhythm_days: 30,
      created_at: ago(12),
    },
    {
      name: 'Hana Sato',
      role: 'Venture associate',
      company: 'Golden Ventures',
      met: 'Startup mixer with Leo',
      interests: ['Startups', 'Climate', 'Finance'],
      looking_for: 'Early-stage climate founders',
      can_help_with: 'How VCs evaluate design-led startups',
      rhythm_days: 60,
      created_at: ago(40),
      ask: { at: ago(3), channel: 'linkedin' as const, status: 'waiting' as const },
    },
  ].map((p, i) => ({
    ...p,
    id: pid(i + 4),
    user_id: id,
    notes: [
      'Loves research ops. Offered to share her interview guide template.',
      'Fast mover. Wants a designer for a climate side project; keen to swap intros.',
      'University friend. Celebrated her promotion; owes her a coffee.',
      'Met through Nina. Thoughtful about how design and engineering review work together.',
      'Priya’s director. Interested in how new designers build judgement.',
      'Sam’s teammate. Up for Friday co-working sessions downtown.',
      'Met at the mixer with Leo. Curious about design-led founders.',
    ][i],
  }));
  s.people.push(...more);
  // Maya's new role, confirmed from a LinkedIn connections file yesterday (Home suggests a congrats).
  s.people[1].role_change = {
    from_role: 'Senior product designer',
    from_company: 'Shopify',
    to_role: 'Design lead',
    to_company: 'Notion',
    seen_at: ago(1),
    source: 'linkedin-export',
  };
  const moment = (n: number, m: Omit<Moment, 'id' | 'user_id' | 'created_at'>): Moment => ({
    ...m,
    id: `00000000-0000-4000-b000-0000000000${String(n).padStart(2, '0')}`,
    user_id: id,
    created_at: m.happened_at,
  });
  s.moments = [
    moment(1, {
      kind: 'win',
      person_ids: [pid(6)],
      title: 'Nina got promoted to senior analyst',
      note: 'Sent her a congrats note. She’s been working toward this all year.',
      happened_at: ago(120),
    }),
    moment(2, {
      kind: 'intro',
      person_ids: [pid(2), pid(3)],
      title: 'Introduced Maya and Jordan',
      note: 'Both want to try better design-PM rituals. They met for coffee the week after.',
      happened_at: ago(7),
      intro_status: 'connected',
    }),
    moment(3, {
      kind: 'check_in',
      person_ids: [pid(2)],
      title: 'Shared an article on design crits',
      note: 'Followed up on our chat with the article Maya mentioned.',
      happened_at: ago(2),
    }),
    moment(4, {
      kind: 'event',
      person_ids: [pid(4)],
      title: 'Met Priya at Toronto Design Week',
      note: 'Great talk on research ops. We swapped LinkedIns.',
      happened_at: ago(80),
      reflection: reflect(80, {
        feeling: 'good',
        went_well: ['Found common ground', 'Strong opener'],
        try_next: ['Leave with a next step'],
      }),
    }),
    moment(5, {
      kind: 'help',
      person_ids: [pid(3)],
      title: 'Jordan reviewed my problem statement',
      note: 'Super specific feedback. Offer to return the favour.',
      happened_at: ago(16),
    }),
    moment(6, {
      kind: 'intro',
      person_ids: [pid(5), pid(10)],
      title: 'Introduced Leo and Hana',
      note: 'Leo is raising a small round; Hana looks at early climate teams. Both said yes first.',
      happened_at: ago(45),
      intro_status: 'asked',
    }),
    moment(7, {
      kind: 'event',
      person_ids: [pid(1)],
      title: 'Co-working Friday with Sam',
      note: 'Worked through my case study layout. Sam suggested leading with the decision, not the screens.',
      happened_at: ago(3),
    }),
    moment(8, {
      kind: 'check_in',
      person_ids: [pid(7)],
      title: 'Thanked Omar for the fintech reading list',
      note: 'He sent three articles on design-eng pairing. Replied with what landed.',
      happened_at: ago(105),
    }),
    moment(9, {
      kind: 'win',
      person_ids: [pid(8)],
      title: 'Grace’s team shipped the new onboarding',
      note: 'Sent a note on what I liked about the empty states.',
      happened_at: ago(6),
    }),
    // Shared moments between people, so the map shows a web rather than spokes.
    moment(10, {
      kind: 'event',
      person_ids: [pid(6), pid(7)],
      title: 'Dinner with Nina and Omar',
      note: 'Omar’s team is hiring a data analyst; Nina had opinions on the take-home.',
      happened_at: ago(100),
    }),
    moment(11, {
      kind: 'event',
      person_ids: [pid(2), pid(9)],
      title: 'Portfolio review with Maya and Daniel',
      note: 'Daniel brought his first case study. Maya gave twenty minutes of sharp notes.',
      happened_at: ago(4),
    }),
    moment(12, {
      kind: 'event',
      person_ids: [pid(3), pid(7)],
      title: 'Panel on PM and engineering collaboration',
      note: 'Jordan and Omar were both on it. Compared notes afterwards over coffee.',
      happened_at: ago(96),
    }),
    moment(13, {
      kind: 'event',
      person_ids: [pid(1), pid(4)],
      title: 'Lunch with Sam and Priya',
      note: 'Research ops meets product design. They’ve been trading templates since.',
      happened_at: ago(32),
    }),
    moment(14, {
      kind: 'event',
      person_ids: [pid(5), pid(8), pid(10)],
      title: 'Founders and design leads breakfast',
      note: 'Leo, Grace and Hana at the same table. Hana is scouting design-led teams.',
      happened_at: ago(52),
    }),
  ];
  const later = new Date(Date.now() + 2 * 86400000).toISOString();
  s.chats.push({
    id: '00000000-0000-4000-9000-000000000009',
    user_id: id,
    person_id: pid(3),
    goal: 'Ask Jordan how PMs pick which problems to work on',
    duration: 30,
    nerves: '',
    scheduled_at: later,
    status: 'prepped',
    prep_json: {
      objective: 'Understand how PMs choose which problems to work on',
      why_this_person:
        'Jordan works as Product manager at Linear and already reviewed your problem statement.',
      opener:
        'Thanks again for the feedback on my problem statement. It changed how I framed the project.',
      questions: [
        {
          text: 'How do you decide which problems are worth solving first?',
          why: 'Learn how prioritization really works.',
        },
        {
          text: 'What do designers do that makes that easier for you?',
          why: 'Find a way to be useful early.',
        },
      ],
      topics_to_avoid: ['Asking for a referral before building a connection.'],
      close_with_ask: 'Would you be open to looking at my next draft?',
      callbacks_to_last_chat: ['Last time Jordan suggested a one-page problem statement.'],
    },
    debrief_json: null,
    notes_raw: '',
    created_at: ago(1),
    debriefed_at: null,
    checked_questions: [],
    follow_up_sent: false,
    ai_mode: 'mock',
  });
  s.chats.push({
    id: '00000000-0000-4000-9000-000000000010',
    user_id: id,
    person_id: pid(8),
    goal: 'Ask Grace how new designers build judgement',
    duration: 30,
    nerves: 'Talking to a director',
    scheduled_at: new Date(Date.now() + 6 * 86400000).toISOString(),
    status: 'prepped',
    prep_json: {
      objective: 'Learn how design directors spot judgement in early-career designers',
      why_this_person: 'Grace leads design at Shopify and manages Priya’s team.',
      opener:
        'Priya mentioned you think a lot about how designers build judgement. I’d love to hear how you see it.',
      questions: [
        {
          text: 'What separates a good junior portfolio from a promising one?',
          why: 'Learn what to emphasise.',
        },
        {
          text: 'How do you help new designers get better at trade-offs?',
          why: 'Find habits to practise now.',
        },
      ],
      topics_to_avoid: ['Asking about open roles in the first conversation.'],
      close_with_ask: 'Could I share my case study once I’ve revised it?',
      callbacks_to_last_chat: [],
    },
    debrief_json: null,
    notes_raw: '',
    created_at: ago(1),
    debriefed_at: null,
    checked_questions: [],
    follow_up_sent: false,
    ai_mode: 'mock',
  });
  // Three more chats this week, so the week reads like a real one.
  const week: [number, number, string, number, string | null][] = [
    [
      11,
      4,
      'Ask Priya how she runs research with designers',
      1,
      'Learn how research and design share a plan',
    ],
    [12, 6, 'Hear how Nina moved from finance into data', 3, null],
    [13, 9, 'Get Daniel’s take on my prototype', 4, null],
  ];
  for (const [n, p, goal, days, objective] of opts.fullWeek ? week : []) {
    s.chats.push({
      id: `00000000-0000-4000-9000-0000000000${n}`,
      user_id: id,
      person_id: pid(p),
      goal,
      duration: 30,
      nerves: '',
      scheduled_at: new Date(Date.now() + days * 86400000).toISOString(),
      status: 'prepped',
      prep_json: objective
        ? {
            objective,
            why_this_person: 'You met through Sam’s design meetup.',
            opener: 'Thanks for making time. I’d love to hear how you work with designers.',
            questions: [
              {
                text: 'When does research change a design direction?',
                why: 'See where it matters.',
              },
            ],
            topics_to_avoid: [],
            close_with_ask: 'Could I send you my study plan next week?',
            callbacks_to_last_chat: [],
          }
        : null,
      debrief_json: null,
      notes_raw: '',
      created_at: ago(1),
      debriefed_at: null,
      checked_questions: [],
      follow_up_sent: false,
      ai_mode: 'mock',
    });
  }
  s.action_items.push(
    {
      id: '00000000-0000-4000-a000-000000000004',
      user_id: id,
      person_id: pid(1),
      chat_id: '00000000-0000-4000-9000-000000000001',
      text: 'Send Sam the two portfolio projects I’m choosing between',
      owner: 'me',
      due_hint: 'this week',
      due_at: null,
      done: false,
      completed_at: null,
    },
    {
      id: '00000000-0000-4000-a000-000000000005',
      user_id: id,
      person_id: pid(3),
      chat_id: '00000000-0000-4000-9000-000000000009',
      text: 'Read Jordan’s prioritisation doc before our chat',
      owner: 'me',
      due_hint: null,
      due_at: null,
      done: false,
      completed_at: null,
    },
  );
  // A demo user who has used Grid for a couple of months: more people, intros and practice.
  enrichDemo(s, id, ago, session, moment);
  return s;
}

type Ago = (days: number) => string;
function enrichDemo(
  s: Workspace,
  id: string,
  ago: Ago,
  session: (
    n: number,
    scenario_id: string,
    days: number,
    you: string[],
    coach: string[],
    feedback: PracticeFeedback,
  ) => PracticeSession,
  moment: (n: number, m: Omit<Moment, 'id' | 'user_id' | 'created_at'>) => Moment,
) {
  const extra = [
    [
      'Ravi Menon',
      'Staff designer',
      'Figma',
      'Config watch party',
      ['Design', 'Design systems'],
      'Systems thinking for small teams',
      45,
    ],
    [
      'Chloe Martin',
      'Recruiter, design',
      'Wealthsimple',
      'Introduced by Omar',
      ['Design', 'Hiring'],
      'What design hiring managers screen for',
      60,
    ],
    [
      'Tomás Silva',
      'Content designer',
      'Shopify',
      'Priya’s research guild',
      ['Writing', 'Design'],
      'UX writing reviews',
      30,
    ],
    [
      'Aisha Bello',
      'Product designer',
      'Wattpad',
      'Bootcamp cohort',
      ['Design', 'Community'],
      'Portfolio swaps every other week',
      21,
    ],
    [
      'Ben Carter',
      'Head of product',
      'Ada',
      'Jordan’s old team',
      ['Product', 'AI'],
      'How AI product teams hire designers',
      90,
    ],
    [
      'Mei Lin',
      'Design manager',
      'Uber',
      'Toronto Design Week',
      ['Design', 'Leadership'],
      'Mentoring new designers',
      60,
    ],
  ] as const;
  s.people.push(
    ...extra.map(([name, role, company, met, interests, help, rhythm], i) => ({
      id: `00000000-0000-4000-8000-0000000000${11 + i}`,
      user_id: id,
      name,
      role,
      company,
      met,
      interests: [...interests],
      looking_for: '',
      can_help_with: help,
      rhythm_days: rhythm,
      notes: [
        'Walked me through how Figma’s system team decides what becomes a component.',
        'Said most portfolios lose her in the first paragraph. Lead with the problem.',
        'Offered to review the copy in my checkout case study.',
        'We swap portfolios every other Friday. She is great at spotting jargon.',
        'Thinks designers who can prototype with AI tools will stand out this year.',
        'Runs a monthly crit for junior designers. Invited me to the next one.',
      ][i],
      created_at: ago(70 - i * 9),
    })),
  );
  const ids = (n: number) => `00000000-0000-4000-8000-0000000000${n}`;
  s.moments!.push(
    moment(15, {
      kind: 'intro',
      person_ids: [ids(14), ids(12)],
      title: 'Introduced Aisha and Chloe',
      note: 'Aisha is job hunting; Chloe is hiring two product designers.',
      happened_at: ago(18),
      intro_status: 'connected',
    }),
    moment(16, {
      kind: 'intro',
      person_ids: [ids(15), ids(11)],
      title: 'Introduced Ben and Ravi',
      note: 'Ben is building a design system for Ada’s AI tools. Ravi has opinions.',
      happened_at: ago(9),
      intro_status: 'asked',
    }),
    moment(17, {
      kind: 'win',
      person_ids: [ids(14)],
      title: 'Aisha got an offer from Chloe’s team',
      note: 'The intro worked. Sent her a congrats note.',
      happened_at: ago(5),
    }),
    moment(18, {
      kind: 'event',
      person_ids: [ids(16), ids(11)],
      title: 'Mei’s junior design crit',
      note: 'Presented the checkout case study. Ravi joined and asked about the component choices.',
      happened_at: ago(14),
      reflection: {
        feeling: 'good',
        went_well: ['Clear story', 'Took feedback well'],
        try_next: ['Show the options I rejected'],
        note: '',
        made_ask: null,
        created_at: ago(14),
      },
    }),
  );
  s.moments!.push(
    moment(19, {
      kind: 'event',
      person_ids: [ids(13), ids(14)],
      title: 'Copy swap with Tomás and Aisha',
      note: 'Tomás rewrote two of Aisha’s case study intros live. Night and day.',
      happened_at: ago(10),
    }),
  );
  s.profile.learning = {
    goals: ['storytelling', 'product-discovery', 'interviewing', 'ai-prototyping'],
    saved: ['design-systems', 'mentorship'],
  };
  const fb = (summary: string, strengths: string[], improve: string[], next: string[]) => ({
    summary,
    strengths,
    improve,
    next,
  });
  s.practice_sessions!.push(
    session(
      4,
      'start-coffee-chat',
      58,
      [
        'Thanks so much for making time. I know your calendar is full, so I’d love to keep this to twenty minutes.',
        'I’m moving from operations into product design, and you made a similar jump. I’m curious what surprised you most.',
        'That’s really useful. How did you know you were ready to apply for design roles?',
      ],
      [
        'Hi! Nice to finally meet.',
        'Sure, what would you like to talk about?',
        'Honestly, how much of the job is writing and explaining decisions.',
        'When people started asking me for feedback on their flows.',
      ],
      fb(
        'A warm, focused opener that set a time limit and a topic.',
        ['You named the time you would take, which makes saying yes easy.'],
        ['Ask one follow-up on the surprise before moving on.'],
        ['Practise Asking thoughtful questions.'],
      ),
    ),
    session(
      5,
      'awkward-pause',
      49,
      [
        'Sorry, I lost my train of thought. What I meant to ask was how you balance research with shipping.',
        'That makes sense. Can I ask how you explain that trade-off to a PM?',
        'I like that. I’ll try framing my next case study that way.',
      ],
      [
        'So, yeah, that’s the research side.',
        '…',
        'We timebox it. Two weeks, then we ship the smallest version.',
        'I show them what we will learn and when.',
      ],
      fb(
        'You recovered from the pause by naming it and asking a clear question.',
        ['Naming the pause took the pressure off both of you.'],
        ['Pause a beat before filling the silence; it was not as long as it felt.'],
        ['Try Staying present again with a harder pause.'],
      ),
    ),
    session(
      6,
      'reach-out-to-mentor',
      42,
      [
        'Hi Mei, we met at Toronto Design Week. Your talk on crits stayed with me.',
        'I’m six months into moving into product design and I’d value twenty minutes of your perspective on building judgement.',
        'Would a short video call in the next two weeks work? Happy to fit your schedule.',
      ],
      [
        'Hi! Yes, I remember. Thanks for reaching out.',
        'What are you hoping to get from a chat?',
        'Sure, send me a couple of times.',
      ],
      fb(
        'A clear, specific ask with context about where you met.',
        [
          'You said exactly how long and what for.',
          'You referenced her talk, which shows real interest.',
        ],
        ['Offer two specific times to cut a round of email.'],
        ['Send the real message to Mei.'],
      ),
    ),
    session(
      7,
      'maintain-relationship',
      35,
      [
        'Hi Nina! I saw the news about your team’s dashboard launch. Congratulations.',
        'I’ve been learning SQL for the research side of design and thought of you. Your tip about window functions finally clicked.',
        'Would you be up for a coffee next month? My treat this time.',
      ],
      [
        'Thank you! It was a long few months.',
        'Ha, I’m glad it helped.',
        'Definitely. First week of next month?',
      ],
      fb(
        'A natural check-in that gave before it asked.',
        ['You opened with her news, not your request.', 'You told her how her advice helped.'],
        ['Mention one thing you would like to hear about from her.'],
        ['Set a reminder to check in with Nina every month.'],
      ),
    ),
    session(
      8,
      'introduce-yourself',
      28,
      [
        'I’m Alex, a product designer coming from six years in operations. I design onboarding and checkout flows and I’m looking for my first in-house role.',
        'Most recently I redesigned a checkout flow that cut support tickets by a third.',
        'I’d love to hear how your team runs design crits.',
      ],
      [
        'Great to meet you. Tell me about yourself.',
        'Nice. What have you been working on?',
        'Impressive. What can I help with?',
        'Happy to share. We run them weekly.',
      ],
      fb(
        'A sharper intro than your first try: design first, then the operations background.',
        ['You led with the headline.', 'You used one number to show impact.'],
        ['Keep the ask to one question.'],
        ['Try the two-sentence version in a real chat.'],
      ),
    ),
    session(
      9,
      'thoughtful-questions',
      21,
      [
        'You mentioned your team cut the roadmap in half last quarter. How did you decide what to drop?',
        'What did you tell the people whose projects were cut?',
        'If you did it again, what would you change about how you communicated it?',
      ],
      [
        'We cut the roadmap in half last quarter.',
        'We scored everything on impact and confidence.',
        'Honestly, we told them late. That was a mistake.',
        'Tell them first, before the doc goes out.',
      ],
      fb(
        'Each question built on the last answer and went one level deeper.',
        [
          'You followed the thread to the uncomfortable part.',
          'You asked what they would change, which invites honesty.',
        ],
        ['Share one thing from your own experience so it feels like a conversation.'],
        ['Bring this question style to your chat with Ben.'],
      ),
    ),
    session(
      10,
      'follow-up-after-meeting',
      14,
      [
        'Hi Mei, thank you for the crit on Thursday. Ravi’s question about the component choices made me rethink the second screen.',
        'I’ve reworked it and added the options I rejected. Would you be open to a quick look before the next crit?',
        'Thanks, I’ll send it Monday.',
      ],
      ['Glad you came!', 'Nice. Sure, send it over.', 'Sounds good.'],
      fb(
        'A specific follow-up that showed what you changed because of the crit.',
        ['You named who said what, which shows you listened.', 'You gave a day for the next step.'],
        ['Say what kind of feedback you want this time.'],
        ['Send Mei the reworked screen on Monday.'],
      ),
    ),
    session(
      11,
      'start-coffee-chat',
      7,
      [
        'Thanks for meeting, Ben. I read your post on hiring designers for AI products and had a couple of questions.',
        'You said prototyping matters more than polish. What does a good prototype look like in an interview?',
        'Would you be open to me sending you a prototype I’m building, once it works end to end?',
      ],
      [
        'Of course. Happy to help.',
        'Something rough that shows how you think about the model’s mistakes.',
        'Yes, I’d like that.',
      ],
      fb(
        'A confident opener tied to something Ben wrote, with a clear next step.',
        ['You did your homework and it showed.', 'You closed with an easy yes.'],
        ['Leave room for Ben to ask about you.'],
        ['Finish the prototype and send it to Ben.'],
      ),
    ),
    session(
      12,
      'reach-out-to-mentor',
      2,
      [
        'Hi Ravi, it was great meeting you at Mei’s crit. Your question about component choices was the most useful note I got.',
        'I’m building a small design system for my portfolio project. Could I ask you three questions about how Figma decides what becomes a component?',
        'A fifteen-minute call any time next week would be perfect.',
      ],
      ['Thanks Alex, glad it helped.', 'Sure, fire away.', 'Let’s do Wednesday.'],
      fb(
        'A short, specific ask that respects his time.',
        ['You said how many questions and how long.'],
        ['Include the three questions so he can think ahead.'],
        ['Prepare your three questions for Ravi.'],
      ),
    ),
  );
  const titles: Record<string, string> = {
    'introduce-yourself': 'Introduce yourself',
    'start-coffee-chat': 'Start a coffee chat',
    'thoughtful-questions': 'Ask thoughtful questions',
    'awkward-pause': 'Handle an awkward pause',
    'follow-up-after-meeting': 'Follow up after meeting',
    'reach-out-to-mentor': 'Reach out to a mentor',
    'maintain-relationship': 'Keep in touch',
  };
  for (const p of s.practice_sessions!)
    if (p.feedback && !p.feedback.score)
      p.feedback.score = scorePractice(p.turns, { title: titles[p.scenario_id] || '' });
}
