import { getDb, prepared } from './db.js';
import { trashSongs } from './trash.js';
import { recordHistory } from './history.js';
import { applyRules } from './tag-rules.js';

const SONG_COLUMNS = `
  id, title, artist, body, source_text AS sourceText, source_format AS sourceFormat,
  song_key AS songKey, transpose, capo, bpm, media_url AS mediaUrl,
  tutorial_url AS tutorialUrl, scroll_speed AS scrollSpeed, metronome, favourite,
  country, language, year,
  created_at AS createdAt, updated_at AS updatedAt
`;

// What a list of songs shows — the library and the songs dialog — and nothing more: never the
// sheets themselves, which would otherwise ship to the browser for every song on every visit.
const LIST_COLUMNS = `
  songs.id, title, artist, song_key AS songKey, favourite, songs.created_at AS createdAt,
  country, language, year, capo
`;

const SQL = {
  list: `
    SELECT ${LIST_COLUMNS}, v.viewed_at AS viewedAt
    FROM songs
    LEFT JOIN song_views v ON v.song_id = songs.id AND v.user_id = songs.user_id
    WHERE songs.user_id = ?
    ORDER BY title COLLATE NOCASE
  `,
  byId: `SELECT ${SONG_COLUMNS} FROM songs WHERE id = ? AND user_id = ?`,
  tagsFor: `
    SELECT st.song_id AS songId, t.name
    FROM song_tags st
    JOIN tags t ON t.id = st.tag_id
    WHERE t.user_id = ?
    ORDER BY t.name COLLATE NOCASE
  `,
  recordView: `
    INSERT INTO song_views (user_id, song_id, viewed_at) VALUES (?, ?, ?)
    ON CONFLICT (user_id, song_id) DO UPDATE SET viewed_at = excluded.viewed_at
  `,
  setTranspose: 'UPDATE songs SET transpose = ?, updated_at = ? WHERE id = ? AND user_id = ?',
  toggleFavourite: 'UPDATE songs SET favourite = 1 - favourite, updated_at = ? WHERE id = ? AND user_id = ?',
  setScrollSpeed: 'UPDATE songs SET scroll_speed = ? WHERE id = ? AND user_id = ?',
  setMetronome: 'UPDATE songs SET metronome = ? WHERE id = ? AND user_id = ?',
  setBpm: 'UPDATE songs SET bpm = ? WHERE id = ? AND user_id = ?',
};

function groupTags(userId) {
  const grouped = new Map();
  for (const row of prepared(SQL.tagsFor).all(userId)) {
    const names = grouped.get(row.songId) ?? [];
    names.push(row.name);
    grouped.set(row.songId, names);
  }
  return grouped;
}

export function listSongs(userId) {
  const tags = groupTags(userId);
  return prepared(SQL.list).all(userId).map((song) => ({ ...song, tags: tags.get(song.id) ?? [] }));
}

/** Songs with their sheets for a device's offline copy: `ids` = every song in scope, `songs` = those changed after `since`. */
export function offlineSongs(userId, { scope = 'all', since = 0 } = {}) {
  const only = scope === 'favourites' ? ' AND favourite = 1' : '';
  const ids = prepared(`SELECT id FROM songs WHERE user_id = ?${only}`).all(userId).map((r) => r.id);
  const changed = prepared(`SELECT ${SONG_COLUMNS} FROM songs WHERE user_id = ?${only} AND updated_at > ? ORDER BY id`).all(userId, since);
  const tags = groupTags(userId);
  const viewed = new Map(prepared('SELECT song_id AS id, viewed_at AS at FROM song_views WHERE user_id = ?').all(userId).map((r) => [r.id, r.at]));
  const songs = changed.map((s) => ({
    id: s.id, title: s.title, artist: s.artist, body: s.body, songKey: s.songKey, transpose: s.transpose, capo: s.capo,
    bpm: s.bpm, favourite: s.favourite, country: s.country, language: s.language, year: s.year, updatedAt: s.updatedAt,
    createdAt: s.createdAt, viewedAt: viewed.get(s.id) ?? null,
    mediaUrl: s.mediaUrl, tutorialUrl: s.tutorialUrl, scrollSpeed: s.scrollSpeed, metronome: s.metronome,
    tags: tags.get(s.id) ?? [],
  }));
  return { ids, songs, now: Date.now() };
}

export function getSong(userId, id) {
  const song = prepared(SQL.byId).get(Number(id), userId);
  if (!song) return null;
  return { ...song, tags: groupTags(userId).get(song.id) ?? [] };
}

export function recordView(userId, id) {
  prepared(SQL.recordView).run(userId, Number(id), Date.now());
}

export function setTranspose(userId, id, semitones) {
  prepared(SQL.setTranspose).run(semitones, Date.now(), Number(id), userId);
}

export function toggleFavourite(userId, id) {
  prepared(SQL.toggleFavourite).run(Date.now(), Number(id), userId);
}

// Deliberately not touching updated_at: the sheet did not change, only how fast it rolls past.
export function setScrollSpeed(userId, id, speed) {
  prepared(SQL.setScrollSpeed).run(speed, Number(id), userId);
}

export function setMetronome(userId, id, pattern) {
  prepared(SQL.setMetronome).run(pattern, Number(id), userId);
}

// Tempo set from the metronome is the same field the editor writes, so the info bar and the
// scroll-speed derivation both pick it up. updated_at stays put, as with the other play controls.
export function setBpm(userId, id, bpm) {
  prepared(SQL.setBpm).run(bpm, Number(id), userId);
}

