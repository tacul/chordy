'use client';

import Link from 'next/link';
import { ChevronLeft, ChevronRight, ListMusic, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';

/** Shown on a song opened from a setlist: where you are in it, previous / next, and this entry's capo. */
export function SetlistBar({ context, capo, onCapo }) {
  const { setlist, index, total, prev, next } = context;
  const href = (link) => `/songs/${link.songId}?setlist=${setlist.id}&item=${link.itemId}`;

  return (
    <div className="no-print hide-in-stage flex flex-wrap items-center gap-2 rounded-xl border border-border bg-secondary/40 px-3 py-2 text-sm">
      <Link href={`/setlists/${setlist.id}`} className="flex min-w-0 items-center gap-1.5 font-medium hover:underline">
        <ListMusic className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate">{setlist.name}</span>
      </Link>
      <span className="text-muted-foreground tabular-nums">{index + 1} / {total}</span>
      <span className="ml-auto inline-flex items-center gap-1">
        <span className="mr-1 text-xs text-muted-foreground">Capo</span>
        <Button type="button" variant="outline" size="icon" className="size-8 rounded-lg" aria-label="Capo down" disabled={(capo ?? 0) <= 0} onClick={() => onCapo(Math.max(0, (capo ?? 0) - 1))}><Minus className="size-3.5" /></Button>
        <span className="w-6 text-center font-mono tabular-nums">{capo || '—'}</span>
        <Button type="button" variant="outline" size="icon" className="size-8 rounded-lg" aria-label="Capo up" disabled={(capo ?? 0) >= 12} onClick={() => onCapo((capo ?? 0) + 1)}><Plus className="size-3.5" /></Button>
      </span>
      <span className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start">
        {prev ? <Button asChild variant="outline" size="sm" className="h-9 min-w-0 rounded-lg"><Link href={href(prev)}><ChevronLeft className="size-4 shrink-0" /><span className="max-w-32 truncate">{prev.title}</span></Link></Button> : <span />}
        {next ? <Button asChild size="sm" className="h-9 min-w-0 rounded-lg"><Link href={href(next)}><span className="max-w-32 truncate">{next.title}</span><ChevronRight className="size-4 shrink-0" /></Link></Button> : null}
      </span>
    </div>
  );
}
