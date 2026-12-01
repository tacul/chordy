'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, CircleDashed, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getOfflineMeta } from '@/lib/offline-store';
import { offlineHealth } from '@/lib/offline-health';
import { benchmark } from '@/lib/offline-bench';
import { perfLog } from '@/lib/perf-log';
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
  const [health, setHealth] = useState(null);
  const [bench, setBench] = useState(null);
  const [log, setLog] = useState([]);
  useEffect(() => { setLog(perfLog()); }, []);
  const measure = async () => {
    setBench('running');
    try { setBench(await benchmark()); } catch { setBench([]); }
    setLog(perfLog());
  };

  const refresh = useCallback(async () => {
    await getOfflineMeta().then(setMeta).catch(() => setMeta(null));
    await offlineHealth().then(setHealth).catch(() => setHealth(null));
  }, []);
  useEffect(() => {
    setScope(offlineScope());
    refresh();
  }, [refresh]);

  const choose = async (value) => {
    setScope(value);
    if (value === 'off') {
      await removeOfflineLibrary();
      setMeta(null);
      await refresh();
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
      {scope !== 'off' && health ? (
        <div className="space-y-3 rounded-lg border border-border bg-secondary/40 p-3">
          <div className={health.ready ? 'flex items-start gap-1.5 text-sm font-medium text-green-600 dark:text-green-400' : 'flex items-start gap-1.5 text-sm font-medium text-brand'}>
            {health.ready ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <CircleAlert className="mt-0.5 size-4 shrink-0" />}
            {health.ready ? 'Ready: this device can open your songs with no connection.' : `Not ready yet: ${health.missing.map((c) => (c.id === 'songs' ? 'songs are still being saved' : c.id === 'secure' ? 'open Chordy+ from the https address' : c.id === 'worker' ? 'the offline helper has not started' : 'the reader page is not saved yet')).join('; ')}.`}
          </div>
          <div>
            <div className="mb-1 flex items-baseline justify-between text-sm">
              <span>Downloaded</span>
              <span className="font-mono tabular-nums">{health.percent}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={health.percent} aria-label="Songs saved on this device">
              <div className={health.percent >= 100 ? 'h-full bg-green-500' : 'h-full bg-brand'} style={{ width: `${health.percent}%` }} />
            </div>
          </div>
          <ul className="space-y-1 text-sm">
            {health.checks.map((c) => (
              <li key={c.id} className="flex items-start gap-1.5">
                {c.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-600 dark:text-green-400" /> : c.needed ? <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                <span className={c.ok ? '' : 'text-muted-foreground'}>{c.label}</span>
              </li>
            ))}
          </ul>
          {health.syncedAt ? <p className="text-xs text-muted-foreground">Last sync {when(health.syncedAt)}.</p> : null}
        </div>
      ) : scope !== 'off' ? (
        <p className="text-sm text-muted-foreground">Checking…</p>
      ) : null}
      {state.message?.ok ? <p role="status" className="flex items-start gap-1.5 text-sm text-green-600 dark:text-green-400"><CheckCircle2 className="mt-0.5 size-4 shrink-0" />{state.message.ok}</p> : null}
      {state.message?.error ? <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" />{state.message.error}</p> : null}
      {scope !== 'off' ? (
        <Button type="button" variant="outline" className="h-10 rounded-lg" disabled={state.busy} onClick={() => sync(true)}>
          {state.busy ? <LoaderCircle className="size-4 animate-spin" /> : null}
          Sync now
        </Button>
      ) : null}
      <div className="space-y-2 border-t border-border pt-3">
        <p className="text-sm text-muted-foreground">If the app feels slow on this device, this times the steps of opening a song here.</p>
        <Button type="button" variant="outline" className="h-10 rounded-lg" disabled={bench === 'running'} onClick={measure}>
          {bench === 'running' ? <LoaderCircle className="size-4 animate-spin" /> : null}
          Check this device’s speed
        </Button>
        {Array.isArray(bench) && bench.length > 0 ? (
          <table className="w-full text-sm"><tbody>{bench.map(([label, ms]) => (<tr key={label} className="border-t border-border"><td className="py-1 pr-2 text-muted-foreground">{label}</td><td className="py-1 text-right font-mono tabular-nums">{ms} ms</td></tr>))}</tbody></table>
        ) : null}
        {log.length > 0 ? (
          <div>
            <p className="mb-1 text-xs text-muted-foreground">Last screens opened here (tap to painted)</p>
            <table className="w-full text-sm"><tbody>{log.map((e) => (<tr key={e.at} className="border-t border-border"><td className="py-1 pr-2 text-muted-foreground">{e.label}</td><td className="py-1 text-right font-mono tabular-nums">{e.ms} ms</td></tr>))}</tbody></table>
          </div>
        ) : null}
      </div>
    </section>
  );
}
