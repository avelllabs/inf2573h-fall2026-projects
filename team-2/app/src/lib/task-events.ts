import type { BloomData } from "./types";

export const TASK_EVENTS = {
  idea_created: ["idea_id", "input_method", "has_first_step", "has_reminder"],
  step_created: ["idea_id", "step_id", "step_source", "has_reminder"],
  reminder_saved: ["idea_id", "step_id"],
  step_completed: ["idea_id", "step_id"],
  idea_completed: ["idea_id"],
  idea_opened: ["idea_id", "idea_status"],
  garden_viewed: [],
  voice_started: ["voice_context"],
  voice_transcription_completed: ["voice_context"],
  voice_failed: ["voice_context", "error_type"],
  voice_memo_saved: ["material_id", "idea_id"],
} as const;
export type TaskEventName = keyof typeof TASK_EVENTS;
export type VoiceContext = "idea" | "step" | "voice_memo";
export type InputMethod = "text" | "voice";
export type TaskProperties = Partial<{
  idea_id: string; step_id: string; material_id: string; input_method: InputMethod;
  has_first_step: boolean; has_reminder: boolean; step_source: "you" | "bloom";
  idea_status: "growing" | "bloomed" | "composted"; voice_context: VoiceContext; error_type: string;
}>;
export type TaskEvent = { name: TaskEventName; properties: TaskProperties };
const ERRORS = new Set(["not-allowed", "service-not-allowed", "no-speech", "audio-capture", "network", "language-not-supported", "unsupported", "insecure-context", "start-failed", "other"]);
export function voiceError(code: string) { return ERRORS.has(code) ? code : "other"; }

export function taskProperties(name: string, raw: Record<string, unknown>): Record<string, unknown> | null {
  if (!Object.hasOwn(TASK_EVENTS, name)) return null;
  const result: Record<string, unknown> = {};
  for (const key of TASK_EVENTS[name as TaskEventName]) {
    const value = raw[key];
    if (["idea_id", "step_id", "material_id"].includes(key)) {
      // Only opaque UUIDs; never allow arbitrary participant text through ID fields.
      if (typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) result[key] = value;
    } else if (key === "has_first_step" || key === "has_reminder") {
      if (typeof value === "boolean") result[key] = value;
    } else {
      const values: Record<string, readonly string[]> = {
        input_method: ["text", "voice"], step_source: ["you", "bloom"],
        idea_status: ["growing", "bloomed", "composted"], voice_context: ["idea", "step", "voice_memo"],
        error_type: [...ERRORS],
      };
      if (typeof value === "string" && values[key]?.includes(value)) result[key] = value;
    }
  }
  return result;
}

// Intents are tab-local and never persisted. Only a confirmed matching snapshot emits success.
export class TaskEventQueue {
  private pending: { name: TaskEventName; properties: TaskProperties | ((data: BloomData) => TaskProperties); matches: (data: BloomData) => boolean }[] = [];
  add(name: TaskEventName, properties: TaskProperties | ((data: BloomData) => TaskProperties), matches: (data: BloomData) => boolean) {
    this.pending.push({ name, properties, matches });
  }
  confirm(data: BloomData, emit: (event: TaskEvent) => void) {
    const confirmed = this.pending.filter((item) => item.matches(data));
    this.pending = this.pending.filter((item) => !confirmed.includes(item));
    for (const item of confirmed) emit({ name: item.name, properties: typeof item.properties === "function" ? item.properties(data) : item.properties });
  }
}
