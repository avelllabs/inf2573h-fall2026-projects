"use client";

import posthog from "posthog-js/no-external";
import { participationKey } from "./study-survey";

let owner: string | null = null;
let loading: Promise<unknown> | undefined;

export function replayAllowed(id = owner): boolean {
  try {
    return !!id && id !== "demo" && id === owner && posthog.is_capturing() &&
      posthog.get_distinct_id() === id && localStorage.getItem(participationKey(id)) === "true";
  } catch { return false; }
}

// Stop before Auth resets identity, so buffered snapshots cannot cross accounts.
export function stopReplay() {
  owner = null;
  posthog.stopSessionRecording();
}

export function syncReplay(id: string | null) {
  if (owner !== id) stopReplay();
  owner = id;
  if (!replayAllowed()) { posthog.stopSessionRecording(); return; }
  // Bundle the official recorder with Next.js; reuse the existing SDK singleton.
  loading ??= import("posthog-js/dist/posthog-recorder").catch(() => { loading = undefined; });
  void loading.then(() => {
    // Authentication or consent may have changed while the chunk loaded.
    if (owner === id && replayAllowed(id)) posthog.startSessionRecording();
  });
}
