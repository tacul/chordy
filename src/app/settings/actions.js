'use server';

import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { cleanUrl, getSetting, saveSettings } from '@/lib/settings';
import { probeOllama } from '@/lib/llm-names';
import { testToken, LyricSearchError } from '@/lib/lyric-search';

/** `patch`: { 'ollama.url': ..., 'genius.key': 'typed token' | null (remove) | undefined (keep), ... } */
export async function saveSettingsAction(patch) {
  const userId = await requireUserId();
  const error = saveSettings(userId, patch);
  if (error) return { error };
  revalidatePath('/settings');
  revalidatePath('/', 'max');
  return { ok: true };
}

/** Looks at an Ollama server (the address typed on the page, saved or not) and lists its models. */
export async function probeOllamaAction(url) {
  await requireUserId();
  const clean = cleanUrl(url);
  if (!clean) return { error: 'Type an address that starts with http:// or https://.' };
  try {
    return { ok: true, ...(await probeOllama(clean)) };
  } catch (error) {
    return { error: `No answer from ${clean} (${error.name === 'TimeoutError' ? 'timed out' : error.message}).` };
  }
}

/** Tries the token typed on the page, or the saved one when nothing was typed. One request to Genius. */
export async function testGeniusAction(typed) {
  const userId = await requireUserId();
  const key = (typeof typed === 'string' && typed.trim()) || getSetting(userId, 'genius.key');
  if (!key) return { error: 'There is no token to try yet.' };
  try {
    const { finds } = await testToken(key);
    return finds
      ? { ok: 'The token works, and Genius found a famous song from a line of its lyrics.' }
      : { ok: 'The token is accepted, but Genius did not find a famous song from a line of its lyrics. Searching by lyrics may not help; try it on a few songs before relying on it.', warn: true };
  } catch (error) {
    return { error: error instanceof LyricSearchError ? error.message : `Could not try the token (${error.message}).` };
  }
}
