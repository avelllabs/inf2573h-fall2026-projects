"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ConnectAssistant } from "@/components/ConnectAssistant";
import { HomeEditor } from "@/components/HomeEditor";
import { formatTime, Switch, TimeSelect } from "@/components/TimeSelect";
import { showTutorial } from "@/components/Tutorial";
import { breakdownsLeft, creditsResetDate, FREE_MONTHLY_BREAKDOWNS } from "@/lib/credits";
import { dayKey } from "@/lib/dates";
import { applyLook, applyMode, currentLook, LOOKS, MODES, savedMode, type Look, type Mode } from "@/lib/look";
import { playSound } from "@/lib/sound";
import { useBloom } from "@/lib/store";
import { useNotificationPermission } from "@/lib/useNotificationPermission";

// "Today at 8:00 AM" if it hasn't gone out yet today, otherwise tomorrow
function nextMorning(time: string, lastShown?: string | null) {
  const [h, m] = time.split(":").map(Number);
  const now = new Date();
  const at = new Date(now);
  at.setHours(h, m, 0, 0);
  const today = at > now && lastShown !== dayKey(now);
  return `${today ? "today" : "tomorrow"} at ${formatTime(time)}`;
}

export default function SettingsPage() {
  const { profile, data, updateSettings, notify, morningDigest, loadSample, resetGarden, signOut } = useBloom();
  const router = useRouter();
  const { permission, request } = useNotificationPermission();
  const [confirmReset, setConfirmReset] = useState(false);
  const [look, setLook] = useState<Look>("riso");
  const [mode, setMode] = useState<Mode>("light");
  const aiLeft = breakdownsLeft(data.settings.aiCredits);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved look after mount
    setLook(currentLook());
    setMode(savedMode());
  }, []);

  function chooseMode(m: Mode) {
    applyMode(m);
    setMode(m);
  }

  function chooseLook(l: Look) {
    applyLook(l);
    setLook(l);
  }

  async function allow() {
    if ((await request()) === "granted") notify("Notifications are on", "Bloom will nudge you here while it's open.");
  }

  return (
    <div className="page narrow">
      <header className="page-head">
        <h1 className="display-sm">Settings</h1>
        <p className="sub">{profile?.cloud ? `Signed in as ${profile.name}. Your garden syncs across devices.` : "You're in the demo garden. Nothing here is saved."}</p>
      </header>

      <section className="card stack" id="home" aria-labelledby="home-h">
        <HomeEditor headingId="home-h" />
      </section>

      <section className="card stack" aria-labelledby="look-h">
        <h2 id="look-h" className="section-title">Theme</h2>
        <div className="looks" role="radiogroup" aria-labelledby="look-h">
          {LOOKS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={look === l.id} className={`look look-${l.id} ${look === l.id ? "on" : ""}`} onClick={() => chooseLook(l.id)}>
              <span className="look-swatches" aria-hidden="true">
                {l.swatches.map((c) => <span key={c} style={{ background: c }} />)}
              </span>
              <span className="look-name">{l.name}</span>
              <span className="look-blurb">{l.blurb}</span>
            </button>
          ))}
        </div>
        <div className="setting-row mode-row">
          <span className="setting-text">
            <span className="setting-name" id="mode-h">Appearance</span>
            <span className="setting-hint">Dark mode works with every theme.</span>
          </span>
          <div className="segmented small" role="radiogroup" aria-labelledby="mode-h">
            {MODES.map((m) => (
              <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} className={mode === m.id ? "on" : ""} onClick={() => chooseMode(m.id)}>
                {m.name}
              </button>
            ))}
          </div>
        </div>
        <p className="fine">Saved in this browser, for every name that signs in here.</p>
      </section>

      <section className="card stack" aria-labelledby="notif-h">
        <h2 id="notif-h" className="section-title">Notifications</h2>
        {permission === "granted" && <p className="sub">On. Reminders and the morning note show up as system notifications.</p>}
        {permission === "default" && (
          <>
            <p className="sub">Allow notifications so reminders reach you outside this tab.</p>
            <button type="button" className="btn btn-dark btn-sm" onClick={allow}>Allow notifications</button>
          </>
        )}
        {permission === "denied" && <p className="sub">Blocked in this browser. To turn them on, open the site settings from the address bar and allow notifications. Reminders still appear inside Bloom.</p>}
        {permission === "unsupported" && <p className="sub">This browser doesn&apos;t support notifications. Reminders still appear inside Bloom.</p>}
        <p className="fine">In this local version, Bloom checks for reminders while it&apos;s open in a tab. Once it&apos;s online, the morning note arrives as a push even when Bloom is closed.</p>
      </section>

      <section className="card" aria-labelledby="morning-h">
        <h2 id="morning-h" className="section-title">Morning note</h2>
        <div className="setting-row">
          <div className="setting-text">
            <span id="morning-on-label" className="setting-name">Send today&apos;s list each morning</span>
            <span className="setting-hint">One quiet note with the steps that are due. Nothing else.</span>
          </div>
          <Switch id="morning-on" labelledBy="morning-on-label" checked={data.settings.morningEnabled} onChange={(v) => updateSettings({ morningEnabled: v })} />
        </div>
        <div className={`setting-row ${data.settings.morningEnabled ? "" : "is-off"}`}>
          <div className="setting-text">
            <span id="morning-time-label" className="setting-name">Time</span>
            <span className="setting-hint">
              {data.settings.morningEnabled ? `Next note: ${nextMorning(data.settings.morningTime, data.settings.lastMorningShown)}` : "Turn the morning note on to choose a time."}
            </span>
          </div>
          <TimeSelect id="morning-time" labelledBy="morning-time-label" value={data.settings.morningTime} onChange={(v) => updateSettings({ morningTime: v, lastMorningShown: null })} />
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { const d = morningDigest(); notify(d.title, d.body, "/today", "morning"); }}>Send a test morning note</button>
        </div>
      </section>

      <section className="card" aria-labelledby="sound-h">
        <h2 id="sound-h" className="section-title">Sound</h2>
        <div className="setting-row">
          <div className="setting-text">
            <span id="sound-on-label" className="setting-name">Sound effects</span>
            <span className="setting-hint">Soft sounds as you plant, water, cheer and bloom.</span>
          </div>
          <Switch id="sound-on" labelledBy="sound-on-label" checked={!data.settings.soundOff} onChange={(on) => { updateSettings({ soundOff: !on }); if (on) playSound("bloom"); }} />
        </div>
        <p className="fine">Garden sounds, a quiet background of wind and soft notes, has its own button beside your account.</p>
      </section>

      <section className="card stack" aria-labelledby="plan-h">
        <h2 id="plan-h" className="section-title">Your plan: Free</h2>
        <p className="sub">{aiLeft} of {FREE_MONTHLY_BREAKDOWNS} AI breakdowns left this month. More on {creditsResetDate()}.</p>
        <div className="credit-bar" aria-hidden="true"><span style={{ width: `${(aiLeft / FREE_MONTHLY_BREAKDOWNS) * 100}%` }} /></div>
        <p className="fine">When they run out, Bloom still works with basic suggestions or your own steps.</p>
      </section>

      <ConnectAssistant />

      <section className="card stack" aria-labelledby="data-h">
        <h2 id="data-h" className="section-title">Your garden</h2>
        <p className="sub">{profile?.cloud ? "Saved to your account and synced across devices." : "Demo changes are temporary. Each new visit or refresh starts fresh."}</p>
        <div className="row">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => loadSample()}>Add the demo garden</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={showTutorial}>Show the tutorial again</button>
          {confirmReset ? (
            <>
              <button type="button" className="btn btn-danger btn-sm" onClick={() => { resetGarden(); setConfirmReset(false); }}>Delete everything</button>
              <button type="button" className="link" onClick={() => setConfirmReset(false)}>Keep it</button>
            </>
          ) : (
            <button type="button" className="link danger" onClick={() => setConfirmReset(true)}>Start over</button>
          )}
        </div>
      </section>

      <button type="button" className="btn btn-ghost btn-signout" onClick={async () => { if (await signOut()) router.replace("/"); }}>Sign out</button>
    </div>
  );
}
