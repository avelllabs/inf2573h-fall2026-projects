import { pickFlower } from "../flower-kinds";
import { clampName, PETAL_COLORS, titleFrom } from "../garden-model";
import { byOrder, todaysSteps } from "../today";
import type { BloomData, Idea, IdeaStatus, Material, Step } from "../types";

// What someone's own AI assistant (Claude, ChatGPT and others) can do with their garden through the Bloom connector.
// Each tool is a plain function of the garden, so it's tested without a server. Nothing here deletes anything: the
// assistant can read, plant, add steps, change a step and tick it off, and the person stays in charge of the rest.

export type ToolContext = { now: Date; newId: () => string; random: () => number };
// `data` is the changed garden, when the tool changed it
export type ToolOutcome = { text: string; data?: BloomData };

export class ToolInputError extends Error {}

type Schema = Record<string, unknown>;
export type BloomTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Schema;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
  run: (args: Record<string, unknown>, garden: BloomData, ctx: ToolContext) => ToolOutcome;
};

const NOTE_MAX = 2000;
const STEP_MAX = 200;
const STEPS_AT_ONCE = 10;
export const DEFAULT_TIME_ZONE = "America/Toronto";

// MARK: Reading arguments

function text(args: Record<string, unknown>, key: string, max: number, required: true): string;
function text(args: Record<string, unknown>, key: string, max: number, required?: false): string | undefined;
function text(args: Record<string, unknown>, key: string, max: number, required = false): string | undefined {
  const value = args[key];
  if (value === undefined || value === null || (typeof value === "string" && !value.trim())) {
    if (required) throw new ToolInputError(`"${key}" is required.`);
    return undefined;
  }
  if (typeof value !== "string") throw new ToolInputError(`"${key}" must be text.`);
  const clean = value.trim();
  if (clean.length > max) throw new ToolInputError(`"${key}" is too long (at most ${max} characters).`);
  return clean;
}

// A moment with its time zone, e.g. 2026-11-20T09:00:00-05:00. Without an offset the server's own clock would guess.
function moment(value: unknown, key: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string" || !/([zZ]|[+-]\d\d:?\d\d)$/.test(value.trim()) || Number.isNaN(Date.parse(value))) {
    throw new ToolInputError(`"${key}" must be a date and time with its offset, like 2026-11-20T09:00:00-05:00.`);
  }
  return new Date(value).toISOString();
}

function zone(args: Record<string, unknown>): string {
  const tz = typeof args.timezone === "string" && args.timezone.trim() ? args.timezone.trim() : DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  } catch {
    throw new ToolInputError(`"${tz}" isn't a time zone. Use one like America/Toronto.`);
  }
  return tz;
}

// "YYYY-MM-DD" in the person's time zone
export function dayIn(timeZone: string) {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return (d: Date) => format.format(d);
}

function newSteps(args: Record<string, unknown>): { text: string; remindAt: string | null }[] {
  const list = args.steps;
  if (list === undefined) return [];
  if (!Array.isArray(list)) throw new ToolInputError(`"steps" must be a list.`);
  if (list.length > STEPS_AT_ONCE) throw new ToolInputError(`Add at most ${STEPS_AT_ONCE} steps at a time.`);
  return list.map((item, i) => {
    const entry = typeof item === "string" ? { text: item } : item;
    if (!entry || typeof entry !== "object") throw new ToolInputError(`Step ${i + 1} must have "text".`);
    const record = entry as Record<string, unknown>;
    return { text: text(record, "text", STEP_MAX, true), remindAt: moment(record.remind_at, "remind_at") ?? null };
  });
}

// MARK: What the assistant sees

const ordered = (steps: Step[]) => [...steps].sort((a, b) => byOrder(a, b) || (a.createdAt < b.createdAt ? -1 : 1));

