"use client";

import { useState } from "react";
import { presetLabel, presetToDate, toLocalInput } from "@/lib/dates";
import { useBloom } from "@/lib/store";
import type { ReminderPreset, SuggestedBy } from "@/lib/types";
import { Sparkle } from "./AiBadge";
import { NotifyAsk } from "./NotifyAsk";

type Props = {
  value: string | null; // ISO time or null for no reminder
  onChange: (iso: string | null) => void;
  suggested?: ReminderPreset | null;
  suggestedBy?: SuggestedBy | null;
  idPrefix: string;
};

const PRESETS: ReminderPreset[] = ["tonight", "tomorrow", "weekend"];

export function ReminderPicker({ value, onChange, suggested, suggestedBy, idPrefix }: Props) {
  const { playEffect } = useBloom();
  const [picking, setPicking] = useState(false);
  const presetFor = (p: ReminderPreset) => presetToDate(p).toISOString();
  const matches = (p: ReminderPreset) => value !== null && Math.abs(new Date(value).getTime() - presetToDate(p).getTime()) < 60_000;
  const custom = value !== null && !PRESETS.some(matches);

  return (
    <div className="reminder">
      <div className="chips" role="group" aria-label="Reminder">
        {/* In time order: late at night "Today, 9 am" comes before "Today, 9 pm" */}
        {[...PRESETS].sort((a, b) => presetToDate(a).getTime() - presetToDate(b).getTime()).map((p) => (
          <button key={p} type="button" className={`chip ${matches(p) ? "on" : ""} ${suggested === p ? "is-suggested" : ""}`} onClick={() => { setPicking(false); playEffect("tick"); onChange(presetFor(p)); }}>
            {presetLabel(p)}
            {suggested === p && (
              <span className={`chip-ai ${suggestedBy === "rules" ? "is-rules" : ""}`}>
                <Sparkle size={10} />
                {suggestedBy === "rules" ? "Rules pick" : "AI pick"}
              </span>
            )}
          </button>
        ))}
        <button type="button" className={`chip ${custom || picking ? "on" : ""}`} onClick={() => setPicking(true)}>
          Pick a day
        </button>
        <button type="button" className={`chip ghosty ${value === null && !picking ? "on" : ""}`} onClick={() => { setPicking(false); onChange(null); }}>
          No reminder
        </button>
      </div>
      {(picking || custom) && (
        <label className="pick-day" htmlFor={`${idPrefix}-when`}>
          <span>Remind me on</span>
          <input
            id={`${idPrefix}-when`}
            type="datetime-local"
            value={value ? toLocalInput(new Date(value)) : ""}
            min={toLocalInput(new Date())}
            onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)}
          />
        </label>
      )}
      {value && <NotifyAsk />}
    </div>
  );
}
