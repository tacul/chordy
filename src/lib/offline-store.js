// Setlists saved on this device (IndexedDB), for use with no connection.

const DB = 'chordy-offline';
const STORE = 'setlists';

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const result = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(result.result ?? undefined);
    tx.onerror = () => reject(tx.error);
  });
}

export const saveSetlistOffline = (data) => run('readwrite', (s) => s.put(data));
export const removeSetlistOffline = (id) => run('readwrite', (s) => s.delete(id));
export const listSetlistsOffline = () => run('readonly', (s) => s.getAll()).then((rows) => rows ?? []);
export const getSetlistOffline = (id) => run('readonly', (s) => s.get(id));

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
