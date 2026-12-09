'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { searchLyricsAction } from '@/app/songs/tools-actions';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Fuse from 'fuse.js';
import { ArrowUp, ArrowDownUp, Check, Columns3, LayoutList, Music2, Play, Rows3, Search, Star, Table2, ListChecks } from 'lucide-react';
import { OnlineSearch } from '@/components/online-search';
import { BulkBar } from '@/components/bulk-bar';
import { SELECT_EVENT } from '@/components/header-tools';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SongRow, SongRows, songMeta } from '@/components/song-row';
import { CompactRows, SongTable } from '@/components/song-table';
import { COLUMNS, COLUMN_KEYS, DEFAULT_COLUMNS, cleanColumns, cleanSort, nextSort, sortSongs } from '@/lib/table-sort';
import { artistOf } from '@/lib/display';
import { useHydrated, useStoredChoice } from '@/lib/hooks';
import { compareText } from '@/lib/collate';
import { tagColor, tagColorSelected } from '@/lib/tag-color';
import { cn } from '@/lib/utils';

const FUSE_OPTIONS = {
  keys: [
    { name: 'title', weight: 3 },
    { name: 'artist', weight: 2 },
    { name: 'tags', weight: 1 },
    { name: 'songKey', weight: 1 },
  ],
  threshold: 0.4,
  ignoreLocation: true,
};

// Accents and case do not matter when matching an artist's name.
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const byTitle = (a, b) => compareText(a.title, b.title);

const SORTS = {
  // Songs never opened have no timestamp, so they fall to the end rather than the front.
  recent: { label: 'Recently opened', compare: (a, b) => (b.viewedAt ?? 0) - (a.viewedAt ?? 0) || byTitle(a, b) },
  title: { label: 'Title', compare: byTitle },
  artist: { label: 'Artist', compare: (a, b) => compareText(artistOf(a), artistOf(b)) || byTitle(a, b) },
  added: { label: 'Recently added', compare: (a, b) => b.createdAt - a.createdAt || byTitle(a, b) },
};
const SORT_KEYS = Object.keys(SORTS);

const FAVOURITES = Symbol('favourites');
// A symbol cannot be stored, so the chip is saved under this name.
const FAVOURITES_KEY = '__favourites__';
const tagFromStore = (tag) => (tag === FAVOURITES_KEY ? FAVOURITES : tag ?? null);

function readLast() {
  try {
    return sessionStorage.getItem('chordy.last');
  } catch {
    return null;
  }
}

// The chip that was on, kept in memory rather than stored: back from a song, or the Songs link,
// returns to the same tag, while a reload or a new visit starts from All.
let remembered = null;
// What this tab last chose for the layout (sort, view, columns, tag). A page that comes back from the
// router's cache (Back from a song) carries the layout it was rendered with, which can be older
// than this; the tab's own latest choice wins over it.
let latest = null;

function sendLayout(payload) {
  return fetch('/api/list-prefs', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    credentials: 'same-origin',
    keepalive: true,
  });
}

const NEUTRAL = {
  tint: 'bg-secondary text-secondary-foreground ring-border hover:bg-accent',
  solid: 'bg-foreground text-background ring-foreground',
};

/**
 * A filter chip. Tags wear the same colour here as on every song row, faint until chosen and
 * filled in once chosen, so the filter and the songs it keeps read as the same thing.
 */
function Chip({ active, onClick, colors, count, children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        // The pseudo-element lifts the tap target to 44px without making the chip itself taller.
        // `grow`: the chips on a full row share its spare width, so every row ends flush.
        'relative inline-flex h-7 shrink-0 grow items-center justify-center gap-1 rounded-full px-2.5 text-xs font-medium ring-1 transition-colors ring-inset',
        'after:absolute after:inset-x-0 after:-inset-y-2 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        active ? colors.solid : colors.tint,
      )}
    >
      {children}
      <span className="tabular-nums opacity-60">{count}</span>
    </button>
  );
}

function Continue({ song }) {
  return (
    <Link
      href={`/songs/${song.id}`}
      prefetch={false}
      className="flex items-center gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:bg-accent"
    >
      <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
        <Play className="size-5 fill-current" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-muted-foreground">Continue playing</span>
        <span className="block truncate text-[17px] font-semibold">{song.title}</span>
        <span className="block truncate text-sm text-muted-foreground">
          {artistOf(song)}
          {song.songKey ? ` · key ${song.songKey}` : ''}
        </span>
      </span>
    </Link>
  );
}

