'use client';

import Link from 'next/link';
import { ArrowDown, ArrowUp, Check, Star } from 'lucide-react';
import { TagPill } from '@/components/tag-pills';
import { when } from '@/components/song-row';
import { COLUMNS } from '@/lib/table-sort';
import { ArtistLink } from '@/components/artist-link';
import { cn } from '@/lib/utils';

// Below a tablet's width only the essentials stay; the rest of the columns return with room.
const ESSENTIAL = new Set(['fav', 'key', 'title', 'artist']);
const hideNarrow = (column) => (ESSENTIAL.has(column) ? '' : 'max-md:hidden');

const shortDate = (timestamp) =>
  new Date(timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: '2-digit' });

function Cell({ column, song, hydrated, selecting }) {
  switch (column) {
    case 'fav':
      return song.favourite ? <Star className="size-3.5 fill-brand text-brand" aria-label="Favourite" /> : null;
    case 'key':
      return <span className="font-mono font-semibold text-chord">{song.songKey || ''}</span>;
    case 'title':
      return (
        <Link
          href={`/songs/${song.id}`}
          prefetch={false}
          // The link covers the whole row, so any part of it opens the song.
          className="block truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
        >
          {song.title}
        </Link>
      );
    case 'artist':
      return (
        <span className="block truncate text-muted-foreground">
          <ArtistLink artist={song.artist} nested disabled={selecting} />
        </span>
      );
    case 'tags':
      return song.tags?.length ? (
        <span className="flex items-center gap-1 overflow-hidden">
          {song.tags.slice(0, 2).map((name) => (
            <TagPill key={name} name={name} className="inline-block max-w-24 truncate leading-5" />
          ))}
          {song.tags.length > 2 ? <span className="text-xs text-muted-foreground">+{song.tags.length - 2}</span> : null}
        </span>
      ) : null;
    case 'capo':
      return song.capo ? <span className="tabular-nums">{song.capo}</span> : null;
    case 'year':
      return song.year ? <span className="tabular-nums">{song.year}</span> : null;
    case 'language':
      return <span className="uppercase">{song.language || ''}</span>;
    case 'country':
      return <span className="uppercase">{song.country || ''}</span>;
    case 'added':
      return hydrated && song.createdAt ? <span className="whitespace-nowrap text-muted-foreground">{shortDate(song.createdAt)}</span> : null;
    case 'opened':
      return hydrated && song.viewedAt ? <span className="whitespace-nowrap text-muted-foreground">{when(song.viewedAt)}</span> : null;
    default:
      return null;
  }
}

const WIDTH = { fav: "w-7", key: "w-12", capo: 'w-14', year: 'w-16', language: 'w-16', country: 'w-20', added: 'w-28', opened: 'w-32', tags: 'w-52', title: "md:w-[38%]", artist: "w-[34%] md:w-[26%]" };

/**
 * The library as a table: a line per song, any column to sort by with a click on its heading (a
 * second click turns it round). Which columns show is the reader's choice, kept in the browser.
 */
