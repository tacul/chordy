'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getOfflineMeta } from '@/lib/offline-store';
import { offlineScope, removeOfflineLibrary, setOfflineScope, syncOffline } from '@/lib/offline-sync';

const OPTIONS = [
  ['all', 'The whole library', 'Every song, sheets included (a few MB). Opens with no connection, including the Songs list and search.'],
  ['favourites', 'Favourites only', 'Just the songs you starred.'],
  ['off', 'Nothing', 'Songs are read from the server only.'],
];

const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The Settings section for the copy of the library kept on this device. */
export function OfflineSettings() {
  const [scope, setScope] = useState('all');
  const [meta, setMeta] = useState(null);
  const [state, setState] = useState({ busy: false, message: null });

  const refresh = useCallback(() => getOfflineMeta().then(setMeta).catch(() => setMeta(null)), []);
  useEffect(() => {
    setScope(offlineScope());
    refresh();
  }, [refresh]);

  const choose = async (value) => {
    setScope(value);
    if (value === 'off') {
      await removeOfflineLibrary();
      setMeta(null);
      setState({ busy: false, message: { ok: 'Removed from this device.' } });
      return;
    }
    setOfflineScope(value);
    await sync(true);
  };

  const sync = async (force = true) => {
    setState({ busy: true, message: null });
    try {
      const result = await syncOffline({ force });
      await refresh();
      setState({ busy: false, message: result ? { ok: `Saved ${result.count} song${result.count === 1 ? '' : 's'} on this device.` } : { ok: 'Already up to date.' } });
    } catch {
      setState({ busy: false, message: { error: 'Could not sync. Check the connection and try again.' } });
    }
  };

  return (
    <section className="space-y-3 rounded-xl border border-border p-4">
      <h2 className="text-base font-semibold">Offline</h2>
      <p className="text-sm text-muted-foreground">
        What this device keeps for use with no connection. It is a choice per device. Chord diagrams and edits need a connection.
      </p>
      <div role="radiogroup" aria-label="Kept offline" className="space-y-2">
        {OPTIONS.map(([value, title, text]) => (
          <label key={value} className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="radio" name="offline-scope" className="mt-1" checked={scope === value} disabled={state.busy} onChange={() => choose(value)} />
            <span><b>{title}</b><span className="block text-muted-foreground">{text}</span></span>
          </label>
        ))}
      </div>
      {scope !== 'off' ? (
        <p className="text-sm text-muted-foreground">
          {meta ? `On this device: ${meta.count} song${meta.count === 1 ? '' : 's'}, synced ${when(meta.syncedAt)}.` : 'Nothing saved yet.'}
        </p>
      ) : null}
      {state.message?.ok ? <p role="status" className="flex items-start gap-1.5 text-sm text-green-600 dark:text-green-400"><CheckCircle2 className="mt-0.5 size-4 shrink-0" />{state.message.ok}</p> : null}
      {state.message?.error ? <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" />{state.message.error}</p> : null}
      {scope !== 'off' ? (
        <Button type="button" variant="outline" className="h-10 rounded-lg" disabled={state.busy} onClick={() => sync(true)}>
          {state.busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
          Sync now
        </Button>
      ) : null}
    </section>
  );
}
