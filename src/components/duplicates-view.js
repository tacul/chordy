'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { applyDedupe, scanDuplicates } from '@/app/songs/merge-actions';
import { cn } from '@/lib/utils';

// Duplicados (homelab). Se agrupan canciones con la misma letra. Por defecto NO se borra nada:
// cada una queda como version de la que tiene mejor metadata (misma identidad y etiquetas). Borrar
// copias exactas es una opcion aparte.

const known = (v) => v !== null && v !== undefined && v !== '' && v !== 'Unknown';

const MODES = [
  ['versions', 'Add as versions of the best one', 'Nothing is deleted. Every song in the group takes the title, artist, country, language, year and tags of the best-documented one, so they show as its versions.'],
  ['delete', 'Delete exact copies', 'Keeps the marked song and deletes the copies with the same lyrics and the same chords. Other-chord songs stay. A backup is taken first.'],
];

export function DuplicatesView() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [groups, setGroups] = useState(null);
  const [mode, setMode] = useState('versions');
  const [keep, setKeep] = useState({});
  const [off, setOff] = useState(() => new Set());
  const [result, setResult] = useState(null);

  const scan = () => scanDuplicates().then((g) => { setGroups(g); setKeep({}); setOff(new Set()); });
  useEffect(() => { scan(); }, []);

  const chosen = (g) => keep[g.keepId] ?? g.keepId;
  // En "borrar" solo cuentan los grupos con copias exactas; en "versiones", los que tienen algo sin enlazar.
  const relevant = (g) => (mode === 'delete' ? g.copies > 0 : g.songs.some((s) => !s.linked));
  const shown = (groups ?? []).filter(relevant);
  const active = shown.filter((g) => !off.has(g.keepId));
  const affected = active.reduce((n, g) => n + (mode === 'delete' ? g.copies : g.songs.filter((s) => !s.linked).length), 0);

  const apply = () =>
    start(async () => {
      const payload = active.map((g) => {
        const k = chosen(g);
        return { keepId: k, ids: g.songs.map((s) => s.id).filter((id) => id !== k) };
      });
      setResult(await applyDedupe(payload, mode));
      router.refresh();
      await scan();
    });

  return (
    <div className="space-y-4">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Songs</Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Duplicates</h1>
      <p className="text-sm text-muted-foreground">
        Songs with the same lyrics, grouped. The marked one is the best documented (artist, country, year, tags, favourite, opened);
        pick another if you prefer. It also gathers the tags and any data the others had and it lacks.
      </p>

      <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
        {MODES.map(([value, title, text]) => (
          <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
            className={cn('rounded-xl border p-3 text-left text-sm', mode === value ? 'border-brand bg-secondary' : 'border-border hover:bg-accent')}>
            <span className="block font-medium">{title}{value === 'versions' ? ' · default' : ''}</span>
            <span className="mt-1 block text-xs text-muted-foreground">{text}</span>
          </button>
        ))}
      </div>

      {result && !result.error ? (
        <p role="status" className="rounded-lg bg-secondary p-3 text-sm">
          {result.linked ? `${result.linked} song${result.linked === 1 ? '' : 's'} now versions of the best one. ` : ''}
          {result.removed ? `${result.removed} cop${result.removed === 1 ? 'y' : 'ies'} deleted. ` : ''}
          {!result.linked && !result.removed ? 'Nothing needed changing.' : ''}
        </p>
      ) : null}
      {result?.error ? <p role="alert" className="text-sm text-destructive">{result.error}</p> : null}
      {groups === null ? <p className="text-sm text-muted-foreground">Looking…</p> : null}
      {groups && shown.length === 0 ? <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">{mode === 'delete' ? 'No exact copies found.' : 'Nothing to link: every song with the same lyrics is already a version of the others. Exact copies that are already versions can be removed with “Delete exact copies”.'}</p> : null}

      {shown.map((g) => (
        <section key={g.keepId} className={cn('space-y-1 rounded-xl border border-border p-3', off.has(g.keepId) && 'opacity-50')}>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={!off.has(g.keepId)} onChange={(e) => setOff((prev) => { const n = new Set(prev); if (e.target.checked) n.delete(g.keepId); else n.add(g.keepId); return n; })} />
            {g.songs[0].title} <span className="font-normal text-muted-foreground">· {g.songs.length} songs, {g.copies} exact cop{g.copies === 1 ? 'y' : 'ies'}</span>
          </label>
          {g.songs.map((s) => (
            <label key={s.id} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-accent">
              <input type="radio" className="mt-1" name={`keep-${g.keepId}`} checked={chosen(g) === s.id} onChange={() => setKeep({ ...keep, [g.keepId]: s.id })} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{s.title} · {known(s.artist) ? s.artist : 'no artist'} {s.songKey ? `· ${s.songKey}` : ''}</span>
                <span className="block text-xs text-muted-foreground">
                  {[s.tags.length ? s.tags.join(', ') : 'no tags', known(s.country) ? s.country : null, known(s.year) ? s.year : null, s.favourite ? '★' : null, s.viewed ? 'opened' : null,
                    s.id === g.keepId ? null : s.identical ? 'exact copy' : 'other chords', s.linked ? null : 'not linked yet']
                    .filter(Boolean).join(' · ')}
                  {s.id === g.keepId ? ' · suggested' : ''}
                </span>
              </span>
              <Link href={`/songs/${s.id}`} target="_blank" className="text-xs text-muted-foreground underline">open</Link>
            </label>
          ))}
        </section>
      ))}

      {active.length > 0 ? (
        <div className="sticky bottom-3">
          <Button type="button" variant={mode === 'delete' ? 'destructive' : 'default'} className="h-11 w-full rounded-xl" disabled={pending} onClick={apply}>
            {pending ? 'Working…'
              : mode === 'delete' ? `Delete ${affected} exact cop${affected === 1 ? 'y' : 'ies'} in ${active.length} group${active.length === 1 ? '' : 's'}`
              : `Add ${affected} song${affected === 1 ? '' : 's'} as versions in ${active.length} group${active.length === 1 ? '' : 's'}`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
