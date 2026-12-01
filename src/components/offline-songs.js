'use client';

import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight, Minus, Plus, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Page } from '@/components/page';
import { SheetView } from '@/components/sheet-view';
import { SongList } from '@/components/song-list';
import { NotationContext } from '@/components/notation-context';
import { getOfflineMeta, getSongOffline, listSongsOffline } from '@/lib/offline-store';
import { transposeName } from '@/lib/chords/parse';

// The library as it is on this device, with no server: the same list as the real one (tags, rows or
// table, sort, columns), read from IndexedDB and kept up to date by the background sync, and a song
// reader for its address (/songs/123). The service worker shows this page whenever another cannot
// be reached. Diagrams, editing and favourites need the connection.

const subscribe = (callback) => {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
};

const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const songIdFromPath = () => {
  const at = /^\/songs\/(\d+)/.exec(window.location.pathname);
  return at ? Number(at[1]) : null;
};

function Reader({ id, songs, meta, onOpen, onBack, online }) {
  const [song, setSong] = useState(undefined);
  const [shift, setShift] = useState(null);
  const [size, setSize] = useState(1.0625);
  const [chords, setChords] = useState(true);
  const [latin, setLatin] = useState(meta?.notation === 'latin');

  useEffect(() => {
    let live = true;
    setSong(undefined);
    setShift(null);
    getSongOffline(id).then((row) => live && setSong(row ?? null)).catch(() => live && setSong(null));
    try { sessionStorage.setItem('chordy.last', String(id)); } catch {}
    return () => { live = false; };
  }, [id]);

  // Neighbours: the order the list was last shown in, else by title.
  const order = useMemo(() => {
    try {
      const ids = JSON.parse(sessionStorage.getItem('chordy.order') || 'null');
      if (Array.isArray(ids) && ids.includes(id)) return ids;
    } catch {}
    return [...songs].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })).map((s) => s.id);
  }, [songs, id]);
  const at = order.indexOf(id);

  if (song === undefined) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  if (song === null) {
    return (
      <Page className="space-y-3">
        <button type="button" className="inline-flex items-center gap-1 text-sm underline" onClick={onBack}><ChevronLeft className="size-4" />All songs</button>
        <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">This song is not saved on this device.</p>
      </Page>
    );
  }

  const t = shift ?? song.transpose ?? 0;
  const setT = (v) => setShift(Math.max(-11, Math.min(11, v)));
  const go = (d) => { const next = order[at + d]; if (next != null) { onOpen(next); window.scrollTo({ top: 0 }); } };
  return (
    <NotationContext.Provider value={latin ? 'latin' : 'american'}>
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-4">
        <div className="flex items-center gap-2 text-sm">
          <button type="button" className="inline-flex items-center gap-1 underline" onClick={onBack}><ChevronLeft className="size-4" />All songs</button>
          {at >= 0 ? <span className="text-muted-foreground">· {at + 1} / {order.length}</span> : null}
          {!online ? <WifiOff className="ml-auto size-4 text-muted-foreground" aria-label="Offline" /> : null}
        </div>
        <header>
          <h1 className="text-2xl font-bold tracking-tight">{song.title}</h1>
          <p className="text-sm text-muted-foreground">
            {[song.artist && song.artist !== 'Unknown' ? song.artist : null, song.songKey ? `Key ${transposeName(song.songKey, t)}` : null, song.capo ? `Capo ${song.capo}` : null].filter(Boolean).join(' · ')}
          </p>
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
          <button type="button" className="h-8 rounded-lg border border-input px-2.5 font-mono text-xs font-semibold text-chord" onClick={() => setLatin((v) => !v)} aria-label="Switch chord notation">{latin ? 'Do Re' : 'C D E'}</button>
        </div>
        <SheetView body={song.body} transpose={t} showChords={chords} fontSize={size} onChord={() => {}} />
        <div className="sticky bottom-0 flex justify-between gap-2 bg-background/90 py-3 backdrop-blur">
          <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={at <= 0} onClick={() => go(-1)}><ChevronLeft className="size-4" />Previous</Button>
          <Button type="button" className="h-11 rounded-xl" disabled={at < 0 || at >= order.length - 1} onClick={() => go(1)}>Next<ChevronRight className="size-4" /></Button>
        </div>
      </div>
    </NotationContext.Provider>
  );
}

export function OfflineSongs() {
  const [data, setData] = useState(null);
  const [openId, setOpenId] = useState(null);
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);

  useEffect(() => {
    Promise.all([listSongsOffline(), getOfflineMeta()])
      .then(([songs, meta]) => { setData({ songs, meta }); setOpenId(songIdFromPath()); })
      .catch(() => setData({ songs: [], meta: null }));
    const onPop = () => setOpenId(songIdFromPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const open = (id) => { window.history.pushState(null, '', `/songs/${id}`); setOpenId(id); };
  const back = () => { window.history.pushState(null, '', '/'); setOpenId(null); };

  // A song in the list opens here, without loading the page again.
  useEffect(() => {
    const onClick = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href^="/songs/"]') : null;
      const at = link ? /^\/songs\/(\d+)$/.exec(link.getAttribute('href')) : null;
      if (!at) return;
      event.preventDefault();
      event.stopPropagation();
      open(Number(at[1]));
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  });

  if (data === null) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  const { songs, meta } = data;

  if (openId != null) return <Reader id={openId} songs={songs} meta={meta} onOpen={open} onBack={back} online={online} />;

  if (songs.length === 0) {
    return (
      <Page className="space-y-3">
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Songs on this device</h1>
        <div className="space-y-3 rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          <p>No songs are saved on this device yet.</p>
          <p>{online ? 'They are saved in the background while you use Chordy+ (see Settings → Offline).' : 'Open Chordy+ once with a connection and they will be saved.'}</p>
        </div>
      </Page>
    );
  }

  return (
    <Page className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Songs</h1>
        {!online ? <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1 text-xs text-muted-foreground"><WifiOff className="size-3.5" aria-hidden />Offline · saved copy</span> : null}
      </div>
      <Suspense fallback={null}>
        <SongList songs={songs} saved={meta?.layout ?? null} offline />
      </Suspense>
      <p className="text-xs text-muted-foreground">
        {meta?.syncedAt ? `Saved copy from ${when(meta.syncedAt)}. ` : ''}
        {online ? <><a className="underline" href="/">Back to Chordy+</a>. </> : 'Edits, diagrams and favourites need a connection. '}
        <a className="underline" href="/offline/setlists">Setlists on this device</a>
      </p>
    </Page>
  );
}
