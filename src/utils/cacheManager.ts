// Client-side caching & non-blocking persistence manager for CampusLedger

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

class MemoryCache {
  private store = new Map<string, CacheEntry<unknown>>();
  private maxEntries: number;

  constructor(maxEntries = 200) {
    this.maxEntries = maxEntries;
  }

  get<T>(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    // Refresh recency for LRU behavior
    this.store.delete(key);
    this.store.set(key, entry);
    return entry.value as T;
  }

  set<T>(key: string, value: T, ttlMs = 5 * 60 * 1000): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + ttlMs,
    });
  }

  invalidatePrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }
}

export const appCache = new MemoryCache(300);

// Session-level view state cache so returning to a section restores instantly
const VIEW_CACHE_PREFIX = 'campusledger_view_';

export function getCachedViewState<T>(key: string, fallback: T): T {
  const mem = appCache.get<T>(`${VIEW_CACHE_PREFIX}${key}`);
  if (mem !== null) return mem;
  try {
    const raw = sessionStorage.getItem(`${VIEW_CACHE_PREFIX}${key}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    appCache.set(`${VIEW_CACHE_PREFIX}${key}`, parsed, 30 * 60 * 1000);
    return parsed;
  } catch {
    return fallback;
  }
}

export function setCachedViewState<T>(key: string, value: T): void {
  appCache.set(`${VIEW_CACHE_PREFIX}${key}`, value, 30 * 60 * 1000);
  try {
    sessionStorage.setItem(`${VIEW_CACHE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // Ignore sessionStorage quota or private-mode restriction
  }
}

// Non-blocking deferred localStorage writer with flush support
let pendingTimer: number | null = null;
let pendingIdleHandle: number | null = null;
let pendingKey: string | null = null;
let pendingData: unknown = null;
let pendingOnResult: ((result: StorageWriteResult) => void) | undefined;

export interface StorageWriteResult {
  ok: boolean;
  error?: string;
}

function performSyncWrite(key: string, data: unknown): StorageWriteResult {
  let serialized: string;
  try {
    serialized = JSON.stringify(data);
  } catch {
    return { ok: false, error: 'Failed to serialize application data for caching.' };
  }
  try {
    localStorage.setItem(key, serialized);
    return { ok: true };
  } catch (err) {
    const message =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.code === 22)
        ? 'Browser storage quota is full. Data is cached in memory; consider exporting or reducing large student photos.'
        : 'Unable to save changes to local browser storage.';
    return { ok: false, error: message };
  }
}

export function scheduleStorageWrite(
  key: string,
  data: unknown,
  onResult?: (result: StorageWriteResult) => void
): void {
  pendingKey = key;
  pendingData = data;
  pendingOnResult = onResult;

  if (pendingTimer !== null) {
    window.clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  if (pendingIdleHandle !== null && 'cancelIdleCallback' in window) {
    window.cancelIdleCallback(pendingIdleHandle);
    pendingIdleHandle = null;
  }

  pendingTimer = window.setTimeout(() => {
    pendingTimer = null;
    const run = () => {
      pendingIdleHandle = null;
      if (pendingKey && pendingData !== null) {
        const keyToWrite = pendingKey;
        const dataToWrite = pendingData;
        const cb = pendingOnResult;
        pendingData = null;
        const res = performSyncWrite(keyToWrite, dataToWrite);
        cb?.(res);
      }
    };
    if ('requestIdleCallback' in window) {
      pendingIdleHandle = window.requestIdleCallback(run, { timeout: 600 });
    } else {
      run();
    }
  }, 450);
}

export function flushScheduledStorageWrite(): StorageWriteResult {
  if (pendingTimer !== null) {
    window.clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  if (pendingIdleHandle !== null && 'cancelIdleCallback' in window) {
    window.cancelIdleCallback(pendingIdleHandle);
    pendingIdleHandle = null;
  }
  if (pendingKey && pendingData !== null) {
    const keyToWrite = pendingKey;
    const dataToWrite = pendingData;
    pendingData = null;
    return performSyncWrite(keyToWrite, dataToWrite);
  }
  return { ok: true };
}

// Asynchronous IndexedDB backup mirror (never blocks UI thread)
const IDB_NAME = 'campusledger_cache_db';
const IDB_STORE = 'snapshots';

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function saveBackupToIdb(key: string, value: unknown): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // IndexedDB backup is best-effort; ignore silently in restricted environments
  }
}

let pendingIdbTimer: number | null = null;
let pendingIdbKey: string | null = null;
let pendingIdbValue: unknown = null;

export function scheduleBackupToIdb(key: string, value: unknown): void {
  pendingIdbKey = key;
  pendingIdbValue = value;
  if (pendingIdbTimer !== null) {
    window.clearTimeout(pendingIdbTimer);
  }
  pendingIdbTimer = window.setTimeout(() => {
    pendingIdbTimer = null;
    if (pendingIdbKey && pendingIdbValue !== null) {
      const k = pendingIdbKey;
      const v = pendingIdbValue;
      pendingIdbValue = null;
      void saveBackupToIdb(k, v);
    }
  }, 900);
}

export async function loadBackupFromIdb<T>(key: string): Promise<T | null> {
  try {
    const db = await openCacheDb();
    const result = await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function clearAllCaches(): Promise<void> {
  appCache.clear();
  try {
    sessionStorage.clear();
  } catch {
    // Ignore
  }
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore
  }
}
