// Compares the team's calibration labels (labels/<name>.md, each a filled copy of template.md) and prints a
// Markdown report: everyone's label per output, how often people agree, and each output with its idea,
// Bloom's answer and everyone's reasons (disagreements marked) to discuss.
//   npx tsx evals/ai/calibration/compare.ts                 (from app/)
//   npx tsx evals/ai/calibration/compare.ts > report.md     (to keep it)
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

export type Label = "pass" | "needs edit" | "fail";
type Entry = { label: Label | null; raw: string; reason: string };

const LABELS: Label[] = ["pass", "needs edit", "fail"];
const TARGET = 90; // per cent agreement the team aims for (the handout's ~90%)

// Accepts the three labels with light variations, in English or Chinese
export function normalize(raw: string): Label | null {
  const s = raw.replace(/[*_`"'“”]/g, "").trim().toLowerCase().replace(/[\s_-]+/g, " ");
  if (!s) return null;
  if (["pass", "passed", "通过", "通過"].includes(s)) return "pass";
  if (["needs edit", "need edit", "needs edits", "edit", "can edit", "could edit", "needs editing", "需修改", "需要修改", "要修改"].includes(s)) return "needs edit";
  if (["fail", "failed", "不通过", "不通過", "失败", "失敗"].includes(s)) return "fail";
  return null;
}

// Item id → label and reason, from one filled sheet
export function parseSheet(text: string): Map<string, Entry> {
  const entries = new Map<string, Entry>();
  const body = text.split(/^## My open notes/m)[0];
  const parts = body.split(/^### (C\d{2})\s*$/m);
  for (let i = 1; i < parts.length; i += 2) {
    const block = parts[i + 1] ?? "";
    const raw = block.match(/^\s*-\s*Label:[ \t]*(.*)$/m)?.[1]?.trim() ?? "";
    const reason = block.match(/^\s*-\s*Reason:[ \t]*(.*)$/m)?.[1]?.trim() ?? "";
    entries.set(parts[i], { label: normalize(raw), raw, reason });
  }
  return entries;
}

// Item id → what was labelled (the idea and Bloom's answer), from the blank sheet
export function parseQuestions(template: string): Map<string, string> {
  const questions = new Map<string, string>();
  const parts = template.split(/^## My open notes/m)[0].split(/^### (C\d{2})\s*$/m);
  for (let i = 1; i < parts.length; i += 2) {
    const block = (parts[i + 1] ?? "").split(/^\s*-\s*Label:/m)[0].split(/^## /m)[0];
    questions.set(parts[i], block.trim());
  }
  return questions;
}

export function agreement(a: (Label | null)[], b: (Label | null)[]): { same: number; both: number } {
  let same = 0;
  let both = 0;
  a.forEach((x, i) => {
    const y = b[i];
    if (!x || !y) return;
    both++;
    if (x === y) same++;
  });
  return { same, both };
}

const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "–");
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ").trim();

function main() {
  const here = __dirname;
  const template = readFileSync(join(here, "template.md"), "utf8");
  const items = [...template.matchAll(/^### (C\d{2})\s*$/gm)].map((m) => m[1]);
  const questions = parseQuestions(template);
  const files = readdirSync(join(here, "labels")).filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md").sort();
  if (!files.length) {
    console.log("No filled sheets yet. Each person adds labels/<their-name>.md (a copy of template.md).");
    return;
  }
  const people = files.map((f) => basename(f, ".md"));
  const sheets = files.map((f) => parseSheet(readFileSync(join(here, "labels", f), "utf8")));
  const out: string[] = ["# Calibration report", "", `${people.length} people: ${people.join(", ")} · ${items.length} outputs`, ""];

  // Problems with a sheet: missing, unreadable or extra items
  const problems: string[] = [];
  sheets.forEach((sheet, p) => {
    const missing = items.filter((id) => !sheet.get(id)?.label);
    const unreadable = items.filter((id) => sheet.get(id)?.raw && !sheet.get(id)?.label).map((id) => `${id} ("${sheet.get(id)!.raw}")`);
    if (missing.length) problems.push(`- **${people[p]}**: ${missing.length} without a usable label (${missing.join(", ")})${unreadable.length ? `; not one of pass / needs edit / fail: ${unreadable.join(", ")}` : ""}`);
  });
  if (problems.length) out.push("## Not finished", "", ...problems, "");

  // Every label, item by item
  const byItem = items.map((id) => sheets.map((s) => s.get(id)?.label ?? null));
  const unanimous = byItem.filter((row) => row.every(Boolean) && new Set(row).size === 1).length;
  const complete = byItem.filter((row) => row.every(Boolean)).length;
  out.push("## Labels", "", `| Item | ${people.join(" | ")} | Agree |`, `|---|${people.map(() => "---").join("|")}|---|`);
  byItem.forEach((row, i) => {
    const agree = row.every(Boolean) ? (new Set(row).size === 1 ? "✓" : "✗") : "…";
    out.push(`| ${items[i]} | ${row.map((l) => l ?? " ").join(" | ")} | ${agree} |`);
  });
  out.push("");

  // How often people agree: all at once, then pair by pair
  out.push("## Agreement", "");
  out.push(`- **Everyone gave the same label:** ${unanimous} of ${complete} outputs that everyone labelled (${pct(unanimous, complete)}). Target: about ${TARGET}%.`);
  for (let a = 0; a < people.length; a++) {
    for (let b = a + 1; b < people.length; b++) {
      const { same, both } = agreement(byItem.map((r) => r[a]), byItem.map((r) => r[b]));
      out.push(`- ${people[a]} and ${people[b]}: ${same} of ${both} (${pct(same, both)})`);
    }
  }
  const totals = LABELS.map((l) => `${l} ${byItem.flat().filter((x) => x === l).length}`).join(" · ");
  out.push(`- All labels together: ${totals}`, "");

  // Each output: what was labelled, then everyone's label and reason. Disagreements are what to talk about.
  const split = items.filter((_, i) => new Set(byItem[i].filter(Boolean)).size > 1);
  out.push("## Disagreements to discuss", "", split.length ? split.join(", ") : "None.", "");
  out.push("## Each output", "");
  items.forEach((id, i) => {
    const agree = byItem[i].every(Boolean) ? (new Set(byItem[i]).size === 1 ? "everyone agrees" : "disagreement") : "not everyone labelled";
    out.push(`### ${id} · ${agree}`, "", questions.get(id) ?? "", "", "| Who | Label | Reason |", "|---|---|---|");
    sheets.forEach((s, p) => {
      const e = s.get(id);
      out.push(`| ${people[p]} | ${e?.label ?? "–"} | ${cell(e?.reason ?? "")} |`);
    });
    out.push("");
  });
  out.push("Settle each one by sharpening the definition of pass / needs edit / fail, not by voting. The domain owner makes the final call. The source of each output is in key.md.");
  console.log(out.join("\n"));
}

if (require.main === module) main();
