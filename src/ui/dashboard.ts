// Dashboard: current sun/moon hero cards, the day timeline, and the times
// grid. Day-level results are cached per (day, location) — only the cheap
// per-instant positions recompute on each live tick.

import { moonDayEvents, sunDayEvents } from "../astro/events";
import type { MoonDayEvents, SunDayEvents } from "../astro/events";
import { blueHours, goldenHours } from "../astro/goldenhour";
import { moonPosition } from "../astro/lunar";
import { moonGlyph, moonPhase } from "../astro/moonphase";
import {
  nextPrincipalPhase,
  previousNewMoon,
  solsticeInstant,
} from "../astro/phaseevents";
import { sunPosition } from "../astro/solar";
import { tand } from "../astro/angles";
import type { GeoLocation, Interval } from "../astro/types";
import { calendarYear, dayStartFor } from "../state/dayWindow";
import type { AppState } from "../state/appState";
import type { MsgKey } from "../i18n/keys";
import type { AppCtx } from "../app";
import { clear, el } from "./dom";
import { createEclipseCard } from "./eclipseCard";
import { buildTimeline } from "./timelineBar";
import { createGpsControl } from "./gpsControl";

interface DayCache {
  key: string;
  dayStart: Date;
  sun: SunDayEvents;
  moon: MoonDayEvents;
  golden: Interval[];
  blue: Interval[];
  /** Tomorrow's sun events, computed lazily for the countdown banner. */
  nextSun?: SunDayEvents;
  /** Last new moon instant (ms) for the accurate moon age. */
  newMoonMs?: number;
}

function dayKey(dayStart: Date, loc: GeoLocation): string {
  return `${dayStart.getTime()}:${loc.lat.toFixed(4)}:${loc.lng.toFixed(4)}`;
}

function computeDay(time: Date, loc: GeoLocation, utcOffsetMin: number | null): DayCache {
  const dayStart = dayStartFor(time, utcOffsetMin);
  return {
    key: dayKey(dayStart, loc),
    dayStart,
    sun: sunDayEvents(dayStart, loc),
    moon: moonDayEvents(dayStart, loc),
    golden: goldenHours(dayStart, loc),
    blue: blueHours(dayStart, loc),
  };
}

/** The next thing worth counting down to, or null (polar edge cases). */
function nextCountdown(
  time: Date,
  day: DayCache,
  loc: GeoLocation,
): { key: MsgKey; ms: number } | null {
  const t = time.getTime();
  for (const iv of day.blue) {
    if (t >= iv.start.getTime() && t < iv.end.getTime()) {
      return { key: "blueEndsIn", ms: iv.end.getTime() - t };
    }
  }
  for (const iv of day.golden) {
    if (t >= iv.start.getTime() && t < iv.end.getTime()) {
      return { key: "goldenEndsIn", ms: iv.end.getTime() - t };
    }
  }
  const candidates: Array<{ key: MsgKey; at: Date | null }> = [];
  if (day.sun.riseSet.kind === "normal") {
    candidates.push(
      { key: "sunriseIn", at: day.sun.riseSet.rise },
      { key: "sunsetIn", at: day.sun.riseSet.set },
    );
  }
  const ahead = candidates
    .filter((c): c is { key: MsgKey; at: Date } => c.at !== null && c.at.getTime() > t)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  if (ahead.length > 0) {
    return { key: ahead[0].key, ms: ahead[0].at.getTime() - t };
  }
  // Today's events are all behind us — look at tomorrow's sunrise.
  day.nextSun ??= sunDayEvents(new Date(day.dayStart.getTime() + 86_400_000), loc);
  if (day.nextSun.riseSet.kind === "normal" && day.nextSun.riseSet.rise !== null) {
    return { key: "sunriseIn", ms: day.nextSun.riseSet.rise.getTime() - t };
  }
  return null;
}

/** Accurate moon age (days since the real last new moon), cached per day. */
function moonAgeDays(time: Date, day: DayCache): number {
  const t = time.getTime();
  if (
    day.newMoonMs === undefined ||
    t < day.newMoonMs ||
    t - day.newMoonMs > 29.9 * 86_400_000
  ) {
    day.newMoonMs = previousNewMoon(time).getTime();
  }
  return (t - day.newMoonMs) / 86_400_000;
}

