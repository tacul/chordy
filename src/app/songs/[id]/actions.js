'use server';

import { refresh, revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { saveSettings } from '@/lib/settings';
import { NOTATIONS } from '@/lib/notation';
import { ACCIDENTALS } from '@/lib/chords/parse';
import { makeDefault, removeVersion, renameVersion } from '@/lib/song-versions';
import { setBpm, setMetronome, setScrollSpeed, setTranspose, toggleFavourite } from '@/lib/songs';

export async function saveTranspose(id, semitones) {
  const userId = await requireUserId();
  setTranspose(userId, id, semitones);
}

export async function saveNotation(value) {
  const userId = await requireUserId();
  if (!NOTATIONS.includes(value)) return;
  saveSettings(userId, { 'ui.notation': value });
}

export async function saveAccidental(value) {
  const userId = await requireUserId();
  if (!ACCIDENTALS.includes(value)) return;
  saveSettings(userId, { 'ui.accidental': value });
}

export async function saveScrollSpeed(id, speed) {
  const userId = await requireUserId();
  setScrollSpeed(userId, id, speed);
}

export async function saveMetronome(id, pattern) {
  const userId = await requireUserId();
  setMetronome(userId, id, pattern);
}

export async function saveBpm(id, bpm) {
  const userId = await requireUserId();
  setBpm(userId, id, bpm);
}

export async function switchFavourite(id) {
  const userId = await requireUserId();
  toggleFavourite(userId, id);
  refresh();
}

export async function makeVersionDefault(songId, versionId) {
  const userId = await requireUserId();
  const ok = makeDefault(userId, songId, versionId);
  revalidatePath('/', 'max');
  return { ok };
}

export async function deleteVersion(songId, versionId) {
  const userId = await requireUserId();
  removeVersion(userId, songId, versionId);
  revalidatePath('/', 'max');
  return { ok: true };
}

export async function renameSongVersion(songId, versionId, label) {
  const userId = await requireUserId();
  renameVersion(userId, songId, versionId, label);
  revalidatePath('/', 'max');
  return { ok: true };
}
