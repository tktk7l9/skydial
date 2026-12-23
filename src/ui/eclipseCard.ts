// The next lunar and the next solar eclipse visible from the chosen place.
//
// The search looks years ahead and takes tens of milliseconds, so it stays out
// of the 1 Hz dashboard rebuild: the card owns its DOM, searches after a short
// pause, and only when the previous answer no longer holds.

import { nextEclipse } from "../astro/eclipse";
import type { EclipseBody, EclipseHere } from "../astro/eclipse";
import { moonPosition } from "../astro/lunar";
import { sunPosition } from "../astro/solar";
import type { GeoLocation } from "../astro/types";
import type { AppCtx } from "../app";
import type { MsgKey } from "../i18n/keys";
import { dayStartFor } from "../state/dayWindow";
import type { AppState } from "../state/appState";
import { clear, el } from "./dom";

/** Long enough that dragging the time slider never waits for a search. */
export const SEARCH_DELAY_MS = 150;

const BODIES: readonly EclipseBody[] = ["moon", "sun"];

const TITLES: Record<EclipseBody, Record<EclipseHere["kind"], MsgKey>> = {
  // A lunar eclipse is never annular: the umbra is wider than the moon.
  moon: { partial: "eclipseMoonPartial", annular: "eclipseMoonTotal", total: "eclipseMoonTotal" },
  sun: { partial: "eclipseSunPartial", annular: "eclipseSunAnnular", total: "eclipseSunTotal" },
};

interface Answer {
  loc: GeoLocation;
  /** The search started here; the answer holds from this moment … */
  from: number;
  /** … until the eclipse is over (forever, if none was found). */
  until: number;
  eclipse: EclipseHere | null;
}

function holds(a: Answer | undefined, loc: GeoLocation, t: number): boolean {
  return (
    a !== undefined &&
    a.loc.lat === loc.lat &&
    a.loc.lng === loc.lng &&
    a.from <= t &&
    t < a.until
  );
}

function search(body: EclipseBody, loc: GeoLocation, from: number): Answer {
  const eclipse = nextEclipse(body, new Date(from), loc);
  return { loc, from, until: eclipse === null ? Infinity : eclipse.end.getTime(), eclipse };
}

/**
 * The eclipse to show at `t`. The search starts at midnight, so that moving the
 * clock back within the day needs no new one.
 */
function answerFor(body: EclipseBody, loc: GeoLocation, dayStart: number, t: number): Answer {
  const today = search(body, loc, dayStart);
  return t < today.until ? today : search(body, loc, t);
}

export function createEclipseCard(ctx: AppCtx): {
  root: HTMLElement;
  update(s: AppState, time: Date): void;
} {
  const list = el("div", {});
  const root = el(
    "section",
    { class: "card eclipses", hidden: true },
    el("h2", {}, ctx.tr("eclipses")),
    list,
  );
  const answers: Partial<Record<EclipseBody, Answer>> = {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let shownFor = "";

  function timeRow(label: string, value: string): HTMLElement {
    return el(
      "div",
      { class: "time-row wide" },
      el("span", { class: "lbl" }, label),
      el("span", { class: "val range" }, value),
    );
  }

  function block(body: EclipseBody, e: EclipseHere | null): HTMLElement {
    if (e === null) {
      const none = body === "moon" ? "eclipseNoMoon" : "eclipseNoSun";
      return el("p", { class: "polar-note" }, ctx.tr(none));
    }
    // A night's eclipse can run past midnight: name the day where it differs
    // from the one in the heading.
    const day = ctx.fmtDate(e.best);
    const clock = (d: Date): string =>
      ctx.fmtDate(d) === day ? ctx.fmtTime(d) : `${ctx.fmtShortDate(d)} ${ctx.fmtTime(d)}`;
    const span = (from: Date, to: Date): string => `${clock(from)}–${clock(to)}`;

    const where = (body === "moon" ? moonPosition : sunPosition)(e.best, ctx.store.get().location);
    const rise = ctx.tr(body === "moon" ? "moonrise" : "sunrise");
    const set = ctx.tr(body === "moon" ? "moonset" : "sunset");
    const clipped = [
      e.visible.start > e.start ? `${clock(e.visible.start)} ${rise}` : "",
      e.visible.end < e.end ? `${clock(e.visible.end)} ${set}` : "",
    ].filter((part) => part !== "");

    const rows = el(
      "div",
      { class: "times" },
      timeRow(
        ctx.tr("eclipseVisible"),
        span(e.visible.start, e.visible.end) + (clipped.length > 0 ? ` (${clipped.join(" / ")})` : ""),
      ),
    );
    if (e.central !== null) {
      const from = e.central.start > e.visible.start ? e.central.start : e.visible.start;
      const to = e.central.end < e.visible.end ? e.central.end : e.visible.end;
      rows.append(
        timeRow(
          ctx.tr(e.kind === "annular" ? "eclipseAnnularity" : "eclipseTotality"),
          from < to ? span(from, to) : ctx.tr("eclipseBelowHorizon"),
        ),
      );
    }
    rows.append(
      timeRow(
        ctx.tr(e.best.getTime() === e.max.getTime() ? "eclipseMaximum" : "eclipseDeepest"),
        `${clock(e.best)} · ${ctx.trDir(where.azimuth)} · ${ctx.tr("altitude")} ${ctx.fmtDeg(where.apparentAltitude)}`,
      ),
      timeRow(
        ctx.tr("eclipseCovered"),
        ctx.tr("eclipseCoveredValue", {
          area: ctx.fmtPct(e.obscuration),
          mag: e.magnitude.toFixed(2),
        }),
      ),
    );
    const title = ctx.tr(TITLES[body][e.kind]);
    return el(
      "div",
      { class: "eclipse" },
      el("h3", {}, `${title} · ${day}`),
      rows,
      body === "sun" ? el("p", { class: "eclipse-safety" }, ctx.tr("eclipseSafety")) : null,
      el(
        "div",
        { class: "pillgroup chips" },
        el(
          "button",
          {
            type: "button",
            class: "pill",
            // Two buttons say the same; the name tells them apart.
            "aria-label": `${ctx.tr("eclipseJump")} (${title})`,
            onclick: () => ctx.store.set({ time: e.best }),
          },
          ctx.tr("eclipseJump"),
        ),
      ),
    );
  }

  function show(): void {
    clear(list);
    for (const body of BODIES) {
      const answer = answers[body];
      if (answer !== undefined) list.append(block(body, answer.eclipse));
    }
    list.append(el("p", { class: "eclipse-note" }, ctx.tr("eclipseNote")));
    root.hidden = false;
  }

  return {
    root,
    update(s, time) {
      const t = time.getTime();
      const loc = s.location;
      clearTimeout(timer);
      const stale = BODIES.filter((body) => !holds(answers[body], loc, t));
      // Clock times are shown in the chosen zone.
      const zone = String(s.utcOffsetMin);
      if (stale.length === 0 && shownFor === zone) return;
      timer = setTimeout(() => {
        const dayStart = dayStartFor(time, s.utcOffsetMin).getTime();
        for (const body of stale) answers[body] = answerFor(body, loc, dayStart, t);
        shownFor = zone;
        show();
      }, SEARCH_DELAY_MS);
    },
  };
}
