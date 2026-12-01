'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { applyNamesAction, checkNamesAction } from '@/app/songs/names-actions';
import { cn } from '@/lib/utils';

const known = (a) => a && a !== 'Unknown';
const odd = (t) => /^\p{L}{8,}(\s+\(.*\))?$/u.test(t.trim()) || /\p{L}{14,}/u.test(t) || /\b(crd|tab|tabs|chords?|acordes?|cifra)\b\.?\s*$/i.test(t) || /^(copia de\s+)?atame\b/i.test(t);

const KIND = {
  missing: 'no artist now',
  different: 'the library says another artist: check before accepting',
  format: 'same words, with spaces / accents fixed',
  rename: 'a different title',
};

/**
 * Compares each song's artist and title with what a few words of its lyrics say on Genius, and
 * proposes corrections: missing artists, glued or odd titles, and artists that look wrong.
 * Nothing changes until you tick it and apply; History keeps the old names.
 */
export function NamesView({ songs }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [scope, setScope] = useState('problems');
  const [rows, setRows] = useState({});
  const [tickA, setTickA] = useState({});
  const [tickT, setTickT] = useState({});
  const [checked, setChecked] = useState({});
  const [running, setRunning] = useState(false);
  const [stop, setStop] = useState(false);
  const stopRef = useRef(false);
  const [message, setMessage] = useState(null);

  const list = scope === 'all' ? songs : songs.filter((s) => !known(s.artist) || odd(s.title));
  const todo = list.filter((s) => !checked[s.id]);
  const changes = list.filter((s) => rows[s.id]);
  const ticked = changes.filter((s) => tickA[s.id] || tickT[s.id]);

  const run = async () => {
    setRunning(true);
    setStop(false);
    stopRef.current = false;
    setMessage(null);
    let looked = 0;
    for (const song of todo) {
      if (stopRef.current) break;
      const r = await checkNamesAction(song.id);
      if (r.status === 'error') { setMessage(r.message); break; }
      looked += 1;
      setChecked((prev) => ({ ...prev, [song.id]: true }));
      if (r.status === 'change') {
        setRows((prev) => ({ ...prev, [song.id]: r.change }));
        // Ticked by default only what is safe: a pure formatting fix, and a missing artist when the song is surely the same
        // (its title matches, or its words are exactly Genius's title with spaces fixed).
        if (r.change.artist?.kind === 'missing' && (r.proposal?.confident || r.change.title?.kind === 'format')) setTickA((prev) => ({ ...prev, [song.id]: true }));
        if (r.change.title?.kind === 'format') setTickT((prev) => ({ ...prev, [song.id]: true }));
      }
    }
    setRunning(false);
    stopRef.current = false;
    if (looked) setMessage(`Checked ${looked} songs.`);
  };

  const apply = () => start(async () => {
    const payload = ticked.map((s) => ({ id: s.id, artist: tickA[s.id] ? rows[s.id].artist?.to : undefined, title: tickT[s.id] ? rows[s.id].title?.to : undefined }));
    const r = await applyNamesAction(payload);
    setMessage(`Updated ${r.applied} song${r.applied === 1 ? '' : 's'}. The old names are in each song’s History.`);
    setRows((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !ticked.some((s) => String(s.id) === id))));
    router.refresh();
  });

  const tickAll = (pick) => {
    const a = {};
    const t = {};
    for (const s of changes) {
      if (pick(rows[s.id].artist)) a[s.id] = true;
      if (pick(rows[s.id].title)) t[s.id] = true;
    }
    setTickA(a);
    setTickT(t);
  };

  return (
    <div className="space-y-4">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Songs</Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Check names</h1>
      <p className="text-sm text-muted-foreground">
        For each song, Chordy+ sends 4–6 words of two of its lyric lines to Genius (never the whole lyrics) and compares the answer with how the song is named here.
        It proposes a missing artist, a title that lost its spaces or accents, and — only when Genius is sure — an artist that looks wrong. Covers share lyrics, so an artist that
        is among the ones that sing it is left alone. Nothing changes until you tick it and apply.
      </p>

      <div role="radiogroup" className="flex flex-wrap gap-2 text-sm">
        {[['problems', `Songs with no artist or an odd title (${songs.filter((s) => !known(s.artist) || odd(s.title)).length})`], ['all', `The whole library (${songs.length}) — about 2 seconds a song`]].map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={scope === v} disabled={running} onClick={() => setScope(v)}
            className={cn('h-9 rounded-full px-3.5 ring-1 ring-inset', scope === v ? 'bg-foreground text-background ring-foreground' : 'bg-secondary ring-border')}>{label}</button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {!running ? <Button type="button" className="h-10 rounded-xl" disabled={todo.length === 0} onClick={run}>{todo.length === list.length ? `Check ${list.length} songs` : `Continue (${todo.length} left)`}</Button>
          : <Button type="button" variant="outline" className="h-10 rounded-xl" disabled={stop} onClick={() => { stopRef.current = true; setStop(true); }}>{stop ? 'Stopping…' : 'Stop'}</Button>}
        <span className="text-sm text-muted-foreground tabular-nums">{list.length - todo.length} / {list.length} checked · {changes.length} with changes</span>
        {ticked.length ? <Button type="button" className="ml-auto h-10 rounded-xl" disabled={pending} onClick={apply}>Apply {ticked.length}</Button> : null}
      </div>
      {message ? <p role="status" className="rounded-lg bg-secondary p-3 text-sm">{message}</p> : null}

      {changes.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button type="button" variant="outline" size="sm" className="h-9 rounded-lg" onClick={() => tickAll((c) => c && c.kind !== 'different')}>Tick all except “different artist”</Button>
          <Button type="button" variant="ghost" size="sm" className="h-9 rounded-lg" onClick={() => { setTickA({}); setTickT({}); }}>Clear</Button>
        </div>
      ) : null}

      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {changes.map((s) => {
          const c = rows[s.id];
          return (
            <li key={s.id} className="space-y-1.5 p-3 text-sm">
              <Link href={`/songs/${s.id}`} target="_blank" className="block truncate text-xs text-muted-foreground underline">{s.title}</Link>
              {c.artist ? (
                <label className="flex cursor-pointer items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={Boolean(tickA[s.id])} onChange={(e) => setTickA({ ...tickA, [s.id]: e.target.checked })} />
                  <span><b>Artist:</b> {c.artist.from} → <b>{c.artist.to}</b> <span className={cn('text-xs', c.artist.kind === 'different' ? 'text-destructive' : 'text-muted-foreground')}>· {KIND[c.artist.kind]}</span></span>
                </label>
              ) : null}
              {c.title ? (
                <label className="flex cursor-pointer items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={Boolean(tickT[s.id])} onChange={(e) => setTickT({ ...tickT, [s.id]: e.target.checked })} />
                  <span><b>Title:</b> {c.title.from} → <b>{c.title.to}</b> <span className="text-xs text-muted-foreground">· {KIND[c.title.kind]}</span></span>
                </label>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
