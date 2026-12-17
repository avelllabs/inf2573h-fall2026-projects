"use client";

import Link from "next/link";
import { MiniCalendar } from "@/components/MiniCalendar";
import { WILT_DAYS } from "@/components/Plant";
import { StepRow } from "@/components/StepRow";
import { WaterPlant } from "@/components/WaterPlant";
import { DreamScene } from "@/components/GardenArt";
import { daysSince, formatWhen, greeting } from "@/lib/dates";
import { HOME_MODULES, normalizeHome, type HomeModuleId } from "@/lib/home";
import { todaysSteps, useBloom } from "@/lib/store";

export default function HomePage() {
  const { profile, data, notify, morningDigest, loadSample } = useBloom();
  const now = new Date();
  const { due, doneToday, upcoming } = todaysSteps(data, now);
  const ideaById = new Map(data.ideas.map((i) => [i.id, i]));
  const growing = data.ideas.filter((i) => i.status === "growing").sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const resting = growing.filter((i) => daysSince(i.lastWateredAt) >= WILT_DAYS);
  const dateLine = now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });
  const modules = normalizeHome(data.settings.home).filter((m) => m.on);
  const wide = new Set(HOME_MODULES.filter((m) => m.wide).map((m) => m.id));

  const blocks: Record<HomeModuleId, React.ReactNode> = {
    garden: (
      <section className="card home-garden dream" aria-labelledby="sg-h">
        <DreamScene lights={false} />
        <div className="card-head">
          <h2 id="sg-h" className="section-title">{profile?.name ? `${profile.name}’s garden` : "Your garden"}</h2>
          <Link href="/garden" className="link quiet">See the whole garden</Link>
        </div>
        {growing.length === 0 ? (
          <div className="empty">
            <p className="sub">Nothing growing yet. Plant an idea and it sprouts here.</p>
            {!data.ideas.length && (
              <div className="row">
                <Link href="/new" className="btn btn-dark btn-sm">Plant an idea</Link>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => loadSample()}>Load the demo garden</button>
              </div>
            )}
          </div>
        ) : (
          <ul className="sprouts" aria-label="Ideas you're growing">
            {growing.map((idea) => (
              <li key={idea.id}>
                <Link href={`/garden/${idea.id}`} className="sprout">
                  <WaterPlant idea={idea} steps={data.steps} size={92} />
                  <span className="sprout-name">{idea.title}</span>
                </Link>
              </li>
            ))}
            <li>
              <Link href="/new" className="sprout sprout-new">
                <span className="sprout-plus" aria-hidden="true">+</span>
                <span className="sprout-name">Plant an idea</span>
              </Link>
            </li>
          </ul>
        )}
      </section>
    ),

    steps: (
      <section className="card" aria-labelledby="ts-h">
        <div className="card-head">
          <h2 id="ts-h" className="section-title">Today&apos;s steps</h2>
          <span className="count">{doneToday.length} of {due.length + doneToday.length} done</span>
        </div>
        {due.length === 0 ? (
          <p className="sub empty-line">Nothing left for today.</p>
        ) : (
          <ul className="steps compact">
            {due.slice(0, 3).map((s) => <StepRow key={s.id} step={s} idea={ideaById.get(s.ideaId)} />)}
          </ul>
        )}
        <Link href="/growing" className="link">All steps</Link>
      </section>
    ),

    calendar: <MiniCalendar steps={data.steps} ideas={data.ideas} now={now} />,

    upcoming: (
      <section className="card" aria-labelledby="up-h">
        <h2 id="up-h" className="section-title">Coming up</h2>
        {upcoming.length === 0 ? (
          <p className="sub empty-line">No reminders set yet.</p>
        ) : (
          <ul className="mini">
            {upcoming.slice(0, 4).map((s) => (
              <li key={s.id}>
                <span>{s.text}</span>
                <span className="mini-when">{formatWhen(s.remindAt!)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    ),

    resting: (
      <section className="card resting" aria-labelledby="rest-h">
        <h2 id="rest-h" className="section-title">Resting ideas</h2>
        {resting.length === 0 ? (
          <p className="sub empty-line">Everything has been watered this week.</p>
        ) : (
          resting.slice(0, 3).map((i) => (
            <Link key={i.id} href={`/garden/${i.id}`} className="resting-item">
              <WaterPlant idea={i} steps={data.steps} size={40} />
              <span>
                <strong>{i.title}</strong>
                <span className="meta">Resting for {daysSince(i.lastWateredAt)} days. Water it when you&apos;re ready.</span>
              </span>
            </Link>
          ))
        )}
      </section>
    ),

    morning: (
      <section className="card morning" aria-labelledby="morning-h">
        <h2 id="morning-h" className="section-title">Morning note</h2>
        <p className="sub">
          {data.settings.morningEnabled ? `Every morning at ${data.settings.morningTime}, Bloom says good morning and how many small steps are waiting.` : "Morning notes are off. Turn them on in Settings."}
        </p>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { const d = morningDigest(); notify(d.title, d.body, "/today", "morning"); }}>Preview the morning note</button>
      </section>
    ),
  };

  return (
    <div className="page">
      <header className="page-head row-between">
        <div>
          <p className="eyebrow">{dateLine}</p>
          <h1 className="display-sm">
            {greeting(now)}, <em>{profile?.name}</em>
          </h1>
        </div>
        <span className="home-links">
          <Link href="/materials" className="link">Materials</Link>
          <Link href="/settings#home" className="link quiet">Edit home</Link>
        </span>
      </header>

      {modules.length === 0 ? (
        <div className="card empty">
          <p className="sub">Your home page is empty. Choose what shows here in <Link href="/settings#home" className="link">Settings</Link>.</p>
        </div>
      ) : (
        <div className="home-grid">
          {modules.map((m) => (
            <div key={m.id} className={`home-block ${wide.has(m.id) ? "is-wide" : ""}`}>
              {blocks[m.id]}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
