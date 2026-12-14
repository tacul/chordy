import { ensureReaderCached } from '@/lib/offline-cache';
import { clearSongsOffline, countSongsOffline, getOfflineMeta, pruneSongsOffline, saveSongsOffline, setOfflineMeta, clearOfflineMeta } from '@/lib/offline-store';

// Keeps a copy of the library on this device so it opens with no connection. What is kept is a
// choice per device (it takes space): everything (a few MB), only the favourites, or nothing.

export const SCOPE_KEY = 'chordy.offline.scope';
export const SCOPES = ['all', 'favourites', 'off'];
const FRESH_MS = 15 * 60 * 1000;
const FULL_MS = 24 * 60 * 60 * 1000;
// Bump when what a saved song holds changes: every device then re-reads everything once.
const FORMAT = 2;

export function offlineScope() {
  try {
    const value = localStorage.getItem(SCOPE_KEY);
    return SCOPES.includes(value) ? value : 'all';
  } catch {
    return 'all';
  }
}

export function setOfflineScope(value) {
  try { localStorage.setItem(SCOPE_KEY, value); } catch {}
}

let running = null;

async function once(force) {
  const scope = offlineScope();
  if (scope === 'off' || !navigator.onLine) return null;
  const meta = (await getOfflineMeta()) ?? {};
  const same = meta.scope === scope && meta.format === FORMAT;
  if (!force && same && meta.syncedAt && Date.now() - meta.syncedAt < FRESH_MS && (await countSongsOffline()) >= (meta.count ?? 0)) return null;
  // Only what changed since last time, except once a day (tags change without touching a song) or after switching scope.
  // A browser that cleared part of the copy has to get all of it again.
  const complete = (await countSongsOffline()) >= (meta.count ?? 0);
  const incremental = !force && same && complete && meta.fullAt && Date.now() - meta.fullAt < FULL_MS;
  const since = incremental ? meta.since ?? 0 : 0;

  const response = await fetch(`/api/offline/songs?scope=${scope}&since=${since}`, { cache: 'no-store', credentials: 'same-origin' });
  if (!response.ok) throw new Error('Sync failed.');
  const data = await response.json();
  // Folds made on other devices reach this one too (the account's copy is the one kept).
  try {
    localStorage.setItem('chordy.folds', JSON.stringify(JSON.parse(data.folds || '{}')));
  } catch {}
  await saveSongsOffline(data.songs);
  await pruneSongsOffline(new Set(data.ids));
  const newest = data.songs.reduce((m, s) => Math.max(m, s.updatedAt ?? 0), since);
  await setOfflineMeta({
    scope,
    since: newest,
    fullAt: incremental ? meta.fullAt : Date.now(),
    syncedAt: Date.now(),
    count: data.ids.length,
    notation: data.notation,
    accidental: data.accidental,
    layout: data.layout ?? null,
    format: FORMAT,
  });
  navigator.storage?.persist?.().catch(() => {});
  // The reader page and its files must be saved too, or the songs have no way to open.
  await ensureReaderCached().catch(() => {});
  return { count: data.ids.length, changed: data.songs.length };
}

/** Syncs unless it ran recently. `force` re-reads everything. One at a time. */
export function syncOffline({ force = false } = {}) {
  if (!running) running = once(force).finally(() => { running = null; });
  return running;
}

/** Stops keeping songs here and removes the copy. */
export async function removeOfflineLibrary() {
  setOfflineScope('off');
  await clearSongsOffline();
  await clearOfflineMeta();
}