function stepView(s: Step) {
  return {
    id: s.id,
    text: s.text,
    done: Boolean(s.doneAt),
    ...(s.doneAt ? { done_at: s.doneAt } : {}),
    remind_at: s.remindAt ?? null,
    written_by: s.via === "connector" ? "assistant" : s.source === "bloom" ? "Bloom" : "the person",
  };
}

function stepWithIdea(s: Step, ideas: Map<string, Idea>) {
  return { ...stepView(s), idea_id: s.ideaId, idea: ideas.get(s.ideaId)?.title ?? "" };
}

function ideaSummary(idea: Idea, steps: Step[]) {
  const mine = ordered(steps.filter((s) => s.ideaId === idea.id));
  const next = mine.find((s) => !s.doneAt);
  return {
    id: idea.id,
    title: idea.title,
    status: idea.status,
    planted_at: idea.createdAt,
    last_watered_at: idea.lastWateredAt,
    ...(idea.finishedAt ? { finished_at: idea.finishedAt } : {}),
    steps_done: mine.filter((s) => s.doneAt).length,
    steps_open: mine.filter((s) => !s.doneAt).length,
    next_step: next ? { id: next.id, text: next.text, remind_at: next.remindAt ?? null } : null,
  };
}

function materialView(m: Material) {
  return {
    id: m.id,
    name: m.name,
    kind: m.kind ?? "file",
    type: m.type,
    added_at: m.createdAt,
    ...(m.tags?.length ? { tags: m.tags } : {}),
    // A note's text, or a voice memo's transcript. Files themselves stay in Bloom.
    ...(m.note ? { text: m.note } : {}),
  };
}

const json = (value: unknown) => JSON.stringify(value, null, 2);

function findIdea(garden: BloomData, id: string): Idea {
  const idea = garden.ideas.find((i) => i.id === id);
  if (!idea) throw new ToolInputError(`No idea with id "${id}". Call list_ideas to see the ideas and their ids.`);
  return idea;
}

function findStep(garden: BloomData, id: string): Step {
  const step = garden.steps.find((s) => s.id === id);
  if (!step) throw new ToolInputError(`No step with id "${id}". Call get_idea or get_today to see steps and their ids.`);
  return step;
}

// Steps added together keep the order they were given in: a millisecond apart, as in the app
function makeSteps(ideaId: string, drafts: { text: string; remindAt: string | null }[], ctx: ToolContext): Step[] {
  return drafts.map((d, i) => ({
    id: ctx.newId(),
    ideaId,
    text: d.text,
    source: "you",
    createdAt: new Date(ctx.now.getTime() + i).toISOString(),
    remindAt: d.remindAt,
    doneAt: null,
    notifiedAt: null,
    via: "connector",
  }));
}

const STEP_LIST_SCHEMA = {
  type: "array",
  maxItems: STEPS_AT_ONCE,
  description: "Small, concrete steps in the order to do them. Each one should take 30 minutes or less.",
  items: {
    type: "object",
    properties: {
      text: { type: "string", maxLength: STEP_MAX, description: "One action, starting with a verb" },
      remind_at: { type: "string", description: "Optional reminder: a date and time with its offset, e.g. 2026-11-20T09:00:00-05:00" },
    },
    required: ["text"],
    additionalProperties: false,
  },
};

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

// MARK: The tools

