'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight, Minus, Music2, Plus, Search, Star, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SheetView } from '@/components/sheet-view';
import { NotationContext } from '@/components/notation-context';
import { getOfflineMeta, listSongsOffline } from '@/lib/offline-store';
import { transposeName } from '@/lib/chords/parse';
import { cn } from '@/lib/utils';

// The library as it is on this device: no server needed. The songs come from IndexedDB (kept up to
// date by the background sync) and the page itself is kept by the service worker, which shows it
// whenever a page cannot be reached. Diagrams, editing and favourites need the connection.

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const BATCH = 100;

const subscribe = (callback) => {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
};

const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function OfflineSongs() {
  const [songs, setSongs] = useState(null);
  const [meta, setMeta] = useState(null);
  const [query, setQuery] = useState('');
  const [onlyFavourites, setOnlyFavourites] = useState(false);
  const [limit, setLimit] = useState(BATCH);
  const [openId, setOpenId] = useState(null);
  const [shift, setShift] = useState({});
  const [size, setSize] = useState(1.0625);
  const [chords, setChords] = useState(true);
  const [latin, setLatin] = useState(false);
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);

  useEffect(() => {
    Promise.all([listSongsOffline(), getOfflineMeta()])
      .then(([rows, saved]) => {
        rows.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
        setSongs(rows);
        setMeta(saved);
        setLatin(saved?.notation === 'latin');
        // The address a song page would have had: /songs/123.
        const at = /^\/songs\/(\d+)/.exec(window.location.pathname);
        if (at) setOpenId(Number(at[1]));
      })
      .catch(() => setSongs([]));
  }, []);

  const results = useMemo(() => {
    if (!songs) return [];
    const q = fold(query).trim();
    return songs.filter((s) => (!onlyFavourites || s.favourite) && (!q || fold(`${s.title} ${s.artist} ${(s.tags ?? []).join(' ')}`).includes(q)));
  }, [songs, query, onlyFavourites]);
  useEffect(() => { setLimit(BATCH); }, [query, onlyFavourites]);

  if (songs === null) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;

  const index = openId == null ? -1 : results.findIndex((s) => s.id === openId);
  const song = openId == null ? null : songs.find((s) => s.id === openId) ?? null;

  if (song) {
    const t = shift[song.id] ?? song.transpose ?? 0;
    const setT = (v) => setShift({ ...shift, [song.id]: Math.max(-11, Math.min(11, v)) });
    const go = (d) => { const next = results[index + d]; if (next) { setOpenId(next.id); window.scrollTo({ top: 0 }); } };
    return (
      <NotationContext.Provider value={latin ? 'latin' : 'american'}>
        <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-4">
          <div className="flex items-center gap-2 text-sm">
            <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => setOpenId(null)}><ChevronLeft className="size-4" />All songs</button>
            {index >= 0 ? <span className="text-muted-foreground">· {index + 1} / {results.length}</span> : null}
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
            <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={index <= 0} onClick={() => go(-1)}><ChevronLeft className="size-4" />Previous</Button>
            <Button type="button" className="h-11 rounded-xl" disabled={index < 0 || index >= results.length - 1} onClick={() => go(1)}>Next<ChevronRight className="size-4" /></Button>
          </div>
        </div>
      </NotationContext.Provider>
    );
  }

  const favourites = songs.filter((s) => s.favourite).length;
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6">
      <h1 className="flex items-center gap-2 text-[1.75rem] leading-tight font-bold tracking-tight">
        {!online ? <WifiOff className="size-5 text-muted-foreground" aria-label="Offline" /> : null}
        Songs on this device
      </h1>
      {songs.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          <p>No songs are saved on this device yet.</p>
          <p>{online ? 'They are saved in the background while you use Chordy+ (see Settings → Offline).' : 'Open Chordy+ once with a connection and they will be saved.'}</p>
        </div>
      ) : (
        <>
          <label className="relative block">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search songs, artists, tags" aria-label="Search songs" className="h-11 w-full rounded-xl border border-input bg-card pr-3 pl-9 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring" />
          </label>
          <div className="flex gap-2 text-sm">
            {[[false, `All ${songs.length}`], [true, `Favourites ${favourites}`]].map(([value, label]) => (
              <button key={String(value)} type="button" aria-pressed={onlyFavourites === value} onClick={() => setOnlyFavourites(value)}
                className={cn('inline-flex h-8 items-center gap-1.5 rounded-full px-3 ring-1 ring-inset', onlyFavourites === value ? 'bg-foreground text-background ring-foreground' : 'bg-secondary ring-border')}>
                {value ? <Star className="size-3 fill-current" aria-hidden /> : null}{label}
              </button>
            ))}
          </div>
          {results.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">Nothing matches “{query}”.</p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {results.slice(0, limit).map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => { setOpenId(s.id); window.scrollTo({ top: 0 }); }} className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-sm font-semibold text-chord">{s.songKey ? s.songKey : <Music2 className="size-4 text-muted-foreground" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{s.title}</span>
                      <span className="block truncate text-sm text-muted-foreground">{s.artist && s.artist !== 'Unknown' ? s.artist : ''}</span>
                    </span>
                    {s.favourite ? <Star className="size-4 shrink-0 fill-brand text-brand" aria-label="Favourite" /> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {results.length > limit ? (
            <Button type="button" variant="outline" className="h-11 w-full rounded-xl" onClick={() => setLimit((n) => n + BATCH * 3)}>Show more ({results.length - limit} left)</Button>
          ) : null}
        </>
      )}
      <p className="text-xs text-muted-foreground">
        {meta ? `Saved copy from ${when(meta.syncedAt)}.` : ''}{' '}
        {online ? <a className="underline" href="/">Back to Chordy+</a> : 'Edits, diagrams and favourites need a connection.'}
        {' · '}<a className="underline" href="/offline/setlists">Setlists on this device</a>
      </p>
    </div>
  );
}
