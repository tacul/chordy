'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Compass, ListMusic } from 'lucide-react';
import { cn } from '@/lib/utils';

// The two places you go to besides the library, one tap from anywhere. With room they carry their
// name; on a phone, or on a song page where the header is full of the song's own controls, they
// shrink to the icon.
const ITEMS = [
  ['/explore', 'Explorar', Compass],
  ['/setlists', 'Setlists', ListMusic],
];

export function HeaderNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex items-center gap-0.5">
      {ITEMS.map(([href, label, Icon]) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            title={label}
            aria-label={label}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-accent',
              'max-md:w-11 max-md:px-0 group-has-[#header-slot>*]:w-11 group-has-[#header-slot>*]:px-0',
              active ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="size-5" />
            <span className="max-md:hidden group-has-[#header-slot>*]:hidden">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
