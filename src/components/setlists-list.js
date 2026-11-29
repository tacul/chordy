'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ListMusic, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createSetlistAction } from '@/app/setlists/actions';

export function SetlistsList({ setlists }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState('');
  const [error, setError] = useState(null);

  const create = () => start(async () => {
    const result = await createSetlistAction(name);
    if (result.error) return setError(result.error);
    router.push(`/setlists/${result.id}`);
  });

  return (
    <div className="space-y-4">
      <Link href="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Songs</Link>
      <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Setlists</h1>
      <p className="text-sm text-muted-foreground">An ordered list of songs, each with its own key and capo. Changing them here never changes the song itself.</p>

      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); create(); }}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New setlist, e.g. Friday gig" maxLength={80} className="h-10 rounded-xl" />
        <Button type="submit" className="h-10 rounded-xl px-4" disabled={pending || !name.trim()}><Plus className="size-4" />Create</Button>
      </form>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

      {setlists.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">No setlists yet.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {setlists.map((s) => (
            <li key={s.id}>
              <Link href={`/setlists/${s.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-accent">
                <ListMusic className="size-5 text-muted-foreground" />
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{s.name}</span>
                  <span className="block text-xs text-muted-foreground">{s.count} song{s.count === 1 ? '' : 's'}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground"><a className="underline" href="/offline/setlists">Setlists saved on this device</a> work with no connection.</p>
    </div>
  );
}
