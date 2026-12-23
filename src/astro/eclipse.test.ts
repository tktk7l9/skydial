import { nextEclipse } from "./eclipse";
import type { EclipseHere } from "./eclipse";
import { LUNAR_ECLIPSES, LUXOR, MADRID, SAPPORO, SOLAR_ECLIPSES } from "./__fixtures__/eclipses";
import type { EclipseFixture } from "./__fixtures__/eclipses";
import { TOKYO } from "./__fixtures__/ephemeris";
import { moonPosition } from "./lunar";
import { sunPosition } from "./solar";

const TOLERANCE_S = 45;

function find(...args: Parameters<typeof nextEclipse>): EclipseHere {
  const e = nextEclipse(...args);
  if (e === null) throw new Error("no eclipse found");
  return e;
}

function expectMatches(e: EclipseHere, fx: EclipseFixture): void {
  const close = (actual: Date | undefined, iso: string | null, label: string): void => {
    if (iso === null) {
      expect(actual, label).toBeUndefined();
      return;
    }
    const diff = Math.abs((actual as Date).getTime() - Date.parse(iso)) / 1000;
    expect(diff, `${label}: off by ${diff.toFixed(0)}s`).toBeLessThanOrEqual(TOLERANCE_S);
  };
  expect(e.kind).toBe(fx.kind);
  close(e.start, fx.start, "start");
  close(e.central?.start, fx.centralStart, "central start");
  close(e.max, fx.max, "maximum");
  close(e.central?.end, fx.centralEnd, "central end");
  close(e.end, fx.end, "end");
  if (fx.magnitude !== undefined) expect(Math.abs(e.magnitude - fx.magnitude)).toBeLessThan(0.005);
  if (fx.obscuration !== undefined) {
    expect(Math.abs(e.obscuration - fx.obscuration)).toBeLessThan(0.005);
  }
}

describe("nextEclipse", () => {
  it.each(LUNAR_ECLIPSES)("lunar: $name", (fx) => {
    expectMatches(find("moon", new Date(fx.from), fx.loc), fx);
  });

  it.each(SOLAR_ECLIPSES)("solar: $name", (fx) => {
    expectMatches(find("sun", new Date(fx.from), fx.loc), fx);
  });

  it("cuts the visible part at sunset", () => {
    // Madrid 2028-01-26: the sun sets between the maximum and the last contact.
    const e = find("sun", new Date("2027-09-01T00:00:00Z"), MADRID);
    expect(e.max.toISOString()).toMatch(/^2028-01-26T16:55/);
    expect(e.visible.start).toEqual(e.start);
    expect(e.visible.end.getTime()).toBeLessThan(e.end.getTime());
    expect(e.best).toEqual(e.max);
    // The upper limb touches the horizon at that moment.
    expect(sunPosition(e.visible.end, MADRID).altitude).toBeCloseTo(-0.84, 1);
  });

  it("cuts the visible part at moonrise and takes the deepest moment after it", () => {
    // Madrid 2028-12-31: the moon rises just after the middle of totality.
    const e = find("moon", new Date("2028-08-01T00:00:00Z"), MADRID);
    expect(e.kind).toBe("total");
    expect(e.visible.start.getTime()).toBeGreaterThan(e.max.getTime());
    expect(e.visible.end).toEqual(e.end);
    expect(e.best).toEqual(e.visible.start);
    expect(moonPosition(e.best, MADRID).altitude).toBeCloseTo(-0.83, 1);
  });

  it("reports what is covered while the moon is up, not the hidden maximum", () => {
    // Tokyo 2029-12-20: the moon sets before totality begins.
    const e = find("moon", new Date("2029-08-01T00:00:00Z"), TOKYO);
    expect(e.kind).toBe("total");
    expect(e.best.getTime()).toBeLessThan((e.central as { start: Date }).start.getTime());
    expect(e.magnitude).toBeGreaterThan(0.6);
    expect(e.magnitude).toBeLessThan(0.8);
    expect(e.obscuration).toBeLessThan(1);
  });

  it("skips eclipses below the horizon", () => {
    // 2027-08-02 (Luxor) and 2028-07-22 (Sydney) are not visible from Tokyo.
    expect(find("sun", new Date("2026-12-23T00:00:00Z"), TOKYO).max.getUTCFullYear()).toBe(2030);
    // The moon is down in Japan during the partial eclipse of 2028-01-12.
    expect(
      find("moon", new Date("2027-01-01T00:00:00Z"), SAPPORO).max.toISOString().slice(0, 10),
    ).toBe("2028-07-06");
  });

  it("skips an eclipse of which only a sliver shows before it ends", () => {
    // Tokyo 2025-03-14: the moon rises 13 seconds before the last contact.
    const e = find("moon", new Date("2025-01-01T00:00:00Z"), TOKYO);
    expect(e.max.toISOString().slice(0, 10)).toBe("2025-09-07");
  });

  it("returns the eclipse under way, and the next one once it is over", () => {
    const first = find("sun", new Date("2027-08-01T00:00:00Z"), LUXOR);
    const during = find("sun", new Date(first.end.getTime() - 1000), LUXOR);
    expect(during.max).toEqual(first.max);
    const after = find("sun", first.end, LUXOR);
    expect(after.start.getTime()).toBeGreaterThan(first.end.getTime());
  });

  it("returns null when nothing is visible within the search window", () => {
    // Tokyo sees no solar eclipse before 2030.
    expect(nextEclipse("sun", new Date("2026-12-23T00:00:00Z"), TOKYO, 3)).toBeNull();
  });
});
