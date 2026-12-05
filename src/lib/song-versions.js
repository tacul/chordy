import { getDb, prepared } from './db.js';

// Other sheets of one song. The song row is the default version; `song_versions` holds the rest.

const COLUMNS = 'id, song_id AS songId, label, body, song_key AS songKey, capo, created_at AS createdAt';
const owns = (userId, songId) => prepared('SELECT 1 FROM songs WHERE id = ? AND user_id = ?').get(Number(songId), userId);

export function listVersions(userId, songId) {
  if (!owns(userId, songId)) return [];
  return prepared(`SELECT ${COLUMNS} FROM song_versions WHERE song_id = ? ORDER BY created_at, id`).all(Number(songId));
}

export function getVersion(userId, songId, versionId) {
  if (!owns(userId, songId)) return null;
  return prepared(`SELECT ${COLUMNS} FROM song_versions WHERE id = ? AND song_id = ?`).get(Number(versionId), Number(songId)) ?? null;
}

/** Swaps a version with the song's own sheet: the version becomes the default, the old default takes its place. */
export function makeDefault(userId, songId, versionId) {
  return getDb().transaction(() => {
    const song = prepared('SELECT body, song_key AS songKey, capo, created_at AS createdAt FROM songs WHERE id = ? AND user_id = ?').get(Number(songId), userId);
    const version = song && getVersion(userId, songId, versionId);
    if (!version) return false;
    prepared('UPDATE songs SET body = ?, song_key = ?, capo = ?, transpose = 0, updated_at = ? WHERE id = ? AND user_id = ?')
      .run(version.body, version.songKey, version.capo, Date.now(), Number(songId), userId);
    prepared('UPDATE song_versions SET label = ?, body = ?, song_key = ?, capo = ? WHERE id = ?')
      .run(version.label, song.body, song.songKey, song.capo, version.id);
    return true;
  })();
}

export function removeVersion(userId, songId, versionId) {
  if (!owns(userId, songId)) return 0;
  return prepared('DELETE FROM song_versions WHERE id = ? AND song_id = ?').run(Number(versionId), Number(songId)).changes;
}

export function renameVersion(userId, songId, versionId, label) {
  if (!owns(userId, songId)) return 0;
  const text = String(label ?? '').trim().slice(0, 60) || null;
  return prepared('UPDATE song_versions SET label = ? WHERE id = ? AND song_id = ?').run(text, Number(versionId), Number(songId)).changes;
}
