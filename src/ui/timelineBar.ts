// The day timeline: layered horizontal bands for night → twilights → day,
// with golden/blue hour overlays and a "now" marker.

import {
  ASTRONOMICAL_TWILIGHT_ALTITUDE,
  CIVIL_TWILIGHT_ALTITUDE,
  NAUTICAL_TWILIGHT_ALTITUDE,
} from "../astro/events";
import type { SunDayEvents } from "../astro/events";
import type { Interval } from "../astro/types";
import { el } from "./dom";

const COLORS = {
  night: "#0a0f24",
  astro: "#141d3f",
  nautical: "#22305e",
  civil: "#3c5590",
  day: "#7cb3e8",
  golden: "rgb(240 163 94 / 85%)",
  blue: "rgb(96 130 220 / 85%)",
};

function frac(dayStart: Date, t: Date): number {
  return Math.min(1, Math.max(0, (t.getTime() - dayStart.getTime()) / 86_400_000));
}

function seg(from: number, to: number, color: string): HTMLElement {
  const s = el("div", { class: "seg" });
  s.style.left = `${(from * 100).toFixed(3)}%`;
  s.style.width = `${(Math.max(0, to - from) * 100).toFixed(3)}%`;
  s.style.background = color;
  return s;
}

export function buildTimeline(
  dayStart: Date,
  events: SunDayEvents,
  golden: Interval[],
  blue: Interval[],
  now: Date,
): HTMLElement {
  const bar = el("div", { class: "timeline" });
  bar.append(seg(0, 1, COLORS.night));

  /** The part of the day between an upward and a downward crossing. */
  const layer = (up: Date | null, down: Date | null, color: string): void => {
    const from = up === null ? 0 : frac(dayStart, up);
    const to = down === null ? 1 : frac(dayStart, down);
    if (to > from) {
      bar.append(seg(from, to, color));
    } else {
      // Down before up: the sun was already above the line at midnight, so the
      // band touches both edges.
      bar.append(seg(0, to, color));
      bar.append(seg(from, 1, color));
    }
  };

  // Twilight bands, widest (astro) first so narrower ones layer on top.
  const twilight = (dawn: Date | null, dusk: Date | null, altitude: number, color: string): void => {
    // Without a crossing the sun stays on one side of the line all day: above it on
    // the white nights of summer (London never leaves astronomical twilight in June),
    // below it in the polar night. Noon tells which.
    if (dawn === null && dusk === null && events.solarNoon.altitude < altitude) return;
    layer(dawn, dusk, color);
  };
  twilight(events.astronomicalDawn, events.astronomicalDusk, ASTRONOMICAL_TWILIGHT_ALTITUDE, COLORS.astro);
  twilight(events.nauticalDawn, events.nauticalDusk, NAUTICAL_TWILIGHT_ALTITUDE, COLORS.nautical);
  twilight(events.civilDawn, events.civilDusk, CIVIL_TWILIGHT_ALTITUDE, COLORS.civil);

  if (events.riseSet.kind === "alwaysUp") layer(null, null, COLORS.day);
  else if (events.riseSet.kind === "normal") layer(events.riseSet.rise, events.riseSet.set, COLORS.day);

  for (const iv of golden) {
    bar.append(seg(frac(dayStart, iv.start), frac(dayStart, iv.end), COLORS.golden));
  }
  for (const iv of blue) {
    bar.append(seg(frac(dayStart, iv.start), frac(dayStart, iv.end), COLORS.blue));
  }

  const marker = el("div", { class: "marker" });
  marker.style.left = `${(frac(dayStart, now) * 100).toFixed(3)}%`;
  bar.append(marker);
  return bar;
}
