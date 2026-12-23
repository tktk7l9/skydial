// Reference eclipses for eclipse.test.ts. Collected 2026-12-23.
//
// NAOJ — National Astronomical Observatory of Japan, Ephemeris Computation
// Office (eco.mtk.nao.ac.jp/cgi-bin/koyomi/eclipsey_l.cgi?eclid=20262 and
// ?eclid=20281): contact times to 0.1 min in UT+9h, magnitude to 0.001.
//
// Astronomy Engine 2.1 (npm `astronomy-engine`, MIT, verified by its author
// against JPL and NOVAS): SearchLunarEclipse / SearchLocalSolarEclipse, rounded
// to the second. `obscuration` is the covered share of the disc's area.

import type { GeoLocation } from "../types";
import { TOKYO, SYDNEY } from "./ephemeris";

export const SAPPORO: GeoLocation = { lat: 43.0618, lng: 141.3545 };
export const LUXOR: GeoLocation = { lat: 25.6872, lng: 32.6396 };
export const MADRID: GeoLocation = { lat: 40.4168, lng: -3.7038 };

export interface EclipseFixture {
  name: string;
  loc: GeoLocation;
  /** Search from here. */
  from: string;
  kind: "partial" | "annular" | "total";
  start: string;
  centralStart: string | null;
  max: string;
  centralEnd: string | null;
  end: string;
  magnitude?: number;
  obscuration?: number;
}

export const LUNAR_ECLIPSES: EclipseFixture[] = [
  {
    name: "2026-08-28 partial (NAOJ)",
    loc: MADRID,
    from: "2026-08-01T00:00:00Z",
    kind: "partial",
    start: "2026-08-28T02:33:30Z",
    centralStart: null,
    max: "2026-08-28T04:12:54Z",
    centralEnd: null,
    end: "2026-08-28T05:52:24Z",
    magnitude: 0.935,
  },
  {
    name: "2028-01-12 partial (NAOJ)",
    loc: MADRID,
    from: "2027-01-01T00:00:00Z",
    kind: "partial",
    start: "2028-01-12T03:43:54Z",
    centralStart: null,
    max: "2028-01-12T04:13:06Z",
    centralEnd: null,
    end: "2028-01-12T04:42:18Z",
    magnitude: 0.072,
  },
  {
    name: "2026-03-03 total (Astronomy Engine)",
    loc: TOKYO,
    from: "2026-01-01T00:00:00Z",
    kind: "total",
    start: "2026-03-03T09:49:45Z",
    centralStart: "2026-03-03T11:03:57Z",
    max: "2026-03-03T11:33:40Z",
    centralEnd: "2026-03-03T12:03:22Z",
    end: "2026-03-03T13:17:35Z",
    obscuration: 1,
  },
  {
    name: "2028-07-06 partial (Astronomy Engine)",
    loc: TOKYO,
    from: "2026-12-23T00:00:00Z",
    kind: "partial",
    start: "2028-07-06T17:08:19Z",
    centralStart: null,
    max: "2028-07-06T18:19:38Z",
    centralEnd: null,
    end: "2028-07-06T19:30:57Z",
    obscuration: 0.332,
  },
];

export const SOLAR_ECLIPSES: EclipseFixture[] = [
  {
    name: "Luxor 2027-08-02 total (Astronomy Engine)",
    loc: LUXOR,
    from: "2026-12-23T00:00:00Z",
    kind: "total",
    start: "2027-08-02T08:40:09Z",
    centralStart: "2027-08-02T10:01:55Z",
    max: "2027-08-02T10:05:08Z",
    centralEnd: "2027-08-02T10:08:20Z",
    end: "2027-08-02T11:26:23Z",
    obscuration: 1,
  },
  {
    name: "Sydney 2028-07-22 total (Astronomy Engine)",
    loc: SYDNEY,
    from: "2026-12-23T00:00:00Z",
    kind: "total",
    start: "2028-07-22T02:40:39Z",
    centralStart: "2028-07-22T03:59:27Z",
    max: "2028-07-22T04:01:24Z",
    centralEnd: "2028-07-22T04:03:19Z",
    end: "2028-07-22T05:14:34Z",
    obscuration: 1,
  },
  {
    name: "Sapporo 2030-06-01 annular (Astronomy Engine)",
    loc: SAPPORO,
    from: "2026-12-23T00:00:00Z",
    kind: "annular",
    start: "2030-06-01T06:41:07Z",
    centralStart: "2030-06-01T07:54:25Z",
    max: "2030-06-01T07:56:34Z",
    centralEnd: "2030-06-01T07:58:41Z",
    end: "2030-06-01T09:03:31Z",
    obscuration: 0.879,
  },
  {
    name: "Tokyo 2030-06-01 partial (Astronomy Engine)",
    loc: TOKYO,
    from: "2026-12-23T00:00:00Z",
    kind: "partial",
    start: "2030-06-01T06:53:20Z",
    centralStart: null,
    max: "2030-06-01T08:07:47Z",
    centralEnd: null,
    end: "2030-06-01T09:13:06Z",
    obscuration: 0.722,
  },
];
