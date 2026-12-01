import { countSongsOffline, getOfflineMeta } from '@/lib/offline-store';
import { offlineScope } from '@/lib/offline-sync';
import { ensureReaderCached, readerStatus } from '@/lib/offline-cache';

/**
 * Whether this device could open the library with no connection, and how much of it is here.
 * Each line of `checks` is a thing the offline reader needs (or, for `needed: false`, merely helps).
 */
export async function offlineHealth() {
  const scope = offlineScope();
  const meta = await getOfflineMeta().catch(() => null);
  const have = await countSongsOffline().catch(() => 0);

  // How many songs there should be: ask the server while online (a cheap call: ids only), else what the last sync saw.
  let expected = meta?.count ?? 0;
  let fresh = false;
  if (scope !== 'off' && navigator.onLine) {
    try {
      const response = await fetch(`/api/offline/songs?scope=${scope}&since=${Number.MAX_SAFE_INTEGER}`, { cache: 'no-store', credentials: 'same-origin' });
      if (response.ok) { expected = (await response.json()).ids.length; fresh = true; }
    } catch {
      // Keep the last known number.
    }
  }

  let worker = false;
  try { worker = Boolean((await navigator.serviceWorker?.getRegistration())?.active); } catch {}
  // The reader page and every file it needs; if some are missing and there is a connection, fetch them now.
  let reader = await readerStatus();
  let repaired = false;
  if ((!reader.page || reader.missing > 0) && navigator.onLine) {
    try { reader = await ensureReaderCached(); repaired = true; } catch {}
  }
  const page = reader.page && reader.missing === 0;
  let controlled = false;
  try { controlled = Boolean(navigator.serviceWorker?.controller); } catch {}
  let persisted = null;
  try { persisted = (await navigator.storage?.persisted?.()) ?? null; } catch {}

  const percent = expected > 0 ? Math.min(100, Math.floor((have / expected) * 100)) : have > 0 ? 100 : 0;
  const checks = [
    { id: 'songs', label: `Songs on this device: ${have} of ${expected}${fresh ? '' : ' (as of the last sync)'}`, ok: expected > 0 && have >= expected, needed: true },
    { id: 'secure', label: 'Secure address (HTTPS) — needed for the app to work with no connection', ok: window.isSecureContext, needed: true },
    { id: 'worker', label: 'Offline helper (service worker) is running', ok: worker, needed: true },
    { id: 'page', label: reader.page ? `Offline reader is saved (${reader.total - reader.missing} of ${reader.total} files${repaired ? ', just completed' : ''})` : 'Offline reader is not saved yet', ok: page, needed: true },
    { id: 'control', label: controlled ? 'This page is served by the offline helper' : 'The offline helper is not in charge of this page yet (close the app and open it again)', ok: controlled, needed: false },
    { id: 'persist', label: persisted === null ? 'Protection from automatic cleanup: not supported here' : persisted ? 'Protected from automatic cleanup by the browser' : 'Not protected from cleanup (the browser may clear it when space is short)', ok: persisted !== false, needed: false },
  ];
  const missing = checks.filter((c) => c.needed && !c.ok);
  return { scope, percent, have, expected, checks, ready: scope !== 'off' && missing.length === 0, missing, syncedAt: meta?.syncedAt ?? null };
}
