'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { ArrowLeft, Check, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { markReviewedAction, quickFixAction, reviewListAction, suggestNamesAction } from '@/app/songs/tools-actions';
import { cn } from '@/lib/utils';

const ISSUES = {
  'unknown-chords': ['Unknown chords', 'A line with a chord Chordy does not know is shown as plain text.'],
  'no-chords': ['No chords', 'No chord line was found: it may be lyrics only, or the chords were lost.'],
  'odd-title': ['Odd titles', 'The title looks like a file name, a site, or a leftover of one.'],
  'no-artist': ['No artist', 'Fill it in here, or let “Fill in artists” propose one.'],
  'no-key': ['No key', 'The key is estimated only when it is clear; set it here if you know it.'],
};

function Row({ item, issue, onDone, ai }) {
  const [title, setTitle] = useState(item.title);
  const [artist, setArtist] = useState(item.artist && item.artist !== 'Unknown' ? item.artist : '');
  const [songKey, setSongKey] = useState(item.songKey ?? '');
  const [pending, start] = useTransition();
  const [error, setError] = useState(null);

  const save = () => start(async () => {
    const result = await quickFixAction(item.id, { title, artist, songKey });
    if (result.error) return setError(result.error);
    onDone(item.id);
  });
  const [note, setNote] = useState(null);
  // Asks the local model to read the title as "artist + title" and fills the boxes; nothing is saved until Save.
  const ask = () => start(async () => {
    const r = await suggestNamesAction(item.id);
    if (r.error) return setNote(r.error);
    setTitle(r.title);
    if (r.artist && !artist) setArtist(r.artist);
    setNote(r.artist ? `Suggested: ${r.artist} — ${r.title}` : `Suggested title: ${r.title} (the name does not say who plays it)`);
  });
  const fine = () => start(async () => { await markReviewedAction([item.id]); onDone(item.id); });

  return (
    <li className="space-y-2 p-3">
      <div className="flex items-start gap-2">
        <Link href={`/songs/${item.id}`} target="_blank" className="min-w-0 flex-1">
          <span className="block truncate font-medium">{item.title}</span>
          {issue === 'unknown-chords' && item.detail ? <span className="block truncate font-mono text-xs text-destructive">{item.detail}</span> : null}
        </Link>
        <Link href={`/songs/${item.id}/edit`} target="_blank" className="text-xs text-muted-foreground underline">Edit sheet</Link>
      </div>
      <div className="grid gap-2 sm:grid-cols-[2fr_1.5fr_5rem_auto_auto_auto]">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" className="h-9 rounded-lg" />
        <Input value={artist} onChange={(e) => setArtist(e.target.value)} aria-label="Artist" placeholder="Artist" className="h-9 rounded-lg" />
        <Input value={songKey} onChange={(e) => setSongKey(e.target.value)} aria-label="Key" placeholder="Key" maxLength={4} className="h-9 rounded-lg" />
        {ai ? <Button type="button" size="sm" variant="outline" className="h-9 rounded-lg" disabled={pending} onClick={ask} title="Read the title with the local model"><Sparkles className="size-4" />Ask AI</Button> : null}
        <Button type="button" size="sm" className="h-9 rounded-lg" disabled={pending} onClick={save}>Save</Button>
        <Button type="button" size="sm" variant="outline" className="h-9 rounded-lg" disabled={pending} onClick={fine} title="Hide it from this review"><Check className="size-4" />It’s fine</Button>
      </div>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
    </li>
  );
}

export function ReviewView({ initial, ai = false }) {
  const [issue, setIssue] = useState(Object.entries(initial.counts).find(([, n]) => n > 0)?.[0] ?? 'unknown-chords');
  const [counts, setCounts] = useState(initial.counts);
  const [list, setList] = useState(null);

  useEffect(() => {
    let live = true;
    reviewListAction(issue).then((r) => { if (live) { setList(r); setCounts(r.counts); } });
    return () => { live = false; };
  }, [issue]);

  const done = (id) => {
    setList((prev) => (prev ? { ...prev, items: prev.items.filter((i) => i.id !== id), total: prev.total - 1 } : prev));
    setCounts((prev) => ({ ...prev, [issue]: Math.max(0, prev[issue] - 1) }));
  };

  return (
    <div className="space-y-4">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Songs</Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Review imports</h1>
      <div role="tablist" className="flex flex-wrap gap-2">
        {Object.entries(ISSUES).map(([id, [label]]) => (
          <button key={id} type="button" role="tab" aria-selected={issue === id} onClick={() => { setList(null); setIssue(id); }}
            className={cn('h-9 rounded-full px-3.5 text-sm font-medium ring-1 ring-inset', issue === id ? 'bg-foreground text-background ring-foreground' : 'bg-secondary ring-border')}>
            {label} <span className="tabular-nums opacity-60">{counts[id]}</span>
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{ISSUES[issue][1]}</p>
      {list === null ? <p className="text-sm text-muted-foreground">Looking…</p> : list.items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">Nothing here.</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">Showing {list.items.length} of {list.total}. Fixed or accepted songs leave the list.</p>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {list.items.map((item) => <Row key={`${issue}-${item.id}`} item={item} issue={issue} onDone={done} ai={ai} />)}
          </ul>
        </>
      )}
    </div>
  );
}
