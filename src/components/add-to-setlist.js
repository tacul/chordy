'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { addToSetlistAction, createSetlistAction, listSetlistsAction } from '@/app/setlists/actions';

/** Adds the given songs to an existing setlist or to a new one. */
export function AddToSetlist({ songIds, onClose, onDone }) {
  const [lists, setLists] = useState(null);
  const [name, setName] = useState('');
  const [message, setMessage] = useState(null);
  const [done, setDone] = useState(null);
  const [pending, start] = useTransition();
  const n = songIds.length;

  useEffect(() => {
    let live = true;
    listSetlistsAction().then((l) => live && setLists(l));
    return () => { live = false; };
  }, []);

  const finish = (result, label) => {
    if (result.error) return setMessage(result.error);
    setDone({ id: result.id, label });
    onDone?.();
  };
  const add = (id, label) => start(async () => finish({ ...(await addToSetlistAction(id, songIds)), id }, label));
  const create = () => start(async () => finish(await createSetlistAction(name, songIds), name.trim()));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add to a setlist</DialogTitle>
          <DialogDescription>{n} song{n === 1 ? '' : 's'}. Each keeps its own key and capo inside the setlist.</DialogDescription>
        </DialogHeader>
        {done ? (
          <div className="space-y-3 text-sm">
            <p role="status">Added to “{done.label}”.</p>
            <div className="flex gap-2">
              <Button asChild className="rounded-lg"><Link href={`/setlists/${done.id}`}>Open setlist</Link></Button>
              <Button type="button" variant="ghost" onClick={onClose}>Close</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {lists === null ? <li className="p-3 text-sm text-muted-foreground">Loading…</li> : null}
              {lists?.length === 0 ? <li className="p-3 text-sm text-muted-foreground">No setlists yet: create the first one below.</li> : null}
              {lists?.map((l) => (
                <li key={l.id}><button type="button" disabled={pending} onClick={() => add(l.id, l.name)} className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-accent">
                  <span className="truncate">{l.name}</span><span className="text-xs text-muted-foreground">{l.count}</span></button></li>
              ))}
            </ul>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) create(); }}>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Or a new setlist" maxLength={80} className="h-10 rounded-lg" />
              <Button type="submit" className="h-10 rounded-lg" disabled={pending || !name.trim()}>Create</Button>
            </form>
            {message ? <p role="alert" className="text-sm text-destructive">{message}</p> : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
