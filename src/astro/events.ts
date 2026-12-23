// Rise/set/twilight solving: scan a day window for threshold crossings of an
// altitude function, then refine each crossing by bisection to sub-second
// precision. Shared by the sun and the moon.

import type { GeoLocation, RiseSetResult } from "./types";
import { normalizeDeg180 } from "./angles";
import { moonGeocentricAltitude, moonHourAngle, moonRiseSetThreshold } from "./lunar";
import { sunAltitude, sunHourAngle } from "./solar";

export type AltitudeFn = (t: Date) => number;
/** Threshold may depend on time (the moon's parallax varies with distance). */
export type ThresholdFn = (t: Date) => number;

const SCAN_STEP_MS = 10 * 60 * 1000;
const BISECT_ITERATIONS = 30; // 10 min / 2^30 ≪ 1 ms

/** Sun rise/set altitude: refraction 34′ + semidiameter 16′. */
export const SUN_RISE_SET_ALTITUDE = -0.8333;
export const CIVIL_TWILIGHT_ALTITUDE = -6;
export const NAUTICAL_TWILIGHT_ALTITUDE = -12;
export const ASTRONOMICAL_TWILIGHT_ALTITUDE = -18;

export interface Crossings {
  rising: Date[];
  setting: Date[];
}

function bisect(
  g: (t: number) => number,
  loMs: number,
  hiMs: number,
): Date {
  let lo = loMs;
  let hi = hiMs;
  const rising = g(lo) < 0;
  for (let i = 0; i < BISECT_ITERATIONS; i++) {
    const mid = (lo + hi) / 2;
    const below = g(mid) < 0;
    if (below === rising) lo = mid;
    else hi = mid;
  }
  return new Date(Math.round((lo + hi) / 2));
}

/** All upward/downward crossings of `altitude(t) = threshold(t)` in [start, end). */
export function findCrossings(
  altitude: AltitudeFn,
  threshold: ThresholdFn,
  start: Date,
  end: Date,
): Crossings {
  const g = (ms: number): number => {
    const t = new Date(ms);
    return altitude(t) - threshold(t);
  };
  const rising: Date[] = [];
  const setting: Date[] = [];
  let prevMs = start.getTime();
  let prevG = g(prevMs);
  for (let ms = prevMs + SCAN_STEP_MS; ms <= end.getTime(); ms += SCAN_STEP_MS) {
    const curG = g(ms);
    if (prevG < 0 && curG >= 0) rising.push(bisect(g, prevMs, ms));
    else if (prevG >= 0 && curG < 0) setting.push(bisect(g, prevMs, ms));
    prevMs = ms;
    prevG = curG;
  }
  return { rising, setting };
}

/** First rise and first set in the window, or always-up/down classification. */
export function classifyRiseSet(
  altitude: AltitudeFn,
  threshold: ThresholdFn,
  start: Date,
  end: Date,
): RiseSetResult {
  const { rising, setting } = findCrossings(altitude, threshold, start, end);
  if (rising.length === 0 && setting.length === 0) {
    const mid = new Date((start.getTime() + end.getTime()) / 2);
    return altitude(mid) >= threshold(mid) ? { kind: "alwaysUp" } : { kind: "alwaysDown" };
  }
  return { kind: "normal", rise: rising[0] ?? null, set: setting[0] ?? null };
}

/**
 * Upper transit: the first time in [start, end] at which the hour angle passes
 * zero, or null. Not the time of the highest altitude, which for the moon is up
 * to a few minutes away because its declination changes meanwhile.
 */
export function findTransit(
  hourAngle: (t: Date) => number,
  altitude: AltitudeFn,
  start: Date,
  end: Date,
): { time: Date; altitude: number } | null {
  const h = (ms: number): number => normalizeDeg180(hourAngle(new Date(ms)));
  let prevMs = start.getTime();
  let prevH = h(prevMs);
  for (let ms = prevMs + SCAN_STEP_MS; ms <= end.getTime(); ms += SCAN_STEP_MS) {
    const curH = h(ms);
    // The wrap at the lower transit goes from +180 to −180, never upwards.
    if (prevH < 0 && curH >= 0) {
      const time = bisect(h, prevMs, ms);
      return { time, altitude: altitude(time) };
    }
    prevMs = ms;
    prevH = curH;
  }
  return null;
}

export interface SunDayEvents {
  riseSet: RiseSetResult;
  solarNoon: { time: Date; altitude: number };
  civilDawn: Date | null;
  civilDusk: Date | null;
  nauticalDawn: Date | null;
  nauticalDusk: Date | null;
  astronomicalDawn: Date | null;
  astronomicalDusk: Date | null;
}

export interface MoonDayEvents {
  riseSet: RiseSetResult;
  /**
   * Upper transit, or null when the moon stays below the horizon all day, or
   * when it has none that day: transits are 24h50m apart on average, so about
   * one day a month goes without.
   */
  transit: { time: Date; altitude: number } | null;
}

/** Moon rise/set/transit for the 24h window starting at `dayStart`. */
export function moonDayEvents(dayStart: Date, loc: GeoLocation): MoonDayEvents {
  const end = new Date(dayStart.getTime() + 24 * 3600 * 1000);
  const alt: AltitudeFn = (t) => moonGeocentricAltitude(t, loc);
  const riseSet = classifyRiseSet(alt, moonRiseSetThreshold, dayStart, end);
  const transit = findTransit((t) => moonHourAngle(t, loc), alt, dayStart, end);
  return {
    riseSet,
    transit: riseSet.kind === "alwaysDown" ? null : transit,
  };
}

/** All solar events for the 24h window starting at `dayStart`. */
export function sunDayEvents(dayStart: Date, loc: GeoLocation): SunDayEvents {
  const end = new Date(dayStart.getTime() + 24 * 3600 * 1000);
  const alt: AltitudeFn = (t) => sunAltitude(t, loc);
  const twilight = (h0: number): Crossings =>
    findCrossings(alt, () => h0, dayStart, end);
  const civil = twilight(CIVIL_TWILIGHT_ALTITUDE);
  const nautical = twilight(NAUTICAL_TWILIGHT_ALTITUDE);
  const astro = twilight(ASTRONOMICAL_TWILIGHT_ALTITUDE);
  // Solar days last up to 30 s more than 24 h, so a window that starts right at
  // noon (a far-away place in the device's time zone) may just miss the next one.
  const noonEnd = new Date(end.getTime() + SCAN_STEP_MS);
  const noon = findTransit((t) => sunHourAngle(t, loc), alt, dayStart, noonEnd);
  return {
    riseSet: classifyRiseSet(alt, () => SUN_RISE_SET_ALTITUDE, dayStart, end),
    solarNoon: noon as { time: Date; altitude: number },
    civilDawn: civil.rising[0] ?? null,
    civilDusk: civil.setting[0] ?? null,
    nauticalDawn: nautical.rising[0] ?? null,
    nauticalDusk: nautical.setting[0] ?? null,
    astronomicalDawn: astro.rising[0] ?? null,
    astronomicalDusk: astro.setting[0] ?? null,
  };
}
