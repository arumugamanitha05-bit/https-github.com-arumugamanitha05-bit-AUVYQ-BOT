// Persistent binary media store using browser IndexedDB so large PDFs, Videos, and Images
// (up to 25 MB+) persist cleanly across reloads without hitting localStorage 5 MB quota limits.

const DB_NAME = 'auvyq_media_vault_db';
const DB_VERSION = 1;
const STORE_NAME = 'media_blobs';

const objectUrlCache = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openMediaDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function saveMediaBlob(blobId: string, blob: Blob): Promise<boolean> {
  try {
    const objectUrl = URL.createObjectURL(blob);
    objectUrlCache.set(blobId, objectUrl);
  } catch {
    // ignore URL creation failure in non-DOM environments
  }

  const db = await openMediaDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(blob, blobId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function getMediaBlob(blobId: string): Promise<Blob | null> {
  const db = await openMediaDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(blobId);
      req.onsuccess = () => {
        const res = req.result;
        resolve(res instanceof Blob ? res : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getMediaBlobUrl(blobId: string): Promise<string | null> {
  const cached = objectUrlCache.get(blobId);
  if (cached) return cached;

  const blob = await getMediaBlob(blobId);
  if (!blob) return null;

  try {
    const url = URL.createObjectURL(blob);
    objectUrlCache.set(blobId, url);
    return url;
  } catch {
    return null;
  }
}

export async function deleteMediaBlob(blobId: string): Promise<void> {
  const cached = objectUrlCache.get(blobId);
  if (cached) {
    try {
      URL.revokeObjectURL(cached);
    } catch {
      // ignore
    }
    objectUrlCache.delete(blobId);
  }

  const db = await openMediaDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(blobId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function readFileAsDataUrlFallback(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    } catch {
      resolve(null);
    }
  });
}
