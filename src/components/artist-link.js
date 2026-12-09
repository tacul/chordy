'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { noteForward } from '@/lib/back';
import { cn } from '@/lib/utils';

/** The library filtered to one artist. */
export const artistHref = (artist) => `/?artist=${encodeURIComponent(artist)}`;

/**
 * An artist's name that opens the library filtered to their songs. Where the name sits inside a
 * link already (a row that opens the song), `nested` makes it a link-like span instead, because
 * a link cannot hold a link. Nothing to filter by for an unknown artist, or while selecting.
 */
export function ArtistLink({ artist, nested = false, disabled = false, className, children }) {
  const router = useRouter();
  const name = String(artist ?? '').trim();
  const label = children ?? (name || 'Unknown');
  if (!name || name === 'Unknown' || disabled) return <span className={className}>{label}</span>;

  const title = `All songs by ${name}`;
  const style = cn('underline-offset-2 hover:text-foreground hover:underline focus-visible:text-foreground focus-visible:underline focus-visible:outline-none', className);
  if (!nested) {
    return (
      <Link href={artistHref(name)} prefetch={false} title={title} className={style} onClick={() => noteForward(artistHref(name))}>
        {label}
      </Link>
    );
  }
  const go = (event) => {
    event.preventDefault();
    event.stopPropagation();
    noteForward(artistHref(name));
    router.push(artistHref(name));
  };
  return (
    <span
      role="link"
      tabIndex={0}
      title={title}
      onClick={go}
      onKeyDown={(event) => {
        if (event.key === 'Enter') go(event);
      }}
      className={cn('relative z-10 -mx-1.5 cursor-pointer rounded-md px-1.5 py-0.5', style)}
    >
      {label}
    </span>
  );
}
