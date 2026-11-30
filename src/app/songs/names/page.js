import { requireUserId } from '@/lib/session';
import { listSongs } from '@/lib/songs';
import { getSetting } from '@/lib/settings';
import { Page } from '@/components/page';
import { NamesView } from '@/components/names-view';
import Link from 'next/link';

export const metadata = { title: 'Check names' };
export const dynamic = 'force-dynamic';

export default async function NamesPage() {
  const userId = await requireUserId();
  const ready = Boolean(getSetting(userId, 'genius.key')) && getSetting(userId, 'genius.enabled');
  if (!ready) {
    return (
      <Page>
        <h1 className="text-[1.75rem] font-bold tracking-tight">Check names</h1>
        <p className="mt-3 text-sm text-muted-foreground">This needs the Genius token. Add it in <Link className="underline" href="/settings">Settings</Link> and come back.</p>
      </Page>
    );
  }
  const songs = listSongs(userId).map(({ id, title, artist }) => ({ id, title, artist }));
  return (
    <Page>
      <NamesView songs={songs} />
    </Page>
  );
}
