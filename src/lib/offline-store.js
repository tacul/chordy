// Things kept on this device (IndexedDB) for use with no connection: setlists saved one by one, and
// the song library (everything, or the favourites) that a background sync keeps up to date.

const DB = 'chordy-offline';
const STORES = ['setlists', 'songs', 'meta'];

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('setlists')) db.createObjectStore('setlists', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('songs')) db.createObjectStore('songs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** One transaction on one store; `work(store)` may issue as many requests as it likes. */
async function run(name, mode, work) {
  if (!STORES.includes(name)) throw new Error('unknown store');
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const result = work(tx.objectStore(name));
    tx.oncomplete = () => { db.close(); resolve(result?.result ?? undefined); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error); };
  });
}

// --- Setlists
export const saveSetlistOffline = (data) => run('setlists', 'readwrite', (s) => s.put(data));
export const removeSetlistOffline = (id) => run('setlists', 'readwrite', (s) => s.delete(id));
export const listSetlistsOffline = () => run('setlists', 'readonly', (s) => s.getAll()).then((rows) => rows ?? []);
export const getSetlistOffline = (id) => run('setlists', 'readonly', (s) => s.get(id));

export async function downloadSetlist(id) {
  const response = await fetch(`/api/setlists/${id}/offline`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Could not download the setlist.');
  const data = await response.json();
  await saveSetlistOffline(data);
  // Warm the offline reader (the service worker keeps it) and ask the browser not to evict the data.
  fetch('/offline/setlists').catch(() => {});
  navigator.storage?.persist?.().catch(() => {});
  return data;
}

// --- Songs
export const saveSongsOffline = (songs) => run('songs', 'readwrite', (s) => { for (const song of songs) s.put(song); });
export const countSongsOffline = () => run('songs', 'readonly', (s) => s.count()).then((n) => n ?? 0);
export const listSongsOffline = () => run('songs', 'readonly', (s) => s.getAll()).then((rows) => rows ?? []);
export const clearSongsOffline = () => run('songs', 'readwrite', (s) => s.clear());

/** Drops every saved song whose id is not in `keep` (a song deleted, or no longer a favourite). */
export function pruneSongsOffline(keep) {
  return run('songs', 'readwrite', (s) => {
    const cursor = s.openKeyCursor();
    cursor.onsuccess = () => {
      const at = cursor.result;
      if (!at) return;
      if (!keep.has(at.key)) s.delete(at.key);
      at.continue();
    };
    return cursor;
  });
}

// --- Bookkeeping: what was synced, when, and what the server's settings were
export const getOfflineMeta = () => run('meta', 'readonly', (s) => s.get('main')).then((row) => row ?? null);
export const setOfflineMeta = (value) => run('meta', 'readwrite', (s) => s.put({ ...value, key: 'main' }));
export const clearOfflineMeta = () => run('meta', 'readwrite', (s) => s.clear());

/** On sign-out: the songs are somebody's, so they do not stay on the device. */
export async function clearOfflineLibrary() {
  try {
    await clearSongsOffline();
    await clearOfflineMeta();
  } catch {
    // Storage unavailable: nothing was saved.
  }
}
