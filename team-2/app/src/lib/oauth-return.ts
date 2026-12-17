// When someone opens the connector's permission page signed out, Google sign-in brings them back to the entry page.
// This remembers the permission page (in this tab only) so the entry page can send them straight back to it.

const KEY = "bloom:v1:oauth-return";
const PATH = "/oauth/consent";

export function rememberConsentPage() {
  try { sessionStorage.setItem(KEY, `${location.pathname}${location.search}`); } catch {}
}

// The permission page to go back to, once; only ever Bloom's own consent page
export function takeConsentReturn(): string | null {
  try {
    const saved = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return saved && (saved === PATH || saved.startsWith(`${PATH}?`)) ? saved : null;
  } catch {
    return null;
  }
}
