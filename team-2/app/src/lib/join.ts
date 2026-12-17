// Garden invites. The iPhone app sends `<site>/join?garden=<name>`. That public page offers to open the app
// (`bloom://join?garden=<name>`, as Bloom has no Universal Links) or to carry on here. On the web the garden is
// remembered in this tab only (sessionStorage), so it survives Google sign-in and Community can offer to join it.
// The garden name is never sent to analytics: analytics only records the page path, /join.

const KEY = "bloom:v1:join";
export const MAX_GARDEN_NAME = 40;

export function cleanGardenName(raw: unknown): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string") return null;
  const name = Array.from(value.trim()).slice(0, MAX_GARDEN_NAME).join("").trim();
  return name || null;
}

// encodeURIComponent turns spaces, & and + into %-codes, so the app reads back the exact name
export function appJoinLink(garden: string): string {
  return `bloom://join?garden=${encodeURIComponent(garden)}`;
}

export function rememberJoin(garden: string) {
  try { sessionStorage.setItem(KEY, garden); } catch {}
}

export function pendingJoin(): string | null {
  try { return cleanGardenName(sessionStorage.getItem(KEY)); } catch { return null; }
}

export function forgetJoin() {
  try { sessionStorage.removeItem(KEY); } catch {}
}
