'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { loadMergePair, mergeTwoSongs } from '@/app/songs/merge-actions';
import { cn } from '@/lib/utils';

// Fusion de dos canciones. Dos modos: dejarlas como versiones de la misma cancion
// (cada una conserva su hoja, con la misma identidad) o combinarlas en una sola (una hoja se va).

const SHARED = ['title', 'artist', 'country', 'language', 'year'];
const ALL = ['title', 'artist', 'songKey', 'capo', 'bpm', 'country', 'language', 'year', 'mediaUrl', 'tutorialUrl', 'createdAt'];
const LABELS = { title: 'Title', artist: 'Artist', songKey: 'Key', capo: 'Capo', bpm: 'BPM', country: 'Country', language: 'Language', year: 'Year', mediaUrl: 'Recording', tutorialUrl: 'Tutorial', createdAt: 'Date added' };

const known = (v) => v !== null && v !== undefined && v !== '' && v !== 'Unknown';
const show = (key, v) => (!known(v) ? '—' : key === 'createdAt' ? new Date(v).toLocaleDateString() : String(v));

const RELATION = {
  identical: 'Same lyrics and the same chords: these look like copies of one sheet.',
  version: 'Same lyrics, different chords or key: these are two versions of one song.',
  different: 'The lyrics differ: these may be two different songs.',
};

export function MergeDialog({ ids, onClose, onDone }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [data, setData] = useState(null);
  const [mode, setMode] = useState('versions');
  const [side, setSide] = useState({});
  const [keep, setKeep] = useState('a');
  const [dropped, setDropped] = useState(() => new Set());
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let live = true;
    loadMergePair(ids[0], ids[1]).then((result) => live && (result.error ? setMessage(result.error) : (setData(result), result.relation === "identical" && setMode("combine"))));
    return () => { live = false; };
  }, [ids]);

  const fields = mode === 'versions' ? SHARED : ALL;
  // Por defecto, el valor que existe; si existen los dos y difieren, el de la cancion A.
  const choice = (key) => side[key] ?? (data && !known(data.a[key]) && known(data.b[key]) ? 'b' : 'a');
  const rows = useMemo(() => (data ? fields.map((key) => ({ key, a: data.a[key], b: data.b[key] })) : []), [data, fields]);
  const tags = useMemo(() => (data ? [...new Set([...data.a.tags, ...data.b.tags])] : []), [data]);
  const finalTags = tags.filter((t) => !dropped.has(t));

  const submit = () =>
    start(async () => {
      const picks = {};
      for (const { key, a, b } of rows) {
        const value = choice(key) === 'a' ? a : b;
        picks[key] = known(value) ? value : null;
      }
      if (mode === 'versions' && !known(picks.artist)) picks.artist = 'Unknown';
      const result = await mergeTwoSongs(ids[0], ids[1], { mode, picks, tags: finalTags, keep });
      if (result.error) return setMessage(result.error);
      router.refresh();
      onDone(result);
    });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Merge two songs</DialogTitle>
          <DialogDescription>{data ? RELATION[data.relation] : 'Loading…'}</DialogDescription>
        </DialogHeader>

        {data ? (
          <div className="space-y-4 text-sm">
            <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
              {[
                ['versions', 'Keep both as versions', 'Each keeps its own sheet. Both end up with the title, artist and tags you pick, so they show as versions of one song.'],
                ['combine', 'Combine into one song', 'Keep one sheet and fill in its data from the other. The other song goes to the trash for 30 days (and a backup is taken first).'],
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
                {[['a', data.a], ['b', data.b]].map(([k, s]) => (
                  <button key={k} type="button" role="radio" aria-checked={keep === k} onClick={() => setKeep(k)}
                    className={cn('h-8 rounded-full px-3 ring-1 ring-inset', keep === k ? 'bg-foreground text-background ring-foreground' : 'bg-secondary ring-border')}>
                    {k.toUpperCase()} · {s.songKey || 'no key'} · {s.chordCount} chords
                  </button>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2">
              {[['A', data.a], ['B', data.b]].map(([label, s]) => (
                <div key={label} className="min-w-0 rounded-lg border border-border p-2">
                  <p className="truncate font-medium">{label} · {s.title}</p>
                  <pre className="mt-1 max-h-28 overflow-hidden text-[11px] leading-4 text-muted-foreground">{s.preview}</pre>
                </div>
              ))}
            </div>

            <table className="w-full">
              <thead>
                <tr className="text-left text-xs text-muted-foreground"><th className="py-1 font-normal">Keep…</th><th className="font-normal">A</th><th className="font-normal">B</th></tr>
              </thead>
              <tbody>
                {rows.map(({ key, a, b }) => {
                  const same = String(a ?? '') === String(b ?? '');
                  return (
                    <tr key={key} className="border-t border-border">
                      <td className="py-1.5 pr-2 text-muted-foreground">{LABELS[key]}</td>
                      {same ? (
                        <td colSpan={2} className="py-1.5">{show(key, a)}</td>
                      ) : (
                        ['a', 'b'].map((k) => (
                          <td key={k} className="py-1.5 pr-2">
                            <label className="flex cursor-pointer items-center gap-2">
                              <input type="radio" name={`pick-${key}`} checked={choice(key) === k} onChange={() => setSide({ ...side, [key]: k })} />
                              <span className="break-all">{show(key, k === 'a' ? a : b)}</span>
                            </label>
                          </td>
                        ))
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>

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
                {pending ? 'Merging…' : mode === 'combine' ? 'Combine and delete the other' : 'Link as versions'}
              </Button>
            </div>
          </div>
        ) : message ? <p role="alert" className="text-destructive">{message}</p> : null}
      </DialogContent>
    </Dialog>
  );
}
