"use client";

/**
 * Local (IndexedDB) history for trial / expired users. Pro users also get
 * cloud history via /api/history. Kept to the latest 60 items.
 */

export interface LocalHistoryItem {
  id: string;
  createdAt: number;
  image: Blob;
  thumb: Blob;
  mode: "ai_tryon" | "studio";
  sku_code?: string;
  fabric?: string;
  price?: string;
  sizes?: string[];
  aspect?: string;
}

const DB_NAME = "vastrai";
const STORE = "exports";
const MAX_ITEMS = 60;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        t.oncomplete = () => {
          db.close();
          resolve(req ? (req.result as T) : undefined);
        };
        t.onerror = () => {
          db.close();
          reject(t.error);
        };
      })
  );
}

export async function listLocalHistory(): Promise<LocalHistoryItem[]> {
  const all = (await tx<LocalHistoryItem[]>("readonly", (s) => s.getAll())) ?? [];
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function addLocalHistory(item: Omit<LocalHistoryItem, "id" | "createdAt">): Promise<string> {
  const id = crypto.randomUUID();
  await tx("readwrite", (s) => s.put({ ...item, id, createdAt: Date.now() }));
  const all = await listLocalHistory();
  if (all.length > MAX_ITEMS) {
    const extra = all.slice(MAX_ITEMS);
    await tx("readwrite", (s) => {
      for (const e of extra) s.delete(e.id);
    });
  }
  return id;
}

export async function getLocalHistory(id: string): Promise<LocalHistoryItem | undefined> {
  return tx<LocalHistoryItem>("readonly", (s) => s.get(id));
}

export async function deleteLocalHistory(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
}
