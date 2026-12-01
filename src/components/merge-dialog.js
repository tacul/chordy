'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { loadMergeGroup, mergeSongs } from '@/app/songs/merge-actions';
import { cn } from '@/lib/utils';

// Fusion de dos o mas canciones (homelab). Dos modos: dejarlas como versiones de la misma cancion
// (cada una conserva su hoja, con la misma identidad) o combinarlas en una sola (las otras hojas se van).

const SHARED = ['title', 'artist', 'country', 'language', 'year'];
const ALL = ['title', 'artist', 'songKey', 'capo', 'bpm', 'country', 'language', 'year', 'mediaUrl', 'tutorialUrl', 'createdAt'];
const LABELS = { title: 'Title', artist: 'Artist', songKey: 'Key', capo: 'Capo', bpm: 'BPM', country: 'Country', language: 'Language', year: 'Year', mediaUrl: 'Recording', tutorialUrl: 'Tutorial', createdAt: 'Date added' };

const known = (v) => v !== null && v !== undefined && v !== '' && v !== 'Unknown';
const show = (key, v) => (!known(v) ? '—' : key === 'createdAt' ? new Date(v).toLocaleDateString() : String(v));
const letter = (i) => String.fromCharCode(65 + i);

const RELATION = {
  identical: 'Same lyrics and the same chords: these look like copies of one sheet.',
  version: 'Same lyrics, different chords or key: these are versions of one song.',
  different: 'The lyrics differ: these may be different songs.',
};

export function MergeDialog({ ids, onClose, onDone }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [data, setData] = useState(null);
  const [mode, setMode] = useState('versions');
  const [side, setSide] = useState({});
  const [keep, setKeep] = useState(0);
  const [dropped, setDropped] = useState(() => new Set());
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let live = true;
    loadMergeGroup(ids).then((result) => {
      if (!live) return;
      if (result.error) return setMessage(result.error);
      setData(result);
      if (result.relation === 'identical') setMode('combine');
    });
    return () => { live = false; };
  }, [ids]);

  const songs = data?.songs ?? [];
  const count = songs.length;
  const fields = mode === 'versions' ? SHARED : ALL;
  // Por defecto, el valor de la primera cancion que lo tiene.
  const choice = (key) => side[key] ?? Math.max(0, songs.findIndex((s) => known(s[key])));
  const rows = useMemo(() => (data ? fields.map((key) => ({ key, values: data.songs.map((s) => s[key]) })) : []), [data, fields]);
  const tags = useMemo(() => (data ? [...new Set(data.songs.flatMap((s) => s.tags))] : []), [data]);
  const finalTags = tags.filter((t) => !dropped.has(t));

  const submit = () =>
    start(async () => {
      const picks = {};
      for (const { key, values } of rows) {
        const value = values[choice(key)];
        picks[key] = known(value) ? value : null;
      }
      if (mode === 'versions' && !known(picks.artist)) picks.artist = 'Unknown';
      const result = await mergeSongs(ids, { mode, picks, tags: finalTags, keep: songs[keep]?.id });
      if (result.error) return setMessage(result.error);
      router.refresh();
      onDone(result);
    });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Merge {count > 2 ? `${count} songs` : count === 2 ? 'two songs' : 'songs'}</DialogTitle>
          <DialogDescription>{data ? RELATION[data.relation] : 'Loading…'}</DialogDescription>
        </DialogHeader>

        {data ? (
          <div className="space-y-4 text-sm">
            <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
              {[
                ['versions', 'Keep all as versions', 'Each keeps its own sheet. All end up with the title, artist and tags you pick, so they show as versions of one song.'],
                ['combine', 'Combine into one song', `Keep one sheet and fill in its data from the ${count > 2 ? 'others' : 'other'}. The ${count > 2 ? `other ${count - 1} songs go` : 'other song goes'} to the trash for 30 days (and a backup is taken first).`],
              ].map(([value, title, text]) => (
                <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
                  className={cn('rounded-xl border p-3 text-left', mode === value ? 'border-brand bg-secondary' : 'border-border hover:bg-accent')}>
                  <span className="block font-medium">{title}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">{text}</span>
                </button>
              ))}
            </div>

            {mode === 'combine' ? (
              <div role="radiogroup" className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground">Keep the sheet of</span>
                {songs.map((s, i) => (
                  <button key={s.id} type="button" role="radio" aria-checked={keep === i} onClick={() => setKeep(i)}
                    className={cn('h-8 rounded-full px-3 ring-1 ring-inset', keep === i ? 'bg-foreground text-background ring-foreground' : 'bg-secondary ring-border')}>
                    {letter(i)} · {s.songKey || 'no key'} · {s.chordCount} chords
                  </button>
                ))}
              </div>
            ) : null}

            <div className={cn('grid gap-2', count === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3')}>
              {songs.map((s, i) => (
                <div key={s.id} className="min-w-0 rounded-lg border border-border p-2">
                  <p className="truncate font-medium">{letter(i)} · {s.title}</p>
                  <pre className="mt-1 max-h-28 overflow-hidden text-[11px] leading-4 text-muted-foreground">{s.preview}</pre>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="py-1 font-normal">Keep…</th>
                    {songs.map((s, i) => <th key={s.id} className="font-normal">{letter(i)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ key, values }) => {
                    const same = values.every((v) => String(v ?? '') === String(values[0] ?? ''));
                    return (
                      <tr key={key} className="border-t border-border">
                        <td className="py-1.5 pr-2 text-muted-foreground">{LABELS[key]}</td>
                        {same ? (
                          <td colSpan={count} className="py-1.5">{show(key, values[0])}</td>
                        ) : (
                          values.map((v, i) => (
                            <td key={songs[i].id} className="py-1.5 pr-2">
                              <label className="flex cursor-pointer items-center gap-2">
                                <input type="radio" name={`pick-${key}`} checked={choice(key) === i} onChange={() => setSide({ ...side, [key]: i })} />
                                <span className="break-all">{show(key, v)}</span>
                              </label>
                            </td>
                          ))
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {tags.length > 0 ? (
              <div>
                <p className="mb-1 text-xs text-muted-foreground">Tags (untick to drop one)</p>
                <div className="flex flex-wrap gap-2">
                  {tags.map((t) => (
                    <label key={t} className="flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1">
                      <input type="checkbox" checked={!dropped.has(t)} onChange={(e) => setDropped((prev) => { const n = new Set(prev); if (e.target.checked) n.delete(t); else n.add(t); return n; })} />
                      {t}
                    </label>
                  ))}
                </div>
              </div>
            ) : null}

            {message ? <p role="alert" className="text-destructive">{message}</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
              <Button type="button" variant={mode === 'combine' ? 'destructive' : 'default'} disabled={pending} onClick={submit}>
                {pending ? 'Merging…' : mode === 'combine' ? `Combine and delete ${count > 2 ? `the other ${count - 1}` : 'the other'}` : 'Link as versions'}
              </Button>
            </div>
          </div>
        ) : message ? <p role="alert" className="text-destructive">{message}</p> : null}
      </DialogContent>
    </Dialog>
  );
}
