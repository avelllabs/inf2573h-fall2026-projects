"use client";

import { useState } from "react";
import { Avatar } from "./AccountMenu";
import { PersonAvatar } from "./PersonAvatar";
import { WaterPlant } from "./WaterPlant";
import { dayKey } from "@/lib/dates";
import { useBloom } from "@/lib/store";
import { weekLabel, weeklyReport, weeklySummary, weekStart } from "@/lib/weekly";

type TeamRow = { name: string; steps: number; sample?: boolean };

// The week at a glance, generated from the steps actually done. One colour throughout: bars show amounts, labels say what they are.
export function WeeklyReview({ team }: { team?: { name: string; others: TeamRow[] } }) {
  const { data } = useBloom();
  const [weeksAgo, setWeeksAgo] = useState(0);
  const report = weeklyReport(data, weekStart(new Date(), weeksAgo));
  const peak = Math.max(...report.days.map((d) => d.steps));
  const firstPeak = report.days.findIndex((d) => d.steps === peak);
  // A floor on the scale, so one step looks like one small step rather than a full bar
  const scale = Math.max(peak, 5);
  const today = dayKey();
  const topProject = report.projects[0]?.steps ?? 1;
  const shown = report.projects.slice(0, 4);
  const stepsWord = (n: number) => `${n} ${n === 1 ? "step" : "steps"}`;
  const teamRows = team ? [{ name: "You", steps: report.stepsDone } as TeamRow, ...team.others] : [];
  const teamTotal = teamRows.reduce((sum, r) => sum + r.steps, 0);
  const teamPeak = Math.max(...teamRows.map((r) => r.steps), 1);

  return (
    <section className="community-section" aria-labelledby="week-h">
      <div className="week-head">
        <h2 id="week-h" className="h2">{weeksAgo === 0 ? "Your week" : weeksAgo === 1 ? "Last week" : `${weeksAgo} weeks ago`}</h2>
        <div className="week-nav">
          <button type="button" className="week-arrow" aria-label="Previous week" onClick={() => setWeeksAgo((w) => w + 1)}>‹</button>
          <span className="week-range">{weekLabel(report.start)}</span>
          {weeksAgo > 0 && <button type="button" className="week-arrow" aria-label="Next week" onClick={() => setWeeksAgo((w) => w - 1)}>›</button>}
        </div>
      </div>
      <p className="week-summary">{weeklySummary(report)}</p>

      <dl className="week-stats">
        <div><dt>Steps done</dt><dd className="h2">{report.stepsDone}</dd><dd className="week-stat-note">{report.lastWeekSteps} the week before</dd></div>
        <div><dt>Projects watered</dt><dd className="h2">{report.projects.length}</dd></div>
        <div><dt>Bloomed</dt><dd className="h2">{report.blooms}</dd></div>
      </dl>

      <div className="week-sheets">
        <figure className="week-sheet">
          <figcaption className="community-label"><span>Steps each day</span></figcaption>
          <ul className="week-bars">
            {report.days.map((d, i) => {
              const key = dayKey(d.date);
              const label = d.date.toLocaleDateString("en", { weekday: "short" });
              const full = `${d.date.toLocaleDateString("en", { weekday: "long", month: "short", day: "numeric" })}: ${stepsWord(d.steps)}`;
              return (
                <li key={key} className={`week-day ${key === today ? "is-today" : ""}`} tabIndex={0} aria-label={full}>
                  <span className="week-bar-area">
                    {d.steps > 0 && i === firstPeak && <span className="week-peak" aria-hidden="true">{d.steps}</span>}
                    <span className={`week-bar ${d.steps ? "" : "is-empty"}`} style={d.steps ? { height: `${(d.steps / scale) * 88}%` } : undefined} />
                  </span>
                  <span className="week-day-name" aria-hidden="true">{label}</span>
                  <span className="week-tip" aria-hidden="true">{full}</span>
                </li>
              );
            })}
          </ul>
        </figure>

        <figure className="week-sheet">
          <figcaption className="community-label"><span>Where the water went</span></figcaption>
          {shown.length ? (
            <ul className="week-projects">
              {shown.map(({ idea, steps }) => (
                <li key={idea.id}>
                  <span className="week-project-art" aria-hidden="true"><WaterPlant idea={idea} steps={data.steps} size={24} /></span>
                  <span className="week-project-body">
                    <span className="week-project-line"><span className="week-project-name">{idea.title}</span><span className="week-count">{steps}</span></span>
                    <span className="week-track" aria-hidden="true"><span style={{ width: `${(steps / topProject) * 100}%` }} /></span>
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="community-hint">Nothing watered this week, and that&apos;s fine.</p>}
          {report.projects.length > shown.length && <p className="week-more">and {report.projects.length - shown.length} more</p>}
        </figure>

        {team && (
          <figure className="week-sheet week-sheet-team">
            <figcaption className="community-label"><span>{team.name}</span><span>{stepsWord(teamTotal)} together</span></figcaption>
            <ul className="week-team">
              {teamRows.map((row) => (
                <li key={row.name}>
                  <span className="week-team-name">{row.sample ? <PersonAvatar name={row.name} size={28} /> : <Avatar size={28} />}<span>{row.name}{row.sample && <span className="team-status"> Sample</span>}</span></span>
                  <span className="week-track" aria-hidden="true"><span style={{ width: `${(row.steps / teamPeak) * 100}%` }} /></span>
                  <span className="week-count">{row.steps}</span>
                </li>
              ))}
            </ul>
          </figure>
        )}
      </div>
    </section>
  );
}
