import { z } from 'zod';
export const prepSchema = z
  .object({
    objective: z.string().min(1).max(1200),
    why_this_person: z.string().max(1600),
    opener: z.string().max(1600),
    questions: z
      .array(z.object({ text: z.string().max(1000), why: z.string().max(1000) }))
      .min(1)
      .max(8),
    topics_to_avoid: z.array(z.string().max(600)).max(8),
    close_with_ask: z.string().max(1500),
    callbacks_to_last_chat: z.array(z.string().max(1200)).max(6),
  })
  .strict();
export const debriefSchema = z
  .object({
    summary: z.string().min(1).max(4000),
    takeaways: z.array(z.string().max(1600)).max(10),
    action_items: z
      .array(
        z.object({
          text: z.string().max(1200),
          owner: z.enum(['me', 'them']),
          due_hint: z.string().nullable(),
        }),
      )
      .max(12),
    follow_up_draft: z.string().max(5000),
    relationship_note: z.string().max(1800),
  })
  .strict();
export const memorySchema = z
  .object({ summary: z.string().max(2400), open_loops: z.array(z.string().max(1200)).max(15) })
  .strict();
export const reflectionSchema = z
  .object({
    score: z.number().int().min(1).max(5).nullable(),
    rationale: z.string().max(1200),
    evidence: z.string().max(1200).nullable(),
    tip: z.string().max(1200),
  })
  .strict();
export const scoresSchema = z
  .object({
    goal_clarity: reflectionSchema,
    question_quality: reflectionSchema,
    follow_through: reflectionSchema,
    continuity: reflectionSchema,
  })
  .strict();
export const followUpSchema = z
  .object({
    channel: z.enum(['email', 'linkedin', 'invite', 'text']),
    tone: z.enum(['warm', 'professional', 'brief']),
    close: z.enum(['update', 'meet', 'none']),
    include: z.array(z.string().max(120)).max(12),
    subject: z.string().max(300).optional(),
    sent_at: z.iso.datetime().nullable().optional(),
    sent_via: z.enum(['email', 'linkedin', 'invite', 'text']).nullable().optional(),
  })
  .strict();
export type FollowUp = z.infer<typeof followUpSchema>;
/** Who wrote each part of the prep plan: Grid's draft, Grid's draft you changed, or your own. */
export const prepOriginSchema = z
  .object({
    opener: z.enum(['ai', 'edited']),
    close: z.enum(['ai', 'edited']),
    questions: z.array(z.enum(['ai', 'edited', 'yours'])).max(8),
  })
  .strict();
export type PrepOrigin = z.infer<typeof prepOriginSchema>;
export type Prep = z.infer<typeof prepSchema>;
export type Debrief = z.infer<typeof debriefSchema>;
export type Memory = z.infer<typeof memorySchema>;
export type Scores = z.infer<typeof scoresSchema>;
/** Onboarding choices. They customize suggestions; they never leave the account. */
export const prefsSchema = z
  .object({
    stage: z.string().max(60),
    goals: z.array(z.string().max(60)).max(8),
    interests: z.array(z.string().max(60)).max(12),
    offers: z.array(z.string().max(60)).max(8),
    styles: z.array(z.string().max(60)).max(6),
    rhythm: z.number().int().min(1).max(8),
    open_to_new: z.boolean(),
  })
  .strict();
export type Prefs = z.infer<typeof prefsSchema>;
export type Profile = {
  id: string;
  name: string;
  background: string;
  goal: string;
  timezone: string;
  onboarded: boolean;
  prefs?: Prefs | null;
  /** Grid Insights the user dismissed or snoozed: insight id → ISO date it may return, or 'never'. */
  dismissed?: Record<string, string> | null;
  /** Skills the user chose to work on, and skills saved for later. Ids from the learning catalogue. */
  learning?: { goals: string[]; saved: string[] } | null;
  /** First actions Grid suggested after onboarding (from the resume, if one was dropped). */
  plan?:
    | {
        id: string;
        title: string;
        body: string;
        href: string;
        icon: string;
        tint: string;
        done?: boolean;
      }[]
    | null;
  /** Short resume-derived summary, used as context for prep, practice and Ask Grid. Never the raw file. */
  resume?: { headline: string; summary: string; skills: string[]; orgs: string[] } | null;
  /** Professional context the user chose to bring in, each item with where it came from. */
  professional?: ProfessionalItem[] | null;
  /** Where and when recommendations may reach the user. Missing means the defaults (no pushes, no digest). */
  engagement?: Partial<import('./engagement').EngagementPrefs> | null;
};
export const professionalFields = [
  'headline',
  'position',
  'education',
  'skill',
  'certification',
] as const;
export const professionalSources = [
  'linkedin-signin',
  'linkedin-export',
  'pasted',
  'manual',
] as const;
/**
 * One piece of imported professional context. It describes the user's own background only. It is
 * never read as a gap (a skill that is missing means nothing) and never as a relationship signal.
 */
