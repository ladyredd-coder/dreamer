import type { DreamEntry } from "../types/dream";
import { SAMPLE_DREAMS } from "../data/sampleDreams";

const DB_NAME = "somnia_dream_archive";
const STORE_NAME = "dreams";
const DB_VERSION = 1;
const LS_FALLBACK_KEY = "somnia_dreams_v1";
const USER_DELETED_KEY = "somnia_user_deleted_v1";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error("Failed to open IndexedDB"));
  });
}

export async function loadDreams(): Promise<DreamEntry[]> {
  try {
    const db = await openDb();
    const items = await new Promise<DreamEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as DreamEntry[]) || []);
      req.onerror = () => reject(req.error);
    });

    if (items.length === 0 && !localStorage.getItem(USER_DELETED_KEY)) {
      await Promise.all(SAMPLE_DREAMS.map((dream) => saveDream(dream)));
      return [...SAMPLE_DREAMS].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }

    return items.sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  } catch {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        return JSON.parse(raw) as DreamEntry[];
      }
      if (!localStorage.getItem(USER_DELETED_KEY)) {
        localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(SAMPLE_DREAMS));
        return SAMPLE_DREAMS;
      }
    } catch {
      // Ignore storage errors
    }
    return SAMPLE_DREAMS;
  }
}

export async function saveDream(dream: DreamEntry): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(dream);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      const existing: DreamEntry[] = raw ? JSON.parse(raw) : [];
      const next = [dream, ...existing.filter((d) => d.id !== dream.id)];
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota exceeded on fallback
    }
  }
}

export async function deleteDream(id: string): Promise<void> {
  try {
    localStorage.setItem(USER_DELETED_KEY, "true");
  } catch {
    // Ignore
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY);
      if (raw) {
        const existing = JSON.parse(raw) as DreamEntry[];
        localStorage.setItem(
          LS_FALLBACK_KEY,
          JSON.stringify(existing.filter((d) => d.id !== id))
        );
      }
    } catch {
      // Ignore
    }
  }
}
