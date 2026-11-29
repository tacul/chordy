import { notFound } from 'next/navigation';
import { requireUserId } from '@/lib/session';
import { getSong } from '@/lib/songs';
import { listHistory } from '@/lib/history';
import { Page } from '@/components/page';
import { HistoryView } from '@/components/history-view';

export const metadata = { title: 'History' };
export const dynamic = 'force-dynamic';

export default async function HistoryPage({ params }) {
  const { id } = await params;
  const userId = await requireUserId();
  const song = getSong(userId, id);
  if (!song) notFound();
  return (
    <Page>
      <HistoryView song={{ id: song.id, title: song.title, artist: song.artist, songKey: song.songKey, capo: song.capo, body: song.body }} versions={listHistory(userId, song.id)} />
    </Page>
  );
}
