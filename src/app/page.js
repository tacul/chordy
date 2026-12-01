import Link from 'next/link';
import { ArrowLeft, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SongList } from '@/components/song-list';
import { InstallHint } from '@/components/install-hint';
import { Landing } from '@/components/landing';
import { Page } from '@/components/page';
import { SiteFooter } from '@/components/site-footer';
import { currentUserId } from '@/lib/session';
import { listSongs } from '@/lib/songs';
import { getSetting } from '@/lib/settings';
import { applyRulesSometimes } from '@/lib/tag-rules';

// Per-user, or the public landing page for nobody: there is nothing to prerender either way.
export const dynamic = 'force-dynamic';

function savedLayout(userId) {
  try {
    const value = JSON.parse(getSetting(userId, 'ui.list') || 'null');
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

export default async function HomePage({ searchParams }) {
  const userId = await currentUserId();
  const query = await searchParams;
  // A sign-in link that no longer works comes back here with `?error=`.
  if (!userId) return <Landing linkFailed={Boolean(query.error)} />;
  // An artist's page: the library narrowed to them, with its own heading.
  const artist = typeof query.artist === 'string' ? query.artist.trim() : '';

  // Rules also catch what the background tools changed (country, year) since the last visit.
  applyRulesSometimes(userId);
  const songs = listSongs(userId);

  return (
    // At least a screen tall, so the footer sits at the bottom of a short library.
    <div className="flex flex-1 flex-col">
      <Page className="flex-1 space-y-4">
        <div className="flex items-center gap-3">
          {artist ? (
            <div className="flex min-w-0 items-center gap-2">
              <Button asChild variant="ghost" size="icon" className="size-10 shrink-0 rounded-xl" aria-label="All songs" title="All songs">
                <Link href="/">
                  <ArrowLeft className="size-5" />
                </Link>
              </Button>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Artist</p>
                <h1 className="truncate text-[1.75rem] leading-tight font-bold tracking-tight">{artist}</h1>
              </div>
            </div>
          ) : (
            <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight">Songs</h1>
          )}
          <Button asChild size="icon" className="ml-auto size-11 rounded-xl" aria-label="Add a song">
            <Link href="/songs/new">
              <Plus className="size-5" />
            </Link>
          </Button>
        </div>

        <InstallHint />

        <SongList songs={songs} showContinue={getSetting(userId, 'ui.continue')} saved={savedLayout(userId)} />
      </Page>
      <SiteFooter />
    </div>
  );
}
