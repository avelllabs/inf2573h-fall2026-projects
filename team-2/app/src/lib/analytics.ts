import type { CaptureResult } from "posthog-js";
import { replayAllowed } from "./session-replay";
import { surveyProperties } from "./study-survey";
import { taskProperties } from "./task-events";

const PAGES = new Set(["/", "/login", "/welcome", "/privacy", "/oauth/consent", "/join", "/today", "/new", "/growing", "/garden", "/materials", "/community", "/settings", "/profile"]);

// Pages someone can open signed out (the entry and sign-in page, the "New to Bloom?" introduction) and pages
// that count either way (the privacy policy, the assistant-connector consent page, a garden invite). Queries never reach analytics.
export const SIGNED_OUT_PAGES = new Set(["/", "/login", "/welcome"]);
export const ANY_STATE_PAGES = new Set(["/privacy", "/oauth/consent", "/join"]);

export function analyticsPath(pathname: string): string {
  if (pathname === "/demo") return "/demo";
  if (pathname.startsWith("/demo/")) return demoAnalyticsPath(pathname.slice(5));
  if (PAGES.has(pathname)) return pathname;
  if (/^\/garden\/[^/]+$/.test(pathname)) return "/garden/:idea";
  return "/other";
}

// Virtual analytics URLs separate demo activity while the app keeps its existing routes.
export function demoAnalyticsPath(pathname: string): string {
  const path = PAGES.has(pathname) ? pathname : /^\/garden\/[^/]+$/.test(pathname) ? "/garden/:idea" : "/other";
  return path === "/today" || path === "/" ? "/demo" : `/demo${path}`;
}

// Keep ordinary event payloads limited to approved metadata; recorder snapshots use their own gate.
const ALLOWED_PROPERTIES = new Set([
  "token", "distinct_id", "$device_id", "$session_id", "$window_id", "$lib", "$lib_version",
  "$browser", "$browser_version", "$os", "$os_version", "$device_type", "$screen_height",
  "$screen_width", "$viewport_height", "$viewport_width", "$process_person_profile", "$is_identified", "$user_id",
  // "ios-app" in the iPhone app, "web" in a browser (set with posthog.register in components/Analytics.tsx)
  "app_platform",
]);

function personProperties(value: unknown): Record<string, string | boolean> {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(Object.entries(value).filter(([key, item]) =>
    ((key === "email" || key === "name") && typeof item === "string" && item.trim()) ||
    (key === "study_participant" && typeof item === "boolean"),
  ));
}

export function sanitizeAnalyticsEvent(event: CaptureResult): CaptureResult | null {
  if (event.event === "$snapshot") {
    if (!replayAllowed(String(event.properties.distinct_id)) || !Array.isArray(event.properties.$snapshot_data)) return null;
    // Preserve the recorder protocol, already masked before compression. No person/content extras.
    const keys = new Set([...ALLOWED_PROPERTIES, "$snapshot_data", "$snapshot_bytes", "$snapshot_host"]);
    return { uuid: event.uuid, event: event.event, timestamp: event.timestamp,
      properties: { ...Object.fromEntries(Object.entries(event.properties).filter(([key]) => keys.has(key))), session_mode: "account" } };
  }
  const survey = surveyProperties(event.event, event.properties);
  const task = taskProperties(event.event, event.properties);
  if (!survey && !task && !["$pageview", "$identify", "$set"].includes(event.event)) return null;
  const properties = Object.fromEntries(Object.entries(event.properties).filter(([key]) => ALLOWED_PROPERTIES.has(key)));
  const result: CaptureResult = { uuid: event.uuid, event: event.event, timestamp: event.timestamp, properties };
  if (survey) { Object.assign(properties, survey); return result; }
  if (task) {
    Object.assign(properties, task);
    properties.session_mode = event.properties.session_mode === "account" ? "account" : "demo";
    return result;
  }
  if (event.event === "$identify" || event.event === "$set") {
    if (event.event === "$identify" && typeof event.properties.$anon_distinct_id === "string") {
      properties.$anon_distinct_id = event.properties.$anon_distinct_id;
    }
    result.$set = {
      ...personProperties(event.properties.$set),
      ...personProperties(event.$set),
    };
    return result;
  }
  const path = analyticsPath(String(event.properties.page_path || "/other"));
  properties.page_path = path;
  properties.$pathname = path;
  properties.session_mode = ["account", "demo", "signed_out"].includes(event.properties.session_mode)
    ? event.properties.session_mode : "signed_out";
  try {
    properties.$current_url = new URL(event.properties.$current_url).origin + path;
  } catch { /* A malformed URL is omitted. */ }
  return result;
}
