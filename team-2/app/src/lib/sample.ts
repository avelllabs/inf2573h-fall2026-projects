import type { BloomData, Idea, Material, Step } from "./types";

// A plant to draw outside the garden, such as on the landing page. A future "last watered" date keeps it from ever showing as resting.
const LATER = "2999-01-01T00:00:00.000Z";
export function samplePlant(id: string, color: Idea["color"], status: Idea["status"], steps: number, done: number) {
  const idea: Idea = { id, title: "", note: "", color, status, createdAt: LATER, lastWateredAt: LATER };
  const list: Step[] = Array.from({ length: steps }, (_, i) => ({
    id: `${id}-${i}`, ideaId: id, text: "", source: "you", createdAt: LATER, doneAt: i < done ? LATER : null,
  }));
  return { idea, steps: list };
}

// The demo garden: a few ideas at different stages, five steps for today (four to do, one done),
// a couple coming up, finished flowers, and one photo on the materials shelf.
export const DEMO_PHOTO = { id: "s-mat-cat", url: "/demo/cat.jpg", name: "cat-reference.jpg", ideaId: "s-cat" };

export function sampleData(now = new Date()): Pick<BloomData, "ideas" | "steps"> & { materials: Material[] } {
  const daysAgo = (n: number, hour = 10) => {
    const d = new Date(now);
    d.setDate(d.getDate() - n);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const today = (hour: number, minute = 0) => {
    const d = new Date(now);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };
  const inDays = (n: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + n);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };

  const ideas: Idea[] = [
    { id: "s-zine", title: "A tiny zine about my walks along the lake", note: "make a tiny zine about my walks along the lake, riso print maybe?", color: "cobalt", status: "growing", createdAt: daysAgo(9), lastWateredAt: daysAgo(1), flower: "lotus" },
    { id: "s-cat", title: "Paint a portrait series of my cat", note: "paint my cat in gouache, maybe 4 small portraits", color: "butter", status: "growing", createdAt: daysAgo(5), lastWateredAt: today(9) },
    { id: "s-riso", title: "Learn riso printing at the community studio", note: "learn to make riso prints at the community studio", color: "plum", status: "growing", createdAt: daysAgo(4), lastWateredAt: today(10), flower: "plum" },
    { id: "s-knit", title: "Knit a scarf for Mia's birthday", note: "knit mia a scarf before her birthday in november", color: "blush", status: "growing", createdAt: daysAgo(14), lastWateredAt: daysAgo(3) },
    { id: "s-site", title: "Personal portfolio website", note: "portfolio site with my design projects", color: "periwinkle", status: "growing", createdAt: daysAgo(3), lastWateredAt: daysAgo(3), flower: "orchid" },
    { id: "s-bread", title: "Bake sourdough from scratch", note: "learn sourdough", color: "butter", status: "bloomed", createdAt: daysAgo(40), lastWateredAt: daysAgo(14), finishedAt: daysAgo(14), finishNote: "First loaf came out flat but tasted great" },
    { id: "s-books", title: "Read 3 books by Ursula K. Le Guin", note: "le guin reading list", color: "plum", status: "bloomed", createdAt: daysAgo(60), lastWateredAt: daysAgo(20), finishedAt: daysAgo(20), finishNote: "The Dispossessed was the best one" },
    { id: "s-5k", title: "Run my first 5K", note: "run a 5k by the end of summer", color: "cobalt", status: "bloomed", createdAt: daysAgo(80), lastWateredAt: daysAgo(30), finishedAt: daysAgo(30), finishNote: "34 minutes, no walking" },
  ];

  const step = (id: string, ideaId: string, text: string, source: Step["source"], extra: Partial<Step> = {}): Step => ({
    id, ideaId, text, source, createdAt: daysAgo(5), remindAt: null, doneAt: null, notifiedAt: null, ...extra,
  });

  const steps: Step[] = [
    // Due today, still to do (one left over from yesterday)
    step("d1", "s-riso", "Email the studio about open hours", "you", { remindAt: today(12), createdAt: daysAgo(2) }),
    step("d2", "s-cat", "Take 5 reference photos in the afternoon light", "bloom", { remindAt: today(16), createdAt: daysAgo(1) }),
    step("d3", "s-zine", "Sketch the zine cover, 20 minutes", "you", { remindAt: today(19), createdAt: daysAgo(3) }),
    step("d6", "s-knit", "Cast on and knit 10 rows", "you", { remindAt: daysAgo(1, 21), createdAt: daysAgo(6) }),
    // Done today
    step("t1", "s-cat", "Buy a small sketchbook", "you", { remindAt: today(9), doneAt: today(9, 20) }),
    // Coming up and open
    step("u1", "s-knit", "Choose the yarn colour with Mia's sister", "you", { remindAt: inDays(1, 18) }),
    step("u2", "s-site", "Write a two-line bio", "bloom", { remindAt: inDays(3, 10) }),
    step("o1", "s-riso", "Design a two-colour postcard", "you", { createdAt: daysAgo(1) }),
    // Earlier progress, so plants have grown
    step("e1", "s-zine", "Collect 5 photos from this week's walks", "bloom", { doneAt: daysAgo(1) }),
    step("e2", "s-zine", "Walk the north path with a camera", "you", { doneAt: daysAgo(4) }),
    step("e3", "s-knit", "Pick a pattern and check I have the yarn", "bloom", { doneAt: daysAgo(9) }),
    step("e4", "s-cat", "Watch one gouache tutorial", "bloom", { doneAt: daysAgo(3) }),
    step("e5", "s-riso", "Find the studio's beginner workshop page", "bloom", { doneAt: daysAgo(2) }),
    ...[1, 2, 3, 4, 5, 6].map((n) => step(`sb${n}`, "s-bread", `Feeding day ${n}`, "you", { doneAt: daysAgo(20 - n) })),
    ...[1, 2, 3].map((n) => step(`sk${n}`, "s-books", `Finish book ${n}`, "you", { doneAt: daysAgo(30 - n * 3) })),
    ...["Run 2K without stopping", "Run 3K", "Run 4K", "Sign up for the race", "Race day"].map((t, n) => step(`sr${n}`, "s-5k", t, "you", { doneAt: daysAgo(60 - n * 7) })),
  ];

  // Reminders that are already past count as delivered, so loading the demo doesn't fire a burst of notes
  const nowIso = now.toISOString();
  steps.forEach((s) => {
    if (s.remindAt && s.remindAt <= nowIso) s.notifiedAt = nowIso;
  });

  const materials: Material[] = [
    { id: DEMO_PHOTO.id, ideaId: DEMO_PHOTO.ideaId, name: DEMO_PHOTO.name, type: "image/jpeg", size: 278671, createdAt: today(9, 30), tags: ["cat", "reference", "afternoon light"] },
  ];

  return { ideas, steps, materials };
}
