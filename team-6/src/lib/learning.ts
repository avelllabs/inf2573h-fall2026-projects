import type { Profile, Workspace } from './types';
import { completedSessions, scenarioById, SCENARIOS } from './practice';

/**
 * Learning catalogue for Grow. Skills are matched to the user's interests, goals and stage, and
 * every recommendation says why it was suggested. Resources are evergreen, official or well-known
 * starting points with no dates or claims about trends; they are labelled as such in the UI.
 */
export type Resource = {
  title: string;
  url: string;
  source: string;
  kind: 'docs' | 'course' | 'guide' | 'community' | 'video';
};
export type Skill = {
  id: string;
  title: string;
  blurb: string;
  /** Matches against prefs.interests, prefs.goals, prefs.stage, and the user's free-text goal. */
  tags: string[];
  resources: Resource[];
  /** Practice scenarios that exercise this skill. */
  practice?: string[];
};

export const SKILLS: Skill[] = [
  {
    id: 'ai-prototyping',
    title: 'AI-assisted prototyping',
    blurb:
      'Use coding assistants to turn a design idea into a working prototype you can put in front of people the same day.',
    tags: [
      'Design',
      'Product',
      'Data & AI',
      'Startups',
      'Building something',
      'Switch careers',
      'Land a role',
    ],
    resources: [
      {
        title: 'Claude Code documentation',
        url: 'https://docs.anthropic.com/en/docs/claude-code/overview',
        source: 'Anthropic',
        kind: 'docs',
      },
      { title: 'Prototyping with v0', url: 'https://v0.dev/docs', source: 'Vercel', kind: 'docs' },
      {
        title: 'Figma Make',
        url: 'https://help.figma.com/hc/en-us/sections/30495020832407-Figma-Make',
        source: 'Figma',
        kind: 'guide',
      },
    ],
  },
  {
    id: 'product-discovery',
    title: 'Product discovery',
    blurb:
      'Find out what is worth building before you build it: interviews, assumption mapping, and small tests.',
    tags: ['Product', 'Design', 'Startups', 'Research', 'Switch careers', 'Grow in my field'],
    resources: [
      {
        title: 'Continuous Discovery Habits (book and resources)',
        url: 'https://www.producttalk.org/',
        source: 'Product Talk',
        kind: 'guide',
      },
      {
        title: 'Opportunity Solution Trees',
        url: 'https://www.producttalk.org/opportunity-solution-tree/',
        source: 'Product Talk',
        kind: 'guide',
      },
    ],
    practice: ['thoughtful-questions'],
  },
  {
    id: 'user-research',
    title: 'User research',
    blurb:
      'Plan and run interviews that produce evidence instead of opinions, then synthesise what you heard.',
    tags: ['Design', 'Research', 'Product', 'Health', 'Policy', 'Student', 'Early career'],
    resources: [
      {
        title: 'Nielsen Norman Group articles on user interviews',
        url: 'https://www.nngroup.com/topic/interviewing-users/',
        source: 'NN/g',
        kind: 'guide',
      },
      {
        title: 'Interviewing Users (Steve Portigal)',
        url: 'https://rosenfeldmedia.com/books/interviewing-users-second-edition/',
        source: 'Rosenfeld Media',
        kind: 'guide',
      },
    ],
    practice: ['thoughtful-questions'],
  },
  {
    id: 'design-systems',
    title: 'Design systems',
    blurb: 'Build and document components that scale across a product and a team.',
    tags: ['Design', 'Engineering', 'Grow in my field', 'Early career'],
    resources: [
      {
        title: 'Material Design guidelines',
        url: 'https://m3.material.io/',
        source: 'Google',
        kind: 'docs',
      },
      {
        title: 'Design Systems Handbook',
        url: 'https://www.designbetter.co/design-systems-handbook',
        source: 'InVision',
        kind: 'guide',
      },
    ],
  },
  {
    id: 'storytelling',
    title: 'Communication and storytelling',
    blurb:
      'Explain your work and your decisions so people remember them: in a portfolio review, a standup, or a coffee chat.',
    tags: [
      'Design',
      'Product',
      'Marketing',
      'Content',
      'Land a role',
      'Find mentors',
      'New grad',
      'Student',
      'Switching fields',
    ],
    resources: [
      {
        title: 'How to give a great design presentation',
        url: 'https://www.nngroup.com/articles/presenting-design-work/',
        source: 'NN/g',
        kind: 'guide',
      },
      {
        title: 'Storytelling for product people',
        url: 'https://www.lennysnewsletter.com/',
        source: 'Lenny Rachitsky',
        kind: 'guide',
      },
    ],
    practice: ['introduce-yourself'],
  },
  {
    id: 'ai-product-workflows',
    title: 'AI product design workflows',
    blurb:
      'Designing for products where the model is part of the interface: uncertainty, feedback loops, and trust.',
    tags: ['Data & AI', 'Design', 'Product', 'Engineering'],
    resources: [
      {
        title: 'People + AI Guidebook',
        url: 'https://pair.withgoogle.com/guidebook/',
        source: 'Google PAIR',
        kind: 'guide',
      },
      {
        title: 'Human Interface Guidelines: Machine Learning',
        url: 'https://developer.apple.com/design/human-interface-guidelines/machine-learning',
        source: 'Apple',
        kind: 'docs',
      },
      {
        title: 'Building effective agents',
        url: 'https://www.anthropic.com/research/building-effective-agents',
        source: 'Anthropic',
        kind: 'guide',
      },
    ],
  },
  {
    id: 'data-literacy',
    title: 'Data literacy for product work',
    blurb: 'Read a dashboard, define a metric, and know when a number is lying to you.',
    tags: ['Data & AI', 'Product', 'Finance', 'Marketing', 'Research'],
    resources: [
      {
        title: 'Google Data Analytics Professional Certificate',
        url: 'https://www.coursera.org/professional-certificates/google-data-analytics',
        source: 'Coursera',
        kind: 'course',
      },
      {
        title: 'Amplitude: The North Star Playbook',
        url: 'https://amplitude.com/north-star',
        source: 'Amplitude',
        kind: 'guide',
      },
    ],
  },
  {
    id: 'technical-fluency',
    title: 'Technical fluency',
    blurb:
      'Enough engineering vocabulary to have a real conversation with the people who build the thing.',
    tags: ['Product', 'Design', 'Engineering', 'Switching fields', 'Switch careers'],
    resources: [
      {
        title: 'CS50: Introduction to Computer Science',
        url: 'https://cs50.harvard.edu/x/',
        source: 'Harvard',
        kind: 'course',
      },
      {
        title: 'MDN Web Docs learning area',
        url: 'https://developer.mozilla.org/en-US/docs/Learn',
        source: 'Mozilla',
        kind: 'docs',
      },
    ],
  },
  {
    id: 'founder-fundamentals',
    title: 'Founder fundamentals',
    blurb: 'Talking to users, pricing, and telling a clear story about why now.',
    tags: ['Startups', 'Building something', 'Find collaborators', 'Finance'],
    resources: [
      {
        title: 'Y Combinator Startup Library',
        url: 'https://www.ycombinator.com/library',
        source: 'Y Combinator',
        kind: 'guide',
      },
      {
        title: 'The Mom Test',
        url: 'https://www.momtestbook.com/',
        source: 'Rob Fitzpatrick',
        kind: 'guide',
      },
    ],
    practice: ['thoughtful-questions', 'reach-out-to-mentor'],
  },
  {
    id: 'mentorship',
    title: 'Finding and keeping a mentor',
    blurb: 'How to ask, what to bring, and how to make it worth their time.',
    tags: ['Find mentors', 'Student', 'New grad', 'Early career', 'Switching fields'],
    resources: [
      {
        title: 'How to find a mentor',
        url: 'https://hbr.org/2021/01/how-to-find-a-mentor',
        source: 'Harvard Business Review',
        kind: 'guide',
      },
    ],
    practice: ['reach-out-to-mentor', 'maintain-relationship'],
  },
  {
    id: 'interviewing',
    title: 'Interviewing with confidence',
    blurb:
      'Structure your answers, tell your story, and ask the questions that make you memorable.',
    tags: ['Land a role', 'New grad', 'Student', 'Switch careers', 'Switching fields'],
    resources: [
      {
        title: 'Big Interview free resources',
        url: 'https://resources.biginterview.com/',
        source: 'Big Interview',
        kind: 'guide',
      },
    ],
    practice: ['introduce-yourself', 'thoughtful-questions'],
  },
  {
    id: 'community-building',
    title: 'Building a community',
    blurb: 'Start small, host something regular, and make it easy for people to bring a friend.',
    tags: ['Build community', 'Give back', 'Events', 'Find collaborators'],
    resources: [
      {
        title: 'The Art of Gathering (Priya Parker)',
        url: 'https://www.priyaparker.com/book-art-of-gathering',
        source: 'Priya Parker',
        kind: 'guide',
      },
      {
        title: 'Get Together: how to build a community with your people',
        url: 'https://gettogetherbook.com/',
        source: 'People & Company',
        kind: 'guide',
      },
    ],
    practice: ['maintain-relationship'],
  },
];

