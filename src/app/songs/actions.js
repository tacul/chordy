'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireUserId } from '@/lib/session';
import { createSong, updateSong, deleteSong, findDuplicate, bulkUpdateSongs, deleteSongs } from '@/lib/songs';
import { normaliseKey } from '@/lib/song-key';
import { saveSettings } from '@/lib/settings';

function clean(value) {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? null : trimmed;
}

function number(value) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/** The library's sort, view, table columns and chosen tag, remembered for this account. */
export async function saveListPrefs(prefs) {
  const userId = await requireUserId();
  const word = (v, max) => (typeof v === 'string' && v.length <= max ? v : null);
  const clean = {
    sort: word(prefs?.sort, 20),
    view: word(prefs?.view, 20),
    columns: Array.isArray(prefs?.columns) ? prefs.columns.map((c) => word(c, 20)).filter(Boolean).slice(0, 14) : null,
    tag: word(prefs?.tag, 60),
  };
  saveSettings(userId, { 'ui.list': JSON.stringify(clean) });
}

export async function saveSong(input) {
  const userId = await requireUserId();

  const title = clean(input.title);
  if (!title) return { error: 'A title is required.' };
  if (!input.body?.trim()) return { error: 'The sheet is empty.' };

  const songKey = normaliseKey(input.songKey);
  if (songKey === null) return { error: 'Key must be a note from A to G, optionally with # or b and m for minor.' };

  const artist = clean(input.artist) ?? 'Unknown';
  const duplicate = findDuplicate(userId, title, artist, input.id ?? null);
  if (duplicate && !input.force) return { duplicate };

  const fields = {
    title,
    artist,
    // Leading spaces set the columns, so they are untouchable; trailing spaces are
    // invisible and only ever noise, so each line loses them.
    body: input.body.split('\n').map((line) => line.replace(/\s+$/, '')).join('\n').replace(/\n+$/, ''),
    songKey: songKey === '' ? null : songKey,
    capo: number(input.capo),
    bpm: number(input.bpm),
    mediaUrl: clean(input.mediaUrl),
    tutorialUrl: clean(input.tutorialUrl),
    country: clean(input.country)?.toUpperCase().slice(0, 2) ?? null,
    language: clean(input.language)?.toLowerCase().slice(0, 3) ?? null,
    year: (() => {
      const y = number(input.year);
      return y && y >= 1000 && y <= 2100 ? y : null;
    })(),
  };

  const tags = input.tags ?? [];

  if (input.id) {
    updateSong(userId, input.id, fields, tags);
    revalidatePath(`/songs/${input.id}`, 'max');
    revalidatePath('/', 'max');
    return { id: Number(input.id), duplicate };
  }

  const id = createSong(
    userId,
    { ...fields, sourceText: input.sourceText ?? fields.body, sourceFormat: input.sourceFormat ?? 'text' },
    tags,
  );
  revalidatePath('/', 'max');
  return { id };
}

export async function removeSong(id) {
  const userId = await requireUserId();
  deleteSong(userId, id);
  revalidatePath('/', 'max');
  redirect('/');
}

const MAX_BULK = 2000;
const tagList = (list) => [...new Set((list ?? []).map((t) => String(t).trim().slice(0, 40)).filter(Boolean))];

/** Edicion masiva (homelab): valida y aplica `changes` a las canciones `ids` del usuario. */
export async function bulkEditSongs(ids, input) {
  const userId = await requireUserId();
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_BULK) return { error: 'Choose between 1 and 2000 songs.' };

  const changes = {};
  if (input.addTags?.length) changes.addTags = tagList(input.addTags);
  if (input.removeTags?.length) changes.removeTags = tagList(input.removeTags);
  if (input.setTags) changes.setTags = tagList(input.setTags);
  if ('artist' in input) changes.artist = clean(input.artist) ?? 'Unknown';
  if ('country' in input) changes.country = clean(input.country)?.toUpperCase().slice(0, 2) ?? null;
  if ('language' in input) changes.language = clean(input.language)?.toLowerCase().slice(0, 3) ?? null;
  if ('year' in input) {
    const y = number(input.year);
    if (input.year !== null && input.year !== '' && !(y && y >= 1000 && y <= 2100)) return { error: 'Year must be between 1000 and 2100.' };
    changes.year = y ?? null;
  }
  if ('createdAt' in input) {
    const t = Number(input.createdAt);
    if (!Number.isFinite(t) || t < 0 || t > Date.now() + 86400000) return { error: 'That date is not valid.' };
    changes.createdAt = Math.trunc(t);
  }
  if (Object.keys(changes).length === 0) return { error: 'Nothing to change.' };

  const count = bulkUpdateSongs(userId, ids, changes);
  revalidatePath('/', 'max');
  return { count };
}

export async function bulkDeleteSongs(ids) {
  const userId = await requireUserId();
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_BULK) return { error: 'Choose between 1 and 2000 songs.' };
  const count = deleteSongs(userId, ids);
  revalidatePath('/', 'max');
  return { count };
}
