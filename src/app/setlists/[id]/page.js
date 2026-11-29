import { notFound } from 'next/navigation';
import { requireUserId } from '@/lib/session';
import { getSetlist } from '@/lib/setlists';
import { listSongs } from '@/lib/songs';
import { Page } from '@/components/page';
import { SetlistEditor } from '@/components/setlist-editor';

export const metadata = { title: 'Setlist' };
export const dynamic = 'force-dynamic';

export default async function SetlistPage({ params }) {
  const { id } = await params;
  const userId = await requireUserId();
  const setlist = getSetlist(userId, id);
  if (!setlist) notFound();
  const songs = listSongs(userId).map(({ id, title, artist, songKey }) => ({ id, title, artist, songKey }));
  return (
    <Page>
      <SetlistEditor setlist={setlist} songs={songs} />
    </Page>
  );
}
