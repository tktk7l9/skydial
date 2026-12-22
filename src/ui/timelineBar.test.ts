// @vitest-environment jsdom
import { sunDayEvents } from "../astro/events";
import { goldenHours, blueHours } from "../astro/goldenhour";
import type { GeoLocation } from "../astro/types";
import { buildTimeline } from "./timelineBar";

const NIGHT = "rgb(10, 15, 36)";
const ASTRO = "rgb(20, 29, 63)";
const NAUTICAL = "rgb(34, 48, 94)";
const CIVIL = "rgb(60, 85, 144)";
const DAY = "rgb(124, 179, 232)";

/** The bands of one color as [left, width] in percent of the day. */
function bands(dayStart: string, loc: GeoLocation) {
  const start = new Date(dayStart);
  const bar = buildTimeline(start, sunDayEvents(start, loc), goldenHours(start, loc), blueHours(start, loc), start);
  const segs = [...bar.querySelectorAll<HTMLElement>(".seg")];
  const of = (color: string): number[][] =>
    segs
      .filter((s) => s.style.background === color)
      .map((s) => [parseFloat(s.style.left), parseFloat(s.style.width)]);
  return { of, segs };
}

const LONDON = { lat: 51.5074, lng: -0.1278 };
const HELSINKI = { lat: 60.1699, lng: 24.9384 };
const TRONDHEIM = { lat: 63.4305, lng: 10.3951 };
const TROMSO = { lat: 69.65, lng: 18.96 };

describe("day timeline", () => {
  it("layers night, the three twilights and the day around noon", () => {
    const { of } = bands("2026-03-19T15:00:00Z", { lat: 35.6762, lng: 139.6503 });
    expect(of(NIGHT)).toEqual([[0, 100]]);
    const widths = [ASTRO, NAUTICAL, CIVIL, DAY].map((c) => {
      expect(of(c)).toHaveLength(1);
      return of(c)[0][1];
    });
    expect(widths).toEqual([...widths].sort((a, b) => b - a));
    expect(widths[3]).toBeGreaterThan(49);
    expect(widths[3]).toBeLessThan(52);
  });

  it("London in June: the night never gets darker than astronomical twilight", () => {
    const { of } = bands("2026-06-20T23:00:00Z", LONDON);
    expect(of(ASTRO)).toEqual([[0, 100]]);
    expect(of(NAUTICAL)).toHaveLength(1);
    expect(of(NAUTICAL)[0][1]).toBeLessThan(100);
  });

  it("Trondheim in June: civil twilight lasts all night", () => {
    const { of } = bands("2026-06-20T22:00:00Z", TRONDHEIM);
    expect(of(CIVIL)).toEqual([[0, 100]]);
    expect(of(DAY)).toHaveLength(1);
    expect(of(DAY)[0][1]).toBeGreaterThan(80);
  });

  it("dusk after midnight: the band touches both edges instead of vanishing", () => {
    // Helsinki on the solstice: civil twilight ends at 00:42 and starts again at 02:01 (UTC+3)
    const start = "2026-06-20T21:00:00Z";
    const events = sunDayEvents(new Date(start), HELSINKI);
    expect(events.civilDusk!.getTime()).toBeLessThan(events.civilDawn!.getTime());
    const [head, tail] = bands(start, HELSINKI).of(CIVIL);
    expect(head[0]).toBe(0);
    expect(head[1]).toBeGreaterThan(0);
    expect(tail[0]).toBeGreaterThan(head[1]);
    expect(tail[0] + tail[1]).toBeCloseTo(100, 1);
  });

  it("polar night: no day, and twilight only as far as the sun gets", () => {
    const { of } = bands("2026-12-20T23:00:00Z", TROMSO);
    expect(of(DAY)).toEqual([]);
    expect(of(CIVIL)).toHaveLength(1);
    // Deeper in the polar night even civil twilight never comes
    const svalbard = bands("2026-12-20T23:00:00Z", { lat: 78.22, lng: 15.65 });
    expect(svalbard.of(CIVIL)).toEqual([]);
    expect(svalbard.of(ASTRO)).toHaveLength(1);
  });

  it("midnight sun: the day fills the bar", () => {
    expect(bands("2026-06-20T22:00:00Z", TROMSO).of(DAY)).toEqual([[0, 100]]);
  });
});
