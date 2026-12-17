"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { dayKey } from "@/lib/dates";
import type { Idea, Step } from "@/lib/types";

type Props = { steps: Step[]; ideas: Idea[]; now?: Date };

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

// A small month calendar for the top of Today. A ring marks days with steps planned, a dot marks days a step was done.
// Click a day to see its steps. On phones it shows just this week.
export function MiniCalendar({ steps, ideas, now = new Date() }: Props) {
  const today = dayKey(now);
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [picked, setPicked] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const ideaById = useMemo(() => new Map(ideas.map((i) => [i.id, i])), [ideas]);
  const byDay = useMemo(() => {
    const map = new Map<string, { planned: Step[]; done: Step[] }>();
    const live = (s: Step) => ideaById.get(s.ideaId)?.status !== "composted";
    const add = (key: string, kind: "planned" | "done", s: Step) => {
      if (!map.has(key)) map.set(key, { planned: [], done: [] });
      map.get(key)![kind].push(s);
    };
    for (const s of steps) {
      if (!live(s)) continue;
      if (s.doneAt) add(dayKey(new Date(s.doneAt)), "done", s);
      else if (s.remindAt) add(dayKey(new Date(s.remindAt)), "planned", s);
    }
    return map;
  }, [steps, ideaById]);

  // Close the day list on Escape or a click outside
  useEffect(() => {
    if (!picked) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPicked(null);
    const onClick = (e: MouseEvent) => !boxRef.current?.contains(e.target as Node) && setPicked(null);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, [picked]);

  const weeks: Date[][] = [];
  const start = new Date(month);
  start.setDate(1 - start.getDay());
  for (let w = 0; w < 6; w++) {
    const week: Date[] = [];
    for (let d = 0; d < 7; d++) {
      week.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + d));
    }
    if (w > 3 && week[0].getMonth() !== month.getMonth()) break;
    weeks.push(week);
  }

  const shift = (n: number) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
    setPicked(null);
  };
  const title = month.toLocaleDateString([], { month: "long", year: "numeric" });
  const pickedDay = picked ? byDay.get(picked) : undefined;
  const pickedLabel = picked ? new Date(`${picked}T12:00`).toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" }) : "";
  const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  return (
    <div className="cal" ref={boxRef}>
      <div className="cal-head">
        <button type="button" className="cal-nav" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
        <span className="cal-title" aria-live="polite">{title}</span>
        <button type="button" className="cal-nav" onClick={() => shift(1)} aria-label="Next month">›</button>
      </div>
      <table className="cal-grid">
        <thead>
          <tr>{WEEKDAYS.map((d, i) => <th key={i} scope="col" abbr={["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][i]}>{d}</th>)}</tr>
        </thead>
        <tbody>
          {weeks.map((week, w) => {
            const thisWeek = week.some((d) => dayKey(d) === today);
            return (
              <tr key={w} className={thisWeek ? "cal-this-week" : undefined}>
                {week.map((d) => {
                  const key = dayKey(d);
                  const info = byDay.get(key);
                  const outside = d.getMonth() !== month.getMonth();
                  const parts = [
                    d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }),
                    info?.planned.length ? `${info.planned.length} planned` : "",
                    info?.done.length ? `${info.done.length} done` : "",
                  ].filter(Boolean);
                  return (
                    <td key={key}>
                      <button
                        type="button"
                        className={`cal-day ${key === today ? "is-today" : ""} ${outside ? "is-outside" : ""} ${picked === key ? "is-picked" : ""}`}
                        onClick={() => setPicked(picked === key ? null : key)}
                        aria-label={parts.join(", ")}
                        aria-pressed={picked === key}
                      >
                        {d.getDate()}
                        <span className="cal-marks" aria-hidden="true">
                          {info?.planned.length ? <i className="cal-planned" /> : null}
                          {info?.done.length ? <i className="cal-done" /> : null}
                        </span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {picked && (
        <div className="cal-pop" role="region" aria-label={pickedLabel} aria-live="polite">
          <p className="cal-pop-title">{pickedLabel}</p>
          {!pickedDay ? (
            <p className="fine">Nothing planned. A free day.</p>
          ) : (
            <ul className="cal-list">
              {pickedDay.planned.map((s) => (
                <li key={s.id}>
                  <span className="cal-when">{time(s.remindAt!)}</span>
                  <span>{s.text}<span className="cal-idea">{ideaById.get(s.ideaId)?.title}</span></span>
                </li>
              ))}
              {pickedDay.done.map((s) => (
                <li key={s.id} className="is-done">
                  <span className="cal-when">Done</span>
                  <span>{s.text}<span className="cal-idea">{ideaById.get(s.ideaId)?.title}</span></span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="cal-key" aria-hidden="true"><i className="cal-planned" /> planned <i className="cal-done" /> done</p>
    </div>
  );
}
