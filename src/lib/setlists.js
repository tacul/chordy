import { getDb, prepared } from './db.js';

// Setlists: an ordered list of songs with their own transpose and capo per entry.

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const cleanName = (name) => String(name ?? '').trim().slice(0, 80);

function renumber(setlistId) {
  const rows = prepared('SELECT id FROM setlist_items WHERE setlist_id = ? ORDER BY position, id').all(setlistId);
  rows.forEach((row, index) => prepared('UPDATE setlist_items SET position = ? WHERE id = ?').run(index, row.id));
}

function touch(setlistId) {
  prepared('UPDATE setlists SET updated_at = ? WHERE id = ?').run(Date.now(), setlistId);
}

const owned = (userId, setlistId) => prepared('SELECT id FROM setlists WHERE id = ? AND user_id = ?').get(Number(setlistId), userId);

export function listSetlists(userId) {
  return prepared(`
    SELECT s.id, s.name, s.updated_at AS updatedAt, COUNT(i.id) AS count
    FROM setlists s LEFT JOIN setlist_items i ON i.setlist_id = s.id
    WHERE s.user_id = ? GROUP BY s.id ORDER BY s.updated_at DESC, s.id DESC
  `).all(userId);
}

export function createSetlist(userId, name) {
  const clean = cleanName(name);
  if (!clean) return null;
  return Number(prepared('INSERT INTO setlists (user_id, name) VALUES (?, ?)').run(userId, clean).lastInsertRowid);
}

export function renameSetlist(userId, id, name, notes) {
  const clean = cleanName(name);
  if (!clean || !owned(userId, id)) return false;
  prepared('UPDATE setlists SET name = ?, notes = ?, updated_at = ? WHERE id = ?').run(clean, notes ? String(notes).slice(0, 2000) : null, Date.now(), Number(id));
  return true;
}

export function deleteSetlist(userId, id) {
  return prepared('DELETE FROM setlists WHERE id = ? AND user_id = ?').run(Number(id), userId).changes > 0;
}

const ITEM_SQL = `
  SELECT i.id, i.song_id AS songId, i.position, i.transpose, i.capo, i.note,
         s.title, s.artist, s.song_key AS songKey
  FROM setlist_items i JOIN songs s ON s.id = i.song_id
  WHERE i.setlist_id = ? AND s.user_id = ? ORDER BY i.position, i.id
`;

export function getSetlist(userId, id) {
  const setlist = prepared('SELECT id, name, notes, updated_at AS updatedAt FROM setlists WHERE id = ? AND user_id = ?').get(Number(id), userId);
  if (!setlist) return null;
  return { ...setlist, items: prepared(ITEM_SQL).all(setlist.id, userId) };
}

/** Appends songs. Their own saved transpose and capo are copied as the starting values. */
export function addSongs(userId, setlistId, songIds) {
  return getDb().transaction(() => {
    if (!owned(userId, setlistId)) return 0;
    let { next } = prepared('SELECT COALESCE(MAX(position), -1) + 1 AS next FROM setlist_items WHERE setlist_id = ?').get(Number(setlistId));
    let added = 0;
    for (const raw of songIds) {
      const song = prepared('SELECT id, transpose, capo FROM songs WHERE id = ? AND user_id = ?').get(Number(raw), userId);
      if (!song) continue;
      prepared('INSERT INTO setlist_items (setlist_id, song_id, position, transpose, capo) VALUES (?, ?, ?, ?, ?)')
        .run(Number(setlistId), song.id, next, song.transpose ?? 0, song.capo ?? null);
      next += 1;
      added += 1;
    }
    touch(Number(setlistId));
    return added;
  })();
}

function itemOwner(userId, itemId) {
  return prepared('SELECT i.id, i.setlist_id AS setlistId, i.position FROM setlist_items i JOIN setlists s ON s.id = i.setlist_id WHERE i.id = ? AND s.user_id = ?').get(Number(itemId), userId);
}

export function removeItem(userId, itemId) {
  return getDb().transaction(() => {
    const item = itemOwner(userId, itemId);
    if (!item) return false;
    prepared('DELETE FROM setlist_items WHERE id = ?').run(item.id);
    renumber(item.setlistId);
    touch(item.setlistId);
    return true;
  })();
}

/** direction: -1 up, +1 down. */
export function moveItem(userId, itemId, direction) {
  return getDb().transaction(() => {
    const item = itemOwner(userId, itemId);
    if (!item) return false;
    renumber(item.setlistId);
    const rows = prepared('SELECT id FROM setlist_items WHERE setlist_id = ? ORDER BY position').all(item.setlistId);
    const from = rows.findIndex((r) => r.id === item.id);
    const to = from + (direction < 0 ? -1 : 1);
    if (to < 0 || to >= rows.length) return false;
    [rows[from], rows[to]] = [rows[to], rows[from]];
    rows.forEach((r, index) => prepared('UPDATE setlist_items SET position = ? WHERE id = ?').run(index, r.id));
    touch(item.setlistId);
    return true;
  })();
}

export function updateItem(userId, itemId, { transpose, capo, note }) {
  const item = itemOwner(userId, itemId);
  if (!item) return false;
  if (transpose !== undefined) prepared('UPDATE setlist_items SET transpose = ? WHERE id = ?').run(clamp(Math.trunc(Number(transpose) || 0), -6, 6), item.id);
  if (capo !== undefined) {
    const value = capo === null || capo === '' ? null : clamp(Math.trunc(Number(capo) || 0), 0, 12);
    prepared('UPDATE setlist_items SET capo = ? WHERE id = ?').run(value || null, item.id);
  }
  if (note !== undefined) prepared('UPDATE setlist_items SET note = ? WHERE id = ?').run(note ? String(note).slice(0, 200) : null, item.id);
  touch(item.setlistId);
  return true;
}

/** What the song page needs when it is opened from a setlist; null if the song is not in it. */
export function itemContext(userId, setlistId, songId, itemId = null) {
  const setlist = getSetlist(userId, setlistId);
  if (!setlist) return null;
  const index = itemId
    ? setlist.items.findIndex((i) => i.id === Number(itemId))
    : setlist.items.findIndex((i) => i.songId === Number(songId));
  if (index < 0) return null;
  const item = setlist.items[index];
  const link = (i) => (i ? { songId: i.songId, itemId: i.id, title: i.title } : null);
  return {
    setlist: { id: setlist.id, name: setlist.name },
    item: { id: item.id, transpose: item.transpose, capo: item.capo, note: item.note },
    index,
    total: setlist.items.length,
    prev: link(setlist.items[index - 1]),
    next: link(setlist.items[index + 1]),
  };
}

/** Everything needed to show a setlist with no server around: songs with their sheets. */
export function exportSetlist(userId, id) {
  const setlist = getSetlist(userId, id);
  if (!setlist) return null;
  const bodies = new Map();
  for (const item of setlist.items) {
    if (!bodies.has(item.songId)) bodies.set(item.songId, prepared('SELECT body FROM songs WHERE id = ? AND user_id = ?').get(item.songId, userId)?.body ?? '');
  }
  return {
    id: setlist.id,
    name: setlist.name,
    notes: setlist.notes,
    savedAt: Date.now(),
    items: setlist.items.map((i) => ({ ...i, body: bodies.get(i.songId) })),
  };
}
