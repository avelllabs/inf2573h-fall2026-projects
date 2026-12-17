"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { startAmbient, stopAmbient } from "@/lib/sound";
import { useBloom } from "@/lib/store";
import { AccountMenu, Avatar } from "./AccountMenu";
import { Note } from "./Note";
import { Tutorial } from "./Tutorial";

const NAV = [
  { href: "/today", label: "Home", icon: "M12 4v2M12 18v2M4 12h2M18 12h2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4M12 8a4 4 0 1 0 0 8a4 4 0 0 0 0-8" },
  { href: "/growing", label: "Growing", icon: "M10 6h10M10 12h10M10 18h10M4 6l1.2 1.2L7.5 5M4 12l1.2 1.2L7.5 11M4 18l1.2 1.2L7.5 17" },
  { href: "/new", label: "Plant an idea", short: "Plant", icon: "M12 5v14M5 12h14" },
  { href: "/materials", label: "Materials", icon: "M4 6h6l2 2h8v10H4zM8 14l2.5-3l2.5 3l2-2l3 3" },
  { href: "/garden", label: "Garden", icon: "M12 20v-8M12 12c0-4 3-6 6-6c0 4-3 6-6 6M12 14c0-3-2.5-5-5.5-5c0 3 2.5 5 5.5 5M6 20h12" },
  { href: "/community", label: "Community", icon: "M9 11a3 3 0 1 0 0-6a3 3 0 0 0 0 6M16 10.5a2.5 2.5 0 1 0-1-4.8M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5M16 14.2c2.6.3 4.5 2.2 4.5 4.8" },
];

const ICON = Object.fromEntries(NAV.map((n) => [n.href, n.icon]));

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

