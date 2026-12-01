'use server';

import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { findDuplicates, linkAsVersions, linkToBest, loadGroup, loadPair, mergeInto, relation, snapshot } from '@/lib/merge';
import { getSong } from '@/lib/songs';

// Fusion y deduplicacion (homelab). El servidor vuelve a comprobar todo: nada de lo que manda el
// navegador alcanza para borrar una cancion que no sea una copia exacta, salvo "combinar en una".

const ALLOWED = ['title', 'artist', 'songKey', 'capo', 'bpm', 'mediaUrl', 'tutorialUrl', 'country', 'language', 'year', 'createdAt'];

export async function loadMergePair(aId, bId) {
  const userId = await requireUserId();
  return loadPair(userId, aId, bId) ?? { error: 'Those songs are not there any more.' };
}

export async function loadMergeGroup(ids) {
  const userId = await requireUserId();
  return loadGroup(userId, Array.isArray(ids) ? ids : []) ?? { error: 'Those songs are not there any more.' };
}

/** Fusiona dos o mas canciones. `keep` = id de la hoja que se conserva (modo "combine"). */
export async function mergeSongs(ids, { mode, picks = {}, tags = [], keep } = {}) {
  const userId = await requireUserId();
  const group = loadGroup(userId, Array.isArray(ids) ? ids : []);
  if (!group) return { error: 'Those songs are not there any more.' };
  const all = group.songs.map((s) => s.id);
  const clean = Object.fromEntries(Object.entries(picks).filter(([key]) => ALLOWED.includes(key)));
  const names = [...new Set(tags.map((t) => String(t).trim().slice(0, 40)).filter(Boolean))];
  const keepId = all.includes(Number(keep)) ? Number(keep) : all[0];

  if (mode === 'versions') {
    const shared = Object.fromEntries(Object.entries(clean).filter(([key]) => ['title', 'artist', 'country', 'language', 'year'].includes(key)));
    linkAsVersions(userId, all, shared, names);
  } else {
    await snapshot('merge');
    mergeInto(userId, keepId, all.filter((id) => id !== keepId), clean, names);
  }
  revalidatePath('/', 'max');
  return { ok: true, keepId: mode === 'versions' ? all[0] : keepId, count: all.length };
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

/**
 * `groups` = [{ keepId, ids }]. `mode`:
 *  - "versions" (por defecto): las canciones quedan como versiones de la de mejor metadata; no se borra nada.
 *  - "delete": se borran solo las que siguen siendo copias exactas de la conservada.
 */
export async function applyDedupe(groups, mode = 'versions') {
  const userId = await requireUserId();
  if (!Array.isArray(groups) || groups.length === 0 || groups.length > 1000) return { error: 'Nothing to do.' };
  if (mode === 'delete') await snapshot('dedupe');
  let linked = 0;
  let removed = 0;
  for (const group of groups) {
    const keep = getSong(userId, group.keepId);
    if (!keep) continue;
    const others = (group.ids ?? [])
      .map((id) => getSong(userId, id))
      .filter((o) => o && o.id !== keep.id && relation(keep, o) !== 'different');
    if (others.length === 0) continue;
    if (mode === 'delete') {
      const safe = others.filter((o) => relation(keep, o) === 'identical').map((o) => o.id);
      if (safe.length) {
        mergeInto(userId, keep.id, safe, undefined, undefined, 'duplicate');
        removed += safe.length;
      }
    } else {
      linkToBest(userId, keep.id, others.map((o) => o.id));
      linked += others.length;
    }
  }
  revalidatePath('/', 'max');
  return { linked, removed };
}
