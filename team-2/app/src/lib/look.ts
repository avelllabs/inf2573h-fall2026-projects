// The app's colour theme and light/dark mode. Saved per browser, so they also apply on the login page.
// Every theme shares the same riso style (type, shapes, offset shadows); only the inks change.
export const LOOK_KEY = "bloom:v1:look";
export const MODE_KEY = "bloom:v1:mode";

export type Look = "riso" | "sage" | "clay" | "plum";
export type Mode = "light" | "dark" | "system";

export const LOOKS: { id: Look; name: string; blurb: string; swatches: string[] }[] = [
  { id: "riso", name: "Riso", blurb: "Cobalt and blush inks on cream paper.", swatches: ["#1e2a5a", "#3155c9", "#efa8c0", "#f5efe4"] },
  { id: "sage", name: "Sage", blurb: "Moss and forest green, with a peach blush.", swatches: ["#1f3326", "#3d6b4a", "#e2a98a", "#f3f0e6"] },
  { id: "clay", name: "Clay", blurb: "Terracotta and sand, with olive leaves.", swatches: ["#3a2420", "#a84d35", "#d9b27c", "#f6efe6"] },
  { id: "plum", name: "Plum", blurb: "Aubergine and lilac, with a little butter yellow.", swatches: ["#2e2140", "#6b3fa0", "#ecc36a", "#f4f0f5"] },
];

const LOOK_IDS: string[] = LOOKS.map((l) => l.id);

export const MODES: { id: Mode; name: string }[] = [
  { id: "light", name: "Light" },
  { id: "dark", name: "Dark" },
  { id: "system", name: "Match system" },
];

const isLook = (v: string | null): v is Look => v !== null && LOOK_IDS.includes(v);
const isMode = (v: string | null): v is Mode => v === "light" || v === "dark" || v === "system";

export function currentLook(): Look {
  if (typeof document === "undefined") return "riso";
  const l = document.documentElement.getAttribute("data-look");
  return isLook(l) ? l : "riso";
}

export function applyLook(look: Look) {
  document.documentElement.setAttribute("data-look", look);
  try {
    localStorage.setItem(LOOK_KEY, look);
  } catch {
    // The theme still applies for this visit
  }
}

export function savedMode(): Mode {
  try {
    const m = localStorage.getItem(MODE_KEY);
    return isMode(m) ? m : "light";
  } catch {
    return "light";
  }
}

const systemDark = () => typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;

// <html data-mode> always holds the mode actually showing: "light" or "dark"
function showMode(mode: Mode) {
  document.documentElement.setAttribute("data-mode", mode === "dark" || (mode === "system" && systemDark()) ? "dark" : "light");
}

export function applyMode(mode: Mode) {
  showMode(mode);
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {}
}

// With "Match system", follow the computer when it switches between light and dark
export function watchSystemMode(): () => void {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => savedMode() === "system" && showMode("system");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

// Runs before the first paint (see layout.tsx), so switching themes or modes never flashes.
// "botanical" was the old Field guide theme; its colours live on as Sage.
export const PRE_PAINT = `(function(){try{var d=document.documentElement,l=localStorage.getItem(${JSON.stringify(LOOK_KEY)}),m=localStorage.getItem(${JSON.stringify(MODE_KEY)});if(l==="botanical")l="sage";if(${JSON.stringify(LOOK_IDS)}.indexOf(l)>-1)d.setAttribute("data-look",l);d.setAttribute("data-mode",m==="dark"||(m==="system"&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light")}catch(e){}})()`;
