'use server';

import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { cleanUrl, getSetting, saveSettings } from '@/lib/settings';
import { probeOllama } from '@/lib/llm-names';
import { testKey, MusixmatchError } from '@/lib/musixmatch';

/** `patch`: { 'ollama.url': ..., 'musixmatch.key': 'typed key' | null (remove) | undefined (keep), ... } */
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

/** Tries the key typed on the page, or the saved one when nothing was typed. One request of the plan. */
export async function testMusixmatchAction(typed) {
  const userId = await requireUserId();
  const key = (typeof typed === 'string' && typed.trim()) || getSetting(userId, 'musixmatch.key');
  if (!key) return { error: 'There is no key to try yet.' };
  try {
    await testKey(key);
    return { ok: true };
  } catch (error) {
    return { error: error instanceof MusixmatchError ? error.message : `Could not try the key (${error.message}).` };
  }
}
