"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { dayKey, daysSince, formatWhen, greeting } from "@/lib/dates";
import { DEFAULT_HOME, HOME_MODULES, normalizeHome, type HomeModuleId } from "@/lib/home";
import { todaysSteps, useBloom } from "@/lib/store";
import { WILT_DAYS } from "./Plant";
import { formatTime } from "./TimeSelect";
import { WaterPlant } from "./WaterPlant";

const ICONS: Record<HomeModuleId, string> = {
  garden: "M12 20v-8M12 12c0-4 3-6 6-6c0 4-3 6-6 6M12 14c0-3-2.5-5-5.5-5c0 3 2.5 5 5.5 5M6 20h12",
  steps: "M10 6h10M10 12h10M10 18h10M4 6l1.2 1.2L7.5 5M4 12l1.2 1.2L7.5 11M4 18l1.2 1.2L7.5 17",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  upcoming: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18",
  resting: "M12 20v-7M12 13c-2-4-6-4-7-3c1 3 4 4 7 3M14 9a3 3 0 1 0 0-.1",
  morning: "M4 18h16M7 18a5 5 0 0 1 10 0M12 4v3M5.5 8.5l2 2M18.5 8.5l-2 2",
};

const meta = (id: HomeModuleId) => HOME_MODULES.find((m) => m.id === id)!;

function Icon({ id, size = 16 }: { id: HomeModuleId; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[id]} />
    </svg>
  );
}

