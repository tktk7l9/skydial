// The browser's localStorage, minus its failure modes. Reading `localStorage`
// itself throws when the browser blocks site data, and setItem throws when the
// quota is used up; the first left a blank page, the second made settings look
// dead. Whatever cannot be stored is remembered for this visit only.

export type AppStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function openStorage(open: () => AppStorage = () => window.localStorage): AppStorage {
  // Values the browser refused, which win over what it still holds.
  const unsaved = new Map<string, string | null>();
  return {
    getItem(key) {
      const kept = unsaved.get(key);
      if (kept !== undefined) return kept;
      try {
        return open().getItem(key);
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        open().setItem(key, value);
        unsaved.delete(key);
      } catch {
        unsaved.set(key, value);
      }
    },
    removeItem(key) {
      try {
        open().removeItem(key);
        unsaved.delete(key);
      } catch {
        unsaved.set(key, null);
      }
    },
  };
}

export const storage = openStorage();
