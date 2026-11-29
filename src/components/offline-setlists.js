'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, Trash2, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SheetView } from '@/components/sheet-view';
import { listSetlistsOffline, removeSetlistOffline } from '@/lib/offline-store';
import { transposeName } from '@/lib/chords/parse';

// Reader for setlists saved on this device. It needs no server: the sheets come from IndexedDB and
// the page itself is kept by the service worker. Chord diagrams are not available offline.

const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function subscribeOnline(callback) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

export function OfflineSetlists() {
  const [lists, setLists] = useState(null);
  const [current, setCurrent] = useState(null);
  const [index, setIndex] = useState(0);
  const [shift, setShift] = useState({});
  const [chords, setChords] = useState(true);
  const [size, setSize] = useState(1.0625);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

  useEffect(() => {
    listSetlistsOffline().then(setLists).catch(() => setLists([]));
  }, []);

  if (lists === null) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;

  if (!current) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">{!online ? <WifiOff className="size-5 text-muted-foreground" /> : null}Setlists on this device</h1>
        {lists.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
            Nothing saved yet. Open a setlist while online and tap “Save for offline”.
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {lists.map((l) => (
              <li key={l.id} className="flex items-center gap-2 px-4 py-3">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => { setCurrent(l); setIndex(0); }}>
                  <span className="block truncate font-medium">{l.name}</span>
                  <span className="block text-xs text-muted-foreground">{l.items.length} songs · saved {when(l.savedAt)}</span>
                </button>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${l.name} from this device`} onClick={async () => { await removeSetlistOffline(l.id); setLists(await listSetlistsOffline()); }}><Trash2 className="size-4" /></Button>
              </li>
            ))}
          </ul>
        )}
        {online ? <p className="text-xs text-muted-foreground"><button type="button" className="underline" onClick={() => window.location.assign('/setlists')}>Back to Chordy</button>. Saved copies are a snapshot: save again after changing a setlist.</p> : null}
      </div>
    );
  }

  const item = current.items[index];
  const t = shift[item.id] ?? item.transpose;
  const setT = (v) => setShift({ ...shift, [item.id]: Math.max(-6, Math.min(6, v)) });
  const go = (d) => setIndex((i) => Math.max(0, Math.min(current.items.length - 1, i + d)));

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-4">
      <div className="flex items-center gap-2 text-sm">
        <button type="button" className="underline" onClick={() => setCurrent(null)}>All setlists</button>
        <span className="text-muted-foreground">· {current.name} · {index + 1} / {current.items.length}</span>
        {!online ? <WifiOff className="ml-auto size-4 text-muted-foreground" aria-label="Offline" /> : null}
      </div>
      <header>
        <h1 className="text-2xl font-bold tracking-tight">{item.title}</h1>
        <p className="text-sm text-muted-foreground">{[item.artist && item.artist !== 'Unknown' ? item.artist : null, item.songKey ? `Key ${transposeName(item.songKey, t)}` : null, item.capo ? `Capo ${item.capo}` : null].filter(Boolean).join(' · ')}</p>
      </header>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="inline-flex items-center gap-1">Key
          <Button type="button" variant="outline" size="icon" className="size-8" aria-label="Transpose down" onClick={() => setT(t - 1)}><Minus className="size-3.5" /></Button>
          <span className="w-8 text-center font-mono">{t > 0 ? `+${t}` : t}</span>
          <Button type="button" variant="outline" size="icon" className="size-8" aria-label="Transpose up" onClick={() => setT(t + 1)}><Plus className="size-3.5" /></Button>
        </span>
        <span className="inline-flex items-center gap-1">Size
          <Button type="button" variant="outline" size="icon" className="size-8" aria-label="Smaller text" onClick={() => setSize((s) => Math.max(0.75, s - 0.0625))}><Minus className="size-3.5" /></Button>
          <Button type="button" variant="outline" size="icon" className="size-8" aria-label="Larger text" onClick={() => setSize((s) => Math.min(1.75, s + 0.0625))}><Plus className="size-3.5" /></Button>
        </span>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={chords} onChange={(e) => setChords(e.target.checked)} />Chords</label>
      </div>
      <SheetView body={item.body} transpose={t} showChords={chords} fontSize={size} onChord={() => {}} />
      <div className="sticky bottom-0 flex justify-between gap-2 bg-background/90 py-3 backdrop-blur">
        <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={index === 0} onClick={() => go(-1)}><ChevronLeft className="size-4" />Previous</Button>
        <Button type="button" className="h-11 rounded-xl" disabled={index === current.items.length - 1} onClick={() => go(1)}>Next<ChevronRight className="size-4" /></Button>
      </div>
    </div>
  );
}
