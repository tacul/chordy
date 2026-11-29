'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { applyDedupe, scanDuplicates } from '@/app/songs/merge-actions';

// Deduplicar (homelab): solo copias exactas (misma letra y mismos acordes). Las que tienen otros
// acordes son versiones y no se tocan. De cada grupo se propone conservar la de mas datos.

const known = (v) => v !== null && v !== undefined && v !== '' && v !== 'Unknown';

export function DuplicatesView() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [groups, setGroups] = useState(null);
  const [keep, setKeep] = useState({});
  const [off, setOff] = useState(() => new Set());
  const [result, setResult] = useState(null);

  const scan = () => scanDuplicates().then((g) => { setGroups(g); setKeep({}); setOff(new Set()); });
  useEffect(() => { scan(); }, []);

  const chosen = (g) => keep[g.keepId] ?? g.keepId;
  const active = (groups ?? []).filter((g) => !off.has(g.keepId));
  const toRemove = active.reduce((n, g) => n + g.songs.length - 1, 0);

  const apply = () =>
    start(async () => {
      const payload = active.map((g) => {
        const k = chosen(g);
        return { keepId: k, removeIds: g.songs.map((s) => s.id).filter((id) => id !== k) };
      });
      const r = await applyDedupe(payload);
      setResult(r);
      router.refresh();
      await scan();
    });

  return (
    <div className="space-y-4">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Songs</Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Duplicates</h1>
      <p className="text-sm text-muted-foreground">
        Only exact copies are listed: same lyrics and same chords. Songs with the same lyrics but other chords are versions and stay.
        The song you keep gets the tags, the favourite star and any data the others had and it lacks.
        A backup of the database is taken before anything is deleted.
      </p>

      {result?.removed != null ? <p role="status" className="rounded-lg bg-secondary p-3 text-sm">Removed {result.removed} copies.</p> : null}
      {groups === null ? <p className="text-sm text-muted-foreground">Looking…</p> : null}
      {groups?.length === 0 ? <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">No exact copies found.</p> : null}

      {groups?.map((g) => (
        <section key={g.keepId} className={`space-y-1 rounded-xl border border-border p-3 ${off.has(g.keepId) ? 'opacity-50' : ''}`}>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={!off.has(g.keepId)} onChange={(e) => setOff((prev) => { const n = new Set(prev); if (e.target.checked) n.delete(g.keepId); else n.add(g.keepId); return n; })} />
            {g.songs[0].title} <span className="font-normal text-muted-foreground">· {g.songs.length} copies</span>
          </label>
          {g.songs.map((s) => (
            <label key={s.id} className="flex cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-accent">
              <input type="radio" className="mt-1" name={`keep-${g.keepId}`} checked={chosen(g) === s.id} onChange={() => setKeep({ ...keep, [g.keepId]: s.id })} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{s.title} · {known(s.artist) ? s.artist : 'no artist'} {s.songKey ? `· ${s.songKey}` : ''}</span>
                <span className="block text-xs text-muted-foreground">
                  {[s.tags.length ? s.tags.join(', ') : 'no tags', known(s.country) ? s.country : null, known(s.year) ? s.year : null, s.favourite ? '★' : null, s.viewed ? 'opened' : null]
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
          <Button type="button" variant="destructive" className="h-11 w-full rounded-xl" disabled={pending} onClick={apply}>
            {pending ? 'Merging…' : `Keep the marked song of ${active.length} group${active.length === 1 ? '' : 's'} and delete ${toRemove} copies`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
