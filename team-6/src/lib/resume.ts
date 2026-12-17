import { z } from 'zod';
import { GOALS, INTERESTS, OFFERS, STAGES } from './circle';
import type { Prefs } from './types';

/**
 * Resume → profile. Pure functions, no model needed: pull a name, current role and company, a stage
 * guess, interests and offers from a plain-text resume, then write a short plan of first actions.
 * With a model configured, `/api/ai/resume` asks it to refine the same shape.
 */
export const resumeProfileSchema = z
  .object({
    name: z.string().max(120),
    headline: z.string().max(160),
    role: z.string().max(120),
    company: z.string().max(120),
    stage: z.string().max(60),
    interests: z.array(z.string().max(60)).max(8),
    offers: z.array(z.string().max(60)).max(6),
    goals: z.array(z.string().max(60)).max(4),
    skills: z.array(z.string().max(60)).max(12),
    summary: z.string().max(600),
    /** Companies and schools, newest first, for suggesting people to add. */
    orgs: z.array(z.string().max(120)).max(8),
  })
  .strict();
export type ResumeProfile = z.infer<typeof resumeProfileSchema>;

export type PlanItem = {
  id: string;
  title: string;
  body: string;
  href: string;
  icon: string;
  tint: 'indigo' | 'green' | 'blue' | 'pink' | 'orange' | 'purple' | 'teal' | 'yellow';
  done?: boolean;
};

const INTEREST_WORDS: Record<string, RegExp> = {
  Design:
    /\b(ux|ui|product design|designer|figma|wireframe|prototype|visual design|interaction)\b/i,
  Product: /\b(product manager|product management|roadmap|pm\b|prd|discovery|user stories)/i,
  Engineering:
    /\b(engineer|software|developer|typescript|javascript|python|react|java\b|backend|frontend|api)/i,
  'Data & AI': /\b(data|machine learning|ml\b|ai\b|analytics|sql|model|llm|statistics)/i,
  Marketing: /\b(marketing|growth|campaign|brand|seo|content strategy)/i,
  Finance: /\b(finance|financial|accounting|investment|banking|analyst)\b/i,
  Startups: /\b(startup|founder|co-founder|seed|venture|yc\b)/i,
  Climate: /\b(climate|sustainab|clean energy|carbon)/i,
  Health: /\b(health|clinical|medical|patient|hospital|biotech)/i,
  Research: /\b(research|study|interview|survey|usability|phd|thesis)/i,
  Content: /\b(writer|writing|editor|video|podcast|content)/i,
  Policy: /\b(policy|government|public sector|non-profit|nonprofit)/i,
  Gaming: /\b(game|gaming|unity|unreal)/i,
  Music: /\b(music|musician|audio)/i,
};
const OFFER_WORDS: Record<string, RegExp> = {
  'Portfolio feedback': /\b(portfolio|case stud)/i,
  'Resume review': /\b(hiring|recruit|interviewed candidates|hired)/i,
  'Mock interviews': /\b(interview)/i,
  'Coding help': /\b(engineer|developer|code)/i,
  Brainstorming: /\b(workshop|facilitat|ideation|brainstorm)/i,
  Mentoring: /\b(mentor|coach|taught|teaching|lead(er)?ship|managed a team)/i,
  'Sharing my story': /\b(speaker|talk|presented|panel)/i,
};
const SKILL_WORDS = [
  'Figma',
  'React',
  'TypeScript',
  'Python',
  'SQL',
  'User research',
  'Prototyping',
  'Design systems',
  'Roadmapping',
  'A/B testing',
  'Analytics',
  'Storytelling',
  'Public speaking',
  'Product strategy',
  'Project management',
  'Agile',
  'Accessibility',
  'Data visualisation',
  'Machine learning',
  'Leadership',
  'Mentoring',
  'Copywriting',
  'SEO',
  'Financial modelling',
];