export const TOOLS: BloomTool[] = [
  {
    name: "get_today",
    title: "Today's steps",
    description: "The person's steps for today in Bloom: due today (or overdue), done today, open steps with no date, and what's coming up. Start here when they ask what to do today.",
    inputSchema: {
      type: "object",
      properties: { timezone: { type: "string", description: `The person's IANA time zone, e.g. America/Toronto (default ${DEFAULT_TIME_ZONE})` } },
      additionalProperties: false,
    },
    annotations: READ,
    run(args, garden, ctx) {
      const tz = zone(args);
      const ideas = new Map(garden.ideas.map((i) => [i.id, i]));
      const { due, doneToday, open, upcoming } = todaysSteps(garden, ctx.now, dayIn(tz));
      return {
        text: json({
          today: dayIn(tz)(ctx.now),
          time_zone: tz,
          due: due.map((s) => stepWithIdea(s, ideas)),
          done_today: doneToday.map((s) => stepWithIdea(s, ideas)),
          no_date: open.slice(0, 10).map((s) => stepWithIdea(s, ideas)),
          coming_up: upcoming.slice(0, 10).map((s) => stepWithIdea(s, ideas)),
        }),
      };
    },
  },
  {
    name: "list_ideas",
    title: "List ideas",
    description: "The person's ideas in Bloom, newest first, each with its progress and next step. Growing ideas are the ones in progress; bloomed ones are finished; composted ones were let go.",
    inputSchema: {
      type: "object",
      properties: { status: { type: "string", enum: ["growing", "bloomed", "composted", "all"], description: "Which ideas to list (default growing)" } },
      additionalProperties: false,
    },
    annotations: READ,
    run(args, garden) {
      const status = (typeof args.status === "string" ? args.status : "growing") as IdeaStatus | "all";
      if (!["growing", "bloomed", "composted", "all"].includes(status)) throw new ToolInputError(`"status" must be growing, bloomed, composted or all.`);
      const ideas = garden.ideas
        .filter((i) => status === "all" || i.status === status)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      return { text: json({ count: ideas.length, ideas: ideas.map((i) => ideaSummary(i, garden.steps)) }) };
    },
  },
  {
    name: "get_idea",
    title: "Open an idea",
    description: "One idea in full: its note, all its steps in order (with ids for complete_step and update_step) and the materials filed under it, including the text of notes and voice memo transcripts.",
    inputSchema: {
      type: "object",
      properties: { idea_id: { type: "string", description: "The idea's id, from list_ideas or get_today" } },
      required: ["idea_id"],
      additionalProperties: false,
    },
    annotations: READ,
    run(args, garden) {
      const idea = findIdea(garden, text(args, "idea_id", 100, true));
      return {
        text: json({
          ...ideaSummary(idea, garden.steps),
          note: idea.note,
          ...(idea.finishNote ? { finish_note: idea.finishNote } : {}),
          steps: ordered(garden.steps.filter((s) => s.ideaId === idea.id)).map(stepView),
          materials: garden.materials.filter((m) => m.ideaId === idea.id).map(materialView),
        }),
      };
    },
  },
  {
    name: "plant_idea",
    title: "Plant an idea",
    description: "Plants a new idea in the person's Bloom garden, optionally with its first small steps. Use the person's own words for the note. Ask before planting if they haven't said they want it in Bloom.",
    inputSchema: {
      type: "object",
      properties: {
        note: { type: "string", maxLength: NOTE_MAX, description: "The idea in the person's words. Its first line becomes the name unless a title is given." },
        title: { type: "string", maxLength: 50, description: "Optional short name (50 characters at most)" },
        steps: STEP_LIST_SCHEMA,
      },
      required: ["note"],
      additionalProperties: false,
    },
    annotations: WRITE,
    run(args, garden, ctx) {
      const note = text(args, "note", NOTE_MAX, true);
      const title = text(args, "title", 200);
      const drafts = newSteps(args);
      const now = ctx.now.toISOString();
      const idea: Idea = {
        id: ctx.newId(),
        title: title ? clampName(title) : titleFrom(note),
        note,
        color: PETAL_COLORS[Math.floor(ctx.random() * PETAL_COLORS.length)],
        status: "growing",
        createdAt: now,
        lastWateredAt: now,
        via: "connector",
        flower: pickFlower(garden.ideas, ctx.random),
      };
      const steps = makeSteps(idea.id, drafts, ctx);
      return {
        text: json({ planted: ideaSummary(idea, steps), steps: steps.map(stepView) }),
        data: { ...garden, ideas: [idea, ...garden.ideas], steps: [...garden.steps, ...steps] },
      };
    },
  },
  {
    name: "add_steps",
    title: "Add steps to an idea",
    description: "Adds small steps to a growing idea, after its existing ones. Check get_idea first so nothing is repeated.",
    inputSchema: {
      type: "object",
      properties: { idea_id: { type: "string", description: "The idea's id" }, steps: { ...STEP_LIST_SCHEMA, minItems: 1 } },
      required: ["idea_id", "steps"],
      additionalProperties: false,
    },
    annotations: WRITE,
    run(args, garden, ctx) {
      const idea = findIdea(garden, text(args, "idea_id", 100, true));
      if (idea.status !== "growing") throw new ToolInputError(`"${idea.title}" has ${idea.status === "bloomed" ? "bloomed" : "been let go"}, so it doesn't take new steps. Plant a new idea instead.`);
      const drafts = newSteps(args);
      if (!drafts.length) throw new ToolInputError(`Give at least one step.`);
      const steps = makeSteps(idea.id, drafts, ctx);
      return {
        text: json({ idea: idea.title, added: steps.map(stepView) }),
        data: { ...garden, steps: [...garden.steps, ...steps] },
      };
    },
  },
  {
    name: "complete_step",
    title: "Tick a step done",
    description: "Marks a step done (which waters its idea in Bloom), or back to not done with done: false.",
    inputSchema: {
      type: "object",
      properties: {
        step_id: { type: "string", description: "The step's id" },
        done: { type: "boolean", description: "true to tick it done (default), false to undo" },
      },
      required: ["step_id"],
      additionalProperties: false,
    },
    annotations: { ...WRITE, idempotentHint: true },
    run(args, garden, ctx) {
      const step = findStep(garden, text(args, "step_id", 100, true));
      const done = args.done === undefined ? true : args.done;
      if (typeof done !== "boolean") throw new ToolInputError(`"done" must be true or false.`);
      if (Boolean(step.doneAt) === done) return { text: json({ unchanged: true, step: stepView(step) }) };
      const now = ctx.now.toISOString();
      const changed: Step = { ...step, doneAt: done ? now : null };
      return {
        text: json({ step: stepView(changed), ...(done ? { watered: garden.ideas.find((i) => i.id === step.ideaId)?.title ?? "" } : {}) }),
        data: {
          ...garden,
          steps: garden.steps.map((s) => (s.id === step.id ? changed : s)),
          // Finishing a step waters its idea, as in the app
          ideas: done ? garden.ideas.map((i) => (i.id === step.ideaId ? { ...i, lastWateredAt: now } : i)) : garden.ideas,
        },
      };
    },
  },
  {
    name: "update_step",
    title: "Change a step",
    description: "Rewords a step, or sets or clears its reminder (remind_at: null clears it).",
    inputSchema: {
      type: "object",
      properties: {
        step_id: { type: "string", description: "The step's id" },
        text: { type: "string", maxLength: STEP_MAX, description: "New wording" },
        remind_at: { type: ["string", "null"], description: "A date and time with its offset, e.g. 2026-11-20T09:00:00-05:00, or null to clear" },
      },
      required: ["step_id"],
      additionalProperties: false,
    },
    annotations: { ...WRITE, idempotentHint: true },
    run(args, garden) {
      const step = findStep(garden, text(args, "step_id", 100, true));
      const wording = text(args, "text", STEP_MAX);
      const remindAt = moment(args.remind_at, "remind_at");
      if (wording === undefined && remindAt === undefined) throw new ToolInputError(`Give new "text", a "remind_at", or both.`);
      // A changed reminder rings again, even if the old one already went off
      const changed: Step = {
        ...step,
        ...(wording !== undefined ? { text: wording } : {}),
        ...(remindAt !== undefined ? { remindAt, notifiedAt: null } : {}),
      };
      return { text: json({ step: stepView(changed) }), data: { ...garden, steps: garden.steps.map((s) => (s.id === step.id ? changed : s)) } };
    },
  },
];

export function findTool(name: string): BloomTool | undefined {
  return TOOLS.find((t) => t.name === name);
}
