'use server';

import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { searchLyrics } from '@/lib/lyrics-search';
import { markReviewed, quickFix, reviewSummary } from '@/lib/review';
import { lookupArtist } from '@/lib/artist-lookup';
import { applyRules, deleteRule, previewRule, saveRule, setRuleEnabled } from '@/lib/tag-rules';

export async function searchLyricsAction(query) {
  const userId = await requireUserId();
  return searchLyrics(userId, String(query ?? '').slice(0, 120));
}

export async function reviewListAction(issue, offset = 0) {
  const userId = await requireUserId();
  return reviewSummary(userId, issue, 60, Number(offset) || 0);
}

export async function quickFixAction(id, fields) {
  const userId = await requireUserId();
  const error = quickFix(userId, id, fields ?? {});
  if (error) return { error };
  revalidatePath('/', 'max');
  return { ok: true };
}

export async function markReviewedAction(ids) {
  const userId = await requireUserId();
  markReviewed(userId, (ids ?? []).slice(0, 500));
  return { ok: true };
}

export async function lookupArtistAction(songId, force = false) {
  const userId = await requireUserId();
  return lookupArtist(userId, songId, { force: Boolean(force) });
}

/** `changes` = [{ id, artist }]: applied only because the user ticked them. */
export async function applyArtistsAction(changes) {
  const userId = await requireUserId();
  let applied = 0;
  for (const { id, artist } of (changes ?? []).slice(0, 1000)) {
    if (!quickFix(userId, id, { artist })) applied += 1;
  }
  revalidatePath('/', 'max');
  return { applied };
}

export async function previewRuleAction(rule) {
  const userId = await requireUserId();
  return previewRule(userId, rule);
}

export async function saveRuleAction(rule) {
  const userId = await requireUserId();
  const id = saveRule(userId, rule);
  if (!id) return { error: 'A rule needs a tag name and at least one condition.' };
  const result = applyRules(userId);
  revalidatePath('/', 'max');
  return { id, added: result.added };
}

export async function deleteRuleAction(id) {
  const userId = await requireUserId();
  deleteRule(userId, id);
  return { ok: true };
}

export async function toggleRuleAction(id, enabled) {
  const userId = await requireUserId();
  setRuleEnabled(userId, id, enabled);
  return { ok: true };
}

export async function applyRulesAction() {
  const userId = await requireUserId();
  const result = applyRules(userId);
  revalidatePath('/', 'max');
  return result;
}
