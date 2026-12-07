const DB_NAME = 'city-online-glb-cache';
const STORE_NAME = 'files';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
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

export async function getCachedGlb(url: string): Promise<ArrayBuffer | null> {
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
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(buffer, url);
  } catch {
    // Ignore storage quota or private browsing errors gracefully
  }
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

    // Also retry periodically in case browser navigator.onLine lags behind radio reconnect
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
  onProgress?: (loadedBytes: number, totalBytes: number) => void;
  onConnectionStateChange?: (paused: boolean) => void;
}

/**
 * Downloads a GLB with HTTP Range byte-resume support so toggling mobile data or Wi-Fi OFF
 * pauses cleanly at the exact byte offset and resumes automatically when connection returns.
 */
export async function fetchGlbWithProgress(
  url: string,
  options: FetchGlbOptions,
): Promise<ArrayBuffer> {
  const { expectedBytes, signal, onProgress, onConnectionStateChange } = options;

  const cached = await getCachedGlb(url);
  if (cached) {
    onConnectionStateChange?.(false);
    onProgress?.(cached.byteLength, cached.byteLength);
    return cached;
  }

  let chunks: Uint8Array[] = [];
  let received = 0;
  let total = expectedBytes;

  while (true) {
    if (signal?.aborted) {
      throw new Error('Aborted');
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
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
      } else {
        // Server ignored Range or started fresh 200 stream
        chunks = [];
        received = 0;
        const headerLen = Number(res.headers.get('content-length') || 0);
        if (headerLen > 0) total = headerLen;
      }

      onConnectionStateChange?.(false);

      if (!res.body) {
        const buf = await res.arrayBuffer();
        const combined = new Uint8Array(received + buf.byteLength);
        let offset = 0;
        for (let i = 0; i < chunks.length; i++) {
          combined.set(chunks[i], offset);
          offset += chunks[i].byteLength;
        }
        combined.set(new Uint8Array(buf), offset);
        const out = combined.buffer;
        onProgress?.(out.byteLength, Math.max(total, out.byteLength));
        void idbPut(url, out);
        return out;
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
          chunks.push(value);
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
      // Pause cleanly at current byte offset instead of resetting or failing!
      onConnectionStateChange?.(true);
      await waitForConnectionRestore(signal);
      await new Promise<void>((r) => window.setTimeout(r, 650));
    }
  }

  const merged = new Uint8Array(received);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    merged.set(chunks[i], offset);
    offset += chunks[i].byteLength;
  }
  chunks = [];

  const buffer = merged.buffer;
  onConnectionStateChange?.(false);
  onProgress?.(buffer.byteLength, Math.max(total, buffer.byteLength));
  void idbPut(url, buffer);
  return buffer;
}
