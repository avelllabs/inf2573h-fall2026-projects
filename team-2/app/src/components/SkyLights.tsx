"use client";

import { useSyncExternalStore } from "react";
import { DREAM_MOON, DREAM_MOON_VIEWBOX, DREAM_SUN, DREAM_SUN_VIEWBOX, skyLights, type SkyLight } from "@/lib/garden-art/dream";

// The sun and moon over the dreamy garden, where they are right now on this device's clock (skyLights in dream.ts).
// They move on every minute. The server doesn't know the visitor's time, so they appear once the page is running.

function everyMinute(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}
const thisMinute = () => Math.floor(Date.now() / 60_000);
const notYet = () => -1;

function Light({ at, className, viewBox, markup }: { at: SkyLight; className: string; viewBox: string; markup: string }) {
  return (
    <svg
      className={className}
      viewBox={viewBox}
      overflow="visible"
      style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%`, opacity: at.opacity }}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

export function SkyLights() {
  const minute = useSyncExternalStore(everyMinute, thisMinute, notYet);
  if (minute < 0) return null;
  const { sun, moon } = skyLights(new Date(minute * 60_000));
  return (
    <div className="dream-lights">
      {sun && <Light at={sun} className="dream-sun" viewBox={DREAM_SUN_VIEWBOX} markup={DREAM_SUN} />}
      {moon && <Light at={moon} className="dream-moon" viewBox={DREAM_MOON_VIEWBOX} markup={DREAM_MOON} />}
    </div>
  );
}