export function analyseResume(text: string): ResumeProfile {
  const t = text.replace(/\r/g, '').trim();
  const lines = t
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const name = (
    lines.find((l) => /^[A-Z][a-zA-Z'’-]+(\s+[A-Z][a-zA-Z'’-]+){1,3}$/.test(l) && l.length < 50) ||
    ''
  ).trim();
  const roleLine =
    lines
      .slice(0, 12)
      .find(
        (l) =>
          /\b(designer|manager|engineer|developer|analyst|researcher|founder|student|intern|lead|director|consultant|specialist|coordinator|associate|marketer|writer)\b/i.test(
            l,
          ) &&
          l.length < 90 &&
          l !== name,
      ) || '';
  const [rolePart, companyPart] = roleLine.split(/\s(?:at|@|,|·|\||-|–)\s/);
  const role = (rolePart || '')
    .replace(/\s*\(.*?\)\s*/g, '')
    .trim()
    .slice(0, 120);
  const company = (companyPart || '').trim().slice(0, 120);
  const interests = Object.entries(INTEREST_WORDS)
    .map(([k, re]) => [k, (t.match(new RegExp(re.source, 'gi')) || []).length] as const)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k]) => k);
  const offers = Object.entries(OFFER_WORDS)
    .filter(([, re]) => re.test(t))
    .map(([k]) => k)
    .slice(0, 4);
  const skills = SKILL_WORDS.filter((w) =>
    new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\b`, 'i').test(t),
  ).slice(0, 10);
  const years = (t.match(/\b(20\d\d|19\d\d)\b/g) || []).map(Number);
  const span = years.length ? Math.max(...years) - Math.min(...years) : 0;
  const stage =
    /\b(student|undergraduate|bachelor|b\.?sc|b\.?a\.|expected graduation|gpa)\b/i.test(t) &&
    span <= 4
      ? 'Student'
      : /\b(founder|co-founder|my startup)\b/i.test(t)
        ? 'Building something'
        : /\b(freelance|contract|self-employed)\b/i.test(t)
          ? 'Freelancing'
          : /\b(transition|pivot|career change|moving into)\b/i.test(t)
            ? 'Switching fields'
            : span <= 2
              ? 'New grad'
              : 'Early career';
  const goals = [
    stage === 'Student' || stage === 'New grad'
      ? 'Land a role'
      : stage === 'Switching fields'
        ? 'Switch careers'
        : 'Grow in my field',
    'Find mentors',
    ...(stage === 'Building something' ? ['Find collaborators'] : []),
  ].slice(0, 3);
  const orgs = Array.from(
    new Set(
      (t.match(/\b(?:at|@)\s+([A-Z][\w&.'’-]*(?:\s+[A-Z][\w&.'’-]*){0,3})/g) || [])
        .map((m) => m.replace(/^(at|@)\s+/, '').trim())
        .filter((o) => o.length > 2 && o.length < 40),
    ),
  ).slice(0, 6);
  const headline =
    [role, company].filter(Boolean).join(' at ') ||
    (interests[0] ? `${interests[0]} ${stage.toLowerCase()}` : 'Professional');
  const summary =
    `${headline}. ${interests.length ? `Interested in ${interests.slice(0, 3).join(', ')}.` : ''} ${skills.length ? `Skills: ${skills.slice(0, 5).join(', ')}.` : ''}`.trim();
  return resumeProfileSchema.parse({
    name,
    headline,
    role,
    company,
    stage,
    interests,
    offers,
    goals,
    skills,
    summary,
    orgs,
  });
}

/** Map a resume profile onto onboarding prefs. Unknown labels are dropped. */
export function prefsFromResume(r: ResumeProfile): Prefs {
  const ok = (list: { label: string }[], xs: string[]) =>
    xs.filter((x) => list.some((l) => l.label === x));
  return {
    stage: STAGES.some((s) => s.label === r.stage) ? r.stage : 'Early career',
    goals: ok(GOALS, r.goals),
    interests: ok(INTERESTS, r.interests),
    offers: ok(OFFERS, r.offers),
    styles: ['Coffee', 'Video call'],
    rhythm: 2,
    open_to_new: true,
  };
}

/** The first things to do in Grid, specific to what the resume said. */
export function planFromResume(r: ResumeProfile, firstName: string): PlanItem[] {
  const items: PlanItem[] = [];
  const who = r.orgs[0] || r.company;
  items.push({
    id: 'plan:people',
    title: who
      ? `Add three people from ${who}`
      : 'Add the three people you talk to most about work',
    body: who
      ? `A manager, a peer and someone you helped. Grid builds your map from them.`
      : 'A mentor, a former colleague, a classmate. Three is enough to start.',
    href: '/app/connect?add=1',
    icon: 'UserPlus',
    tint: 'teal',
  });
  if (r.goals.includes('Switch careers') || r.stage === 'Switching fields')
    items.push({
      id: 'plan:switch',
      title: `Plan a chat with someone already in ${r.interests[0] || 'your target field'}`,
      body: 'An informational interview is the fastest way to learn how others made the jump.',
      href: '/app/chats/new',
      icon: 'MessagesSquare',
      tint: 'blue',
    });
  else if (r.goals.includes('Land a role'))
    items.push({
      id: 'plan:role',
      title: `Plan a chat with someone hiring for ${r.role || 'roles like yours'}`,
      body: 'Ask what a strong first portfolio or first project looks like to them.',
      href: '/app/chats/new',
      icon: 'MessagesSquare',
      tint: 'blue',
    });
  else
    items.push({
      id: 'plan:chat',
      title: 'Plan your first chat',
      body: `Pick someone you have not spoken to in a while and set one clear goal.`,
      href: '/app/chats/new',
      icon: 'MessagesSquare',
      tint: 'blue',
    });
  items.push({
    id: 'plan:practice',
    title: `Practise introducing yourself as ${r.headline.split(' at ')[0] || 'you'}`,
    body: 'Thirty seconds, in your own words. Grid gives feedback on your turns only.',
    href: '/app/learn?practice=introduce-yourself',
    icon: 'Mic',
    tint: 'purple',
  });
  const skill =
    r.interests.includes('Design') && r.interests.includes('Data & AI')
      ? 'ai-prototyping'
      : r.interests.includes('Product')
        ? 'product-discovery'
        : r.interests.includes('Data & AI')
          ? 'ai-product-workflows'
          : r.interests.includes('Startups')
            ? 'founder-fundamentals'
            : r.goals.includes('Find mentors')
              ? 'mentorship'
              : 'storytelling';
  items.push({
    id: `plan:skill`,
    title: 'Save one skill to work on',
    body: `Grid picked a starting point from your resume. You can change it any time.`,
    href: `/app/learn?skill=${skill}`,
    icon: 'Lightbulb',
    tint: 'yellow',
  });
  if (r.offers.length)
    items.push({
      id: 'plan:give',
      title: `Offer ${r.offers[0].toLowerCase()} to someone`,
      body: `Your resume suggests you can help here. Giving first makes every ask easier, ${firstName || 'friend'}.`,
      href: '/app/connect',
      icon: 'HandHeart',
      tint: 'pink',
    });
  return items.slice(0, 5);
}
