export interface OfflineQueueItem {
  id: string;
  endpoint: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
}

const STORAGE_KEY = 'kb_offline_queue_v1';
const DB_NAME = 'kitaab-band-offline';
const STORE_NAME = 'queue';

let memoryQueue: OfflineQueueItem[] = [];

function canUseLocalStorage(): boolean {
  return typeof globalThis !== 'undefined' && typeof globalThis.localStorage !== 'undefined';
}

function loadQueue(): OfflineQueueItem[] {
  if (canUseLocalStorage()) {
    try {
      const raw = globalThis.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as OfflineQueueItem[];
        if (Array.isArray(parsed)) {
          memoryQueue = parsed;
          return parsed;
        }
      }
    } catch {
      // Fall back to in-memory list.
    }
  }
  return [...memoryQueue];
}

function saveQueue(items: OfflineQueueItem[]): void {
  memoryQueue = [...items];
  if (canUseLocalStorage()) {
    try {
      globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Ignore quota errors.
    }
  }
  // Best-effort IndexedDB mirror when running in a browser.
  if (typeof globalThis !== 'undefined' && 'indexedDB' in globalThis && globalThis.indexedDB) {
    try {
      const req = globalThis.indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.clear();
        for (const item of items) {
          store.put(item);
        }
      };
    } catch {
      // Non-fatal; localStorage + memory already persisted.
    }
  }
}

/**
 * F48 — Enqueue an offline mark/session mutation for reload recovery & replay.
 */
export function enqueueOfflineItem(
  endpoint: string,
  payload: Record<string, unknown>,
): OfflineQueueItem {
  const items = loadQueue();
  const item: OfflineQueueItem = {
    id: `oq-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    endpoint,
    payload,
    createdAt: new Date().toISOString(),
    attempts: 0,
  };
  items.push(item);
  saveQueue(items);
  return item;
}

export function getOfflineQueue(): OfflineQueueItem[] {
  return loadQueue();
}

export function clearOfflineQueue(): void {
  saveQueue([]);
}

/**
 * Replay queued items in FIFO order against `apiBase`.
 * Keeps failed items in the queue honestly and returns flushed vs remaining counts.
 */
export async function flushOfflineQueue(
  apiBase: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ flushed: number; remaining: number; failedIds: string[] }> {
  const items = loadQueue();
  const remaining: OfflineQueueItem[] = [];
  const failedIds: string[] = [];
  let flushed = 0;

  for (const item of items) {
    try {
      const res = await fetchImpl(`${apiBase}${item.endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.payload),
      });
      if (res.ok) {
        flushed += 1;
      } else {
        failedIds.push(item.id);
        remaining.push({ ...item, attempts: item.attempts + 1 });
      }
    } catch {
      failedIds.push(item.id);
      remaining.push({ ...item, attempts: item.attempts + 1 });
    }
  }

  saveQueue(remaining);
  return { flushed, remaining: remaining.length, failedIds };
}
