// The blocks on the home page. People choose which ones show and in what order, like phone widgets.
export type HomeModuleId = "garden" | "steps" | "calendar" | "upcoming" | "resting" | "morning";
export type HomeModule = { id: HomeModuleId; on: boolean };

export const HOME_MODULES: { id: HomeModuleId; name: string; blurb: string; wide?: boolean }[] = [
  { id: "garden", name: "Your garden", blurb: "The ideas you're growing, as flowers.", wide: true },
  { id: "steps", name: "Today's steps", blurb: "What's due today, with a link to Growing." },
  { id: "calendar", name: "Calendar", blurb: "This month, with days that have steps marked." },
  { id: "upcoming", name: "Coming up", blurb: "The next few reminders." },
  { id: "resting", name: "Resting ideas", blurb: "Ideas you haven't touched for a week." },
  { id: "morning", name: "Morning note", blurb: "When your daily list arrives, with a preview." },
];

// Steps live on their own page now, so the home page starts with the garden and the step list off
export const DEFAULT_HOME: HomeModule[] = HOME_MODULES.map((m) => ({ id: m.id, on: m.id !== "steps" }));

// Keeps the saved order, drops unknown blocks and adds any new ones at the end
export function normalizeHome(saved?: HomeModule[] | null): HomeModule[] {
  const known = new Set(HOME_MODULES.map((m) => m.id));
  const kept = (saved ?? []).filter((m) => known.has(m.id));
  const missing = DEFAULT_HOME.filter((d) => !kept.some((m) => m.id === d.id));
  return kept.length ? [...kept, ...missing] : DEFAULT_HOME;
}

export const IDEA_NAME_MAX = 50;
