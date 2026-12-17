// Replay may include participant-authored content, but never authentication credentials.
// Keep rendering attributes intact: masking class/style/stylesheet hrefs destroys replay layout.
export function replayAttribute(name: string, value: string, element?: Element): string {
  if (/password|token|secret|authorization/i.test(name)) return "[redacted]";
  const key = name.toLowerCase();
  if (key === "value" && element?.matches("input[type='password'], input[type='hidden'], input[type='file']")) return "[redacted]";
  if (["href", "src", "action", "formaction", "poster", "xlink:href"].includes(key)) {
    // SVG references contain only local drawing IDs, not navigation/auth fragments.
    if (element?.namespaceURI === "http://www.w3.org/2000/svg" && /^#[\w:-]+$/.test(value)) return value;
    try {
      const url = new URL(value, window.location.origin);
      if (!["http:", "https:"].includes(url.protocol)) return "";
      return url.origin + url.pathname;
    } catch { return ""; }
  }
  if (key === "srcset") return "";
  return value;
}
