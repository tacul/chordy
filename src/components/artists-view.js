'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { applyArtistsAction, lookupArtistAction, lookupLyricsAction, suggestNamesAction } from '@/app/songs/tools-actions';

/**
 * Proposes artists for songs that have none or a doubtful one, from the open LRCLIB lyrics service.
 * Only the cleaned title is sent; the lyrics are compared on the server. Nothing is applied until
 * you tick it and press Apply.
 */
export function ArtistsView({ songs, ai = false, mxm = false }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [results, setResults] = useState({});
  const [chosen, setChosen] = useState({});
  const [on, setOn] = useState({});
  const [running, setRunning] = useState(false);
  const [stop, setStop] = useState(false);
  const stopRef = useRef(false);
  const [message, setMessage] = useState(null);

  const done = Object.keys(results).length;
  const found = songs.filter((s) => results[s.id]?.status === 'found');
  const selected = found.filter((s) => on[s.id]);

  const run = async () => {
    setRunning(true);
    setStop(false);
    stopRef.current = false;
    setMessage(null);
    for (const song of songs) {
      if (stopRef.current) break;
      if (results[song.id]) continue;
      const result = await lookupArtistAction(song.id);
      if (result.status === 'error') { setMessage(result.message); break; }
      setResults((prev) => ({ ...prev, [song.id]: result }));
      if (result.status === 'found' && !result.proposal.ambiguous && result.proposal.score >= 0.8) setOn((prev) => ({ ...prev, [song.id]: true }));
    }
    stopRef.current = false;
    setRunning(false);
  };

  // Second pass: the songs LRCLIB knew nothing about. The local model reads the title; it only
  // proposes an artist when the title itself names one.
  const none = songs.filter((s) => results[s.id]?.status === 'none');
  const askModel = async () => {
    setRunning(true);
    stopRef.current = false;
    setMessage(null);
    let read = 0;
    let named = 0;
    let failed = false;
    for (const song of none) {
      if (stopRef.current) break;
      const r = await suggestNamesAction(song.id);
      if (r.error) { setMessage(r.error); failed = true; break; }
      read += 1;
      if (r.artist) named += 1;
      setResults((prev) => ({ ...prev, [song.id]: r.artist ? { status: 'found', proposal: { artist: r.artist, track: r.title, score: null, alternatives: [], ambiguous: false, source: 'name' } } : { status: 'checked' } }));
      if (r.artist) setOn((prev) => ({ ...prev, [song.id]: true }));
    }
    if (!failed) {
      setMessage(
        named > 0
          ? `The local model read ${read} titles and found an artist written in ${named} of them (ticked below).`
          : `The local model read ${read} titles and none of them names an artist. That is expected here: the model only reads what the title says, and the titles that did say it were already fixed. The rest need an artist typed by hand (in Review imports) or a match from the lyrics service.`,
      );
    }
    setRunning(false);
  };

  // Third pass: whatever is still unnamed, searched by a few words of its lyrics on Musixmatch.
  const unnamed = songs.filter((s) => ['none', 'checked'].includes(results[s.id]?.status));
  const askLyrics = async () => {
    setRunning(true);
    stopRef.current = false;
    setMessage(null);
    let looked = 0;
    let named = 0;
    let failed = false;
    for (const song of unnamed) {
      if (stopRef.current) break;
      const r = await lookupLyricsAction(song.id);
      if (r.status === 'error') { setMessage(r.message); failed = true; break; }
      looked += 1;
      if (r.status === 'found') {
        named += 1;
        setResults((prev) => ({ ...prev, [song.id]: { status: 'found', proposal: r.proposal } }));
        if (r.proposal.confident) setOn((prev) => ({ ...prev, [song.id]: true }));
      }
    }
    if (!failed) setMessage(`Musixmatch searched ${looked} songs by a few words of their lyrics and proposed an artist for ${named}. Only the ones whose title also matches are ticked.`);
    setRunning(false);
  };

  const apply = () => start(async () => {
    const changes = selected.map((s) => ({ id: s.id, artist: chosen[s.id] ?? results[s.id].proposal.artist }));
    const r = await applyArtistsAction(changes);
    setMessage(`Updated ${r.applied} artist${r.applied === 1 ? '' : 's'}.`);
    setResults((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !selected.some((s) => String(s.id) === id))));
    router.refresh();
  });

  return (
    <div className="space-y-4">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Songs</Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Fill in artists</h1>
      <p className="text-sm text-muted-foreground">
        {songs.length} song{songs.length === 1 ? '' : 's'} with no artist or a doubtful one. For each, Chordy asks the open lyrics service
        <b> LRCLIB</b> for songs with that title (only the cleaned title is sent, never the lyrics), compares the lyrics here, and proposes the artist
        when they match. Nothing changes until you tick it and apply. Covers share lyrics, so the proposals with alternatives start unticked.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {!running ? <Button type="button" className="h-10 rounded-xl" onClick={run} disabled={songs.length === 0 || done >= songs.length}>{done ? 'Continue looking' : `Look up ${songs.length} songs`}</Button>
          : <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={() => { stopRef.current = true; setStop(true); }} disabled={stop}>{stop ? 'Stopping…' : 'Stop'}</Button>}
        <span className="text-sm text-muted-foreground tabular-nums">{done} / {songs.length} checked · {found.length} proposals</span>
        {ai && !running && none.length > 0 ? <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={askModel}>Ask the local model about {none.length} more</Button> : null}
        {mxm && !running && unnamed.length > 0 ? <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={askLyrics}>Search {unnamed.length} by lyrics (Musixmatch)</Button> : null}
        {selected.length ? <Button type="button" className="ml-auto h-10 rounded-xl" disabled={pending} onClick={apply}>Apply {selected.length}</Button> : null}
      </div>
      {message ? <p role="status" className="rounded-lg bg-secondary p-3 text-sm">{message}</p> : null}

      {found.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button type="button" variant="outline" size="sm" className="h-9 rounded-lg" onClick={() => setOn(Object.fromEntries(found.map((s) => [s.id, true])))}>Select all {found.length}</Button>
          <Button type="button" variant="outline" size="sm" className="h-9 rounded-lg"
            onClick={() => setOn(Object.fromEntries(found.filter((s) => !results[s.id].proposal.ambiguous && results[s.id].proposal.score >= 0.8).map((s) => [s.id, true])))}>Only the confident ones</Button>
          <Button type="button" variant="ghost" size="sm" className="h-9 rounded-lg" disabled={selected.length === 0} onClick={() => setOn({})}>Clear</Button>
          <span className="text-muted-foreground tabular-nums">{selected.length} selected</span>
        </div>
      ) : null}

      {found.length > 0 ? (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {found.map((s) => {
            const p = results[s.id].proposal;
            const options = [p.artist, ...p.alternatives];
            return (
              <li key={s.id} className="flex items-start gap-3 p-3 text-sm">
                <input type="checkbox" className="mt-1" checked={Boolean(on[s.id])} onChange={(e) => setOn({ ...on, [s.id]: e.target.checked })} aria-label={`Apply to ${s.title}`} />
                <span className="min-w-0 flex-1">
                  <Link href={`/songs/${s.id}`} target="_blank" className="block truncate font-medium">{s.title}</Link>
                  <span className="block text-xs text-muted-foreground">now: {s.artist && s.artist !== 'Unknown' ? s.artist : 'no artist'} · {p.source === 'name' ? 'named in the title (local model)' : p.source === 'lyrics' ? `found by its lyrics on Musixmatch${p.confident ? ' (title matches too)' : ''}` : `lyrics match ${Math.round(p.score * 100)}%`}{p.ambiguous ? ' · several artists share these lyrics' : ''}</span>
                </span>
                <select value={chosen[s.id] ?? p.artist} onChange={(e) => setChosen({ ...chosen, [s.id]: e.target.value })} aria-label="Artist" className="h-9 max-w-[45%] rounded-lg border border-input bg-background px-2">
                  {options.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
