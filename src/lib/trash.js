import { getDb, prepared } from './db.js';
import { getSetting } from './settings.js';

// Papelera: borrar una cancion la guarda 30 dias (fila, etiquetas e historial) y se puede restaurar.
// Las preferencias de acordes y las vistas se pierden: no vale la pena guardarlas.

export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

const columns = () => getDb().pragma('table_info(songs)').map((c) => c.name);

function tagNames(userId, songId) {
  return prepared(
    'SELECT t.name FROM song_tags st JOIN tags t ON t.id = st.tag_id WHERE st.song_id = ? AND t.user_id = ? ORDER BY t.name COLLATE NOCASE',
  ).all(songId, userId).map((r) => r.name);
}

function pruneTags(userId) {
  prepared('DELETE FROM tags WHERE user_id = ? AND id NOT IN (SELECT tag_id FROM song_tags)').run(userId);
}

/** Manda canciones a la papelera. Se puede llamar dentro de otra transaccion. */
export function trashSongs(userId, ids, reason = 'deleted') {
  const list = [...new Set(ids.map(Number))].filter(Number.isInteger);
  return getDb().transaction(() => {
    let n = 0;
    for (const id of list) {
      const row = prepared('SELECT * FROM songs WHERE id = ? AND user_id = ?').get(id, userId);
      if (!row) continue;
      const data = {
        song: row,
        tags: tagNames(userId, id),
        versions: prepared('SELECT label, body, song_key, capo, created_at FROM song_versions WHERE song_id = ?').all(id),
        history: prepared('SELECT saved_at, title, artist, body, song_key, capo, bpm FROM song_history WHERE song_id = ?').all(id),
      };
      prepared('INSERT INTO trash (user_id, song_id, reason, title, artist, data) VALUES (?, ?, ?, ?, ?, ?)')
        .run(userId, id, reason, row.title, row.artist, JSON.stringify(data));
      prepared('DELETE FROM songs WHERE id = ? AND user_id = ?').run(id, userId);
      n += 1;
    }
    pruneTags(userId);
    purgeExpired(userId);
    return n;
  })();
}

/** How long this user keeps deleted songs (Settings; 30 days by default). */
export const retentionMs = (userId) => (Number(getSetting(userId, 'trash.days')) || 30) * 24 * 60 * 60 * 1000;

export function purgeExpired(userId) {
  prepared('DELETE FROM trash WHERE user_id = ? AND deleted_at < ?').run(userId, Date.now() - retentionMs(userId));
}

export function trashCount(userId) {
  purgeExpired(userId);
  return prepared('SELECT COUNT(*) AS n FROM trash WHERE user_id = ?').get(userId).n;
}

export function listTrash(userId) {
  purgeExpired(userId);
  return prepared('SELECT id, song_id AS songId, deleted_at AS deletedAt, reason, title, artist, data FROM trash WHERE user_id = ? ORDER BY deleted_at DESC, id DESC')
    .all(userId)
    .map(({ data, ...row }) => {
      const parsed = JSON.parse(data);
      return { ...row, songKey: parsed.song.song_key, tags: parsed.tags, lines: parsed.song.body.split('\n').length, expiresAt: row.deletedAt + retentionMs(userId) };
    });
}

/** Devuelve la cancion a la biblioteca (con su id si esta libre) y devuelve el id nuevo, o null. */
export function restoreFromTrash(userId, trashId) {
  return getDb().transaction(() => {
    const entry = prepared('SELECT * FROM trash WHERE id = ? AND user_id = ?').get(Number(trashId), userId);
    if (!entry) return null;
    const { song, tags, history, versions } = JSON.parse(entry.data);
    const known = new Set(columns());
    const row = Object.fromEntries(Object.entries(song).filter(([key]) => known.has(key)));
    row.user_id = userId;
    if (prepared('SELECT 1 FROM songs WHERE id = ?').get(row.id)) delete row.id;
    const names = Object.keys(row);
    const { lastInsertRowid } = getDb()
      .prepare(`INSERT INTO songs (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`)
      .run(...names.map((k) => row[k]));
    const id = Number(lastInsertRowid);
    for (const name of tags) {
      prepared('INSERT OR IGNORE INTO tags (user_id, name) VALUES (?, ?)').run(userId, name);
      const tag = prepared('SELECT id FROM tags WHERE user_id = ? AND name = ?').get(userId, name);
      prepared('INSERT OR IGNORE INTO song_tags (song_id, tag_id) VALUES (?, ?)').run(id, tag.id);
    }
    for (const h of history ?? []) {
      prepared('INSERT INTO song_history (song_id, user_id, saved_at, title, artist, body, song_key, capo, bpm) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, userId, h.saved_at, h.title, h.artist, h.body, h.song_key, h.capo, h.bpm);
    }
    for (const v of versions ?? []) {
      prepared('INSERT INTO song_versions (song_id, label, body, song_key, capo, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, v.label, v.body, v.song_key, v.capo, v.created_at);
    }
    prepared('DELETE FROM trash WHERE id = ?').run(entry.id);
    return id;
  })();
}

export function deleteForever(userId, trashId) {
  return prepared('DELETE FROM trash WHERE id = ? AND user_id = ?').run(Number(trashId), userId).changes;
}

export function emptyTrash(userId) {
  return prepared('DELETE FROM trash WHERE user_id = ?').run(userId).changes;
}
