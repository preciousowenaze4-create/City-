const DB_NAME = 'city-online-glb-cache';
const STORE_NAME = 'files';
const DB_VERSION = 2;

let dbPromise: Promise<IDBDatabase | null> | null = null;
let persistRequested = false;

function requestPersistentStorageOnce(): void {
  if (persistRequested) return;
  persistRequested = true;
  if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
    void navigator.storage.persist().catch(() => {});
  }
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  requestPersistentStorageOnce();
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          } else {
            // Purge stale cached GLB binaries when DB_VERSION bumps
            req.transaction?.objectStore(STORE_NAME).clear();
          }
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

async function idbGet(url: string): Promise<ArrayBuffer | null> {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(url);
      req.onsuccess = () => {
        const val = req.result;
        resolve(val instanceof ArrayBuffer && val.byteLength > 0 ? val : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(url: string, buffer: ArrayBuffer): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(buffer, url);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbHas(url: string): Promise<boolean> {
  const db = await openCacheDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).count(url);
      req.onsuccess = () => resolve(Number(req.result) > 0);
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function matchCacheStorage(url: string): Promise<Response | null> {
  if (typeof caches === 'undefined') return null;
  const candidates: string[] = [url];
  if (typeof window !== 'undefined') {
    try {
      const resolved = new URL(url, window.location.href);
      if (!candidates.includes(resolved.href)) candidates.push(resolved.href);
      if (resolved.origin === window.location.origin && !candidates.includes(resolved.pathname)) {
        candidates.push(resolved.pathname);
      }
    } catch {
      // Keep original url only
    }
  }
  for (const candidate of candidates) {
    try {
      const exact = await caches.match(candidate);
      if (exact && exact.ok) return exact;
      const loose = await caches.match(candidate, { ignoreSearch: true });
      if (loose && loose.ok) return loose;
    } catch {
      // Ignore CacheStorage access errors
    }
  }
  return null;
}

export async function hasCachedGlb(url: string): Promise<boolean> {
  if (await idbHas(url)) return true;

  const match = await matchCacheStorage(url);
  if (match) return true;

  return false;
}

export async function getCachedGlb(url: string): Promise<ArrayBuffer | null> {
  const fromIdb = await idbGet(url);
  if (fromIdb) return fromIdb;

  // Fallback to Service Worker CacheStorage (Workbox precache uses revision query params)
  const match = await matchCacheStorage(url);
  if (match) {
    try {
      const buf = await match.arrayBuffer();
      if (buf.byteLength > 0) {
        void idbPut(url, buf);
        return buf;
      }
    } catch {
      // Ignore read errors
    }
  }

  return null;
}

export function waitForConnectionRestore(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new Error('Aborted'));
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    let pollId = 0;

    const cleanup = () => {
      window.removeEventListener('online', onOnline);
      signal?.removeEventListener('abort', onAbort);
      if (pollId) window.clearInterval(pollId);
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const onOnline = () => {
      finish();
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Aborted'));
    };

    window.addEventListener('online', onOnline);
    signal?.addEventListener('abort', onAbort, { once: true });

    pollId = window.setInterval(() => {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        finish();
      }
    }, 2200);
  });
}

export interface FetchGlbOptions {
  expectedBytes: number;
  signal?: AbortSignal;
  allowOfflineSkip?: boolean;
  skipReturnBuffer?: boolean;
  maxNetworkRetries?: number;
  onProgress?: (loadedBytes: number, totalBytes: number) => void;
  onConnectionStateChange?: (paused: boolean) => void;
}

/**
 * Loads a GLB from IndexedDB/CacheStorage first for instant offline/repeat access,
 * or streams over HTTP with Range byte-resume support and stores the completed buffer.
 */
