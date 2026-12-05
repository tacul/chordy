'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Layers, Star, Trash2, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { deleteVersion, makeVersionDefault, renameSongVersion } from '@/app/songs/[id]/actions';

const date = new Intl.DateTimeFormat(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' });

const details = (v) => [v.songKey || 'no key', v.capo ? `capo ${v.capo}` : null].filter(Boolean).join(' · ');

function Tab({ href, active, title, sub }) {
  return (
    <Link
      href={href}
      replace
      scroll={false}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'shrink-0 rounded-xl border px-3 py-2 text-left text-sm transition-colors',
        active ? 'border-brand bg-secondary font-medium' : 'border-border hover:bg-accent',
      )}
    >
      <span className="block">{title}</span>
      <span className="block text-xs text-muted-foreground">{sub}</span>
    </Link>
  );
}

// The song's own sheet is the default; the others are its versions. Pick one to read it, make it
// the default (the sheet that opens first), rename it or delete it.
export function VersionTabs({ versions, currentId, sheets = [], viewing = null, song = null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const current = sheets.find((s) => s.id === viewing) ?? null;

  const run = (job, then) =>
    start(async () => {
      await job();
      then?.();
      router.refresh();
    });

  const rename = () => {
    const label = window.prompt('Name for this version', current.label ?? '');
    if (label !== null) run(() => renameSongVersion(song.id, current.id, label));
  };

  return (
    <div className="space-y-3">
      {sheets.length > 0 && song ? (
        <nav aria-label="Versions" className="no-print hide-in-stage space-y-1.5">
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Layers className="size-4" />
            {sheets.length + 1} versions
          </p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            <Tab href={`/songs/${song.id}`} active={!current} title="Default" sub={details(song)} />
            {sheets.map((v, i) => (
              <Tab
                key={v.id}
                href={`/songs/${song.id}?v=${v.id}`}
                active={v.id === viewing}
                title={v.label || `Version ${i + 2}`}
                sub={`${details(v)}${v.createdAt ? ` · ${date.format(new Date(v.createdAt))}` : ''}`}
              />
            ))}
          </div>
          {current ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" disabled={pending} onClick={() => run(() => makeVersionDefault(song.id, current.id), () => router.replace(`/songs/${song.id}`))}>
                <Star className="size-4" /> Make default
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={rename}>
                <Pencil className="size-4" /> Rename
              </Button>
              {confirming ? (
                <>
                  <span className="text-sm text-muted-foreground">Delete this version for good?</span>
                  <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => run(() => deleteVersion(song.id, current.id), () => router.replace(`/songs/${song.id}`))}>
                    Delete
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button>
                </>
              ) : (
                <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setConfirming(true)}>
                  <Trash2 className="size-4" /> Delete version
                </Button>
              )}
              <span className="text-xs text-muted-foreground">To edit this sheet, make it the default first.</span>
            </div>
          ) : null}
        </nav>
      ) : null}

      {versions && versions.length > 1 ? (
        <nav aria-label="Related songs" className="no-print hide-in-stage space-y-1.5">
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Layers className="size-4" />
            {versions.length} songs with this title
          </p>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {versions.map((v, i) => (
              <Tab
                key={v.id}
                href={`/songs/${v.id}`}
                active={v.id === currentId}
                title={`Version ${i + 1}`}
                sub={`${details(v)}${v.createdAt ? ` · ${date.format(new Date(v.createdAt))}` : ''}`}
              />
            ))}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
