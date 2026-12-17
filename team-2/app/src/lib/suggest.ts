import type { ReminderPreset, Suggestion } from "./types";

// Rule-based stand-in for the AI. Used when no Gemini key is set, or when the AI call fails.
type Rule = {
  words: string[];
  step: string;
  reminder: ReminderPreset;
  reason: string;
};

const RULES: Rule[] = [
  { words: ["zine", "magazine", "booklet"], step: "Collect 5 photos or sketches for the first spread", reminder: "weekend", reason: "Gathering material is easier than starting a blank page" },
  { words: ["write", "essay", "blog", "story", "poem", "novel", "newsletter"], step: "Write a messy one-page outline, 20 minutes", reminder: "tonight", reason: "An outline turns a big piece into parts" },
  { words: ["draw", "paint", "sketch", "illustrat", "poster", "design", "logo"], step: "Make 3 thumbnail sketches, 20 minutes", reminder: "tonight", reason: "Small thumbnails make it safe to try ideas" },
  { words: ["learn", "study", "course", "language", "certif", "class", "exam"], step: "Find one beginner lesson and do the first 30 minutes", reminder: "tomorrow", reason: "One lesson is enough to see if you like it" },
  { words: ["app", "website", "site", "code", "prototype", "build", "game"], step: "Sketch the one screen it needs first", reminder: "weekend", reason: "One screen is a start you can finish in a sitting" },
  { words: ["knit", "sew", "crochet", "embroider", "craft", "yarn", "quilt"], step: "Pick a pattern and check you have the yarn", reminder: "weekend", reason: "Having the materials ready removes the first barrier" },
  { words: ["read", "book", "novel", "chapter"], step: "Read the first chapter", reminder: "tonight", reason: "A chapter fits in a tired evening" },
  { words: ["cook", "bake", "recipe", "meal", "bread"], step: "Choose one recipe and list the ingredients", reminder: "tomorrow", reason: "A shopping list makes it real" },
  { words: ["travel", "trip", "visit", "vacation", "hike"], step: "List 3 places and check one price", reminder: "weekend", reason: "One price check turns a dream into a plan" },
  { words: ["run", "gym", "yoga", "workout", "exercise", "swim", "fitness"], step: "Do one 20-minute session", reminder: "tomorrow", reason: "Twenty minutes is enough to start" },
  { words: ["gift", "birthday", "friend", "call", "email", "text", "mom", "dad"], step: "Send one message to get it started", reminder: "tonight", reason: "A single message takes two minutes" },
  { words: ["organize", "organise", "clean", "declutter", "room", "closet", "desk"], step: "Clear one shelf, 15 minutes", reminder: "tonight", reason: "One shelf is a finish line you can see" },
  { words: ["music", "song", "guitar", "piano", "sing", "beat"], step: "Play for 15 minutes and record a rough clip", reminder: "tonight", reason: "A rough clip is something to build on" },
  { words: ["photo", "film", "video", "camera", "shoot"], step: "Take 10 test shots on your next walk", reminder: "tomorrow", reason: "Test shots teach you what you want" },
  { words: ["garden", "plant", "flower", "grow"], step: "Buy one pot and one packet of seeds", reminder: "weekend", reason: "Starting small keeps it fun" },
];

const DEFAULT: Rule = {
  words: [],
  step: "Spend 20 minutes writing what 'done' looks like",
  reminder: "tonight",
  reason: "Knowing the finish line makes the first step clearer",
};

export function ruleSuggestion(text: string, existingSteps: string[] = []): Suggestion {
  const lower = text.toLowerCase();
  const done = new Set(existingSteps.map((s) => s.toLowerCase()));
  const matches = RULES.filter((r) => r.words.some((w) => lower.includes(w)));
  const rule = matches.find((r) => !done.has(r.step.toLowerCase())) ?? (done.has(DEFAULT.step.toLowerCase()) ? null : DEFAULT);

  let reminder: ReminderPreset = (rule ?? DEFAULT).reminder;
  if (/\bweekend|saturday|sunday\b/.test(lower)) reminder = "weekend";
  else if (/\btomorrow\b/.test(lower)) reminder = "tomorrow";
  else if (/\btonight|today\b/.test(lower)) reminder = "tonight";

  if (!rule) {
    return {
      step: "Do the next 20 minutes of the last step you finished",
      reminder,
      reason: "Momentum from the last step makes the next one easier",
      source: "rules",
    };
  }
  return { step: rule.step, reminder, reason: rule.reason, source: "rules" };
}

// A few small steps in order, for "Break it into small steps" when the AI isn't available.
// Starts with the matching rule's step, then general moves that fit most projects.
export function rulePlan(text: string): string[] {
  const lower = text.toLowerCase();
  const first = (RULES.find((r) => r.words.some((w) => lower.includes(w))) ?? DEFAULT).step;
  return [first, "List what else it needs, in 3 bullet points", "Spend 30 minutes on the next piece", "Show it to one person and ask for one note"];
}
