'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { BackLink, PageBar } from '@/components/back-link';
import { Page } from '@/components/page';
import { cn } from '@/lib/utils';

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

const VIEWS = {
  artist: { label: 'Artista', key: (s) => (s.artist && s.artist !== 'Unknown' ? s.artist : NONE) },
  country: { label: 'País', key: (s) => (s.country ? safeName(regions, s.country) : NONE) },
  language: { label: 'Idioma', key: (s) => (s.language ? safeName(languages, s.language).replace(/^./, (c) => c.toUpperCase()) : NONE) },
  year: { label: 'Año', key: (s) => (s.year ? `${Math.floor(s.year / 10) * 10}s` : NONE) },
};

export function Explore({ songs }) {
  const [view, setView] = useState('artist');
  const [open, setOpen] = useState(() => new Set());

  const groups = useMemo(() => {
    const map = new Map();
    for (const s of songs) {
      const k = VIEWS[view].key(s);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(s);
    }
    const list = [...map.entries()].map(([name, items]) => ({
      name,
      items: items.sort((a, b) => (view === 'year' ? (a.year ?? 0) - (b.year ?? 0) : 0) || a.title.localeCompare(b.title, 'es')),
    }));
    // Años en orden cronologico; lo demas por cantidad y nombre. "Sin dato" siempre al final.
    list.sort((a, b) =>
      (a.name === NONE) - (b.name === NONE) ||
      (view === 'year' ? a.name.localeCompare(b.name) : b.items.length - a.items.length || a.name.localeCompare(b.name, 'es')),
    );
    return list;
  }, [songs, view]);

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

      <p className="text-sm text-muted-foreground">
        {groups.filter((g) => g.name !== NONE).length} grupos · {songs.length} canciones
      </p>

      <ul className="divide-y divide-border rounded-xl border border-border">
        {groups.map((g) => (
          <li key={g.name}>
            <button
              type="button"
              onClick={() => toggle(g.name)}
              aria-expanded={open.has(g.name)}
              className="flex min-h-12 w-full items-center gap-2 px-3 text-left"
            >
              <ChevronRight className={cn('size-4 shrink-0 transition-transform', open.has(g.name) && 'rotate-90')} />
              <span className={cn('flex-1 font-medium', g.name === NONE && 'text-muted-foreground')}>{g.name}</span>
              <span className="text-sm text-muted-foreground tabular-nums">{g.items.length}</span>
            </button>
            {open.has(g.name) ? (
              <ul className="pb-2">
                {g.items.map((s) => (
                  <li key={s.id}>
                    <Link href={`/songs/${s.id}`} className="flex items-baseline gap-2 rounded-lg px-9 py-1.5 hover:bg-accent">
                      <span className="flex-1">{s.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {[view !== 'artist' && s.artist !== 'Unknown' ? s.artist : null, view === 'year' ? s.year : null, s.songKey].filter(Boolean).join(' · ')}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        ))}
      </ul>
    </Page>
  );
}
