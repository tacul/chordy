'use server';

import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { restoreHistory } from '@/lib/history';

export async function restoreVersion(songId, historyId) {
  const userId = await requireUserId();
  if (!restoreHistory(userId, songId, historyId)) return { error: 'That version is gone.' };
  revalidatePath(`/songs/${songId}`, 'max');
  revalidatePath('/', 'max');
  return { ok: true };
}
