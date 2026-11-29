'use server';

import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { deleteForever, emptyTrash, restoreFromTrash } from '@/lib/trash';

export async function restoreSong(trashId) {
  const userId = await requireUserId();
  const id = restoreFromTrash(userId, trashId);
  revalidatePath('/', 'max');
  return id ? { id } : { error: 'That song is not in the trash any more.' };
}

export async function purgeSong(trashId) {
  const userId = await requireUserId();
  deleteForever(userId, trashId);
  return { ok: true };
}

export async function emptyTheTrash() {
  const userId = await requireUserId();
  return { removed: emptyTrash(userId) };
}
