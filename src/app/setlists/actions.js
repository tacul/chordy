'use server';

import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { addSongs, createSetlist, deleteSetlist, listSetlists, moveItem, removeItem, renameSetlist, updateItem } from '@/lib/setlists';

const MAX_SONGS = 500;

export async function listSetlistsAction() {
  const userId = await requireUserId();
  return listSetlists(userId);
}

export async function createSetlistAction(name, songIds = []) {
  const userId = await requireUserId();
  const id = createSetlist(userId, name);
  if (!id) return { error: 'Give the setlist a name.' };
  if (songIds.length) addSongs(userId, id, songIds.slice(0, MAX_SONGS));
  revalidatePath('/setlists');
  return { id };
}

export async function addToSetlistAction(setlistId, songIds) {
  const userId = await requireUserId();
  if (!Array.isArray(songIds) || songIds.length === 0 || songIds.length > MAX_SONGS) return { error: 'Choose between 1 and 500 songs.' };
  const added = addSongs(userId, setlistId, songIds);
  revalidatePath(`/setlists/${setlistId}`);
  revalidatePath('/setlists');
  return added ? { added } : { error: 'Nothing was added.' };
}

export async function renameSetlistAction(id, name, notes) {
  const userId = await requireUserId();
  if (!renameSetlist(userId, id, name, notes)) return { error: 'Could not rename it.' };
  revalidatePath(`/setlists/${id}`);
  revalidatePath('/setlists');
  return { ok: true };
}

export async function deleteSetlistAction(id) {
  const userId = await requireUserId();
  deleteSetlist(userId, id);
  revalidatePath('/setlists');
  return { ok: true };
}

export async function moveItemAction(setlistId, itemId, direction) {
  const userId = await requireUserId();
  moveItem(userId, itemId, direction);
  revalidatePath(`/setlists/${setlistId}`);
  return { ok: true };
}

export async function removeItemAction(setlistId, itemId) {
  const userId = await requireUserId();
  removeItem(userId, itemId);
  revalidatePath(`/setlists/${setlistId}`);
  return { ok: true };
}

export async function updateItemAction(setlistId, itemId, changes) {
  const userId = await requireUserId();
  updateItem(userId, itemId, changes);
  revalidatePath(`/setlists/${setlistId}`);
  return { ok: true };
}

// The song page, opened from a setlist, saves its transposition and capo here instead of on the song.
export async function saveItemTranspose(itemId, value) {
  const userId = await requireUserId();
  updateItem(userId, itemId, { transpose: value });
}

export async function saveItemCapo(itemId, value) {
  const userId = await requireUserId();
  updateItem(userId, itemId, { capo: value });
}
