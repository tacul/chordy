'use client';

import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, WifiOff } from 'lucide-react';
import { Page } from '@/components/page';
import { SongSheet } from '@/components/song-sheet';
import { SongList } from '@/components/song-list';
import { compareText } from '@/lib/collate';
import { perfEnd, perfStart } from '@/lib/perf-log';
import { getOfflineMeta, getSongOffline, listSongsOffline } from '@/lib/offline-store';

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

function Reader({ id, songs, meta, onBack }) {
  const [song, setSong] = useState(undefined);

  useEffect(() => {
    let live = true;
    setSong(undefined);
    getSongOffline(id).then((row) => { if (live) setSong(row ?? null); }).catch(() => live && setSong(null));
    try { sessionStorage.setItem('chordy.last', String(id)); } catch {}
    return () => { live = false; };
  }, [id]);


  if (song === undefined) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  if (song === null) {
    return (
      <Page className="space-y-3">
        <button type="button" className="inline-flex items-center gap-1 text-sm underline" onClick={onBack}><ChevronLeft className="size-4" />All songs</button>
        <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">This song is not saved on this device.</p>
      </Page>
    );
  }
  perfEnd('Open a song');
  // The very same song page as online, fed from the device. What needs the server is switched off.
  return (
    <Suspense fallback={null}>
      <SongSheet
        key={id}
        song={{ sourceText: null, sourceFormat: 'text', mediaUrl: null, tutorialUrl: null, scrollSpeed: null, metronome: null, ...song, tags: song.tags ?? [] }}
        shapes={{}}
        prefs={{}}
        songs={songs}
        versions={[]}
        notation={meta?.notation === 'latin' ? 'latin' : 'american'}
        accidental={meta?.accidental}
        offline
      />
    </Suspense>
  );
}

export function OfflineSongs() {
  const [data, setData] = useState(null);
  const [openId, setOpenId] = useState(null);
  // The first screen counts from the moment the page began to load.
  useEffect(() => { perfStart('Start (page load to list)', 0); }, []);
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);

  useEffect(() => {
    Promise.all([listSongsOffline(), getOfflineMeta()])
      // Title order, once, as the server's list comes.
      .then(([songs, meta]) => { songs.sort((a, b) => compareText(a.title, b.title)); setData({ songs, meta }); setOpenId(songIdFromPath()); })
      .catch(() => setData({ songs: [], meta: null }));
    const onPop = () => setOpenId(songIdFromPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => { if (data && openId == null) { perfEnd('Start (page load to list)'); perfEnd('Back to the list'); } }, [data, openId]);

  const open = (id) => { perfStart('Open a song'); window.history.pushState(null, '', `/songs/${id}`); setOpenId(id); window.scrollTo({ top: 0 }); };
  const back = () => { perfStart('Back to the list'); window.history.pushState(null, '', '/'); setOpenId(null); };

  // Moving between the list and the songs happens here, in the page: with no server, going through the
  // router means a request that fails and then loads the whole page again, which is slow on a tablet.
  // A tap on a link to /songs/123 or to / is taken before the router sees it, and the song page's own
  // moves (previous and next song, Backspace) ask first through an event.
  useEffect(() => {
    const onClick = (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      const href = link?.getAttribute('href');
      if (!href || link.target === '_blank') return;
      const at = /^\/songs\/(\d+)$/.exec(href);
      if (!at && href !== '/') return;
      event.preventDefault();
      event.stopPropagation();
      if (at) open(Number(at[1])); else back();
    };
    const onNavigate = (event) => {
      const href = String(event.detail?.href ?? '');
      const at = /^\/songs\/(\d+)$/.exec(href);
      if (!at && href !== '/') return;
      event.preventDefault();
      if (at) open(Number(at[1])); else back();
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('chordy:navigate', onNavigate);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('chordy:navigate', onNavigate);
    };
  });

  if (data === null) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  const { songs, meta } = data;

  if (openId != null) return <Reader id={openId} songs={songs} meta={meta} onBack={back} />;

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
