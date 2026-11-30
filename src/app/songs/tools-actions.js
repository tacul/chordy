'use server';

import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { searchLyrics } from '@/lib/lyrics-search';
import { markReviewed, quickFix, reviewSummary } from '@/lib/review';
import { lookupArtist } from '@/lib/artist-lookup';
import { askNames, llmReady, llmUp, looksGlued, restoreTitle } from '@/lib/llm-names';
import { getSetting, llmSettings } from '@/lib/settings';
import { lyricWindows, pickCandidate, searchByLyrics, LyricSearchError } from '@/lib/lyric-search';
import { prepared } from '@/lib/db';
import { canonicalArtist } from '@/lib/artist-canon';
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
  const userId = await requireUserId();
  const cfg = llmSettings(userId);
  return { configured: llmReady(cfg), up: await llmUp(cfg) };
}

/** Asks the local model to read a song's title as "artist + title". A proposal only: nothing is saved. */
export async function suggestNamesAction(id) {
  const userId = await requireUserId();
  const song = getSong(userId, id);
  if (!song) return { error: 'That song is gone.' };
  const cfg = llmSettings(userId);
  if (!llmReady(cfg)) return { error: 'The local model is off or has no address. Set it up in Settings.' };
  try {
    let title = song.title;
    let restored = false;
    // A title that lost its spaces gets them back first (checked: same letters), using the first lyric lines as context.
    if (looksGlued(title)) {
      const lines = tokenizeSheet(song.body).filter((l) => l.type === 'lyrics' && l.text.trim().length > 14).slice(0, 2).map((l) => l.text.trim());
      const fixed = await restoreTitle(title, lines, cfg);
      if (fixed && fixed !== title) { title = fixed; restored = true; }
    }
    const result = await askNames(title, cfg);
    return result ? { ...result, restored } : { error: 'The model gave no usable answer.' };
  } catch (error) {
    return { error: error.name === 'TimeoutError' ? 'The local model took too long (is its GPU busy?). Try again.' : `The local model is not available (${error.message}).` };
  }
}

const foldName = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The spelling this library already uses for an artist ("Guns N’ Roses" -> "Guns N' Roses"), else the canonical one. */
function inLibraryStyle(userId, name) {
  const counts = new Map();
  for (const r of prepared("SELECT artist, COUNT(*) n FROM songs WHERE user_id = ? AND artist IS NOT NULL AND artist != 'Unknown' GROUP BY artist").all(userId)) {
    const k = foldName(r.artist);
    if (!counts.has(k) || counts.get(k).n < r.n) counts.set(k, { name: r.artist, n: r.n });
  }
  return counts.get(foldName(name))?.name ?? canonicalArtist(name);
}

const restyle = (userId, proposal) => (proposal ? { ...proposal, artist: inLibraryStyle(userId, proposal.artist), alternatives: proposal.alternatives.map((a) => inLibraryStyle(userId, a)) } : proposal);

/** Genius: finds the song a couple of lyric lines belong to. A proposal only; cached per song. */
export async function lookupLyricsAction(songId, force = false) {
  const userId = await requireUserId();
  if (!getSetting(userId, 'genius.enabled')) return { status: 'error', message: 'Genius is turned off in Settings.' };
  const key = getSetting(userId, 'genius.key');
  if (!key) return { status: 'error', message: 'Add your Genius token in Settings first.' };
  const song = getSong(userId, songId);
  if (!song) return { status: 'error', message: 'That song is gone.' };
  if (!force) {
    const cached = prepared('SELECT status, result FROM artist_checks_lyrics WHERE song_id = ? AND user_id = ?').get(song.id, userId);
    if (cached) return { status: cached.status, proposal: cached.result ? restyle(userId, JSON.parse(cached.result)) : null, cached: true };
  }
  const windows = lyricWindows(song.body);
  if (windows.length < 2) return { status: 'none', proposal: null, note: 'not enough lyric lines to search with' };
  try {
    const perWindow = [];
    for (const words of windows) perWindow.push(await searchByLyrics(key, words));
    const proposal = pickCandidate(song.title, perWindow);
    const status = proposal ? 'found' : 'none';
    prepared('INSERT OR REPLACE INTO artist_checks_lyrics (song_id, user_id, status, result) VALUES (?, ?, ?, ?)').run(song.id, userId, status, proposal ? JSON.stringify(proposal) : null);
    return { status, proposal: restyle(userId, proposal) };
  } catch (error) {
    return { status: 'error', message: error instanceof LyricSearchError ? error.message : `Genius failed (${error.message}).` };
  }
}
