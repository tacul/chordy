import Link from 'next/link';
import { Compass } from 'lucide-react';
import { Pick } from '@/components/pick';
import { ModeToggle } from '@/components/mode-toggle';
import { AccountMenu } from '@/components/account-menu';
import { GitHubMark } from '@/components/github-mark';
import { Button } from '@/components/ui/button';
import { siteConfig } from '@/components/config';
import { HidingHeader } from '@/components/hiding-header';
import { HeaderTools } from '@/components/header-tools';

export function Header({ email = null, trashCount = 0, reviewCount = 0 }) {
  return (
    <HidingHeader className="no-print hide-in-stage border-b border-border bg-background">
      <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center gap-x-1 px-3 group has-[#header-slot>*]:max-w-none">
        <Link href="/" className="flex h-11 items-center gap-2 rounded-xl px-1 text-[17px] font-semibold tracking-tight">
          <Pick className="size-5 text-brand" />
          <span className="group-has-[#header-slot>*]:max-[1400px]:hidden">{siteConfig.name}</span>
        </Link>
        {/* A page may put its own controls here (the song page does): between the name and the icons on a wide
            screen, on a row of its own on a narrow one. */}
        <div id="header-slot" className="order-last min-w-0 basis-full empty:hidden md:order-none md:basis-0 md:flex-1 md:px-2" />
        <div className="ml-auto flex items-center gap-0.5">
          {email ? <HeaderTools trashCount={trashCount} reviewCount={reviewCount} /> : null}
          {email ? (
            <Button asChild variant="ghost" size="icon" className="size-11 rounded-xl">
              <Link href="/explore" aria-label="Explorar" title="Explorar">
                <Compass className="size-5" />
              </Link>
            </Button>
          ) : null}
          <Button asChild variant="ghost" size="icon" className="size-11 rounded-xl">
            <a href={siteConfig.links.github} target="_blank" rel="noopener noreferrer" aria-label="Chordy on GitHub" title="Chordy on GitHub">
              <GitHubMark className="size-5" />
            </a>
          </Button>
          <ModeToggle />
          <AccountMenu email={email} />
        </div>
      </div>
    </HidingHeader>
  );
}