// A quiet background to pause and focus with. Always starts off, and only ever from this button.
function GardenSounds({ on, onToggle, compact = false }: { on: boolean; onToggle: () => void; compact?: boolean }) {
  return (
    <button type="button" className={`garden-sounds ${on ? "on" : ""} ${compact ? "compact" : ""}`} aria-pressed={on} aria-label="Garden sounds" title="Garden sounds" onClick={onToggle}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
        {on ? <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
      </svg>
      {!compact && <span>Garden sounds</span>}
      {!compact && on && <span className="garden-sounds-state">On</span>}
    </button>
  );
}

type Sheet = null | "grow" | "me";

// Phone tab bar: Home · Plant · Growing/Garden · Profile. Growing and Garden share one tab that opens a
// small sheet; Profile opens the account sheet (Profile, Settings, Community, Garden sounds, Sign out).
// Materials lives on Home and on each idea's page. The desktop sidebar is unchanged.
function TabBar({ sheet, setSheet, gardenSounds, toggleGardenSounds }: { sheet: Sheet; setSheet: (s: Sheet) => void; gardenSounds: boolean; toggleGardenSounds: () => void }) {
  const { profile, signOut } = useBloom();
  const path = usePathname();
  const router = useRouter();
  const sheetRef = useRef<HTMLDivElement>(null);

  // Close on Esc, and move focus into a sheet when it opens
  useEffect(() => {
    if (!sheet) return;
    sheetRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSheet(null); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheet, setSheet]);

  if (!profile) return null;
  const at = (href: string) => path === href || path.startsWith(`${href}/`);
  const growOn = at("/growing") || at("/garden");
  const growLabel = at("/garden") ? "Garden" : "Growing";
  const meOn = at("/profile") || at("/settings") || at("/community");
  const toggle = (s: Exclude<Sheet, null>) => setSheet(sheet === s ? null : s);

  return (
    <>
      {sheet && <button type="button" className="tab-scrim" aria-label="Close menu" onClick={() => setSheet(null)} />}
      {sheet === "grow" && (
        <div className="tab-sheet" id="tab-sheet-grow" ref={sheetRef} role="menu" aria-label="Growing or Garden">
          <Link role="menuitem" onClick={() => setSheet(null)} href="/growing" className={`tab-sheet-item ${at("/growing") ? "on" : ""}`} aria-current={at("/growing") ? "page" : undefined}>
            <Icon d={ICON["/growing"]} />
            <span><strong>Growing</strong><span className="fine">Every small step, in one list</span></span>
          </Link>
          <Link role="menuitem" onClick={() => setSheet(null)} href="/garden" className={`tab-sheet-item ${at("/garden") ? "on" : ""}`} aria-current={at("/garden") ? "page" : undefined}>
            <Icon d={ICON["/garden"]} />
            <span><strong>Garden</strong><span className="fine">One flower per idea</span></span>
          </Link>
        </div>
      )}
      {sheet === "me" && (
        <div className="tab-sheet" id="tab-sheet-me" ref={sheetRef} role="menu" aria-label="Account">
          <div className="tab-sheet-who">
            <Avatar size={44} />
            <span>
              <strong>{profile.name}</strong>
              <span className="fine">{profile.cloud ? "Signed in with Google · your garden syncs" : "Demo garden · nothing is saved"}</span>
            </span>
          </div>
          <Link role="menuitem" onClick={() => setSheet(null)} href="/profile" className={`tab-sheet-item ${at("/profile") ? "on" : ""}`}>Profile</Link>
          <Link role="menuitem" onClick={() => setSheet(null)} href="/settings" className={`tab-sheet-item ${at("/settings") ? "on" : ""}`}>Settings</Link>
          <Link role="menuitem" onClick={() => setSheet(null)} href="/community" className={`tab-sheet-item ${at("/community") ? "on" : ""}`}>
            Community
          </Link>
          <GardenSounds on={gardenSounds} onToggle={toggleGardenSounds} />
          <button type="button" role="menuitem" className="tab-sheet-item account-out" onClick={async () => { setSheet(null); if (await signOut()) router.replace("/"); }}>
            {profile.cloud ? "Sign out" : "Leave the demo"}
          </button>
        </div>
      )}
      <nav className="tabbar" aria-label="Main">
        <Link href="/today" className={`tab ${at("/today") ? "on" : ""}`} aria-current={at("/today") ? "page" : undefined} onClick={() => setSheet(null)}>
          <Icon d={ICON["/today"]} /><span>Home</span>
        </Link>
        <Link href="/new" className={`tab tab-plant ${at("/new") ? "on" : ""}`} aria-current={at("/new") ? "page" : undefined} onClick={() => setSheet(null)}>
          <Icon d={ICON["/new"]} /><span>Plant</span>
        </Link>
        <button type="button" className={`tab ${growOn ? "on" : ""}`} aria-haspopup="menu" aria-expanded={sheet === "grow"} aria-controls="tab-sheet-grow" onClick={() => toggle("grow")}>
          <Icon d={ICON[at("/garden") ? "/garden" : "/growing"]} /><span>{growLabel}<span className="tab-caret" aria-hidden="true">▴</span></span>
          <span className="sr-only">: choose Growing or Garden</span>
        </button>
        <button type="button" className={`tab ${meOn ? "on" : ""}`} aria-haspopup="menu" aria-expanded={sheet === "me"} aria-controls="tab-sheet-me" onClick={() => toggle("me")}>
          <Avatar size={24} /><span>{profile.cloud ? "Profile" : "Demo"}</span>
          <span className="sr-only">: Profile, Settings, Community and sign out</span>
        </button>
      </nav>
    </>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { ready, profile, toasts, dismissToast, cloudError, saving, retrySave } = useBloom();
  const path = usePathname();
  const router = useRouter();
  const [gardenSounds, setGardenSounds] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);

  // A tab sheet closes once its page opens
  const [sheetPath, setSheetPath] = useState(path);
  if (path !== sheetPath) {
    setSheetPath(path);
    setSheet(null);
  }

  useEffect(() => {
    if (ready && !profile) router.replace("/");
  }, [ready, profile, router]);

  useEffect(() => stopAmbient, []);

  // On touch screens, mark when a text field has focus (the on-screen keyboard is up) so the phone
  // tab bar can step aside instead of floating above the keyboard
  useEffect(() => {
    if (!window.matchMedia("(pointer: coarse)").matches) return;
    const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) && !["checkbox", "radio", "button", "submit", "range", "file"].includes((el as HTMLInputElement).type);
    const sync = () => {
      if (typing(document.activeElement)) document.documentElement.dataset.keyboard = "open";
      else delete document.documentElement.dataset.keyboard;
    };
    const later = () => setTimeout(sync, 0);
    document.addEventListener("focusin", sync);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", sync);
      document.removeEventListener("focusout", later);
      delete document.documentElement.dataset.keyboard;
    };
  }, []);

  function toggleGardenSounds() {
    if (gardenSounds) stopAmbient();
    else startAmbient();
    setGardenSounds(!gardenSounds);
  }

  if (!ready || !profile) {
    return <div className="loading">{cloudError ? <div role="alert"><p>{cloudError}</p><button className="btn btn-ghost" onClick={() => window.location.reload()}>Try again</button></div> : "Opening your garden…"}</div>;
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <Link href="/today" className="brand">Bloom</Link>
        <p className="brand-sub">grow one idea at a time</p>
        <nav className="nav" aria-label="Main">
          {NAV.map((n) => {
            const on = path === n.href || (n.href !== "/today" && path.startsWith(n.href));
            return (
              <Link key={n.href} href={n.href} className={`nav-item ${on ? "on" : ""} ${n.href === "/new" ? "nav-plant" : ""}`} aria-label={n.label} aria-current={on ? "page" : undefined}>
                <Icon d={n.icon} />
                <span className={n.short ? "nav-long" : undefined}>{n.label}</span>
                {n.short && <span className="nav-short" aria-hidden="true">{n.short}</span>}
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <GardenSounds on={gardenSounds} onToggle={toggleGardenSounds} />
          <AccountMenu placement="up" />
        </div>
      </aside>

      <main className="main">
        {profile.cloud && <div aria-live="polite" className="fine">{cloudError ? <div role="alert"><p className="form-error">{cloudError}</p><button className="btn btn-ghost btn-sm" onClick={retrySave}>Retry save</button></div> : saving ? "Saving your garden…" : "Garden saved"}</div>}
        {children}
      </main>

      <TabBar sheet={sheet} setSheet={setSheet} gardenSounds={gardenSounds} toggleGardenSounds={toggleGardenSounds} />

      <Tutorial />

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <Note key={t.id} toast={t} onDismiss={() => dismissToast(t.id)} />
        ))}
      </div>
    </div>
  );
}
