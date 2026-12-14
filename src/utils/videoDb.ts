// IndexedDB wrapper to store and retrieve large video blobs without crashing Chrome or exceeding LocalStorage quota.
const DB_NAME = 'KomondiVideoDb';
const LEGACY_DB_NAME = 'OryxVideoDb';
const STORE_NAME = 'videos';

export function initDb(databaseName = DB_NAME): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function storeVideoBlob(id: string, blob: Blob): Promise<string> {
  try {
    const db = await initDb();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      const request = store.put(blob, id);
      request.onsuccess = () => resolve(`blob-db:${id}`);
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.error('Error storing video in IndexedDB:', err);
    throw err;
  }
}

export async function getVideoBlobUrl(id: string): Promise<string | null> {
  if (!id || !id.startsWith('blob-db:')) return null;
  const key = id.replace('blob-db:', '');
  for (const databaseName of [DB_NAME, LEGACY_DB_NAME]) {
    try {
      const db = await initDb(databaseName);
      const blob = await new Promise<Blob | null>((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, 'readonly');
        const request = transaction.objectStore(STORE_NAME).get(key);
        request.onsuccess = () => resolve((request.result as Blob | undefined) ?? null);
        request.onerror = () => reject(request.error);
      });
      if (blob) return URL.createObjectURL(blob);
    } catch (err) {
      console.error(`Error reading video from ${databaseName}:`, err);
    }
  }
  return null;
}
