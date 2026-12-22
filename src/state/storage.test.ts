// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openStorage, storage } from "./storage";

describe("storage", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("reads and writes localStorage", () => {
    storage.setItem("k", "1");
    expect(localStorage.getItem("k")).toBe("1");
    expect(storage.getItem("k")).toBe("1");
    storage.removeItem("k");
    expect(localStorage.getItem("k")).toBeNull();
    expect(storage.getItem("k")).toBeNull();
  });

  it("remembers values for the visit when the browser blocks site data", () => {
    const blocked = openStorage(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(blocked.getItem("k")).toBeNull();
    blocked.setItem("k", "1");
    expect(blocked.getItem("k")).toBe("1");
    blocked.removeItem("k");
    expect(blocked.getItem("k")).toBeNull();
  });

  it("prefers the newer value while the quota is used up, and lets go of it afterwards", () => {
    localStorage.setItem("k", "old");
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const s = openStorage();
    s.setItem("k", "new");
    expect(s.getItem("k")).toBe("new");
    full.mockRestore();
    s.setItem("k", "newer");
    localStorage.setItem("k", "from another tab");
    expect(s.getItem("k")).toBe("from another tab");
  });
});
