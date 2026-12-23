// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { SEARCH_DELAY_MS, createEclipseCard } from "./eclipseCard";
import * as eclipse from "../astro/eclipse";
import { createTestCtx } from "../test-utils/testCtx";
import type { AppState } from "../state/appState";

const TOKYO = { lat: 35.6762, lng: 139.6503 };
const SAPPORO = { lat: 43.0618, lng: 141.3545 };
const LUXOR = { lat: 25.6872, lng: 32.6396 };

function mount(patch: Partial<AppState>) {
  const ctx = createTestCtx({ utcOffsetMin: 540, location: TOKYO, ...patch });
  const card = createEclipseCard(ctx);
  document.body.replaceChildren(card.root);
  const render = (): void => card.update(ctx.store.get(), ctx.store.get().time as Date);
  ctx.store.subscribe(render);
  render();
  return { ctx, card };
}

const heading = (name: RegExp): Promise<HTMLElement> => screen.findByRole("heading", { level: 3, name });

/** The rows under an eclipse's heading, as "label: value". */
function rows(h: HTMLElement): string[] {
  const block = h.closest(".eclipse") as HTMLElement;
  return Array.from(block.querySelectorAll(".time-row")).map(
    (r) => `${r.children[0].textContent}: ${r.children[1].textContent}`,
  );
}

describe("eclipse card", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it("lists the next lunar and solar eclipse seen from here, with a warning for the sun", async () => {
    const { card } = mount({ time: new Date("2026-12-23T03:00:00Z") });
    expect(card.root).not.toBeVisible(); // nothing to show before the first search
    const moon = await heading(/部分月食 · 2028年7月7日/);
    expect(card.root).toBeVisible();
    expect(rows(moon)).toEqual([
      "見える時間: 02:08–04:31",
      expect.stringMatching(/^食の最大: 03:19 · 南西 · 高度 11\.\d°$/),
      expect.stringMatching(/^欠ける割合: 面積の33%\(食分 0\.39\)$/),
    ]);
    const sun = screen.getByRole("heading", { level: 3, name: /部分日食 · 2030年6月1日/ });
    expect(rows(sun)[0]).toBe("見える時間: 15:53–18:13");
    expect(
      within(sun.closest(".eclipse") as HTMLElement).getByText(/日食グラスなしで見ないで/),
    ).toBeVisible();
    expect(
      within(moon.closest(".eclipse") as HTMLElement).queryByText(/日食グラス/),
    ).toBeNull();
  });

  it("gives the time of totality and of annularity", async () => {
    mount({ time: new Date("2028-08-01T00:00:00Z"), location: SAPPORO });
    const moon = await heading(/皆既月食 · 2029年1月1日/);
    expect(rows(moon)).toContain("皆既の時間: 01:15–02:28");
    const sun = screen.getByRole("heading", { level: 3, name: /金環日食 · 2030年6月1日/ });
    expect(rows(sun)).toContain("金環の時間: 16:54–16:58");
  });

  it("names a total solar eclipse", async () => {
    mount({ time: new Date("2027-08-01T00:00:00Z"), location: LUXOR, utcOffsetMin: 180, locale: "en" });
    const sun = await heading(/Total solar eclipse · Mon, Aug 2, 2027/);
    expect(rows(sun)).toContain("Totality: 13:01–13:08");
  });

  it("says when the moon sets first, and that totality stays out of sight", async () => {
    // Tokyo, morning of 2029-12-21: moonset comes before totality.
    mount({ time: new Date("2029-08-01T00:00:00Z") });
    const moon = await heading(/皆既月食 · 2029年12月21日/);
    const list = rows(moon);
    expect(list[0]).toMatch(/^見える時間: 05:54–06:48 \(06:48 月の入り\)$/);
    expect(list).toContain("皆既の時間: 地平線の下で見えない");
    expect(list.some((r) => r.startsWith("いちばん欠けて見える時刻: 06:48"))).toBe(true);
  });

  it("names the other day around midnight, and an eclipse under way at sunrise", async () => {
    // On a UTC+6 clock the lunar eclipse of 2028-07-06 starts before midnight.
    mount({ time: new Date("2026-12-23T00:00:00Z"), utcOffsetMin: 360 });
    const moon = await heading(/部分月食 · 2028年7月7日/);
    expect(rows(moon)[0]).toBe("見える時間: 7/6 23:08–01:31");
    // Madrid, 2030-06-01: the sun comes up with a part already covered.
    mount({
      time: new Date("2029-08-01T00:00:00Z"),
      location: { lat: 40.4168, lng: -3.7038 },
      utcOffsetMin: 120,
    });
    const sun = await heading(/部分日食 · 2030年6月1日/);
    expect(rows(sun)[0]).toMatch(/^見える時間: 06:46–08:07 \(06:46 日の出\)$/);
  });

  it("moves the clock to the eclipse and moves on once it is over", async () => {
    const { ctx } = mount({ time: new Date("2026-12-23T03:00:00Z") });
    await userEvent.click(await screen.findByRole("button", { name: "この日時に移動 (部分月食)" }));
    expect(ctx.store.get().time?.toISOString()).toMatch(/^2028-07-06T18:19/);
    // Still the same one while it lasts, the next one later that day.
    await new Promise((r) => setTimeout(r, SEARCH_DELAY_MS * 2));
    expect(screen.getByRole("heading", { level: 3, name: /2028年7月7日/ })).toBeVisible();
    ctx.store.set({ time: new Date("2028-07-06T22:00:00Z") });
    expect(await heading(/皆既月食 · 2029年1月1日/)).toBeVisible();
  });

  it("searches once per answer, not on every tick, and only after a pause", async () => {
    const spy = vi.spyOn(eclipse, "nextEclipse");
    const { ctx } = mount({ time: new Date("2026-12-23T03:00:00Z") });
    for (let s = 1; s <= 5; s++) ctx.store.set({ time: new Date(Date.UTC(2026, 11, 23, 3, 0, s)) });
    expect(spy).not.toHaveBeenCalled();
    await heading(/部分月食/);
    expect(spy).toHaveBeenCalledTimes(2);
    ctx.store.set({ time: new Date("2027-03-01T00:00:00Z") });
    await new Promise((r) => setTimeout(r, SEARCH_DELAY_MS * 2));
    expect(spy).toHaveBeenCalledTimes(2);
    // Another place needs new answers; another clock only new times.
    ctx.store.set({ location: SAPPORO });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(4));
    ctx.store.set({ utcOffsetMin: 0 });
    expect(await screen.findByText("06:41–09:03")).toBeVisible();
    expect(spy).toHaveBeenCalledTimes(4);
  });

  it("says so when no eclipse is in sight", async () => {
    vi.spyOn(eclipse, "nextEclipse").mockReturnValue(null);
    mount({ time: new Date("2026-12-23T03:00:00Z") });
    expect(await screen.findByText("25年以内に見える月食はありません")).toBeVisible();
    expect(screen.getByText("25年以内に見える日食はありません")).toBeVisible();
  });
});