export type ProfessionalItem = {
  id: string;
  field: (typeof professionalFields)[number];
  /** What the user sees and can edit, e.g. "Product designer at Shopify". */
  value: string;
  source: (typeof professionalSources)[number];
  /** The file or step it came from, e.g. "Skills.csv". */
  sourceDetail: string;
  importedAt: string;
};
export type Person = {
  id: string;
  user_id: string;
  name: string;
  role: string;
  company: string;
  met: string;
  notes: string;
  created_at: string;
  /** What they're into. Used to suggest intros between your people. */
  interests?: string[];
  /** What they told you they're looking for, in your words. */
  looking_for?: string;
  /** What they've offered or are known for, in your words. */
  can_help_with?: string;
  /** How often you'd like to be in touch, in days. Null means no reminder. */
  rhythm_days?: number | null;
  /** Facts from their public profile that the user pasted and chose to keep. Never looked up. */
  background?: BackgroundFact[];
  /** Their LinkedIn profile address, if the user added it. Used to open LinkedIn, nothing else. */
  linkedin_url?: string;
  /** You asked them for a chat. Set only when you say you sent it; Grid never sends anything. */
  ask?: Ask | null;
  /** A new role seen in a LinkedIn connections file you uploaded, kept when you updated them. */
  role_change?: RoleChange | null;
};
export const roleChangeSchema = z
  .object({
    from_role: z.string().max(200),
    from_company: z.string().max(200),
    to_role: z.string().max(200),
    to_company: z.string().max(200),
    seen_at: z.iso.datetime(),
    source: z.literal('linkedin-export'),
  })
  .strict();
export type RoleChange = z.infer<typeof roleChangeSchema>;
export const askChannels = ['invite', 'linkedin', 'email'] as const;
export const askStatuses = ['waiting', 'yes', 'declined'] as const;
export const askSchema = z
  .object({
    at: z.iso.datetime(),
    channel: z.enum(askChannels),
    status: z.enum(askStatuses),
    nudged_at: z.iso.datetime().nullable().optional(),
  })
  .strict();
export type Ask = z.infer<typeof askSchema>;
export const backgroundKinds = ['headline', 'role', 'education', 'skill'] as const;
export const backgroundSources = ['pasted-profile', 'linkedin-export', 'manual'] as const;
/**
 * One fact about another person's public career, kept only because the user pasted it and ticked
 * it. Every fact carries where it came from and when, and is shown with that provenance.
 */
export const backgroundFactSchema = z
  .object({
    id: z.string().min(1).max(60),
    kind: z.enum(backgroundKinds),
    text: z.string().trim().min(1).max(200),
    org: z.string().max(200).optional(),
    years: z.string().max(40).optional(),
    source: z.enum(backgroundSources),
    added_at: z.iso.datetime(),
  })
  .strict();
export type BackgroundFact = z.infer<typeof backgroundFactSchema>;
/** How a moment felt for you. It describes the experience, never the other person. */
export const feelings = ['tough', 'okay', 'good', 'great'] as const;
export type Feeling = (typeof feelings)[number];
export const reflectionInput = z
  .object({
    feeling: z.enum(feelings).nullable(),
    went_well: z.array(z.string().max(80)).max(10),
    try_next: z.array(z.string().max(80)).max(10),
    note: z.string().max(1200),
    made_ask: z.boolean().nullable(),
    created_at: z.iso.datetime(),
  })
  .strict();
export type Reflection = z.infer<typeof reflectionInput>;
export const momentKinds = ['win', 'intro', 'check_in', 'event', 'help'] as const;
export type MomentKind = (typeof momentKinds)[number];
export const introStatuses = ['idea', 'asked', 'connected', 'passed'] as const;
export type IntroStatus = (typeof introStatuses)[number];
/** A shared experience with one or more of your people. Chats are moments too, stored separately. */
export type Moment = {
  id: string;
  user_id: string;
  kind: MomentKind;
  person_ids: string[];
  title: string;
  note: string;
  happened_at: string;
  created_at: string;
  intro_status?: IntroStatus | null;
  reflection?: Reflection | null;
};
export type PersonMemory = {
  person_id: string;
  user_id: string;
  summary: string;
  open_loops: string[];
  edited: boolean;
  updated_at: string;
};
export const chatKinds = [
  'coffee',
  'mentorship',
  'networking',
  'informational',
  'check_in',
  'other',
] as const;
export type ChatKind = (typeof chatKinds)[number];
export const CHAT_KIND_LABEL: Record<ChatKind, string> = {
  coffee: 'Coffee chat',
  mentorship: 'Mentorship session',
  networking: 'Networking meeting',
  informational: 'Informational interview',
  check_in: 'Check-in',
  other: 'Conversation',
};
export type Chat = {
  id: string;
  user_id: string;
  person_id: string;
  /** What kind of conversation this is. Optional for records created before kinds existed. */
  kind?: ChatKind | null;
  goal: string;
  duration: number;
  nerves: string;
  scheduled_at: string | null;
  status: 'prepped' | 'debriefed';
  prep_json: Prep | null;
  debrief_json: Debrief | null;
  notes_raw: string;
  created_at: string;
  debriefed_at: string | null;
  checked_questions: string[];
  follow_up_sent: boolean;
  follow_up_draft_edit?: string | null;
  /** Board status you set by dragging the card (JPD-style). Null means Grid places it. */
  board_stage?: 'plan' | 'ready' | 'followup' | 'closed' | null;
  /** How the follow-up is written and where it went. Optional for records made before it existed. */
  follow_up?: FollowUp | null;
  /** Provenance of the prep plan's parts. Missing means all of it is Grid's draft. */
  prep_origin?: PrepOrigin | null;
  ai_mode?: 'mock' | 'live';
  reflection?: Reflection | null;
};
export type ActionItem = {
  id: string;
  user_id: string;
  person_id: string;
  chat_id: string;
  text: string;
  owner: 'me' | 'them';
  due_hint: string | null;
  due_at: string | null;
  done: boolean;
  completed_at: string | null;
};
export type ChatScore = { chat_id: string; user_id: string; scores: Scores; created_at: string };
export type Subscription = {
  user_id: string;
  plan: 'free' | 'pro';
  status: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  current_period_end: string | null;
};
/* ---------- Practice (Grow) ---------- */
export const practiceRoles = ['you', 'coach'] as const;
export const practiceTurn = z
  .object({ role: z.enum(practiceRoles), text: z.string().max(2000), at: z.iso.datetime() })
  .strict();