export function createDashboard(ctx: AppCtx): {
  root: HTMLElement;
  update(s: AppState, time: Date): void;
} {
  // The banner lives outside the per-tick rebuild so its GPS progress and
  // error survive the 1 Hz live refresh.
  const banner = el(
    "div",
    { class: "card loc-banner", role: "note" },
    el("p", { class: "loc-banner-msg" }, ctx.tr("defaultLocationBanner")),
    el(
      "div",
      { class: "loc-banner-actions" },
      createGpsControl(ctx),
      el(
        "button",
        { type: "button", class: "btn", onclick: () => ctx.store.set({ tab: "map" }) },
        ctx.tr("pickOnMap"),
      ),
    ),
  );
  const content = el("div", {});
  const eclipses = createEclipseCard(ctx);
  const root = el(
    "div",
    {},
    banner,
    content,
    eclipses.root,
    el("p", { class: "footnote" }, ctx.tr("accuracyNote")),
  );
  let cache: DayCache | null = null;

  function timeRow(label: string, value: string, cls = ""): HTMLElement {
    return el(
      "div",
      { class: cls === "range" ? "time-row wide" : "time-row" },
      el("span", { class: "lbl" }, label),
      el("span", { class: `val ${cls}`.trim() }, value),
    );
  }

  function render(s: AppState, time: Date, day: DayCache): void {
    const loc = s.location;
    const sun = sunPosition(time, loc);
    const moon = moonPosition(time, loc);
    const phase = moonPhase(time);
    const glyph = moonGlyph(phase.name, loc.lat < 0);
    const fmtT = (d: Date | null): string => (d === null ? ctx.tr("noEvent") : ctx.fmtTime(d));

    clear(content);

    // --- Hero cards ---
    const sunCard = el(
      "div",
      { class: `card body-card sun${sun.altitude < 0 ? " below-horizon" : ""}` },
      el(
        "div",
        { class: "body-name" },
        el("span", { class: "dot" }),
        el("span", {}, ctx.tr("sun")),
      ),
      el("div", { class: "big" }, ctx.fmtDeg(sun.azimuth)),
      el(
        "div",
        { class: "sub" },
        `${ctx.trDir(sun.azimuth)} · ${ctx.tr("altitude")} ${ctx.fmtDeg(sun.apparentAltitude)}` +
          (sun.apparentAltitude > 0.1
            ? ` · ${ctx.tr("shadowRatio", {
                r:
                  1 / tand(sun.apparentAltitude) > 99
                    ? "99+"
                    : (1 / tand(sun.apparentAltitude)).toFixed(1),
              })}`
            : ""),
      ),
    );
    const moonCard = el(
      "div",
      { class: `card body-card moon${moon.altitude < 0 ? " below-horizon" : ""}` },
      el(
        "div",
        { class: "body-name" },
        el("span", { class: "dot" }),
        el("span", {}, `${ctx.tr("moon")} ${glyph}`),
      ),
      el("div", { class: "big" }, ctx.fmtDeg(moon.azimuth)),
      el(
        "div",
        { class: "sub" },
        // Same shape as the sun card: direction · altitude · extra (SHIG 6).
        `${ctx.trDir(moon.azimuth)} · ${ctx.tr("altitude")} ${ctx.fmtDeg(moon.apparentAltitude)} · ${ctx.fmtPct(phase.illumination)}`,
      ),
    );
    content.append(el("div", { class: "hero" }, sunCard, moonCard));

    // --- Countdown banner ---
    const cd = nextCountdown(time, day, loc);
    if (cd !== null) {
      content.append(
        el(
          "div",
          { class: "card countdown" },
          ctx.tr(cd.key, { t: ctx.fmtDur(cd.ms) }),
        ),
      );
    }

    // --- Timeline ---
    const timelineCard = el("div", { class: "card" }, el("h2", {}, ctx.fmtDate(time)));
    // The band is a picture of the times listed below it; AT reads the list.
    const timeline = buildTimeline(day.dayStart, day.sun, day.golden, day.blue, time);
    timeline.setAttribute("aria-hidden", "true");
    timelineCard.append(timeline);
    const scale = el("div", { class: "timeline-scale", "aria-hidden": "true" });
    for (const h of [0, 6, 12, 18, 24]) scale.append(el("span", {}, String(h)));
    timelineCard.append(scale);

    // --- Date quick jumps ---
    const sameClockOn = (target: Date, s2: AppState): Date => {
      const targetDayStart = dayStartFor(target, s2.utcOffsetMin);
      const sinceMidnight = time.getTime() - day.dayStart.getTime();
      return new Date(targetDayStart.getTime() + sinceMidnight);
    };
    const chip = (label: string, jump: () => Date): HTMLElement =>
      el(
        "button",
        { type: "button", class: "pill", onclick: () => ctx.store.set({ time: jump() }) },
        label,
      );
    const year = calendarYear(time, s.utcOffsetMin);
    // "Tomorrow's sunset" is the most common question after today's, so a
    // day step sits first, ahead of the seasonal jumps (SHIG 20, 22). The
    // step goes through the neighbouring day's noon so a DST change in the
    // device zone cannot land it on the same day.
    const dayStep = (days: number): Date =>
      sameClockOn(new Date(day.dayStart.getTime() + (days * 24 + 12) * 3_600_000), s);
    timelineCard.append(
      el(
        "div",
        { class: "pillgroup chips" },
        chip(ctx.tr("chipPrevDay"), () => dayStep(-1)),
        chip(ctx.tr("chipNextDay"), () => dayStep(1)),
        chip(ctx.tr("domeSummerSolstice"), () => sameClockOn(solsticeInstant(year, "jun"), s)),
        chip(ctx.tr("domeWinterSolstice"), () => sameClockOn(solsticeInstant(year, "dec"), s)),
        chip(ctx.tr("chipNextFull"), () => nextPrincipalPhase(time, "full")),
        chip(ctx.tr("chipNextNew"), () => nextPrincipalPhase(time, "new")),
      ),
    );
    content.append(timelineCard);

    // --- Sun times ---
    const sunTimes = el("div", { class: "times" });
    if (day.sun.riseSet.kind === "alwaysUp") {
      sunTimes.append(el("div", { class: "polar-note" }, ctx.tr("midnightSun")));
    } else if (day.sun.riseSet.kind === "alwaysDown") {
      sunTimes.append(el("div", { class: "polar-note" }, ctx.tr("polarNight")));
    } else {
      sunTimes.append(
        timeRow(ctx.tr("sunrise"), fmtT(day.sun.riseSet.rise)),
        timeRow(ctx.tr("sunset"), fmtT(day.sun.riseSet.set)),
      );
      const { rise, set } = day.sun.riseSet;
      if (rise !== null && set !== null && set.getTime() > rise.getTime()) {
        sunTimes.append(
          timeRow(ctx.tr("dayLength"), ctx.fmtDur(set.getTime() - rise.getTime())),
        );
      }
    }
    sunTimes.append(timeRow(ctx.tr("solarNoon"), ctx.fmtTime(day.sun.solarNoon.time)));
    const ivText = (ivs: Interval[]): string =>
      ivs.length === 0
        ? ctx.tr("noEvent")
        : ivs.map((iv) => `${ctx.fmtTime(iv.start)}–${ctx.fmtTime(iv.end)}`).join(" / ");
    sunTimes.append(
      timeRow(ctx.tr("goldenHour"), ivText(day.golden), "range"),
      timeRow(ctx.tr("blueHour"), ivText(day.blue), "range"),
      timeRow(ctx.tr("civilDawn"), fmtT(day.sun.civilDawn)),
      timeRow(ctx.tr("civilDusk"), fmtT(day.sun.civilDusk)),
      timeRow(ctx.tr("nauticalDawn"), fmtT(day.sun.nauticalDawn)),
      timeRow(ctx.tr("nauticalDusk"), fmtT(day.sun.nauticalDusk)),
      timeRow(ctx.tr("astronomicalDawn"), fmtT(day.sun.astronomicalDawn)),
      timeRow(ctx.tr("astronomicalDusk"), fmtT(day.sun.astronomicalDusk)),
    );
    content.append(el("div", { class: "card" }, el("h2", {}, ctx.tr("sun")), sunTimes));

    // --- Moon times ---
    const moonTimes = el("div", { class: "times" });
    if (day.moon.riseSet.kind === "alwaysUp") {
      moonTimes.append(el("div", { class: "polar-note" }, ctx.tr("moonAlwaysUp")));
    } else if (day.moon.riseSet.kind === "alwaysDown") {
      moonTimes.append(el("div", { class: "polar-note" }, ctx.tr("moonAlwaysDown")));
    } else {
      moonTimes.append(
        timeRow(ctx.tr("moonrise"), fmtT(day.moon.riseSet.rise)),
        timeRow(ctx.tr("moonset"), fmtT(day.moon.riseSet.set)),
      );
    }
    if (day.moon.riseSet.kind !== "alwaysDown") {
      moonTimes.append(timeRow(ctx.tr("moonTransit"), fmtT(day.moon.transit?.time ?? null)));
    }
    moonTimes.append(
      timeRow(
        ctx.tr("moonAge"),
        ctx.tr("moonAgeDays", { days: moonAgeDays(time, day).toFixed(1) }),
      ),
      timeRow(ctx.tr("illumination"), ctx.fmtPct(phase.illumination)),
      timeRow(
        glyph,
        ctx.tr(ctx.phaseKey(phase.name)),
        "range",
      ),
    );
    content.append(el("div", { class: "card" }, el("h2", {}, ctx.tr("moon")), moonTimes));
  }

  return {
    root,
    update(s, time) {
      const dayStart = dayStartFor(time, s.utcOffsetMin);
      const key = dayKey(dayStart, s.location);
      // The solver-heavy day events are cached per (day, location); the DOM
      // rebuild itself with cheap per-instant positions runs in well under
      // a millisecond at the 1 Hz live tick.
      if (cache === null || cache.key !== key) {
        cache = computeDay(time, s.location, s.utcOffsetMin);
      }
      // Until a location is chosen the times are Tokyo's; say so up front
      // and offer the two ways to fix it (SHIG 32, 42).
      banner.hidden = s.locationSource !== "default";
      render(s, time, cache);
      eclipses.update(s, time);
    },
  };
}
