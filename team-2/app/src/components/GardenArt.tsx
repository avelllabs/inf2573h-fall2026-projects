import { filterDefs } from "@/lib/garden-art/flowers";
import { DREAM_FILTERS, DREAM_PLAIN, DREAM_PLAIN_VIEWBOX, DREAM_SKY, DREAM_SKY_VIEWBOX } from "@/lib/garden-art/dream";
import { SkyLights } from "./SkyLights";

// The SVG filters every flower and the dreamy scene use (washes, ink, pencil), added once per page.
// Kept out of view with zero size rather than display: none, which would switch the filters off.
const DEFS = filterDefs() + DREAM_FILTERS;

export function PlantFilters() {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
      <defs dangerouslySetInnerHTML={{ __html: DEFS }} />
    </svg>
  );
}

// The dreamy garden behind a card: a pastel sky down to the horizon, then the pale plain. The card sets
// --horizon and keeps its flowers below it, so no flower ever stands against the sky or the hills.
// The sky stretches to the card's width; the sun and moon keep their shape and sit where they are at this time of
// day (SkyLights). Small cards with a title over the sky (Home) leave them out with lights={false}.
export function DreamScene({ lights = true }: { lights?: boolean }) {
  return (
    <div className="dream-scene" aria-hidden="true">
      <svg className="dream-sky" viewBox={DREAM_SKY_VIEWBOX} preserveAspectRatio="none" dangerouslySetInnerHTML={{ __html: DREAM_SKY }} />
      {lights && <SkyLights />}
      <svg className="dream-plain" viewBox={DREAM_PLAIN_VIEWBOX} preserveAspectRatio="none" dangerouslySetInnerHTML={{ __html: DREAM_PLAIN }} />
    </div>
  );
}
