'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { KeyRound, LogOut, Settings } from 'lucide-react';
import { GitHubMark } from '@/components/github-mark';
import { siteConfig } from '@/components/config';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { signOutEverywhere } from '@/app/auth-actions';
import { clearPendingSignIn } from '@/lib/pending-sign-in';
import { clearOfflineLibrary } from '@/lib/offline-store';

function Avatar({ email, className }) {
  return (
    <span
      aria-hidden
      className={`grid place-items-center rounded-full bg-secondary font-semibold text-secondary-foreground ${className}`}
    >
      {email.trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function AccountMenu({ email }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  if (!email) return null;

  const [name, domain] = email.split('@');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-11 rounded-xl" aria-label={`Account: ${email}`}>
          <Avatar email={email} className="size-8 text-sm" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-64">
        <div className="flex items-center gap-3 px-2 py-2">
          <Avatar email={email} className="size-9 shrink-0 text-sm" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{name}</p>
            <p className="truncate text-xs text-muted-foreground">@{domain}</p>
          </div>
        </div>

        <DropdownMenuSeparator />

        <DropdownMenuItem className="min-h-11" asChild>
          <Link href="/settings">
            <Settings className="size-4" />
            Settings
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem className="min-h-11" asChild>
          <Link href="/account/password">
            <KeyRound className="size-4" />
            Password
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem className="min-h-11" asChild>
          <a href={siteConfig.links.github} target="_blank" rel="noopener noreferrer">
            <GitHubMark className="size-4" />
            Source code
          </a>
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          className="min-h-11"
          variant="destructive"
          disabled={pending}
          onSelect={() =>
            startTransition(async () => {
              await clearOfflineLibrary();
              await signOutEverywhere();
              // A code step left over from signing in by link would otherwise greet the next visitor,
              // since the sign-in form's memory outlives moving between pages.
              clearPendingSignIn();
              router.push('/');
              router.refresh();
            })
          }
        >
          <LogOut className="size-4" />
          {pending ? 'Signing out…' : 'Sign out'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
