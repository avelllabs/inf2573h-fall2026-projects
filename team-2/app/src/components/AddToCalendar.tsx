"use client";

import { useEffect, useRef, useState } from "react";
import { googleCalendarUrl, icsFile, stepCalendarEvent } from "@/lib/calendar";
import { useNativeApp } from "@/lib/native";
import { addToNativeCalendar, nativeCalendarAvailable } from "@/lib/native-bridges";
import type { Idea, Step } from "@/lib/types";

// A clear button with a small menu: Google Calendar opens with the step filled in, and Apple Calendar gets a file to open.
// In the iPhone app (iOS 17+), Apple Calendar opens iOS's own event editor instead: the person picks the calendar
// and taps Add or Cancel, and Bloom needs no calendar permission.
// Spans throughout, because this also sits inside the Bud summary's <dd>.
export function AddToCalendar({ step, idea }: { step: Step; idea?: Idea }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLSpanElement>(null);
  const native = useNativeApp();
  const [nativeEditor, setNativeEditor] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!native) return;
    let alive = true;
    void nativeCalendarAvailable().then((ok) => { if (alive) setNativeEditor(ok); });
    return () => { alive = false; };
  }, [native]);

  // On a phone the menu can open under the tab bar; bring it into view (CSS scroll-margin leaves room)
  useEffect(() => {
    if (open) menu.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const event = () => stepCalendarEvent(step, idea, window.location.origin);

  async function openEditor() {
    setOpen(false);
    setStatus("");
    const e = event();
    try {
      const added = await addToNativeCalendar(e, e.details.match(/https?:\/\/\S+/)?.[0]);
      setStatus(added ? "Added to your calendar." : "");
    } catch {
      setStatus("The calendar couldn't open. Try again.");
    }
  }

  function saveFile() {
    const url = URL.createObjectURL(new Blob([icsFile(event())], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "bloom-step.ics";
    link.click();
    URL.revokeObjectURL(url);
    setOpen(false);
  }

  // iPhone app: one choice only, so the button opens Apple's event editor directly (iOS 17+), or the
  // .ics file on older iOS. Google Calendar stays a web-only option.
  if (native) {
    return (
      <span className="cal-add">
        <button type="button" className="btn btn-sm cal-add-btn" aria-label={`Add to Apple Calendar: ${step.text}`} onClick={nativeEditor ? openEditor : saveFile}>
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <rect x="2" y="3.2" width="12" height="10.6" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M2 6.6h12M5.2 1.8v2.6M10.8 1.8v2.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          Add to Apple Calendar
        </button>
        {status && <span className="cal-status" role="status">{status}</span>}
      </span>
    );
  }

  return (
    <span className="cal-add" ref={root}>
      <button ref={button} type="button" className="btn btn-sm cal-add-btn" aria-haspopup="menu" aria-expanded={open} aria-label={`Add to calendar: ${step.text}`} onClick={() => setOpen((v) => !v)}>
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
          <rect x="2" y="3.2" width="12" height="10.6" rx="2" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M2 6.6h12M5.2 1.8v2.6M10.8 1.8v2.6" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
        Add to calendar
      </button>
      {open && (
        <span className="cal-menu" role="menu" ref={menu}>
          <a role="menuitem" href={googleCalendarUrl(event())} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>Google Calendar</a>
          <button type="button" role="menuitem" onClick={nativeEditor ? openEditor : saveFile}>Apple Calendar</button>
        </span>
      )}
      {status && <span className="cal-status" role="status">{status}</span>}
    </span>
  );
}
