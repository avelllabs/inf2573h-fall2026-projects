"use client";

import { useState } from "react";
import { useBloom } from "@/lib/store";
import { useNotificationPermission } from "@/lib/useNotificationPermission";

// Asked the first time someone sets a reminder, when the reason is obvious. Bloom asks once and leaves the browser's own prompt until they say yes.
export function NotifyAsk() {
  const { data, updateSettings, notify } = useBloom();
  const { permission, request } = useNotificationPermission();
  const [blocked, setBlocked] = useState(false);

  async function allow() {
    updateSettings({ notifyAsked: true });
    const answer = await request();
    if (answer === "granted") notify("Notifications are on", "Bloom will nudge you here while it's open.");
    else setBlocked(true);
  }

  if (blocked) return <p className="fine notify-ask-blocked" role="status">Notifications stay off, so reminders will appear inside Bloom. You can change this in Settings.</p>;
  if (permission !== "default" || data.settings.notifyAsked) return null;

  return (
    <div className="notify-ask" role="group" aria-label="Notifications">
      <p className="notify-ask-text">Want this reminder to pop up even when you&apos;re in another tab? Bloom just needs to stay open.</p>
      <div className="notify-ask-actions">
        <button type="button" className="btn btn-dark btn-sm" onClick={allow}>Allow notifications</button>
        <button type="button" className="link quiet" onClick={() => updateSettings({ notifyAsked: true })}>Not now</button>
      </div>
    </div>
  );
}
