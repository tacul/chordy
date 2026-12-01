'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CheckSquare, CopyCheck, SpellCheck, FolderUp, ScanSearch, Sparkles, Trash2, UserSearch, WifiOff, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

// The tools menu, in the header next to Explore so it is there on every page. "Select songs" works
// on the library page: from anywhere else it takes you there with selection already on.
export const SELECT_EVENT = 'chordy:toggle-select';

export function HeaderTools({ trashCount = 0, reviewCount = 0 }) {
  const pathname = usePathname();
  const router = useRouter();

  const select = () => {
    if (pathname === '/') window.dispatchEvent(new CustomEvent(SELECT_EVENT));
    else router.push('/?select=1');
  };

  const link = (href, Icon, label) => (
    <DropdownMenuItem asChild className="min-h-11 gap-2">
      <Link href={href}>
        <Icon className="size-4" />
        {label}
      </Link>
    </DropdownMenuItem>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-11 rounded-xl" aria-label="Tools" title="Tools">
          <Wrench className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 rounded-xl">
        <DropdownMenuLabel>Edit</DropdownMenuLabel>
        <DropdownMenuItem onSelect={select} className="min-h-11 gap-2">
          <CheckSquare className="size-4" />
          Select songs (bulk edit, merge)
        </DropdownMenuItem>
        {link('/songs/new', FolderUp, 'Import files or a folder')}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Clean up the library</DropdownMenuLabel>
        {link('/songs/duplicates', CopyCheck, 'Find duplicates')}
        {link('/songs/review', ScanSearch, `Review imports${reviewCount ? ` (${reviewCount})` : ''}`)}
        {link('/songs/artists', UserSearch, 'Fill in artists')}
        {link('/songs/names', SpellCheck, 'Check names')}
        {link('/songs/rules', Sparkles, 'Smart tags')}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="min-h-11 gap-2">
          <a href="/offline/setlists">
            <WifiOff className="size-4" />
            Offline setlists
          </a>
        </DropdownMenuItem>
        {link('/songs/trash', Trash2, `Trash${trashCount ? ` (${trashCount})` : ''}`)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