// The layout as this device last had it. With no connection it beats the account's copy, which
// cannot be refreshed from here.
const LAYOUT_KEY = 'chordy.list.layout';
function readLocalLayout() {
  try {
    const value = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null');
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

export function SongList({ songs, showContinue = false, saved: savedProp = null, offline = false }) {
  const saved = offline ? readLocalLayout() ?? savedProp : savedProp;
  const [query, setQuery] = useState('');
  const [sort, setSort] = useStoredChoice('chordy.sort', latest?.sort ?? saved?.sort ?? 'recent', SORT_KEYS);
  // How the library is drawn: the roomy rows, one short line per song, or a table with columns.
  const [view, setView] = useStoredChoice('chordy.list.view', latest?.view ?? saved?.view ?? 'rows', ['rows', 'compact', 'table']);
  // Only the table uses these, and it is never part of the server render, so reading them at the
  // first render on the client cannot disagree with the server's.
  const [columns, setColumns] = useState(() => {
    if (Array.isArray(latest?.columns)) return cleanColumns(latest.columns);
    if (Array.isArray(saved?.columns)) return cleanColumns(saved.columns);
    try {
      const saved = JSON.parse(localStorage.getItem('chordy.list.columns') ?? 'null');
      return Array.isArray(saved) ? cleanColumns(saved) : DEFAULT_COLUMNS;
    } catch {
      return DEFAULT_COLUMNS;
    }
  });
  const pickColumns = (next) => {
    const clean = cleanColumns(next);
    setColumns(clean);
    try { localStorage.setItem('chordy.list.columns', JSON.stringify(clean)); } catch {}
  };
  // A column the reader clicked on; until then the Sort menu decides the order.
  const [tableSort, setTableSort] = useState(() => {
    const from = latest ?? saved;
    return cleanSort(from?.tableSort);
  });
  // Relative dates depend on the viewer's clock and timezone, which the server render cannot know.
  const hydrated = useHydrated();
  // The song opened last in this tab, marked in the list and scrolled to when you come back.
  const lastId = hydrated ? readLast() : null;
  const BATCH = 100;
  const [limit, setLimit] = useState(BATCH);
  const scrolledTo = useRef(null);
  useEffect(() => {
    if (!lastId || scrolledTo.current === lastId) return;
    const el = document.querySelector('[data-last]');
    // Far down the list the row is not drawn yet: this runs again once the batches reach it.
    if (!el) return;
    scrolledTo.current = lastId;
    const { top, bottom } = el.getBoundingClientRect();
    if (top < 80 || bottom > window.innerHeight - 40) el.scrollIntoView({ block: 'center' });
    // Arriving from the keyboard, the arrows carry on from that song.
    if (document.activeElement === document.body) el.querySelector('a[href], button')?.focus({ preventScroll: true });
  }, [lastId, limit]);

  // The search index is built when something is first typed, not every time the library opens.
  const fuseCache = useRef({ songs: null, fuse: null });
  const wantsSearch = query.trim() !== '';
  const fuse = useMemo(() => {
    if (!wantsSearch) return fuseCache.current.songs === songs ? fuseCache.current.fuse : null;
    if (fuseCache.current.songs !== songs || !fuseCache.current.fuse) fuseCache.current = { songs, fuse: new Fuse(songs, FUSE_OPTIONS) };
    return fuseCache.current.fuse;
  }, [songs, wantsSearch]);
  const tagCounts = useMemo(() => {
    const counts = new Map();
    for (const song of songs) for (const name of song.tags) counts.set(name, (counts.get(name) ?? 0) + 1);
    return [...counts].sort(([a], [b]) => compareText(a, b));
  }, [songs]);
  const favourites = songs.filter((song) => song.favourite).length;
  // The chip that is on outlives the page while the app is open (see `remembered`); one that no
  // longer applies, such as a tag since removed, reads as All.
  const [chosen, choose] = useState(() => (latest ? tagFromStore(latest.tag) : remembered ?? tagFromStore(saved?.tag)));
  // `?artist=` narrows the library to one artist's songs: what a click on a name leads to. Their
  // page shows every song, so the tag filter is set aside there, and kept for the way back.
  const params = useSearchParams();
  const artist = params.get('artist')?.trim() || null;
  const router = useRouter();
  // `?tag=` is what a click on a tag in a row leads to: that chip is chosen, the artist narrowing and
  // any search are set aside, and the address goes back to a plain `/`.
  const tagParam = params.get('tag')?.trim() || null;
  useEffect(() => {
    if (!tagParam) return;
    if (tagCounts.some(([name]) => name === tagParam)) {
      setShelf(tagParam);
      setQuery('');
    }
    router.replace('/');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tagParam]);
  const shelf = artist ? null : chosen === FAVOURITES ? (favourites > 0 ? FAVOURITES : null) : tagCounts.some(([name]) => name === chosen) ? chosen : null;
  const setShelf = (next) => {
    remembered = next;
    choose(next);
  };
  const columnPicker = (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="size-8 rounded-none text-muted-foreground" aria-label="Columns" title="Choose the columns">
              <Columns3 className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52 rounded-xl">
            <DropdownMenuLabel>Columns</DropdownMenuLabel>
            {COLUMN_KEYS.map((key) => (
              <DropdownMenuCheckboxItem
                key={key}
                checked={columns.includes(key)}
                disabled={key === 'title'}
                onSelect={(event) => event.preventDefault()}
                onCheckedChange={(on) => pickColumns(on ? [...columns, key] : columns.filter((c) => c !== key))}
                className="min-h-10"
              >
                {COLUMNS[key].label}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
  );
  const toggle = (next) => setShelf(shelf === next ? null : next);

  // The layout (sort, view, columns, tag) is kept on the account, not only in this browser: an
  // installed app keeps its own storage, and it is sometimes cleared. The account's copy wins.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const source = latest ?? saved;
    if (source?.sort && SORT_KEYS.includes(source.sort)) setSort(source.sort);
    if (['rows', 'compact', 'table'].includes(source?.view)) setView(source.view);
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lastSaved = useRef(JSON.stringify({ sort: saved?.sort ?? null, view: saved?.view ?? null, columns: saved?.columns ?? null, tag: saved?.tag ?? null, tableSort: saved?.tableSort ?? null }));
  useEffect(() => {
    if (!ready) return undefined;
    const payload = { sort, view, columns, tag: chosen === FAVOURITES ? FAVOURITES_KEY : chosen, tableSort };
    const text = JSON.stringify(payload);
    latest = payload;
    try { localStorage.setItem(LAYOUT_KEY, text); } catch {}
    if (text === lastSaved.current) return undefined;
    const send = () => {
      if (lastSaved.current === text || offline) return;
      lastSaved.current = text;
      sendLayout(payload).then((res) => { if (!res.ok) lastSaved.current = ''; }).catch(() => { lastSaved.current = ''; });
    };
    // Soon after the change, and at once if the app is put away before that.
    const timer = setTimeout(send, 400);
    const leaving = () => { if (document.visibilityState === 'hidden') send(); };
    document.addEventListener('visibilitychange', leaving);
    window.addEventListener('pagehide', send);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', leaving);
      window.removeEventListener('pagehide', send);
    };
  }, [ready, sort, view, columns, chosen, tableSort]);
  const recent = useMemo(
    () => songs.filter((song) => song.viewedAt).sort((a, b) => b.viewedAt - a.viewedAt)[0] ?? null,
    [songs],
  );

  const searching = query.trim() !== '';
  // (the list is drawn in batches further down, once `results` exists)

  // Also search inside the lyrics. The answer is kept with the text it answered, so an old answer
  // never shows under a newer query.
  const [lyricHits, setLyricHits] = useState({ q: '', hits: [] });
  const typed = query.trim();
  useEffect(() => {
    if (typed.length < 4 || offline) return undefined;
    let live = true;
    const timer = setTimeout(() => searchLyricsAction(typed).then((hits) => live && setLyricHits({ q: typed, hits })).catch(() => {}), 350);
    return () => { live = false; clearTimeout(timer); };
  }, [typed]);

  // Seleccion y edicion masiva (homelab).
  // Selection is switched on from the Tools menu in the header (an event), or by arriving with ?select=1.
  const [selecting, setSelecting] = useState(() => params.get('select') === '1');
  useEffect(() => {
    const toggle = () => setSelecting((v) => !v);
    window.addEventListener(SELECT_EVENT, toggle);
    return () => window.removeEventListener(SELECT_EVENT, toggle);
  }, []);
  const [picked, setPicked] = useState(() => new Set());
  const [done, setDone] = useState(null);
  const toggleSong = (id) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  // The Select button also floats at the corner once the page is scrolled past the top controls.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 280);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };

  const results = useMemo(() => {
    // A fuzzy search is already ranked by relevance, so sorting it again would throw the
    // ranking away; the chosen order applies to the unfiltered list.
    let base = searching ? fuse.search(query).map((hit) => hit.item) : [...songs].sort(SORTS[sort].compare);
    if (tableSort && view === 'table') base = sortSongs(base, tableSort);
    if (artist) base = base.filter((song) => fold(artistOf(song)) === fold(artist));
    if (shelf === FAVOURITES) return base.filter((song) => song.favourite);
    return shelf ? base.filter((song) => song.tags.includes(shelf)) : base;
  }, [fuse, query, searching, songs, sort, shelf, tableSort, view, artist]);

  // 1,400 rows at once is 40,000 DOM nodes: seconds of work on a phone at every keystroke. The list
  // is drawn in batches that follow the scroll; searching, filtering and sorting start over.
  useEffect(() => { setLimit(BATCH); }, [query, shelf, sort, tableSort, view, artist]);
  // Coming back to a song far down the list: draw down to it.
  useEffect(() => {
    if (!lastId) return;
    const at = results.findIndex((song) => String(song.id) === lastId);
    if (at >= 0) setLimit((current) => Math.max(current, at + 40));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId]);
  const shown = useMemo(() => (results.length > limit ? results.slice(0, limit) : results), [results, limit]);
  const more = useRef(null);
  const hasMore = results.length > limit;
  useEffect(() => {
    const el = more.current;
    if (!el || !hasMore) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setLimit((current) => current + BATCH);
    }, { rootMargin: '1500px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, limit]);


  const shownIds = results.map((song) => song.id);
  const orderKey = shownIds.join(',');
  useEffect(() => {
    try { sessionStorage.setItem('chordy.order', JSON.stringify(shownIds)); } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderKey]);

  if (songs.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-12 text-center">
        <span className="grid size-12 place-items-center rounded-xl bg-secondary text-brand">
          <Music2 className="size-6" />
        </span>
        <div className="space-y-1">
          <p className="font-medium">No songs yet</p>
          <p className="text-sm text-muted-foreground">Paste a chord sheet from anywhere — plain text or ChordPro.</p>
        </div>
        <Button asChild className="h-11 rounded-xl px-5">
          <Link href="/songs/new">Add your first song</Link>
        </Button>
      </div>
    );
  }

  return (
    <section aria-label="Library" className="space-y-4">
      {showContinue && recent ? <Continue song={recent} /> : null}

      <div className="flex items-center gap-2">
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-input bg-card px-3 focus-within:ring-2 focus-within:ring-ring">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              if (query) setQuery('');
              else event.currentTarget.blur();
            }}
            placeholder="Search songs, artists, tags, lyrics"
            aria-label="Search songs"
            className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </label>

        <Button
          type="button"
          variant={selecting ? 'default' : 'outline'}
          size="icon"
          className="size-11 rounded-xl"
          aria-label="Select songs"
          hidden={offline}
          aria-pressed={selecting}
          title={selecting ? 'Stop selecting' : 'Select several songs to edit them together'}
          onClick={() => (selecting ? stopSelecting() : setSelecting(true))}
        >
          <ListChecks className="size-4" />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="outline" size="icon" className="size-11 rounded-xl" aria-label="View" title="View">
              {view === 'table' ? <Table2 className="size-4" /> : view === 'compact' ? <Rows3 className="size-4" /> : <LayoutList className="size-4" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 rounded-xl">
            <DropdownMenuLabel>View</DropdownMenuLabel>
            {[['rows', 'Rows', LayoutList], ['compact', 'Compact', Rows3], ['table', 'Table', Table2]].map(([value, label, Icon]) => (
              <DropdownMenuItem key={value} onSelect={() => setView(value)} className="min-h-11 gap-2">
                <Check className={cn('size-4', view === value ? 'opacity-100' : 'opacity-0')} />
                <Icon className="size-4 text-muted-foreground" />
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>


        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11 rounded-xl"
              aria-label={`Sort: ${SORTS[sort].label}`}
              title={`Sort: ${SORTS[sort].label}`}
            >
              <ArrowDownUp className="size-4" />
            </Button>
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-56 rounded-xl">
            <DropdownMenuLabel>Sort by</DropdownMenuLabel>
            {SORT_KEYS.map((value) => (
              <DropdownMenuItem key={value} onSelect={() => { setSort(value); setTableSort(null); }} className="min-h-11 gap-2">
                <Check className={cn('size-4', sort === value ? 'opacity-100' : 'opacity-0')} />
                {SORTS[value].label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {!artist && (tagCounts.length > 0 || favourites > 0) ? (
        // Every chip in view, wrapping onto as many rows as it takes, at every width.
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5 py-0.5">
          <Chip active={shelf === null} onClick={() => setShelf(null)} colors={NEUTRAL} count={songs.length}>
            All
          </Chip>
          {favourites > 0 ? (
            <Chip active={shelf === FAVOURITES} onClick={() => toggle(FAVOURITES)} colors={NEUTRAL} count={favourites}>
              <Star className={cn('size-3', shelf === FAVOURITES ? 'fill-current' : 'fill-brand text-brand')} aria-hidden />
              Favourites
            </Chip>
          ) : null}
          {tagCounts.map(([name, count]) => (
            <Chip
              key={name}
              active={shelf === name}
              onClick={() => toggle(name)}
              colors={{ tint: tagColor(name), solid: tagColorSelected(name) }}
              count={count}
            >
              {name}
            </Chip>
          ))}
          {/* Takes the last row's spare width, so a few chips left over keep their own size
              instead of stretching across it. The margin cancels the gap before it. */}
          <span aria-hidden className="-ml-2 h-0 basis-0 grow-[999]" />
        </div>
      ) : null}

      {selecting ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button type="button" variant="outline" size="sm" className="h-9 rounded-lg" onClick={() => setPicked(new Set(results.map((song) => song.id)))}>
            Select all {results.length} shown
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-9 rounded-lg" disabled={picked.size === 0} onClick={() => setPicked(new Set())}>
            Clear
          </Button>
          {done != null ? <span role="status" className="text-muted-foreground">Updated {done} song{done === 1 ? '' : 's'}.</span> : null}
        </div>
      ) : null}

      {results.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
          {searching ? `Nothing matches “${query}”.` : 'Nothing here yet.'}
        </p>
      ) : (
        view === 'table' ? (
          <SongTable
            songs={shown}
            columns={columns}
            columnPicker={columnPicker}
            sort={tableSort}
            onSort={(column) => setTableSort((current) => nextSort(current, column))}
            hydrated={hydrated}
            selecting={selecting}
            picked={picked}
            onToggle={toggleSong}
            last={lastId}
          />
        ) : view === 'compact' ? (
          <CompactRows songs={shown} selecting={selecting} picked={picked} onToggle={toggleSong} last={lastId} />
        ) : (
        <SongRows>
          {shown.map((song) => (
            <SongRow key={song.id} song={song} meta={hydrated ? songMeta(song, sort) : null} selecting={selecting} selected={picked.has(song.id)} onToggle={toggleSong} last={String(song.id) === lastId} />
          ))}
        </SongRows>
        )
      )}

      {hasMore ? <div ref={more} aria-hidden className="h-px" /> : null}

      {lyricHits.q === typed && typed.length >= 4 && lyricHits.hits.filter((h) => !results.some((r) => r.id === h.id)).length > 0 ? (
        <section aria-label="Found in the lyrics" className="space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">In the lyrics</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {lyricHits.hits.filter((h) => !results.some((r) => r.id === h.id)).map((hit) => (
              <li key={hit.id}>
                <Link href={`/songs/${hit.id}`} className="block px-3 py-2.5 hover:bg-accent">
                  <span className="block truncate font-medium">{hit.title}<span className="font-normal text-muted-foreground">{hit.artist && hit.artist !== 'Unknown' ? ` · ${hit.artist}` : ''}</span></span>
                  <span className="block truncate text-sm text-muted-foreground italic">“{hit.snippet}”</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Nothing here matches: ask the chord sites. With something found, it stays one click away. */}
      {searching && !selecting && !offline ? <OnlineSearch query={query} auto={results.length === 0 && !artist} /> : null}

      {scrolled && results.length > 0 ? (
        <Button
          type="button"
          size="icon"
          variant="outline"
          className={cn('no-print fixed right-4 z-30 size-12 rounded-full bg-card shadow-lg', selecting ? 'bottom-28' : 'bottom-20')}
          aria-label="Back to the top"
          title="Back to the top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <ArrowUp className="size-5" />
        </Button>
      ) : null}

      {!selecting && scrolled && results.length > 0 ? (
        <Button
          type="button"
          size="icon"
          className="no-print fixed right-4 bottom-5 z-30 size-12 rounded-full shadow-lg"
          aria-label="Select songs"
          hidden={offline}
          title="Select several songs to edit or merge them"
          onClick={() => setSelecting(true)}
        >
          <ListChecks className="size-5" />
        </Button>
      ) : null}

      {selecting ? (
        <>
          <div aria-hidden className="h-40" />
          <BulkBar
            ids={[...picked]}
            total={results.length}
            onAll={() => setPicked(new Set(results.map((song) => song.id)))}
            onClear={() => setPicked(new Set())}
            allTags={tagCounts.map(([name]) => name)}
            onDone={(count) => { setDone(count); setPicked(new Set()); }}
            onCancel={stopSelecting}
          />
        </>
      ) : null}
    </section>
  );
}