export async function fetchGlbWithProgress(
  url: string,
  options: FetchGlbOptions & ({ allowOfflineSkip: true } | { skipReturnBuffer: true }),
): Promise<ArrayBuffer | null>;
export async function fetchGlbWithProgress(
  url: string,
  options: FetchGlbOptions,
): Promise<ArrayBuffer>;
export async function fetchGlbWithProgress(
  url: string,
  options: FetchGlbOptions,
): Promise<ArrayBuffer | null> {
  const {
    expectedBytes,
    signal,
    allowOfflineSkip = false,
    skipReturnBuffer = false,
    maxNetworkRetries,
    onProgress,
    onConnectionStateChange,
  } = options;

  if (skipReturnBuffer) {
    const alreadyCached = await hasCachedGlb(url);
    if (alreadyCached) {
      onConnectionStateChange?.(false);
      onProgress?.(expectedBytes, expectedBytes);
      return null;
    }
  } else {
    const cached = await getCachedGlb(url);
    if (cached) {
      onConnectionStateChange?.(false);
      onProgress?.(cached.byteLength, cached.byteLength);
      return cached;
    }
  }

  let chunks: Uint8Array[] = [];
  let directBuf: Uint8Array | null = null;
  let received = 0;
  let total = expectedBytes;
  let networkAttempts = 0;

  while (true) {
    if (signal?.aborted) {
      throw new Error('Aborted');
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      // Even when navigator.onLine is false, check Service Worker precache / HTTP cache
      // before skipping same-origin models so the offline garage & cars always load.
      const fromCache = await matchCacheStorage(url);
      if (fromCache) {
        try {
          const cachedBuf = await fromCache.arrayBuffer();
          if (cachedBuf.byteLength > 0) {
            onConnectionStateChange?.(false);
            onProgress?.(cachedBuf.byteLength, Math.max(total, cachedBuf.byteLength));
            void idbPut(url, cachedBuf);
            return skipReturnBuffer ? null : cachedBuf;
          }
        } catch {
          // Fall through to SW fetch attempt
        }
      }

      const isSameOrigin =
        url.startsWith('/') ||
        (typeof window !== 'undefined' &&
          (() => {
            try {
              return new URL(url, window.location.href).origin === window.location.origin;
            } catch {
              return false;
            }
          })());

      if (isSameOrigin) {
        try {
          const swRes = await fetch(url, { cache: 'force-cache', signal });
          if (swRes.ok) {
            const buf = await swRes.arrayBuffer();
            if (buf.byteLength > 0) {
              onConnectionStateChange?.(false);
              onProgress?.(buf.byteLength, Math.max(total, buf.byteLength));
              void idbPut(url, buf);
              return skipReturnBuffer ? null : buf;
            }
          }
        } catch {
          // Truly unavailable offline
        }
      }

      if (allowOfflineSkip) {
        onConnectionStateChange?.(false);
        return null;
      }
      onConnectionStateChange?.(true);
      await waitForConnectionRestore(signal);
      await new Promise<void>((r) => window.setTimeout(r, 450));
      continue;
    }

    try {
      const headers: Record<string, string> = {};
      if (received > 0) {
        headers['Range'] = `bytes=${received}-`;
      }

      const res = await fetch(url, {
        mode: 'cors',
        headers,
        signal,
      });

      if (res.status === 416 && received > 0) {
        onConnectionStateChange?.(false);
        break;
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      if (res.status === 206) {
        const contentRange = res.headers.get('content-range') || '';
        const match = /\/(\d+)$/.exec(contentRange);
        if (match) {
          total = Number(match[1]) || total;
        }
        if (directBuf) {
          chunks = received > 0 ? [directBuf.slice(0, received)] : [];
          directBuf = null;
        }
      } else {
        chunks = [];
        directBuf = null;
        received = 0;
        const headerLen = Number(res.headers.get('content-length') || 0);
        if (headerLen > 0) {
          total = headerLen;
          if (headerLen <= 90_000_000 && res.body) {
            directBuf = new Uint8Array(headerLen);
          }
        }
      }

      onConnectionStateChange?.(false);

      if (!res.body) {
        const buf = await res.arrayBuffer();
        let out: ArrayBuffer;
        if (received === 0) {
          out = buf;
        } else {
          const combined = new Uint8Array(received + buf.byteLength);
          let offset = 0;
          if (directBuf) {
            combined.set(directBuf.subarray(0, received), 0);
            offset = received;
            directBuf = null;
          } else {
            for (let i = 0; i < chunks.length; i++) {
              combined.set(chunks[i], offset);
              offset += chunks[i].byteLength;
              chunks[i] = new Uint8Array(0);
            }
          }
          combined.set(new Uint8Array(buf), offset);
          out = combined.buffer;
        }
        onProgress?.(out.byteLength, Math.max(total, out.byteLength));
        await idbPut(url, out);
        return skipReturnBuffer ? null : out;
      }

      const reader = res.body.getReader();
      let streamCompleted = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          streamCompleted = true;
          break;
        }
        if (value && value.byteLength > 0) {
          if (directBuf) {
            if (received + value.byteLength <= directBuf.byteLength) {
              directBuf.set(value, received);
            } else {
              chunks = [directBuf.slice(0, received), value];
              directBuf = null;
            }
          } else {
            chunks.push(value);
          }
          received += value.byteLength;
          onConnectionStateChange?.(false);
          onProgress?.(received, Math.max(total, received));
        }
      }

      if (streamCompleted && received > 0) {
        break;
      }
    } catch (err) {
      if (signal?.aborted) {
        throw err instanceof Error ? err : new Error('Aborted');
      }
      if (allowOfflineSkip) {
        onConnectionStateChange?.(false);
        return null;
      }
      networkAttempts += 1;
      if (typeof maxNetworkRetries === 'number' && networkAttempts > maxNetworkRetries) {
        onConnectionStateChange?.(false);
        throw err instanceof Error ? err : new Error(`Failed to fetch ${url}`);
      }
      onConnectionStateChange?.(true);
      await waitForConnectionRestore(signal);
      await new Promise<void>((r) => window.setTimeout(r, 650));
    }
  }

  let buffer: ArrayBuffer;
  if (directBuf) {
    buffer = (
      received === directBuf.byteLength
        ? directBuf.buffer
        : directBuf.slice(0, received).buffer
    ) as ArrayBuffer;
    directBuf = null;
  } else {
    const merged = new Uint8Array(received);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      merged.set(chunks[i], offset);
      offset += chunks[i].byteLength;
      chunks[i] = new Uint8Array(0);
    }
    chunks = [];
    buffer = merged.buffer;
  }

  onConnectionStateChange?.(false);
  onProgress?.(buffer.byteLength, Math.max(total, buffer.byteLength));
  await idbPut(url, buffer);
  return skipReturnBuffer ? null : buffer;
}
