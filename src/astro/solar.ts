// Solar position (Meeus ch.25, low-accuracy method — geometric error ~0.01°).

import { cosd, normalizeDeg, sind } from "./angles";
import { eclipticToEquatorial, equatorialToHorizontal, meanObliquity, refraction } from "./coords";
import { julianCenturies, toJulianDay, toJulianEphemerisDay } from "./julian";
import { lmst } from "./sidereal";
import type { Equatorial, GeoLocation } from "./types";

export interface SunEphemeris extends Equatorial {
  /** Apparent ecliptic longitude in degrees. */
  lambda: number;
  distanceAU: number;
}

export interface SunPosition extends SunEphemeris {
  /** Azimuth from north, clockwise, degrees. */
  azimuth: number;
  /** True (geometric) altitude, degrees. */
  altitude: number;
  /** Altitude with atmospheric refraction applied. */
  apparentAltitude: number;
}

/**
 * Pull of Venus (A, B), Jupiter (C) and the moon (D) on the earth, plus one
 * long-period term (E), in degrees of solar longitude. From Meeus's earlier
 * "Astronomical Formulae for Calculators" ch.18, which counts centuries from
 * 1900; checked against Astronomy Engine (worst case 0.010° without, 0.005° with).
 */
function perturbations(jde: number): number {
  const T = (jde - 2_415_020) / 36525;
  return (
    0.00134 * cosd(153.23 + 22_518.7541 * T) +
    0.00154 * cosd(216.57 + 45_037.5082 * T) +
    0.002 * cosd(312.69 + 32_964.3577 * T) +
    0.00179 * sind(350.74 + 445_267.1142 * T - 0.00144 * T * T) +
    0.00178 * sind(231.19 + 20.2 * T)
  );
}

/** Geocentric apparent solar coordinates for a TT-based Julian day. */
export function sunEphemeris(jde: number): SunEphemeris {
  const T = julianCenturies(jde);
  const L0 = normalizeDeg(280.46646 + 36_000.76983 * T + 0.0003032 * T * T);
  const M = normalizeDeg(357.52911 + 35_999.05029 * T - 0.0001537 * T * T);
  const e = 0.016708634 - 0.000042037 * T - 0.0000001267 * T * T;
  const C =
    (1.914602 - 0.004817 * T - 0.000014 * T * T) * sind(M) +
    (0.019993 - 0.000101 * T) * sind(2 * M) +
    0.000289 * sind(3 * M);
  const trueLongitude = L0 + C + perturbations(jde);
  const trueAnomaly = M + C;
  const distanceAU =
    (1.000001018 * (1 - e * e)) / (1 + e * cosd(trueAnomaly));
  // Apparent longitude: correct for nutation and aberration via Ω.
  const omega = 125.04 - 1934.136 * T;
  const lambda = normalizeDeg(trueLongitude - 0.00569 - 0.00478 * sind(omega));
  const epsilon = meanObliquity(T) + 0.00256 * cosd(omega);
  const { ra, dec } = eclipticToEquatorial(lambda, 0, epsilon);
  return { ra, dec, lambda, distanceAU };
}

/** Topocentric-ish sun position (solar parallax ~8.8″ is ignored). */
export function sunPosition(date: Date, loc: GeoLocation): SunPosition {
  const eph = sunEphemeris(toJulianEphemerisDay(date));
  const st = lmst(toJulianDay(date), loc.lng);
  const { azimuth, altitude } = equatorialToHorizontal(eph, loc.lat, st);
  return {
    ...eph,
    azimuth,
    altitude,
    apparentAltitude: altitude + refraction(altitude),
  };
}

/** True altitude of the sun in degrees — the solver's objective function. */
export function sunAltitude(date: Date, loc: GeoLocation): number {
  const eph = sunEphemeris(toJulianEphemerisDay(date));
  const st = lmst(toJulianDay(date), loc.lng);
  return equatorialToHorizontal(eph, loc.lat, st).altitude;
}

/** Local hour angle in degrees (not normalized); 0 at solar noon. */
export function sunHourAngle(date: Date, loc: GeoLocation): number {
  return lmst(toJulianDay(date), loc.lng) - sunEphemeris(toJulianEphemerisDay(date)).ra;
}
