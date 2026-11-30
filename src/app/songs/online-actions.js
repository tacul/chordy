'use server';

import { requireUserId } from '@/lib/session';
import { searchProviders } from '@/lib/online-search';

/** Chord sites that have the song: for when the library does not. */
export async function searchOnlineAction(query) {
  await requireUserId();
  const q = String(query ?? '').trim();
  if (q.length < 3) return { results: [], failed: [] };
  return searchProviders(q);
}