export type PracticeTurn = z.infer<typeof practiceTurn>;
/** Coach feedback after a practice session. Every point must refer to what the user actually said. */
export const practiceFeedbackSchema = z
  .object({
    summary: z.string().max(800),
    strengths: z.array(z.string().max(400)).max(5),
    improve: z.array(z.string().max(400)).max(5),
    next: z.array(z.string().max(200)).max(4),
    /** When the learner talked through preparing for something (an interview), concrete next steps. */
    prep: z
      .object({ for: z.string().max(80), steps: z.array(z.string().max(240)).max(5) })
      .strict()
      .nullable()
      .optional(),
    /** The rules-based score (see practice-score.ts). Null only when the learner said nothing. */
    score: z
      .object({
        overall: z.number().int().min(0).max(100),
        band: z.enum(['Getting started', 'Developing', 'Solid', 'Strong']),
        criteria: z
          .array(
            z
              .object({
                id: z.enum(['professional', 'on_topic', 'thorough', 'structure', 'engaged']),
                label: z.string().max(60),
                score: z.number().int().min(1).max(5),
                why: z.string().max(300),
                quote: z.string().max(300).nullable(),
              })
              .strict(),
          )
          .max(5),
        steps: z.array(z.string().max(240)).max(5),
        /** Set when the practice was too short for a fair score. */
        note: z.string().max(240).nullable().optional(),
      })
      .strict()
      .nullable()
      .optional(),
    /** Observations tied to the learner's own words. `quote` must appear in that turn. */
    moments: z
      .array(
        z
          .object({
            turn: z.number().int().min(0).max(60),
            quote: z.string().max(300),
            note: z.string().max(300),
            kind: z.enum(['noticed', 'harder']).default('noticed'),
          })
          .strict(),
      )
      .max(5)
      .optional(),
    /** What the learner chose to focus on before starting, if anything. */
    focus: z.string().max(200).nullable().optional(),
    /** The learner's own view, recorded after the session. Only what they choose to keep. */
    self: z
      .object({
        feeling: z.enum(['rough', 'okay', 'good']).nullable(),
        /** The learner's own answer to "did you get to try it?" for their chosen intention. */
        tried: z.enum(['yes', 'partly', 'not-yet']).nullable().optional(),
        keep: z.array(z.string().max(200)).max(4),
        note: z.string().max(600),
      })
      .strict()
      .nullable()
      .optional(),
    /** Observations the learner said did not fit. Kept so the record shows they disagreed. */
    disputed: z.array(z.number().int()).max(5).optional(),
  })
  .strict();
export type PracticeFeedback = z.infer<typeof practiceFeedbackSchema>;
/** The coach's next line in a roleplay, plus an optional private nudge for the learner. */
export const practiceReplySchema = z
  .object({ reply: z.string().min(1).max(1200), hint: z.string().max(300).nullable() })
  .strict();
export type PracticeReply = z.infer<typeof practiceReplySchema>;
export type PracticeSession = {
  id: string;
  user_id: string;
  scenario_id: string;
  /** Optional links so a session can be found from a conversation or a person. */
  chat_id?: string | null;
  person_id?: string | null;
  turns: PracticeTurn[];
  feedback: PracticeFeedback | null;
  status: 'active' | 'completed';
  created_at: string;
  completed_at: string | null;
};
export type Workspace = {
  profile: Profile;
  people: Person[];
  chats: Chat[];
  action_items: ActionItem[];
  person_memory: PersonMemory[];
  chat_scores: ChatScore[];
  subscription: Subscription;
  chat_usage?: { chat_id: string; user_id: string; created_at: string }[];
  moments?: Moment[];
  practice_sessions?: PracticeSession[];
};
