"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SortableSteps } from "@/components/SortableSteps";
import { StepRow } from "@/components/StepRow";
import { daysSince, formatWhen, inSentence } from "@/lib/dates";
import { todaysSteps, useBloom } from "@/lib/store";
import type { Step } from "@/lib/types";

type Sort = "mine" | "date" | "urgency";
const SORT_KEY = "bloom:v1:growing-sort";
const SORTS: { id: Sort; label: string; hint: string }[] = [
  { id: "mine", label: "My order", hint: "Drag the dotted grip to put steps in your own order." },
  { id: "date", label: "Date", hint: "Earliest reminder first. Steps without one, newest first." },
  { id: "urgency", label: "Urgency", hint: "Ideas that have gone longest without water come first." },
];

const at = (iso?: string | null) => (iso ? new Date(iso).getTime() : Infinity);
// Earliest reminder first; steps with no reminder go last, newest first
const byDate = (a: Step, b: Step) => at(a.remindAt) - at(b.remindAt) || (a.createdAt < b.createdAt ? 1 : -1);

// Growing: every step across every growing idea, today, coming up, whenever, and recently done
export default function GrowingPage() {
  const { data, loadSample } = useBloom();
  const [sort, setSort] = useState<Sort>("mine");
  const now = new Date();
  const { due, doneToday, open, upcoming } = todaysSteps(data, now);
  const ideaById = new Map(data.ideas.map((i) => [i.id, i]));
  const live = new Set(data.ideas.filter((i) => i.status === "growing").map((i) => i.id));
  const earlierDone = data.steps
    .filter((s) => live.has(s.ideaId) && s.doneAt && !doneToday.some((d) => d.id === s.id))
    .sort((a, b) => (a.doneAt! < b.doneAt! ? 1 : -1))
    .slice(0, 20);
  const total = due.length + upcoming.length + open.length;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SORT_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore the last sort after mount
      if (saved === "date" || saved === "urgency" || saved === "mine") setSort(saved);
    } catch {}
  }, []);

  function chooseSort(next: Sort) {
    setSort(next);
    try {
      localStorage.setItem(SORT_KEY, next);
    } catch {}
  }

  // Urgency: the idea that has gone longest without water first, then the earliest reminder
  const dry = (s: Step) => daysSince(ideaById.get(s.ideaId)?.lastWateredAt ?? s.createdAt, now);
  const byUrgency = (a: Step, b: Step) => dry(b) - dry(a) || byDate(a, b);
  const sorted = (list: Step[]) => (sort === "date" ? [...list].sort(byDate) : sort === "urgency" ? [...list].sort(byUrgency) : list);
  const note = (s: Step) => {
    if (sort !== "urgency") return undefined;
    const d = dry(s);
    return { text: d === 0 ? "Watered today" : `${d} ${d === 1 ? "day" : "days"} without water`, warn: d >= 5 };
  };
  const row = (s: Step) => <StepRow key={s.id} step={s} idea={ideaById.get(s.ideaId)} showIdea note={note(s)} />;

  return (
    <div className="page steps-page">
      <header className="page-head">
        <p className="eyebrow">{total} open {total === 1 ? "step" : "steps"}</p>
        <h1 className="display-sm">Growing</h1>
        <p className="sub">Every small step across your ideas. Tick one to water its plant.</p>
      </header>

      {data.ideas.length === 0 ? (
        <div className="card empty big-empty">
          <p className="hand big">No steps yet.</p>
          <p className="sub">Plant an idea and choose its smallest next step.</p>
          <div className="row center">
            <Link href="/new" className="btn btn-dark">Plant an idea</Link>
            <button type="button" className="btn btn-ghost" onClick={() => loadSample()}>Load the demo garden</button>
          </div>
        </div>
      ) : (
        <>
          {total > 1 && (
            <div className="sort-bar">
              <span className="filter-label" id="sort-label">Sort</span>
              <div className="segmented small" role="radiogroup" aria-labelledby="sort-label" aria-describedby="sort-hint">
                {SORTS.map((o) => (
                  <button key={o.id} type="button" role="radio" aria-checked={sort === o.id} className={sort === o.id ? "on" : ""} onClick={() => chooseSort(o.id)}>
                    {o.label}
                  </button>
                ))}
              </div>
              <p className="meta" id="sort-hint">{SORTS.find((o) => o.id === sort)!.hint}</p>
            </div>
          )}

          <section className="card paper-card" aria-labelledby="today-h">
            <div className="card-head">
              <h2 id="today-h" className="section-title">Today&apos;s small steps</h2>
              {due.length + doneToday.length > 0 && <span className="count">{doneToday.length} of {due.length + doneToday.length} done</span>}
            </div>
            {due.length + doneToday.length === 0 ? (
              <p className="sub empty-line">
                {upcoming.length ? `Nothing due today. Your next step comes back ${inSentence(formatWhen(upcoming[0].remindAt!))}.` : "Nothing due today. Pick one from below whenever you like."}
              </p>
            ) : sort === "mine" ? (
              <SortableSteps
                steps={due}
                label="Today's small steps"
                renderRow={(s, drag) => <StepRow key={s.id} step={s} idea={ideaById.get(s.ideaId)} showIdea drag={drag} />}
                tail={doneToday.map((s) => <StepRow key={s.id} step={s} idea={ideaById.get(s.ideaId)} showIdea />)}
              />
            ) : (
              <ul className="steps">
                {sorted(due).map(row)}
                {doneToday.map((s) => <StepRow key={s.id} step={s} idea={ideaById.get(s.ideaId)} showIdea />)}
              </ul>
            )}
          </section>

          {upcoming.length > 0 && (
            <section className="card" aria-labelledby="up-h">
              <div className="card-head">
                <h2 id="up-h" className="section-title">Coming up</h2>
                <span className="count">{upcoming.length}</span>
              </div>
              <ul className="steps">
                {sorted(upcoming).map((s) => <StepRow key={s.id} step={s} idea={ideaById.get(s.ideaId)} showIdea editable note={note(s)} />)}
              </ul>
            </section>
          )}

          {open.length > 0 && (
            <section className="card" aria-labelledby="open-h">
              <div className="card-head">
                <h2 id="open-h" className="section-title">Whenever you&apos;re ready</h2>
                <span className="count">{open.length}</span>
              </div>
              {sort === "mine" ? (
                <SortableSteps
                  steps={open}
                  label="Whenever you're ready"
                  renderRow={(s, drag) => <StepRow key={s.id} step={s} idea={ideaById.get(s.ideaId)} showIdea drag={drag} />}
                />
              ) : (
                <ul className="steps">{sorted(open).map(row)}</ul>
              )}
            </section>
          )}

          {earlierDone.length > 0 && (
            <details className="card done-steps">
              <summary className="section-title">Done earlier <span className="count">{earlierDone.length}</span></summary>
              <ul className="steps">
                {earlierDone.map((s) => <StepRow key={s.id} step={s} idea={ideaById.get(s.ideaId)} showIdea />)}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
