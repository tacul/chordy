'use server';

import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { findDuplicates, linkAsVersions, loadPair, mergeInto, relation, snapshot } from '@/lib/merge';
import { getSong } from '@/lib/songs';

// Fusion y deduplicacion (homelab). El servidor vuelve a comprobar todo: nada de lo que manda el
// navegador alcanza para borrar una cancion que no sea una copia exacta, salvo "combinar en una".

const ALLOWED = ['title', 'artist', 'songKey', 'capo', 'bpm', 'mediaUrl', 'tutorialUrl', 'country', 'language', 'year', 'createdAt'];

export async function loadMergePair(aId, bId) {
  const userId = await requireUserId();
  return loadPair(userId, aId, bId) ?? { error: 'Those songs are not there any more.' };
}

/** `picks` = { campo: valor } con lo elegido; `tags` = lista final de etiquetas. */
export async function mergeTwoSongs(aId, bId, { mode, picks = {}, tags = [], keep = 'a' }) {
  const userId = await requireUserId();
  const pair = loadPair(userId, aId, bId);
  if (!pair) return { error: 'Those songs are not there any more.' };
  const clean = Object.fromEntries(Object.entries(picks).filter(([key]) => ALLOWED.includes(key)));
  const names = [...new Set(tags.map((t) => String(t).trim().slice(0, 40)).filter(Boolean))];

  if (mode === 'versions') {
    const shared = Object.fromEntries(Object.entries(clean).filter(([key]) => ['title', 'artist', 'country', 'language', 'year'].includes(key)));
    linkAsVersions(userId, [aId, bId], shared, names);
  } else {
    await snapshot('merge');
    const [keepId, otherId] = keep === 'b' ? [bId, aId] : [aId, bId];
    mergeInto(userId, keepId, [otherId], clean, names);
  }
  revalidatePath('/', 'max');
  return { ok: true, keepId: mode === 'versions' ? Number(aId) : Number(keep === 'b' ? bId : aId) };
}

export async function scanDuplicates() {
  const userId = await requireUserId();
  return findDuplicates(userId);
}

/** `groups` = [{ keepId, removeIds }]. Solo se borran las que siguen siendo copias exactas. */
export async function applyDedupe(groups) {
  const userId = await requireUserId();
  if (!Array.isArray(groups) || groups.length === 0 || groups.length > 1000) return { error: 'Nothing to do.' };
  await snapshot('dedupe');
  let removed = 0;
  for (const group of groups) {
    const keep = getSong(userId, group.keepId);
    if (!keep) continue;
    const safe = (group.removeIds ?? []).filter((id) => {
      const other = getSong(userId, id);
      return other && other.id !== keep.id && relation(keep, other) === 'identical';
    });
    if (safe.length) {
      mergeInto(userId, keep.id, safe);
      removed += safe.length;
    }
  }
  revalidatePath('/', 'max');
  return { removed };
}
