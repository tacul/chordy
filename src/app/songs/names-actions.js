'use server';

import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { quickFix } from '@/lib/review';
import { getSong } from '@/lib/songs';
import { classifyNames } from '@/lib/name-check';
import { lookupLyricsAction } from '@/app/songs/tools-actions';

/** One song: what Genius says it is, compared with how it is called here. Nothing is saved. */
export async function checkNamesAction(songId) {
  const userId = await requireUserId();
  const song = getSong(userId, songId);
  if (!song) return { status: 'error', message: 'That song is gone.' };
  let r = await lookupLyricsAction(songId);
  // Answers saved before the song's agreement across windows was kept: ask again once, so a rename is not guessed.
  if (r.status === 'found' && r.proposal && r.proposal.agreement === undefined) r = await lookupLyricsAction(songId, true);
  if (r.status === 'error') return r;
  const change = r.status === 'found' ? classifyNames(song, r.proposal) : null;
  return { status: change ? 'change' : r.status === 'found' ? 'same' : 'none', change, proposal: r.proposal ?? null };
}

/** `changes`: [{ id, artist?, title? }], only what the person ticked. History keeps the old values. */
export async function applyNamesAction(changes) {
  const userId = await requireUserId();
  let applied = 0;
  for (const { id, artist, title } of (changes ?? []).slice(0, 1000)) {
    const fields = {};
    if (artist) fields.artist = artist;
    if (title) fields.title = title;
    if (Object.keys(fields).length && !quickFix(userId, id, fields)) applied += 1;
  }
  revalidatePath('/', 'max');
  return { applied };
}
