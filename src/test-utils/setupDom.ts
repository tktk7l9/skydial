// Shared setup for the jsdom-based UI tests. Node-environment tests (the
// pure lib layer) load this too, so every DOM stub is guarded.

import "@testing-library/jest-dom/vitest";

if (typeof window !== "undefined") {
  // jsdom ships none of these; the UI only needs them to exist.
  class NoopResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  globalThis.ResizeObserver ??= NoopResizeObserver as unknown as typeof ResizeObserver;

  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;

  // jsdom 31 implements pointer capture but keeps no active pointers for
  // synthetic events, so its setPointerCapture throws NotFoundError. Replace it
  // outright instead of only filling a gap.
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  proto.setPointerCapture = () => undefined;
  proto.releasePointerCapture = () => undefined;
  proto.hasPointerCapture = () => false;

  // jsdom 31 schedules animation frames through the window's setTimeout, so a
  // test that fakes setTimeout would also freeze (or, after useRealTimers,
  // drop) the draw loops. Drive frames from the real timer, as jsdom 30 did.
  const realSetTimeout = globalThis.setTimeout.bind(globalThis);
  const realClearTimeout = globalThis.clearTimeout.bind(globalThis);
  window.requestAnimationFrame = (cb: FrameRequestCallback): number =>
    realSetTimeout(() => cb(performance.now()), 16) as unknown as number;
  window.cancelAnimationFrame = (id: number): void => realClearTimeout(id);
}
