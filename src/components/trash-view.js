'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { emptyTheTrash, purgeSong, restoreSong } from '@/app/songs/trash-actions';

const REASONS = { deleted: 'deleted', merged: 'merged into another song', duplicate: 'removed as a duplicate' };
const day = (t) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const left = (t) => Math.max(0, Math.ceil((t - Date.now()) / 86400000));

export function TrashView({ items }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState(null);

  const run = (action, ok) => start(async () => {
    const r = await action();
    setMessage(r?.error ?? ok);
    router.refresh();
  });

  return (
    <div className="space-y-4">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Songs</Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Trash</h1>
      <p className="text-sm text-muted-foreground">Deleted, merged and duplicate songs stay here for a while (set in Settings, 30 days by default), then they are removed for good.</p>
      {message ? <p role="status" className="rounded-lg bg-secondary p-3 text-sm">{message}</p> : null}

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">The trash is empty.</p>
      ) : (
        <>
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="sm" className="h-9 rounded-lg" disabled={pending}
              onClick={() => { if (window.confirm(`Remove all ${items.length} songs for good?`)) run(emptyTheTrash, 'Trash emptied.'); }}>
              <Trash2 className="size-4" /> Empty the trash
            </Button>
          </div>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.title}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {[item.artist && item.artist !== 'Unknown' ? item.artist : null, item.songKey, item.tags.join(', ') || null].filter(Boolean).join(' · ')}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {REASONS[item.reason] ?? item.reason} on {day(item.deletedAt)} · {left(item.expiresAt)} day{left(item.expiresAt) === 1 ? '' : 's'} left
                  </p>
                </div>
                <Button type="button" variant="outline" size="sm" className="h-9 rounded-lg" disabled={pending}
                  onClick={() => run(() => restoreSong(item.id), `“${item.title}” is back in your library.`)}>
                  <RotateCcw className="size-4" /> Restore
                </Button>
                <Button type="button" variant="ghost" size="icon" className="size-9" aria-label={`Delete “${item.title}” for good`} title="Delete for good" disabled={pending}
                  onClick={() => { if (window.confirm(`Delete “${item.title}” for good?`)) run(() => purgeSong(item.id), 'Removed for good.'); }}>
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