export const skillById = (id: string) => SKILLS.find((s) => s.id === id);

export type Recommendation = { skill: Skill; score: number; why: string; matched: string[] };

/** Rank skills for this profile. Every recommendation returns the tags that caused it. */
export function recommendSkills(profile: Profile, limit = 6): Recommendation[] {
  const prefs = profile.prefs;
  const interests = new Set(prefs?.interests || []);
  const goals = new Set(prefs?.goals || []);
  const stage = prefs?.stage || '';
  const freeText = `${profile.goal} ${profile.background}`.toLowerCase();
  const chosen = new Set(profile.learning?.goals || []);
  return SKILLS.map((skill) => {
    const matched: string[] = [];
    let score = 0;
    for (const t of skill.tags) {
      if (interests.has(t)) {
        score += 3;
        matched.push(t);
      } else if (goals.has(t)) {
        score += 2;
        matched.push(t);
      } else if (t === stage) {
        score += 1;
        matched.push(t);
      }
    }
    for (const w of skill.title.toLowerCase().split(/\W+/))
      if (w.length > 3 && freeText.includes(w)) score += 1;
    if (chosen.has(skill.id)) score += 0.5;
    const why = matched.length
      ? `Suggested because you chose ${list(matched.slice(0, 3))}.`
      : 'A common foundation. Add interests in Settings for sharper suggestions.';
    return { skill, score, why, matched };
  })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Scenarios for a skill, or the full list in a sensible order. */
export function scenariosForSkill(skillId: string) {
  const ids = skillById(skillId)?.practice || [];
  return ids.map(scenarioById).filter(Boolean) as typeof SCENARIOS;
}

/**
 * Career opportunities. There is no live events source connected, so this returns evergreen starting
 * points (programmes, communities, learning hubs) rather than dated events. `live` is always false here;
 * the UI must say so. Wire a real source by replacing this function and returning `live: true` with dates.
 */
export type Opportunity = {
  title: string;
  org: string;
  url: string;
  type: 'programme' | 'community' | 'learning hub' | 'newsletter';
  tags: string[];
};
const OPPORTUNITIES: Opportunity[] = [
  {
    title: 'Google Developer Groups',
    org: 'Google',
    url: 'https://developers.google.com/community/gdg',
    type: 'community',
    tags: ['Engineering', 'Data & AI', 'Build community'],
  },
  {
    title: 'Anthropic Academy',
    org: 'Anthropic',
    url: 'https://www.anthropic.com/learn',
    type: 'learning hub',
    tags: ['Data & AI', 'Engineering', 'Product', 'Design'],
  },
  {
    title: 'Figma Community events',
    org: 'Figma',
    url: 'https://www.figma.com/community/events',
    type: 'community',
    tags: ['Design', 'Product'],
  },
  {
    title: 'Interaction Design Foundation courses',
    org: 'IxDF',
    url: 'https://www.interaction-design.org/courses',
    type: 'learning hub',
    tags: ['Design', 'Research', 'Switching fields', 'Student'],
  },
  {
    title: 'Product School free resources',
    org: 'Product School',
    url: 'https://productschool.com/free-product-management-resources',
    type: 'learning hub',
    tags: ['Product', 'Switch careers', 'Land a role'],
  },
  {
    title: 'Y Combinator Startup School',
    org: 'Y Combinator',
    url: 'https://www.startupschool.org/',
    type: 'programme',
    tags: ['Startups', 'Building something', 'Find collaborators'],
  },
  {
    title: 'Google UX Design Professional Certificate',
    org: 'Coursera',
    url: 'https://www.coursera.org/professional-certificates/google-ux-design',
    type: 'programme',
    tags: ['Design', 'Switching fields', 'Switch careers', 'Student'],
  },
  {
    title: 'Lenny’s Newsletter',
    org: 'Lenny Rachitsky',
    url: 'https://www.lennysnewsletter.com/',
    type: 'newsletter',
    tags: ['Product', 'Startups', 'Grow in my field'],
  },
  {
    title: 'ADPList mentorship',
    org: 'ADPList',
    url: 'https://adplist.org/',
    type: 'community',
    tags: ['Find mentors', 'Design', 'Product', 'New grad', 'Student'],
  },
  {
    title: 'Climatebase',
    org: 'Climatebase',
    url: 'https://climatebase.org/',
    type: 'community',
    tags: ['Climate', 'Land a role'],
  },
  {
    title: 'Kaggle Learn',
    org: 'Kaggle',
    url: 'https://www.kaggle.com/learn',
    type: 'learning hub',
    tags: ['Data & AI', 'Research', 'Engineering'],
  },
];
export function opportunitiesFor(
  profile: Profile,
  limit = 5,
): { live: false; items: (Opportunity & { why: string })[] } {
  const tags = new Set([
    ...(profile.prefs?.interests || []),
    ...(profile.prefs?.goals || []),
    profile.prefs?.stage || '',
  ]);
  const items = OPPORTUNITIES.map((o) => {
    const matched = o.tags.filter((t) => tags.has(t));
    return {
      ...o,
      score: matched.length,
      why: matched.length ? `Matches ${list(matched.slice(0, 2))}.` : 'General starting point.',
    };
  })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return { live: false, items };
}

/** A progress summary that measures practice and reflection, not activity volume. */
export function learningProgress(w: Workspace) {
  const sessions = completedSessions(w);
  const skills = new Map<string, number>();
  for (const s of sessions) {
    const sc = scenarioById(s.scenario_id);
    const skill =
      sc?.skill || (s.scenario_id.startsWith('chat:') ? 'Opening a conversation' : 'Practice');
    skills.set(skill, (skills.get(skill) || 0) + 1);
  }
  const goals = (w.profile.learning?.goals || []).map(skillById).filter(Boolean) as Skill[];
  const debriefs = w.chats.filter((c) => c.status === 'debriefed').length;
  const reflections =
    w.chats.filter((c) => c.reflection).length +
    (w.moments || []).filter((m) => m.reflection).length;
  return {
    sessions,
    skills: Array.from(skills, ([skill, n]) => ({ skill, n })),
    goals,
    debriefs,
    reflections,
  };
}

function list(items: string[]) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}
