'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { restoreVersion } from '@/app/songs/history-actions';

const when = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function HistoryView({ song, versions }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState(null);
  const [open, setOpen] = useState(null);

  const restore = (id) => start(async () => {
    const r = await restoreVersion(song.id, id);
    setMessage(r.error ?? 'Restored. The state before is the newest entry here, in case you change your mind.');
    router.refresh();
  });

  const changes = (v) => [
    v.title !== song.title ? `title “${v.title}”` : null,
    (v.artist ?? '') !== (song.artist ?? '') ? `artist “${v.artist ?? ''}”` : null,
    (v.songKey ?? '') !== (song.songKey ?? '') ? `key ${v.songKey ?? '—'}` : null,
    (v.capo ?? null) !== (song.capo ?? null) ? `capo ${v.capo ?? '—'}` : null,
    v.body !== song.body ? `${v.body.split('\n').length} lines (now ${song.body.split('\n').length})` : null,
  ].filter(Boolean).join(' · ') || 'same as now';

  return (
    <div className="space-y-4">
      <Link href={`/songs/${song.id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{song.title}</Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">History</h1>
      <p className="text-sm text-muted-foreground">Earlier states of this song, saved before edits that changed the sheet or its main data (at most one every 10 minutes, the last 30).</p>
      {message ? <p role="status" className="rounded-lg bg-secondary p-3 text-sm">{message}</p> : null}
      {versions.length === 0 ? <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">No earlier versions yet. They appear after the next edit.</p> : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {versions.map((v) => (
            <li key={v.id} className="space-y-2 p-3">
              <div className="flex items-center gap-3">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(open === v.id ? null : v.id)} aria-expanded={open === v.id}>
                  <span className="block font-medium">{when(v.savedAt)}</span>
                  <span className="block truncate text-sm text-muted-foreground">{changes(v)}</span>
                </button>
                <Button type="button" variant="outline" size="sm" className="h-9 rounded-lg" disabled={pending} onClick={() => restore(v.id)}>
                  <RotateCcw className="size-4" /> Restore
                </Button>
              </div>
              {open === v.id ? <pre className="max-h-72 overflow-auto rounded-lg bg-secondary p-3 text-xs leading-5">{v.body}</pre> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
