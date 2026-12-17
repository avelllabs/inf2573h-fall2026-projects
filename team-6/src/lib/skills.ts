import { completedSessions, scenarioById } from './practice';
import { skillById } from './learning';
import type { Workspace } from './types';

/**
 * Skills are the currency of Grid. You earn them by doing the work (practising, debriefing,
 * reflecting, showing up for people) and they are shown on your public profile. More Skills mean
 * Grid recommends you to more people, ranks you higher in Discover, and gives Grid Insights more
 * to work with. Everything here is derived from what you have already recorded; nothing is stored.
 */

export type SkillSource = {
  id: string;
  label: string;
  icon: string;
  /** Skills earned per unit of this activity. */
  each: number;
  count: number;
  total: number;
  hint: string;
  href: string;
};

export type Tier = {
  id: 'starter' | 'connector' | 'builder' | 'mentor' | 'luminary';
  label: string;
  /** Skills needed to reach this tier. */
  at: number;
  /** How much further your profile travels compared with Starter. */
  reach: number;
  perks: string[];
};

export const TIERS: Tier[] = [
  {
    id: 'starter',
    label: 'Starter',
    at: 0,
    reach: 1,
    perks: ['Your profile appears in Discover', 'Weekly Grid Insights'],
  },
  {
    id: 'connector',
    label: 'Connector',
    at: 15,
    reach: 1.5,
    perks: [
      'Recommended to 1.5× more people',
      'Grid Insights read your practice feedback',
      'Mutual-interest matches surface first',
    ],
  },
  {
    id: 'builder',
    label: 'Builder',
    at: 40,
    reach: 2.5,
    perks: [
      'Recommended to 2.5× more people',
      'Intro suggestions between your people',
      'Opportunities matched to your Skills',
    ],
  },
  {
    id: 'mentor',
    label: 'Mentor',
    at: 90,
    reach: 4,
    perks: [
      'Recommended to 4× more people',
      'Shown to people looking for a mentor',
      'Grid drafts outreach in your voice',
    ],
  },
  {
    id: 'luminary',
    label: 'Luminary',
    at: 180,
    reach: 6,
    perks: [
      'Recommended to 6× more people',
      'Featured in Discover for your interests',
      'Early access to new Grid AI features',
    ],
  },
];

export function skillSources(w: Workspace): SkillSource[] {
  const sessions = completedSessions(w);
  const debriefs = w.chats.filter((c) => c.status === 'debriefed');
  const reflections =
    w.chats.filter((c) => c.reflection).length +
    (w.moments || []).filter((m) => m.reflection).length;
  const followUps = debriefs.filter((c) => c.follow_up_sent).length;
  const intros = (w.moments || []).filter((m) => m.kind === 'intro').length;
  const moments = (w.moments || []).length - intros;
  const goals = (w.profile.learning?.goals || []).filter(skillById).length;
  const scenarios = new Set(sessions.map((s) => scenarioById(s.scenario_id)?.skill).filter(Boolean))
    .size;
  const rows: Omit<SkillSource, 'total'>[] = [
    {
      id: 'practice',
      icon: 'Mic',
      label: 'Practice sessions',
      each: 4,
      count: sessions.length,
      hint: 'Rehearse a conversation with Grid',
      href: '/app/learn?tab=practice',
    },
    {
      id: 'skill-areas',
      icon: 'Sparkles',
      label: 'Skill areas practised',
      each: 6,
      count: scenarios,
      hint: 'Try a scenario in a new area',
      href: '/app/learn?tab=practice',
    },
    {
      id: 'debriefs',
      icon: 'MessageCircle',
      label: 'Conversations debriefed',
      each: 3,
      count: debriefs.length,
      hint: 'Debrief a chat within a day',
      href: '/app/chats/new?mode=debrief',
    },
    {
      id: 'follow-ups',
      icon: 'Send',
      label: 'Follow-ups sent',
      each: 2,
      count: followUps,
      hint: 'Send the thank-you Grid drafted',
      href: '/app/engage',
    },
    {
      id: 'reflections',
      icon: 'PenTool',
      label: 'Reflections written',
      each: 2,
      count: reflections,
      hint: 'Reflect on what you would do differently',
      href: '/app/engage?view=past',
    },
    {
      id: 'intros',
      icon: 'Link',
      label: 'Introductions made',
      each: 5,
      count: intros,
      hint: 'Connect two people who should meet',
      href: '/app?compose=intro',
    },
    {
      id: 'moments',
      icon: 'PartyPopper',
      label: 'Moments recorded',
      each: 1,
      count: Math.max(0, moments),
      hint: 'Record a win, check-in or event',
      href: '/app?compose=win',
    },
    {
      id: 'people',
      icon: 'Users',
      label: 'People in your network',
      each: 1,
      count: w.people.length,
      hint: 'Add someone you met this week',
      href: '/app/connect?add=1',
    },
    {
      id: 'goals',
      icon: 'Lightbulb',
      label: 'Learning goals chosen',
      each: 2,
      count: goals,
      hint: 'Pick a skill to work on',
      href: '/app/learn?tab=skills',
    },
  ];
  return rows.map((r) => ({ ...r, total: r.each * r.count }));
}

export type SkillSummary = {
  total: number;
  tier: Tier;
  next: Tier | null;
  /** 0..1 progress from the current tier to the next. */
  progress: number;
  toNext: number;
  sources: SkillSource[];
  /** The cheapest next thing to do for more Skills. */
  suggestion: SkillSource;
};

export function skillSummary(w: Workspace): SkillSummary {
  const sources = skillSources(w);
  const total = sources.reduce((n, s) => n + s.total, 0);
  const tier = [...TIERS].reverse().find((t) => total >= t.at) || TIERS[0];
  const next = TIERS[TIERS.indexOf(tier) + 1] || null;
  const progress = next ? Math.min(1, (total - tier.at) / (next.at - tier.at)) : 1;
  // Suggest the activity with the biggest payoff that you have done least.
  const suggestion =
    [...sources].sort((a, b) => a.count - b.count || b.each - a.each)[0] || sources[0];
  return { total, tier, next, progress, toNext: next ? next.at - total : 0, sources, suggestion };
}

/** How many more people a profile at this tier is shown to, as a short string. */
export const reachLabel = (t: Tier) => (t.reach === 1 ? 'Standard reach' : `${t.reach}× reach`);
