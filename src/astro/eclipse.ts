// Solar and lunar eclipses as seen from one place.
//
// Candidates come from the mean lunations (Meeus ch.49); whether an eclipse
// happens, and when, is read off the app's own sun and moon positions:
//  - lunar: distance of the moon from the axis of the earth's shadow. The air
//    enlarges the umbra as if the earth's radius were 88 km larger.
//  - solar: distance between the two discs for an observer on the ellipsoid.
// Contact times agree within about a minute with the National Astronomical
// Observatory of Japan (NAOJ) and with Astronomy Engine.

import { asind, atan2d, cosd, sind } from "./angles";
import { fromJulianDay, julianCenturies, toJulianDay, toJulianEphemerisDay } from "./julian";
import { moonEphemeris } from "./lunar";
import { lmst } from "./sidereal";
import { sunEphemeris } from "./solar";
import type { GeoLocation, Interval } from "./types";

const AU_KM = 149_597_870.7;
const EARTH_RADIUS_KM = 6378.14;
const EARTH_FLATTENING = 1 / 298.257;
/** Mean radius plus the air that darkens the edge of the umbra. */
const SHADOW_RADIUS_KM = 6371 + 88;
/** Moon's radius in earth radii (IAU). */
const MOON_RADIUS = 0.2725076;
/** Sun's semidiameter at 1 AU, degrees. */
const SUN_SEMIDIAMETER = 959.63 / 3600;
/** True altitude of a point that refraction (34′) lifts onto the horizon. */
const HORIZON = -34 / 60;

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const LUNATIONS_PER_YEAR = 12.3685;
/** Skip an eclipse if less than this share of the diameter is ever covered here. */
const MIN_MAGNITUDE = 0.01;
/** Far enough ahead for a solar eclipse to come round to any place on earth. */
const MAX_YEARS = 25;

export type EclipseBody = "sun" | "moon";

export interface EclipseHere {
  /** Which body is darkened: a solar or a lunar eclipse. */
  body: EclipseBody;
  /** Lunar: the eclipse itself. Solar: what this place sees at the maximum. */
  kind: "partial" | "annular" | "total";
  /** First and last contact with the umbra (lunar) or the solar disc. */
  start: Date;
  end: Date;
  /** Greatest eclipse, whether or not the body is up at that moment. */
  max: Date;
  /** The part of start–end with the body above the horizon. */
  visible: Interval;
  /** The deepest moment with the body above the horizon. */
  best: Date;
  /** Magnitude at `best`: the share of the diameter that is covered. */
  magnitude: number;
  /** Share of the disc's area that is covered at `best`, 0–1. */
  obscuration: number;
  /** Total or annular phase, if there is one, also when it is below the horizon. */
  central: Interval | null;
}

interface Vec {
  x: number;
  y: number;
  z: number;
}

function toVec(ra: number, dec: number, r: number): Vec {
  return { x: r * cosd(dec) * cosd(ra), y: r * cosd(dec) * sind(ra), z: r * sind(dec) };
}

