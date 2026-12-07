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
  try {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(buffer, url);
  } catch {
    // Ignore storage quota or private browsing errors gracefully
  }
}

export async function fetchGlbWithProgress(
  url: string,
  expectedBytes: number,
  onProgress?: (loadedBytes: number, totalBytes: number) => void,
): Promise<ArrayBuffer> {
  const cached = await idbGet(url);
  if (cached) {
    onProgress?.(cached.byteLength, cached.byteLength);
    return cached;
  }

  const res = await fetch(url, { mode: 'cors' });
  if (!res.ok) {
    throw new Error(`Fetch ${res.status}: ${res.statusText || 'Failed'}`);
  }

  const headerLen = Number(res.headers.get('content-length') || 0);
  const total = headerLen > 0 ? headerLen : expectedBytes;

  if (!res.body) {
    const buf = await res.arrayBuffer();
    onProgress?.(buf.byteLength, Math.max(total, buf.byteLength));
    void idbPut(url, buf);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value && value.byteLength > 0) {
      chunks.push(value);
      received += value.byteLength;
      onProgress?.(received, Math.max(total, received));
    }
  }

  const merged = new Uint8Array(received);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    merged.set(chunks[i], offset);
    offset += chunks[i].byteLength;
  }

  const buffer = merged.buffer;
  onProgress?.(buffer.byteLength, Math.max(total, buffer.byteLength));
  void idbPut(url, buffer);
  return buffer;
}
