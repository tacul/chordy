'use client';

import { useRouter, usePathname } from 'next/navigation';
import { tagColor } from '@/lib/tag-color';
import { cn } from '@/lib/utils';

export function TagPill({ name, className }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] leading-none font-medium ring-1 ring-inset',
        tagColor(name),
        className,
      )}
    >
      {name}
    </span>
  );
}

/** The library filtered to one tag: what a click on a tag in a song row leads to. */
export const tagHref = (name) => `/?tag=${encodeURIComponent(name)}`;

/**
 * A tag inside a song row. The row is a link already, so this is a link-like span: a click or Enter
 * shows only that tag's songs, and the arrows can reach it like the artist's name. Plain while
 * choosing songs, when a click means "select".
 */
export function TagLink({ name, disabled = false, className }) {
  const router = useRouter();
  const pathname = usePathname();
  if (disabled) return <TagPill name={name} className={className} />;
  const go = (event) => {
    event.preventDefault();
    event.stopPropagation();
    // Already in the library the filter replaces the page instead of stacking another one.
    (pathname === '/' ? router.replace : router.push)(tagHref(name));
  };
  return (
    <span
      role="link"
      tabIndex={0}
      title={`Only songs tagged ${name}`}
      onClick={go}
      onKeyDown={(event) => {
        if (event.key === 'Enter') go(event);
      }}
      className="group relative z-10 cursor-pointer rounded-full focus-visible:outline-none"
    >
      <TagPill name={name} className={cn('hover:brightness-125 group-focus-visible:outline-2 group-focus-visible:outline-offset-[-2px] group-focus-visible:outline-brand', className)} />
    </span>
  );
}

export function TagPills({ tags, className }) {
  if (!tags?.length) return null;

  return (
    <span className={cn('flex flex-wrap gap-1.5', className)}>
      {tags.map((name) => (
        <TagPill key={name} name={name} />
      ))}
    </span>
  );
}