function minus(a: Vec, b: Vec): Vec {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function norm(v: Vec): number {
  return Math.hypot(v.x, v.y, v.z);
}

function angleBetween(a: Vec, b: Vec): number {
  const cross = norm({
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  });
  return atan2d(cross, a.x * b.x + a.y * b.y + a.z * b.z);
}

/** Geocentric place of the observer (Meeus ch.11), km, in the frame of the date. */
function observer(date: Date, loc: GeoLocation): Vec {
  const u = atan2d((1 - EARTH_FLATTENING) * sind(loc.lat), cosd(loc.lat));
  const rhoCos = cosd(u) * EARTH_RADIUS_KM;
  const st = lmst(toJulianDay(date), loc.lng);
  return {
    x: rhoCos * cosd(st),
    y: rhoCos * sind(st),
    z: (1 - EARTH_FLATTENING) * sind(u) * EARTH_RADIUS_KM,
  };
}

/** Altitude of a direction over the observer's horizon, degrees. */
function altitudeOf(v: Vec, date: Date, loc: GeoLocation): number {
  const st = lmst(toJulianDay(date), loc.lng);
  const zenith = toVec(st, loc.lat, 1);
  return 90 - angleBetween(v, zenith);
}

/** One moment of an eclipse: how far apart the discs are, and how large. */
interface Moment {
  /** Distance between the centres, degrees. */
  separation: number;
  /** Radius of the body that gets covered, degrees. */
  covered: number;
  /** Radius of what covers it: the umbra, or the moon. */
  cover: number;
  /** Altitude of the eclipsed body's upper limb over the visible horizon. */
  limbAltitude: number;
}

function lunarMoment(date: Date, loc: GeoLocation): Moment {
  const jde = toJulianEphemerisDay(date);
  const sun = sunEphemeris(jde);
  const moon = moonEphemeris(jde);
  const moonVec = toVec(moon.ra, moon.dec, moon.distanceKm);
  const covered = asind(MOON_RADIUS * sind(moon.parallax));
  const moonParallax = asind(SHADOW_RADIUS_KM / moon.distanceKm);
  const sunParallax = asind(SHADOW_RADIUS_KM / (sun.distanceAU * AU_KM));
  return {
    separation: angleBetween(moonVec, toVec(sun.ra + 180, -sun.dec, 1)),
    covered,
    cover: moonParallax + sunParallax - SUN_SEMIDIAMETER / sun.distanceAU,
    limbAltitude: altitudeOf(minus(moonVec, observer(date, loc)), date, loc) + covered - HORIZON,
  };
}

function solarMoment(date: Date, loc: GeoLocation): Moment {
  const jde = toJulianEphemerisDay(date);
  const sun = sunEphemeris(jde);
  const moon = moonEphemeris(jde);
  const obs = observer(date, loc);
  const sunVec = minus(toVec(sun.ra, sun.dec, sun.distanceAU * AU_KM), obs);
  const moonVec = minus(toVec(moon.ra, moon.dec, moon.distanceKm), obs);
  const covered = SUN_SEMIDIAMETER / sun.distanceAU;
  return {
    separation: angleBetween(sunVec, moonVec),
    covered,
    cover: asind((MOON_RADIUS * EARTH_RADIUS_KM) / norm(moonVec)),
    limbAltitude: altitudeOf(sunVec, date, loc) + covered - HORIZON,
  };
}

function magnitudeOf(m: Moment): number {
  return (m.cover + m.covered - m.separation) / (2 * m.covered);
}

/** Share of the disc's area behind the cover, 0–1 (two overlapping circles). */
function obscurationOf(m: Moment): number {
  const { separation: d, covered: r, cover: R } = m;
  if (d <= Math.abs(R - r)) return Math.min(1, (R / r) ** 2);
  const a = Math.acos((d * d + r * r - R * R) / (2 * d * r));
  const b = Math.acos((d * d + R * R - r * r) / (2 * d * R));
  return (r * r * a + R * R * b - d * r * Math.sin(a)) / (Math.PI * r * r);
}

/** The time inside [lo, hi] where `f` is smallest; `f` must have one dip there. */
function minimize(f: (ms: number) => number, lo: number, hi: number): number {
  while (hi - lo > 1000) {
    const a = lo + (hi - lo) / 3;
    const b = hi - (hi - lo) / 3;
    if (f(a) < f(b)) hi = b;
    else lo = a;
  }
  return (lo + hi) / 2;
}

/** The time between `inside` (true) and `outside` (false) where `test` flips. */
function boundary(test: (ms: number) => boolean, inside: number, outside: number): number {
  while (Math.abs(outside - inside) > 500) {
    const mid = (inside + outside) / 2;
    if (test(mid)) inside = mid;
    else outside = mid;
  }
  return Math.round(inside);
}

/** The part of [start, end] with `up` true, or null. */
function visiblePart(up: (ms: number) => boolean, start: number, end: number): Interval | null {
  const step = (end - start) / 60;
  let first = -1;
  let last = -1;
  for (let i = 0; i <= 60; i++) {
    if (!up(start + i * step)) continue;
    if (first < 0) first = i;
    last = i;
  }
  if (first < 0) return null;
  const from = start + first * step;
  const to = start + last * step;
  return {
    start: new Date(first === 0 ? start : boundary(up, from, from - step)),
    end: new Date(last === 60 ? end : boundary(up, to, to + step)),
  };
}

/** Mean new moon number k (k + 0.5: full), and whether an eclipse is possible then. */
function lunation(k: number): { date: Date; nearNode: boolean } {
  const T = k / 1236.85;
  const jde = 2_451_550.09766 + 29.530588861 * k + 0.00015437 * T * T;
  const F = 160.7108 + 390.67050284 * k - 0.0016118 * T * T;
  // Meeus ch.54: no eclipse if |sin F| > 0.36.
  return { date: fromJulianDay(jde), nearNode: Math.abs(sind(F)) <= 0.36 };
}

/**
 * The first eclipse of the sun or moon that ends after `from` and has some part
 * above the horizon at `loc`. Penumbral lunar eclipses are left out: the eye
 * hardly notices them. Null if there is none within `maxYears`.
 */
export function nextEclipse(
  body: EclipseBody,
  from: Date,
  loc: GeoLocation,
  maxYears = MAX_YEARS,
): EclipseHere | null {
  const moment = (ms: number): Moment =>
    body === "moon" ? lunarMoment(new Date(ms), loc) : solarMoment(new Date(ms), loc);
  const years = julianCenturies(toJulianDay(from)) * 100;
  const phase = body === "moon" ? 0.5 : 0;
  const first = Math.floor(years * LUNATIONS_PER_YEAR) - 1 + phase;

  for (let k = first; k < first + maxYears * LUNATIONS_PER_YEAR; k++) {
    const { date, nearNode } = lunation(k);
    if (!nearNode || date.getTime() < from.getTime() - 2 * DAY_MS) continue;

    const max = minimize(
      (ms) => moment(ms).separation,
      date.getTime() - DAY_MS,
      date.getTime() + DAY_MS,
    );
    const touching = (ms: number): boolean => magnitudeOf(moment(ms)) > 0;
    if (!touching(max)) continue;
    const start = boundary(touching, max, max - 4 * HOUR_MS);
    const end = boundary(touching, max, max + 4 * HOUR_MS);
    if (end <= from.getTime()) continue;

    const visible = visiblePart((ms) => moment(ms).limbAltitude > 0, start, end);
    if (visible === null) continue;

    const best = Math.min(visible.end.getTime(), Math.max(visible.start.getTime(), max));
    const atBest = moment(best);
    if (magnitudeOf(atBest) < MIN_MAGNITUDE) continue;

    const inside = (ms: number): boolean => {
      const m = moment(ms);
      return m.separation < Math.abs(m.cover - m.covered);
    };
    const atMax = moment(max);
    const central: Interval | null = inside(max)
      ? {
          start: new Date(boundary(inside, max, start)),
          end: new Date(boundary(inside, max, end)),
        }
      : null;
    return {
      body,
      kind: central === null ? "partial" : atMax.cover > atMax.covered ? "total" : "annular",
      start: new Date(start),
      end: new Date(end),
      max: new Date(max),
      visible,
      best: new Date(best),
      magnitude: magnitudeOf(atBest),
      obscuration: obscurationOf(atBest),
      central,
    };
  }
  return null;
}
