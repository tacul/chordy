'use client';

import { useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowLeft, ArrowUp, CloudDownload, Minus, Play, Plus, Printer, Search, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addToSetlistAction, deleteSetlistAction, moveItemAction, removeItemAction, renameSetlistAction, updateItemAction } from '@/app/setlists/actions';
import { downloadSetlist } from '@/lib/offline-store';
import { transposeName } from '@/lib/chords/parse';

const key = (songKey, transpose) => (songKey ? transposeName(songKey, transpose) : null);

function Stepper({ label, value, onChange, format = (v) => v, min, max }) {
  return (
    <span className="inline-flex items-center gap-1 text-sm">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Button type="button" variant="outline" size="icon" className="size-8 rounded-lg" aria-label={`${label} down`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus className="size-3.5" /></Button>
      <span className="w-9 text-center font-mono tabular-nums">{format(value)}</span>
      <Button type="button" variant="outline" size="icon" className="size-8 rounded-lg" aria-label={`${label} up`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus className="size-3.5" /></Button>
    </span>
  );
}

export function SetlistEditor({ setlist, songs }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(setlist.name);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState(null);

  const act = (work, done) => start(async () => {
    const result = await work();
    if (result?.error) setMessage(result.error);
    else if (done) setMessage(done);
    router.refresh();
  });

  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    return songs.filter((s) => words.every((w) => `${s.title} ${s.artist ?? ''}`.toLowerCase().includes(w))).slice(0, 12);
  }, [query, songs]);

  const offline = () => start(async () => {
    try {
      await downloadSetlist(setlist.id);
      setMessage('Saved on this device. Open “Setlists saved on this device” (or /offline/setlists) when there is no connection.');
    } catch (e) {
      setMessage(e.message);
    }
  });

  const first = setlist.items[0];

  return (
    <div className="space-y-4">
      <Link href="/setlists" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Setlists</Link>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); act(() => renameSetlistAction(setlist.id, name, setlist.notes), 'Renamed.'); }}>
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="Setlist name" className="h-11 rounded-xl text-lg font-semibold" />
        <Button type="submit" variant="outline" className="h-11 rounded-xl" disabled={pending || !name.trim() || name === setlist.name}>Rename</Button>
      </form>

      <div className="flex flex-wrap gap-2">
        {first ? (
          <Button asChild className="h-10 rounded-xl"><Link href={`/songs/${first.songId}?setlist=${setlist.id}&item=${first.id}`}><Play className="size-4" />Play</Link></Button>
        ) : null}
        <Button asChild variant="outline" className="h-10 rounded-xl"><Link href={`/setlists/${setlist.id}/print`}><Printer className="size-4" />Print / PDF</Link></Button>
        <Button type="button" variant="outline" className="h-10 rounded-xl" disabled={pending || !first} onClick={offline}><CloudDownload className="size-4" />Save for offline</Button>
        <Button type="button" variant="ghost" className="h-10 rounded-xl text-destructive" disabled={pending}
          onClick={() => { if (window.confirm(`Delete the setlist “${setlist.name}”? The songs stay in your library.`)) start(async () => { await deleteSetlistAction(setlist.id); router.push('/setlists'); }); }}>
          <Trash2 className="size-4" />Delete setlist
        </Button>
      </div>
      {message ? <p role="status" className="rounded-lg bg-secondary p-3 text-sm">{message}</p> : null}

      {setlist.items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">Add songs below.</p>
      ) : (
        <ol className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {setlist.items.map((item, index) => (
            <li key={item.id} className="space-y-2 p-3">
              <div className="flex items-center gap-2">
                <span className="w-6 text-center text-sm text-muted-foreground tabular-nums">{index + 1}</span>
                <Link href={`/songs/${item.songId}?setlist=${setlist.id}&item=${item.id}`} className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{item.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{item.artist && item.artist !== 'Unknown' ? item.artist : ''}</span>
                </Link>
                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Move up" disabled={pending || index === 0} onClick={() => act(() => moveItemAction(setlist.id, item.id, -1))}><ArrowUp className="size-4" /></Button>
                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Move down" disabled={pending || index === setlist.items.length - 1} onClick={() => act(() => moveItemAction(setlist.id, item.id, 1))}><ArrowDown className="size-4" /></Button>
                <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={`Remove ${item.title}`} disabled={pending} onClick={() => act(() => removeItemAction(setlist.id, item.id))}><X className="size-4" /></Button>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-8">
                <Stepper label={item.songKey ? `Key ${key(item.songKey, 0)} →` : 'Transpose'} value={item.transpose} min={-6} max={6}
                  format={(v) => (item.songKey ? key(item.songKey, v) : v > 0 ? `+${v}` : String(v))}
                  onChange={(v) => act(() => updateItemAction(setlist.id, item.id, { transpose: v }))} />
                <Stepper label="Capo" value={item.capo ?? 0} min={0} max={12} format={(v) => (v === 0 ? '—' : v)}
                  onChange={(v) => act(() => updateItemAction(setlist.id, item.id, { capo: v }))} />
              </div>
            </li>
          ))}
        </ol>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-medium">Add songs</h2>
        <label className="flex h-10 items-center gap-2 rounded-xl border border-input bg-card px-3">
          <Search className="size-4 text-muted-foreground" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by title or artist" aria-label="Search songs to add" className="h-full min-w-0 flex-1 bg-transparent outline-none" />
        </label>
        {results.length > 0 ? (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {results.map((s) => (
              <li key={s.id} className="flex items-center gap-2 px-3 py-2">
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{s.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{s.artist && s.artist !== 'Unknown' ? s.artist : ''}{s.songKey ? ` · ${s.songKey}` : ''}</span></span>
                <Button type="button" variant="outline" size="sm" className="h-8 rounded-lg" disabled={pending} onClick={() => act(() => addToSetlistAction(setlist.id, [s.id]), `Added “${s.title}”.`)}><Plus className="size-4" />Add</Button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
