import { notFound } from 'next/navigation';
import { after } from 'next/server';
import { SongSheet } from '@/components/song-sheet';
import { currentUserId, requireUserId } from '@/lib/session';
import { getSong, listSongs, recordView } from '@/lib/songs';
import { chordShapeLibrary } from '@/lib/chord-shapes';
import { chordPrefs } from '@/lib/chord-prefs';
import { versionsOf } from '@/lib/versions';
import { itemContext } from '@/lib/setlists';
import { getSetting } from '@/lib/settings';
import { foldsOf } from '@/lib/folds';

export async function generateMetadata({ params }) {
  const { id } = await params;
  const userId = await currentUserId();
  const song = userId && getSong(userId, id);

  if (!song) return { title: 'Song' };
  return { title: song.artist ? `${song.title} — ${song.artist}` : song.title };
}

export default async function SongPage({ params, searchParams }) {
  const { id } = await params;
  const query = await searchParams;
  const userId = await requireUserId();
  const song = getSong(userId, id);

  if (!song) notFound();

  // Recording the visit after the response keeps it off the render path entirely.
  after(() => recordView(userId, song.id));

  // Opened from a setlist: its own transpose and capo apply, and the song itself is left alone.
  const context = query?.setlist ? itemContext(userId, query.setlist, song.id, query.item) : null;

  // Title order, the sequence the songs drawer steps through.
  const songs = listSongs(userId);

  return (
    <SongSheet
      song={context ? { ...song, transpose: context.item.transpose, capo: context.item.capo } : song}
      setlist={context}
      shapes={chordShapeLibrary(userId)}
      prefs={chordPrefs(song.id)}
      songs={songs}
      notation={getSetting(userId, 'ui.notation')}
      folds={foldsOf(getSetting(userId, 'ui.folds'), song.id)}
      versions={versionsOf(song, songs).map(({ id, title, songKey, capo, createdAt }) => ({ id, title, songKey, capo, createdAt }))}
    />
  );
}
