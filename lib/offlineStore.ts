// A small key-value store in IndexedDB, for working without signal.
//
// Two things live here, both per account:
//   snapshot:<user>:<event>   the last good load of a wedding, so the deck can
//                             open and be read with no network at all;
//   events:<user>             the list of weddings, so the picker isn't empty;
//   outbox:<user>             edits made offline, waiting to be sent
//                             (lib/outbox.ts).
//
// IndexedDB rather than localStorage: a guest list with its rooms and tasks
// runs past localStorage's few megabytes, and IndexedDB doesn't block the page
// while it writes. Every call fails soft — private browsing, a full disk, an
// old browser — returning nothing rather than throwing, because offline
// support is a convenience and must never break the online deck.

const DB_NAME = "wcd-offline";
const STORE = "kv";

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const req = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function idbSet(key: string, value: unknown): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbDel(key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Whether a failed request failed because there's no network, rather than
    because the server said no. Only the first is worth retrying later. */
export function isNetworkError(err: unknown): boolean {
  const e = err as { message?: string; name?: string; code?: string; status?: number } | null;
  if (!e) return false;
  if (e.name === "TimeoutError") return true;
  if (e.status === 0) return true;
  const m = (e.message || "").toLowerCase();
  return (
    m.includes("failed to fetch") ||
    m.includes("networkerror") ||
    m.includes("network request failed") ||
    m.includes("load failed") ||
    m.includes("fetch failed") ||
    m.includes("timed out")
  );
}