export function SongTable({ songs, columns, columnPicker = null, sort, onSort, hydrated, selecting = false, picked = new Set(), onToggle, embedded = false, last = null }) {
  // Embedded, the table sits inside a page's own column (a group in Explore) instead of breaking out of it.
  const top = embedded ? '' : 'sticky top-(--header-offset) z-20 transition-[top]';
  return (
    <div className={cn('rounded-xl border border-border bg-card', embedded ? 'overflow-hidden' : 'relative left-1/2 w-[min(100vw-2rem,76rem)] -translate-x-1/2')}>
      <table className="w-full table-fixed border-collapse text-sm">
        <thead>
          <tr className="text-left text-xs text-muted-foreground">
            {selecting ? <th className={cn(top, 'w-9 rounded-tl-xl border-b border-border bg-card')} /> : null}
            {columns.map((column) => {
              const active = sort?.column === column;
              const rank = active ? 0 : (sort?.then ?? []).findIndex((step) => step.column === column) + 1;
              const behind = rank > 0 ? sort.then[rank - 1] : null;
              return (
                <th
                  key={column}
                  scope="col"
                  aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className={cn(top, 'border-b border-border bg-card p-0 font-medium', WIDTH[column], hideNarrow(column))}
                >
                  <button
                    type="button"
                    onClick={() => onSort(column)}
                    title={`Sort by ${COLUMNS[column].label}`}
                    className={cn(
                      'flex h-9 w-full items-center gap-1 px-2 text-left whitespace-nowrap hover:bg-accent hover:text-foreground focus-visible:bg-accent focus-visible:outline-none',
                      active && 'text-foreground',
                    )}
                  >
                    <span className="truncate">{COLUMNS[column].short}</span>
                    {active ? (sort.dir === 'asc' ? <ArrowUp className="size-3 shrink-0" /> : <ArrowDown className="size-3 shrink-0" />) : null}
                    {behind ? (
                      <span className="flex shrink-0 items-center text-[10px] opacity-60" title={`Then by ${COLUMNS[column].label}`}>
                        {behind.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
                        {rank + 1}
                      </span>
                    ) : null}
                  </button>
                </th>
              );
            })}
            {columnPicker ? <th className={cn(top, 'w-9 border-b border-border bg-card p-0')}>{columnPicker}</th> : null}
          </tr>
        </thead>
        <tbody>
          {songs.map((song) => {
            const selected = picked.has(song.id);
            return (
              <tr
                key={song.id}
                onClick={selecting ? () => onToggle(song.id) : undefined}
                data-last={String(song.id) === last || undefined}
                className={cn('relative border-b border-border last:border-b-0 hover:bg-accent', selecting && 'cursor-pointer', (selected || String(song.id) === last) && 'bg-accent', String(song.id) === last && 'shadow-[inset_3px_0_0_0_var(--color-brand)]')}
              >
                {selecting ? (
                  <td className="px-2">
                    <span className={cn('grid size-5 place-items-center rounded border', selected ? 'border-foreground bg-foreground text-background' : 'border-input')} role="checkbox" aria-checked={selected}>
                      {selected ? <Check className="size-3.5" /> : null}
                    </span>
                  </td>
                ) : null}
                {columns.map((column) => (
                  <td key={column} className={cn('h-8 overflow-hidden px-2 py-1 align-middle', hideNarrow(column))}>
                    {selecting && column === 'title' ? <span className="block truncate font-medium">{song.title}</span> : <Cell column={column} song={song} hydrated={hydrated} selecting={selecting} />}
                  </td>
                ))}
                {columnPicker ? <td /> : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The densest list: one short line per song, so a screen holds three times as many. */
export function CompactRows({ songs, selecting, picked, onToggle, last = null }) {
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {songs.map((song) => {
        const selected = picked.has(song.id);
        const inner = (
          <>
            {selecting ? (
              <span className={cn('grid size-5 shrink-0 place-items-center rounded border', selected ? 'border-foreground bg-foreground text-background' : 'border-input')} aria-hidden>
                {selected ? <Check className="size-3.5" /> : null}
              </span>
            ) : null}
            <span className="w-9 shrink-0 font-mono text-[13px] font-semibold text-chord">{song.songKey || ''}</span>
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium">{song.title}</span>
              <span className="text-muted-foreground"> · <ArtistLink artist={song.artist} nested disabled={selecting} /></span>
            </span>
            {song.favourite ? <Star className="size-3.5 shrink-0 fill-brand text-brand" aria-label="Favourite" /> : null}
          </>
        );
        const cls = cn('flex h-9 w-full items-center gap-2 px-3 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent', (selected || String(song.id) === last) && 'bg-accent');
        return (
          <li key={song.id} data-last={String(song.id) === last || undefined} className={String(song.id) === last ? 'shadow-[inset_3px_0_0_0_var(--color-brand)]' : undefined}>
            {selecting ? (
              <button type="button" role="checkbox" aria-checked={selected} onClick={() => onToggle(song.id)} className={cls}>{inner}</button>
            ) : (
              <Link href={`/songs/${song.id}`} prefetch={false} className={cls}>{inner}</Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
