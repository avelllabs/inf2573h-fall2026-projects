import type { HomeModule } from "./home";

export type IdeaStatus = "growing" | "bloomed" | "composted";

export type Idea = {
  id: string;
  title: string;
  note: string;
  color: PetalColor;
  status: IdeaStatus;
  createdAt: string;
  lastWateredAt: string;
  finishedAt?: string | null;
  finishNote?: string | null;
  via?: AddedVia;
  // The kind of flower it grows, picked when it's planted (see flower-kinds.ts). Older ideas don't have one.
  flower?: string;
};

// Set on ideas and steps added from the person's own AI assistant through the Bloom connector (MCP)
export type AddedVia = "connector";

// "bloom" = suggested by Bloom and accepted by the user; "you" = written by the user
export type StepSource = "bloom" | "you";
// For a step Bloom suggested: the AI (Gemini) or the built-in rules that stand in without a key
export type SuggestedBy = "gemini" | "rules";

export type Step = {
  id: string;
  ideaId: string;
  text: string;
  source: StepSource;
  createdAt: string;
  remindAt?: string | null;
  doneAt?: string | null;
  notifiedAt?: string | null;
  order?: number; // set when the person drags steps into their own order
  suggestedBy?: SuggestedBy; // only on suggested steps; older ones don't say
  via?: AddedVia;
};

export type Material = {
  id: string;
  ideaId?: string | null;
  name: string;
  type: string;
  size: number;
  createdAt: string;
  tags?: string[];
  // file: an uploaded image, PDF or audio file · voice: a memo recorded in Bloom · note: text only
  kind?: "file" | "voice" | "note";
  note?: string;
  duration?: number; // seconds, for voice memos
};

export type Settings = {
  morningEnabled: boolean;
  morningTime: string; // "HH:MM"
  lastMorningShown?: string | null; // "YYYY-MM-DD"
  home?: HomeModule[]; // which blocks show on the home page, in order
  aiCredits?: AiCredits; // AI breakdowns used this month
  soundOff?: boolean; // sound effects are on unless this is set
  notifyAsked?: boolean; // Bloom has already asked about notifications once
  cheered?: string[]; // flowers this person has cheered in a team garden
  teamGarden?: TeamGarden;
};

export type AiCredits = { month: string; used: number }; // month is "YYYY-MM"

// A garden grown with friends. A prototype for now: it lives in this person's own garden, and invites aren't sent.
// host: who runs the garden; missing or "You" when this account started it (the iPhone app sets "A friend" on a joined garden)
export type TeamGarden = { name: string; startedAt: string; invited: string[]; ideaIds: string[]; host?: string };

// Details shown on the profile page. Stored with the garden, in this browser.
export type Account = {
  avatar?: string | null; // a small JPEG as a data URL
  email?: string;
  joinedAt?: string;
};

export type Profile = {
  id: string;
  name: string;
  cloud?: boolean;
};

export type BloomData = {
  ideas: Idea[];
  steps: Step[];
  materials: Material[];
  settings: Settings;
  account?: Account;
};

export type PetalColor = "cobalt" | "blush" | "periwinkle" | "plum" | "butter";

export type ReminderPreset = "tonight" | "tomorrow" | "weekend";

export type Suggestion = {
  step: string;
  reminder: ReminderPreset;
  reason: string;
  source: "gemini" | "rules";
};

// A project broken into a few small steps, in the order to do them
export type Plan = {
  steps: string[];
  source: "gemini" | "rules";
};

/** The breakdown's other answer, only when the caller allows it: one question before any steps */
export type Clarify = {
  needs_more: true;
  question: string;
  source: "gemini";
};
