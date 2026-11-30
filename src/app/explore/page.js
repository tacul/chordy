import { requireUserId } from '@/lib/session';
import { listSongs } from '@/lib/songs';
import { Explore } from '@/components/explore';

export const metadata = { title: 'Explorar' };
export const dynamic = 'force-dynamic';

export default async function ExplorePage() {
  const userId = await requireUserId();
  const songs = listSongs(userId).map(({ id, title, artist, songKey, country, language, year, favourite, createdAt, capo }) => ({
    id, title, artist, songKey, country, language, year, favourite, createdAt, capo,
  }));
  return <Explore songs={songs} />;
}