// Choose which widgets show on the home page and drag them into order. The preview is a small copy of the
// home page itself; editing works like phone widgets (they jiggle, a red minus removes one, a green plus adds one).
// Keyboard: focus a widget while editing, use the arrow keys to move it and Delete to remove it.
export function HomeEditor({ headingId }: { headingId: string }) {
  const { profile, data, updateHome } = useBloom();
  const list = normalizeHome(data.settings.home);
  const shown = list.filter((m) => m.on);
  const hidden = list.filter((m) => !m.on);
  const isDefault = list.map((m) => `${m.id}:${m.on}`).join() === DEFAULT_HOME.map((m) => `${m.id}:${m.on}`).join();
  const [editing, setEditing] = useState(false);
  const [dragId, setDragId] = useState<HomeModuleId | null>(null);
  const [said, setSaid] = useState("");
  const [fresh, setFresh] = useState<HomeModuleId | null>(null);
  const grid = useRef<HTMLUListElement>(null);
  const tray = useRef<HTMLElement>(null);
  const done = useRef<HTMLButtonElement>(null);
  const order = useRef<HomeModuleId[] | null>(null);
  const spots = useRef(new Map<string, { x: number; y: number }>());

  // Live previews, so each widget shows what it will really say
  const now = new Date();
  const { due, doneToday, upcoming } = todaysSteps(data, now);
  const growing = data.ideas.filter((i) => i.status === "growing").sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const resting = growing.filter((i) => daysSince(i.lastWateredAt) >= WILT_DAYS);

  useEffect(() => {
    // "Edit home" on the home page lands here, so start in edit mode
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the link's hash after mount
    if (window.location.hash === "#home") setEditing(true);
  }, []);

  // When widgets change places, slide them from where they were instead of jumping
  useLayoutEffect(() => {
    const els = grid.current?.querySelectorAll<HTMLElement>("[data-module]") ?? [];
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, { x: number; y: number }>();
    els.forEach((el) => {
      const at = { x: el.offsetLeft, y: el.offsetTop };
      const was = spots.current.get(el.dataset.module!);
      next.set(el.dataset.module!, at);
      if (was && !calm && (was.x !== at.x || was.y !== at.y)) {
        el.animate([{ transform: `translate(${was.x - at.x}px, ${was.y - at.y}px)` }, { transform: "none" }], { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
    });
    spots.current = next;
  });

  function setOrder(ids: HomeModuleId[]) {
    updateHome((current) => [...ids.map((id) => current.find((m) => m.id === id)!), ...current.filter((m) => !ids.includes(m.id))]);
  }

  function move(id: HomeModuleId, by: number) {
    const ids = shown.map((m) => m.id);
    const from = ids.indexOf(id);
    const to = from + by;
    if (to < 0 || to >= ids.length) return;
    ids.splice(from, 1);
    ids.splice(to, 0, id);
    setOrder(ids);
    setSaid(`${meta(id).name} moved to position ${to + 1} of ${ids.length}`);
  }

  function remove(id: HomeModuleId) {
    const ids = shown.map((m) => m.id);
    const nextId = ids[ids.indexOf(id) + 1] ?? ids[ids.indexOf(id) - 1];
    updateHome((current) => current.map((m) => (m.id === id ? { ...m, on: false } : m)));
    setSaid(`${meta(id).name} removed from your home page`);
    requestAnimationFrame(() => (nextId ? grid.current?.querySelector<HTMLElement>(`[data-module="${nextId}"] .wtile-face`) : done.current)?.focus());
  }

  function add(id: HomeModuleId) {
    updateHome((current) => {
      const m = current.find((x) => x.id === id)!;
      const rest = current.filter((x) => x.id !== id);
      return [...rest.filter((x) => x.on), { ...m, on: true }, ...rest.filter((x) => !x.on)];
    });
    setSaid(`${meta(id).name} added to the end of your home page`);
    // A short pop shows where the new widget landed
    setFresh(id);
    setTimeout(() => setFresh((f) => (f === id ? null : f)), 900);
  }

  function reset() {
    updateHome(() => DEFAULT_HOME);
    setSaid("Home page reset to the default widgets");
  }

  function goToTray() {
    tray.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    tray.current?.querySelector<HTMLElement>(".widget-add")?.focus({ preventScroll: true });
  }

  function onPointerDown(e: React.PointerEvent, id: HomeModuleId) {
    if (!editing || e.button !== 0) return;
    const start = { x: e.clientX, y: e.clientY };
    let dragging = false;
    order.current = shown.map((m) => m.id);
    const moveTo = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return;
      if (!dragging) {
        dragging = true;
        setDragId(id);
      }
      // Hit-test against layout boxes (not the sliding ones), so two widgets never swap back and forth
      const box = grid.current!.getBoundingClientRect();
      const x = ev.clientX - box.left;
      const y = ev.clientY - box.top;
      const over = Array.from(grid.current!.querySelectorAll<HTMLElement>("[data-module]")).find(
        (t) => x >= t.offsetLeft && x <= t.offsetLeft + t.offsetWidth && y >= t.offsetTop && y <= t.offsetTop + t.offsetHeight,
      );
      const overId = over?.dataset.module as HomeModuleId | undefined;
      if (!overId || overId === id || !order.current) return;
      const ids = [...order.current];
      ids.splice(ids.indexOf(id), 1);
      ids.splice(ids.indexOf(overId) + (order.current.indexOf(overId) > order.current.indexOf(id) ? 1 : 0), 0, id);
      order.current = ids;
      setOrder(ids);
    };
    const up = () => {
      window.removeEventListener("pointermove", moveTo);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (dragging && order.current) setSaid(`${meta(id).name} moved to position ${order.current.indexOf(id) + 1} of ${order.current.length}`);
      setDragId(null);
      order.current = null;
    };
    window.addEventListener("pointermove", moveTo);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  // This week, Sunday first, for the calendar card
  const week = Array.from({ length: 7 }, (_, d) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + d));
  const planned = new Set(data.steps.filter((st) => !st.doneAt && st.remindAt).map((st) => dayKey(new Date(st.remindAt!))));

  function face(id: HomeModuleId) {
    switch (id) {
      case "garden":
        return (
          <>
            <span className="wt-head">
              <span className="wt-title">{profile?.name ? `${profile.name}’s garden` : "Your garden"}</span>
              <span className="wt-link">See the whole garden</span>
            </span>
            {growing.length ? (
              <span className="wt-flowers">
                {growing.slice(0, 7).map((i) => <WaterPlant key={i.id} idea={i} steps={data.steps} size={40} />)}
              </span>
            ) : (
              <span className="wt-line">Nothing growing yet.</span>
            )}
          </>
        );
      case "steps":
        return (
          <>
            <span className="wt-head">
              <span className="wt-title">Today&apos;s steps</span>
              <span className="wt-count">{doneToday.length} of {due.length + doneToday.length} done</span>
            </span>
            {due.length ? due.slice(0, 2).map((st) => <span key={st.id} className="wt-row"><span className="wt-ring" />{st.text}</span>) : <span className="wt-line">Nothing left for today.</span>}
          </>
        );
      case "calendar":
        return (
          <>
            <span className="wt-title">{now.toLocaleDateString([], { month: "long", year: "numeric" })}</span>
            <span className="wt-week">
              {week.map((d) => (
                <span key={d.toISOString()} className={`${dayKey(d) === dayKey(now) ? "is-today" : ""} ${planned.has(dayKey(d)) ? "is-planned" : ""}`}>
                  <small>{"SMTWTFS"[d.getDay()]}</small>
                  {d.getDate()}
                </span>
              ))}
            </span>
          </>
        );
      case "upcoming":
        return (
          <>
            <span className="wt-title">Coming up</span>
            {upcoming.length ? (
              upcoming.slice(0, 2).map((st) => (
                <span key={st.id} className="wt-row wt-split">
                  <span>{st.text}</span>
                  <span className="wt-when">{formatWhen(st.remindAt!)}</span>
                </span>
              ))
            ) : (
              <span className="wt-line">No reminders set yet.</span>
            )}
          </>
        );
      case "resting":
        return (
          <>
            <span className="wt-title">Resting ideas</span>
            <span className="wt-line">{resting.length ? `${resting.length} ${resting.length === 1 ? "idea is" : "ideas are"} resting: ${resting.map((i) => i.title).join(", ")}` : "Everything has been watered this week."}</span>
          </>
        );
      case "morning":
        return (
          <>
            <span className="wt-title">Morning note</span>
            <span className="wt-line">{data.settings.morningEnabled ? `Every morning at ${formatTime(data.settings.morningTime)}, Bloom says good morning and how many small steps are waiting.` : "Morning notes are off."}</span>
          </>
        );
    }
  }

  return (
    <div className={`widget-editor ${editing ? "is-editing" : ""}`} onKeyDown={(e) => e.key === "Escape" && editing && setEditing(false)}>
      <div className="widget-head">
        <div className="widget-head-text">
          <h2 id={headingId} className="section-title">Home page</h2>
          <p className="sub">{editing ? "Drag a widget to move it, or press\u00a0−\u00a0to take it off." : "Choose which widgets show on your home page, and where."}</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost btn-sm" onClick={reset} disabled={isDefault} title={isDefault ? "Already showing the default widgets" : undefined}>
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8a5 5 0 1 0 1.5-3.6M3 2.5v2.5h2.5" /></svg>
            Reset to default
          </button>
          {editing ? (
            <button ref={done} type="button" className="btn btn-dark btn-sm" onClick={() => setEditing(false)}>Done</button>
          ) : (
            <button type="button" className="btn btn-dark btn-sm" onClick={() => setEditing(true)}>Edit</button>
          )}
        </div>
      </div>

      <div className="home-preview" aria-label="Home page preview">
        <div className="home-preview-head">
          <span>
            <span className="eyebrow">{now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</span>
            <span className="home-preview-hi">{greeting(now)}, <em>{profile?.name}</em></span>
          </span>
        </div>

        {shown.length === 0 ? (
          <p className="home-preview-empty">Your home page is empty. Add a widget from the list below.</p>
        ) : (
          <ul className="wgrid" ref={grid} aria-label="Widgets on your home page, in order">
            {shown.map((m, i) => {
              const info = meta(m.id);
              return (
                <li key={m.id} data-module={m.id} className={`wtile ${info.wide ? "is-wide" : ""} ${dragId === m.id ? "is-dragging" : ""} ${fresh === m.id ? "is-new" : ""}`} style={{ ["--i" as string]: i }}>
                  <div className="wtile-body">
                    {editing && (
                      <button type="button" className="wtile-remove" aria-label={`Remove ${info.name}`} onClick={() => remove(m.id)}>
                        <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 6h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                      </button>
                    )}
                    <button
                      type="button"
                      className={`wtile-face wt-${m.id}`}
                      aria-label={editing ? `${info.name}, position ${i + 1} of ${shown.length}. Arrow keys move it, Delete removes it.` : `${info.name}. Edit your home page.`}
                      onClick={() => !editing && setEditing(true)}
                      onPointerDown={(e) => onPointerDown(e, m.id)}
                      onKeyDown={(e) => {
                        if (!editing) return;
                        if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); move(m.id, -1); }
                        if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); move(m.id, 1); }
                        if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); remove(m.id); }
                      }}
                    >
                      {face(m.id)}
                    </button>
                  </div>
                </li>
              );
            })}
            {hidden.length > 0 && (
              <li className="wtile wtile-slot">
                <button type="button" className="wtile-add" onClick={goToTray}>
                  <span className="widget-plus" aria-hidden="true">
                    <svg viewBox="0 0 12 12" width="12" height="12"><path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                  </span>
                  Add widget
                </button>
              </li>
            )}
          </ul>
        )}
      </div>

      <section className="widget-tray" ref={tray} aria-labelledby="add-widgets-h">
        <div className="widget-tray-head">
          <h3 id="add-widgets-h" className="widget-tray-title">
            Add widgets {hidden.length > 0 && <span className="count-pill">{hidden.length}</span>}
          </h3>
          <p className="meta">{hidden.length ? "Not on your home page yet. Add one and it goes to the end." : "Every widget is on your home page. Press − on one to take it off."}</p>
        </div>
        {hidden.length > 0 && (
          <ul className="widget-add-list">
            {hidden.map((m) => {
              const info = meta(m.id);
              return (
                <li key={m.id}>
                  <button type="button" className="widget-add" onClick={() => add(m.id)}>
                    <span className="widget-icon" aria-hidden="true"><Icon id={m.id} size={20} /></span>
                    <span className="widget-text">
                      <span className="widget-name">{info.name}</span>
                      <span className="meta">{info.blurb}</span>
                    </span>
                    <span className="widget-add-cta" aria-hidden="true">
                      <span className="widget-plus">
                        <svg viewBox="0 0 12 12" width="12" height="12"><path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                      </span>
                      Add
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <p className="sr-only" aria-live="polite">{said}</p>
    </div>
  );
}
