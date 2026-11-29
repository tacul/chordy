'use server';

import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { searchLyrics } from '@/lib/lyrics-search';
import { markReviewed, quickFix, reviewSummary } from '@/lib/review';
import { lookupArtist } from '@/lib/artist-lookup';
import { askNames, llmConfigured, llmUp, looksGlued, restoreTitle } from '@/lib/llm-names';
import { tokenizeSheet } from '@/lib/sheet/tokenize';
import { getSong } from '@/lib/songs';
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

/** Is the local model configured and answering? */
export async function llmStatusAction() {
  await requireUserId();
  return { configured: llmConfigured(), up: await llmUp() };
}

/** Asks the local model to read a song's title as "artist + title". A proposal only: nothing is saved. */
export async function suggestNamesAction(id) {
  const userId = await requireUserId();
  const song = getSong(userId, id);
  if (!song) return { error: 'That song is gone.' };
  try {
    let title = song.title;
    let restored = false;
    // A title that lost its spaces gets them back first (checked: same letters), using the first lyric lines as context.
    if (looksGlued(title)) {
      const lines = tokenizeSheet(song.body).filter((l) => l.type === 'lyrics' && l.text.trim().length > 14).slice(0, 2).map((l) => l.text.trim());
      const fixed = await restoreTitle(title, lines);
      if (fixed && fixed !== title) { title = fixed; restored = true; }
    }
    const result = await askNames(title);
    return result ? { ...result, restored } : { error: 'The model gave no usable answer.' };
  } catch (error) {
    return { error: error.name === 'TimeoutError' ? 'The local model took too long (is its GPU busy?). Try again.' : `The local model is not available (${error.message}).` };
  }
}
