"use client";

import { useEffect, useState } from "react";
import { ruleSuggestion } from "./suggest";
import type { Suggestion } from "./types";

// Waits until the person pauses typing, then asks for one suggested next step.
// With no AI allowance left (aiAllowed false), the built-in rules answer without calling the AI.
export function useSuggestion(idea: string, existing: string[] = [], enabled = true, minLength = 8, aiAllowed = true) {
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [thinking, setThinking] = useState(false);
  const existingKey = existing.join("|");
  const text = idea.trim();
  const active = enabled && text.length >= minLength;

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      if (!aiAllowed) {
        setSuggestion(ruleSuggestion(text, existingKey ? existingKey.split("|") : []));
        return;
      }
      setThinking(true);
      try {
        const res = await fetch("/api/suggest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idea: text, existing: existingKey ? existingKey.split("|") : [] }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("suggest failed");
        setSuggestion((await res.json()) as Suggestion);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setSuggestion(ruleSuggestion(text, existingKey ? existingKey.split("|") : []));
      } finally {
        if (!controller.signal.aborted) setThinking(false);
      }
    }, 900);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, existingKey, active, aiAllowed]);

  return { suggestion: active ? suggestion : null, thinking: active && thinking };
}