const WRITE = {
  insert: `
    INSERT INTO songs (
      user_id, title, artist, body, source_text, source_format,
      song_key, capo, bpm, media_url, tutorial_url, country, language, year
    ) VALUES (
      @userId, @title, @artist, @body, @sourceText, @sourceFormat,
      @songKey, @capo, @bpm, @mediaUrl, @tutorialUrl, @country, @language, @year
    )
  `,
  update: `
    UPDATE songs SET
      title = @title, artist = @artist, body = @body, song_key = @songKey,
      capo = @capo, bpm = @bpm, media_url = @mediaUrl, tutorial_url = @tutorialUrl,
      country = @country, language = @language, year = @year,
      updated_at = @updatedAt
    WHERE id = @id AND user_id = @userId
  `,
  remove: 'DELETE FROM songs WHERE id = ? AND user_id = ?',
  duplicate: `
    SELECT id, title, artist FROM songs
    WHERE user_id = ? AND title = ? COLLATE NOCASE
      AND IFNULL(artist, '') = IFNULL(?, '') COLLATE NOCASE
      AND id IS NOT ?
    LIMIT 1
  `,
  allTags: 'SELECT name FROM tags WHERE user_id = ? ORDER BY name COLLATE NOCASE',
  insertTag: 'INSERT OR IGNORE INTO tags (user_id, name) VALUES (?, ?)',
  findTag: 'SELECT id FROM tags WHERE user_id = ? AND name = ?',
  clearSongTags: 'DELETE FROM song_tags WHERE song_id = ?',
  linkTag: 'INSERT OR IGNORE INTO song_tags (song_id, tag_id) VALUES (?, ?)',
  pruneTags: 'DELETE FROM tags WHERE user_id = ? AND id NOT IN (SELECT tag_id FROM song_tags)',
};

export function findDuplicate(userId, title, artist, excludeId = null) {
  return prepared(WRITE.duplicate).get(userId, title, artist ?? '', excludeId) ?? null;
}

export function listTags(userId) {
  return prepared(WRITE.allTags).all(userId).map((row) => row.name);
}

function applyTags(userId, songId, tags) {
  prepared(WRITE.clearSongTags).run(songId);

  for (const raw of tags) {
    const name = raw.trim();
    if (!name) continue;

    prepared(WRITE.insertTag).run(userId, name);
    prepared(WRITE.linkTag).run(songId, prepared(WRITE.findTag).get(userId, name).id);
  }

  pruneTags(userId);
}

/**
 * A tag exists to label songs, so one that labels none is gone. Without this the editor's
 * suggestions fill up with names whose last song was renamed or deleted years ago. Runs after
 * every link change, inside the caller's transaction.
 */
function pruneTags(userId) {
  prepared(WRITE.pruneTags).run(userId);
}

const DETAIL_DEFAULTS = { country: null, language: null, year: null };

export function createSong(userId, fields, tags = []) {
  return getDb().transaction(() => {
    const { lastInsertRowid } = prepared(WRITE.insert).run({ userId, ...DETAIL_DEFAULTS, ...fields });
    applyTags(userId, lastInsertRowid, tags);
    applyRules(userId, [lastInsertRowid]);
    return Number(lastInsertRowid);
  })();
}

export function updateSong(userId, id, fields, tags = []) {
  getDb().transaction(() => {
    recordHistory(userId, id, fields);
    prepared(WRITE.update).run({ userId, id: Number(id), updatedAt: Date.now(), ...DETAIL_DEFAULTS, ...fields });
    applyTags(userId, Number(id), tags);
    applyRules(userId, [Number(id)]);
  })();
}

export function deleteSong(userId, id) {
  // Va a la papelera 30 dias (ver trash.js).
  trashSongs(userId, [id], 'deleted');
}

/**
 * Edicion masiva (homelab): aplica el mismo cambio a varias canciones, todo en una transaccion.
 * `changes`: { addTags, removeTags, setTags (reemplaza), artist, country, language, year,
 * createdAt }. Solo se toca lo que viene en `changes`; un campo en null limpia el valor.
 * Devuelve cuantas canciones tocó (las de otro usuario no cuentan).
 */
export function bulkUpdateSongs(userId, ids, changes) {
  const list = [...new Set(ids.map(Number))].filter(Number.isInteger);
  const db = getDb();
  return db.transaction(() => {
    const owned = list.filter((id) => prepared('SELECT 1 FROM songs WHERE id = ? AND user_id = ?').get(id, userId));
    const columns = { artist: 'artist', country: 'country', language: 'language', year: 'year', createdAt: 'created_at' };
    for (const id of owned) {
      for (const [key, column] of Object.entries(columns)) {
        if (key in changes) prepared(`UPDATE songs SET ${column} = ? WHERE id = ? AND user_id = ?`).run(changes[key], id, userId);
      }
      if (Array.isArray(changes.setTags)) prepared(WRITE.clearSongTags).run(id);
      const add = [...(changes.setTags ?? []), ...(changes.addTags ?? [])];
      for (const name of add) {
        prepared(WRITE.insertTag).run(userId, name);
        prepared(WRITE.linkTag).run(id, prepared(WRITE.findTag).get(userId, name).id);
      }
      for (const name of changes.removeTags ?? []) {
        const tag = prepared(WRITE.findTag).get(userId, name);
        if (tag) prepared('DELETE FROM song_tags WHERE song_id = ? AND tag_id = ?').run(id, tag.id);
      }
      prepared('UPDATE songs SET updated_at = ? WHERE id = ? AND user_id = ?').run(Date.now(), id, userId);
    }
    pruneTags(userId);
    applyRules(userId, owned);
    return owned.length;
  })();
}

export function deleteSongs(userId, ids) {
  return trashSongs(userId, ids, 'deleted');
}
