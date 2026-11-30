'use client';

import { useMemo, useState } from 'react';
import { ChevronRight, Search, X } from 'lucide-react';
import { BackLink, PageBar } from '@/components/back-link';
import { Page } from '@/components/page';
import { SongTable } from '@/components/song-table';
import { nextSort, sortSongs } from '@/lib/table-sort';
import { cn } from '@/lib/utils';
import { useStoredChoice } from '@/lib/hooks';

const regions = new Intl.DisplayNames(['es'], { type: 'region' });
const languages = new Intl.DisplayNames(['es'], { type: 'language' });
const NONE = 'Sin dato';

function safeName(fn, code) {
  try {
    return fn.of(code) ?? code;
  } catch {
    return code;
  }
}

// Para buscar sin que importen tildes ni mayusculas.
const fold = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const VIEWS = {
  artist: { label: 'Artista', key: (s) => (s.artist && s.artist !== 'Unknown' ? s.artist : NONE) },
  country: { label: 'País', key: (s) => (s.country ? safeName(regions, s.country) : NONE) },
  language: { label: 'Idioma', key: (s) => (s.language ? safeName(languages, s.language).replace(/^./, (c) => c.toUpperCase()) : NONE) },
  year: { label: 'Año', key: (s) => (s.year ? `${Math.floor(s.year / 10) * 10}s` : NONE) },
};

const GROUP_SORTS = {
  count: { label: 'Más canciones', fn: (a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name, 'es') },
  az: { label: 'A → Z', fn: (a, b) => a.name.localeCompare(b.name, 'es') },
  za: { label: 'Z → A', fn: (a, b) => b.name.localeCompare(a.name, 'es') },
};
const YEAR_SORTS = {
  old: { label: 'Más antiguas primero', fn: (a, b) => a.name.localeCompare(b.name) },
  new: { label: 'Más recientes primero', fn: (a, b) => b.name.localeCompare(a.name) },
  count: GROUP_SORTS.count,
};
const SONG_SORTS = {
  title: { label: 'Título', fn: (a, b) => a.title.localeCompare(b.title, 'es') },
  year: { label: 'Año', fn: (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || a.title.localeCompare(b.title, 'es') },
  recent: { label: 'Agregadas recientemente', fn: (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0) },
  artist: { label: 'Artista', fn: (a, b) => fold(a.artist).localeCompare(fold(b.artist), 'es') || a.title.localeCompare(b.title, 'es') },
};

const selectClass =
  'h-10 rounded-xl border border-input bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function Explore({ songs }) {
  // Lo elegido se recuerda en este navegador, como el orden de la lista principal.
  const [view, setView] = useStoredChoice('chordy.explore.view', 'artist', Object.keys(VIEWS));
  const [songSort, setSongSort] = useStoredChoice('chordy.explore.songSort', 'title', Object.keys(SONG_SORTS));
  const bySort = {
    artist: useStoredChoice('chordy.explore.groups.artist', 'count', Object.keys(GROUP_SORTS)),
    country: useStoredChoice('chordy.explore.groups.country', 'count', Object.keys(GROUP_SORTS)),
    language: useStoredChoice('chordy.explore.groups.language', 'count', Object.keys(GROUP_SORTS)),
    year: useStoredChoice('chordy.explore.groups.year', 'old', Object.keys(YEAR_SORTS)),
  };
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(() => new Set());
  // A click on a column heading orders the songs inside every group by it, until the sort menu is used again.
  const [tableSort, setTableSort] = useState(null);

  const sorts = view === 'year' ? YEAR_SORTS : GROUP_SORTS;
  const [groupSort, setGroupSort] = bySort[view];
  const q = fold(query.trim());

  const groups = useMemo(() => {
    const map = new Map();
    for (const s of songs) {
      const k = VIEWS[view].key(s);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(s);
    }
    let list = [...map.entries()].map(([name, items]) => ({ name, items }));
    // Buscar: si el grupo coincide, se muestra entero; si no, solo las canciones que coinciden.
    if (q) {
      list = list
        .map((g) => (fold(g.name).includes(q) ? { ...g, all: true } : { ...g, items: g.items.filter((s) => fold(s.title).includes(q) || fold(s.artist).includes(q)) }))
        .filter((g) => g.items.length);
    }
    for (const g of list) g.items = tableSort ? sortSongs(g.items, tableSort) : [...g.items].sort(SONG_SORTS[songSort]?.fn ?? SONG_SORTS.title.fn);
    // "Sin dato" siempre al final.
    list.sort((a, b) => (a.name === NONE) - (b.name === NONE) || sorts[groupSort].fn(a, b));
    return list;
  }, [songs, view, q, groupSort, songSort, sorts, tableSort]);

  // The group's own key is already its heading, so its column is left out.
  const columns = ['fav', 'key', 'title', 'artist', 'year', 'language', 'country', 'added'].filter((c) => c !== view || c === 'year');

  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const isOpen = (name) => (q ? !open.has(name) : open.has(name)); // buscando, todo abierto salvo lo que cierres
  const toggle = (name) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  return (
    <Page className="space-y-4 pt-0">
      <PageBar>
        <BackLink href="/" label="Songs" className="mr-auto" />
      </PageBar>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Explorar</h1>

      <div role="tablist" aria-label="Agrupar por" className="flex gap-1 rounded-xl bg-secondary p-1">
        {Object.entries(VIEWS).map(([id, v]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => {
              setView(id);
              setOpen(new Set());
            }}
            className={cn(
              'h-10 flex-1 rounded-lg text-sm font-medium transition-colors',
              view === id ? 'bg-background shadow-xs' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(new Set());
          }}
          placeholder={`Buscar ${VIEWS[view].label.toLowerCase()}, canción o artista`}
          aria-label="Buscar"
          className="h-11 w-full rounded-xl border border-input bg-card pr-10 pl-9 text-base outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
        />
        {query ? (
          <button type="button" aria-label="Borrar búsqueda" onClick={() => setQuery('')} className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground hover:text-foreground">
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Grupos
          <select value={groupSort} onChange={(e) => setGroupSort(e.target.value)} className={selectClass}>
            {Object.entries(sorts).map(([id, s]) => (
              <option key={id} value={id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Canciones
          <select value={songSort} onChange={(e) => { setSongSort(e.target.value); setTableSort(null); }} className={selectClass}>
            {Object.entries(SONG_SORTS).map(([id, s]) => (
              <option key={id} value={id}>{s.label}</option>
            ))}
          </select>
        </label>
      </div>

      <p className="text-sm text-muted-foreground">
        {groups.filter((g) => g.name !== NONE).length} grupos · {total} canciones{q ? ` que coinciden con “${query.trim()}”` : ''}
      </p>

      {groups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Nada coincide con la búsqueda.</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {groups.map((g) => (
            <li key={g.name}>
              <button type="button" onClick={() => toggle(g.name)} aria-expanded={isOpen(g.name)} className="flex min-h-12 w-full items-center gap-2 px-3 text-left">
                <ChevronRight className={cn('size-4 shrink-0 transition-transform', isOpen(g.name) && 'rotate-90')} />
                <span className={cn('flex-1 font-medium', g.name === NONE && 'text-muted-foreground')}>{g.name}</span>
                <span className="text-sm text-muted-foreground tabular-nums">{g.items.length}</span>
              </button>
              {isOpen(g.name) ? (
                <div className="px-2 pb-2">
                  <SongTable
                    embedded
                    songs={g.items}
                    columns={columns}
                    sort={tableSort}
                    onSort={(column) => setTableSort((current) => nextSort(current, column))}
                    hydrated
                  />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
