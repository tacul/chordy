import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { getDb, prepared, databasePath } from './db.js';
import { tokenizeSheet } from './sheet/tokenize.js';
import { trashSongs } from './trash.js';
import { baseTitle, sameArtist } from './versions.js';

// Fusion y deduplicacion (homelab). Una "version" en Chordy no es una tabla: son canciones con el
// mismo titulo base y artista (ver versions.js). Fusionar como version = dejar a las dos con los
// mismos datos de identidad; fusionar en una = quedarse con una hoja y borrar la otra.

const COLUMNS = `
  id, title, artist, body, song_key AS songKey, capo, bpm, media_url AS mediaUrl,
  tutorial_url AS tutorialUrl, favourite, country, language, year, created_at AS createdAt
`;

const fold = (s) =>
  String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function tagsOf(userId, id) {
  return prepared(
    'SELECT t.name FROM song_tags st JOIN tags t ON t.id = st.tag_id WHERE st.song_id = ? AND t.user_id = ? ORDER BY t.name COLLATE NOCASE',
  ).all(id, userId).map((r) => r.name);
}

function load(userId, id) {
  const song = prepared(`SELECT ${COLUMNS} FROM songs WHERE id = ? AND user_id = ?`).get(Number(id), userId);
  return song ? { ...song, tags: tagsOf(userId, song.id) } : null;
}

/** Huellas de una hoja: la letra sola (sin acordes) y la secuencia de acordes. */
export function fingerprint(body) {
  const lines = tokenizeSheet(body ?? '');
  const lyrics = fold(lines.filter((l) => l.type === 'lyrics').map((l) => l.text).join(' '));
  const chords = lines
    .filter((l) => l.type === 'chords')
    .flatMap((l) => l.tokens.filter((t) => t.chord).map((t) => t.text))
    .join(' ');
  return { lyrics, chords };
}

export function relation(a, b) {
  const fa = fingerprint(a.body);
  const fb = fingerprint(b.body);
  if (fa.lyrics.length < 20 || fb.lyrics.length < 20) {
    return fold(a.body) === fold(b.body) ? 'identical' : 'different';
  }
  if (fa.lyrics !== fb.lyrics) return 'different';
  return fa.chords === fb.chords ? 'identical' : 'version';
}

const known = (v) => v !== null && v !== undefined && v !== '' && v !== 'Unknown';

function richness(song, viewed) {
  return (
    song.tags.length + (known(song.artist) ? 3 : 0) + (known(song.country) ? 1 : 0) + (known(song.language) ? 1 : 0) +
    (known(song.year) ? 1 : 0) + (known(song.songKey) ? 1 : 0) + (known(song.bpm) ? 1 : 0) +
    (known(song.mediaUrl) ? 1 : 0) + (known(song.tutorialUrl) ? 1 : 0) + (song.favourite ? 2 : 0) + (viewed ? 2 : 0)
  );
}

/**
 * Grupos de canciones con la MISMA letra (aunque cambien los acordes). De cada grupo se sugiere la
 * de mejor metadata. Entran solo los grupos donde hay algo para hacer: copias exactas (misma letra
 * y mismos acordes) o canciones que no figuran como versiones una de otra (titulo o artista
 * distintos). Un grupo ya enlazado y con acordes distintos no necesita nada y no se lista.
 */
export function findDuplicates(userId) {
  const rows = prepared(`SELECT ${COLUMNS} FROM songs WHERE user_id = ?`).all(userId);
  const viewed = new Set(prepared('SELECT song_id FROM song_views WHERE user_id = ?').all(userId).map((r) => r.song_id));
  const songs = rows.map((r) => {
    const f = fingerprint(r.body);
    return { ...r, tags: tagsOf(userId, r.id), _chords: f.chords, _key: f.lyrics.length >= 20 ? `l:${f.lyrics}` : `b:${fold(r.body)}`, _short: f.lyrics.length < 20 };
  });

  const byKey = new Map();
  for (const s of songs) byKey.set(s._key, [...(byKey.get(s._key) ?? []), s]);

  const out = [];
  for (const group of byKey.values()) {
    if (group.length < 2) continue;
    const ranked = group
      .map((s) => ({ ...s, score: richness(s, viewed.has(s.id)) }))
      .sort((x, y) => y.score - x.score || x.createdAt - y.createdAt || x.id - y.id);
    const keeper = ranked[0];
    const entries = ranked.map(({ body, _chords, _key, _short, ...rest }, i) => ({
      ...rest,
      viewed: viewed.has(rest.id),
      identical: i === 0 || _short || ranked[i]._chords === keeper._chords,
      linked: baseTitle(rest.title) === baseTitle(keeper.title) && sameArtist(rest.artist, keeper.artist),
    }));
    const copies = entries.filter((e, i) => i > 0 && e.identical).length;
    const unlinked = entries.filter((e) => !e.linked).length;
    if (copies === 0 && unlinked === 0) continue;
    out.push({ keepId: keeper.id, songs: entries, copies, unlinked });
  }
  return out.sort((a, b) => a.songs[0].title.localeCompare(b.songs[0].title, undefined, { sensitivity: 'base' }));
}

/** Deja `ids` como versiones de `keepId`: misma identidad (la de la mejor, completada con las otras) y etiquetas. */
export function linkToBest(userId, keepId, ids) {
  const keep = load(userId, keepId);
  const others = ids.map((id) => load(userId, id)).filter(Boolean);
  if (!keep) return;
  const shared = {};
  for (const key of ['title', 'artist', 'country', 'language', 'year']) {
    const donor = known(keep[key]) ? keep : others.find((o) => known(o[key]));
    shared[key] = donor ? donor[key] : keep[key];
  }
  const tags = [...new Set([keep, ...others].flatMap((s) => s.tags))];
  linkAsVersions(userId, [keep.id, ...others.map((o) => o.id)], shared, tags);
}

const FIELDS = { title: 'title', artist: 'artist', songKey: 'song_key', capo: 'capo', bpm: 'bpm', mediaUrl: 'media_url', tutorialUrl: 'tutorial_url', country: 'country', language: 'language', year: 'year', createdAt: 'created_at' };

function absorb(userId, keepId, otherIds, overrides = {}, tags = null, reason = 'merged', keepSheets = false) {
  const keep = load(userId, keepId);
  const others = otherIds.map((id) => load(userId, id)).filter(Boolean);
  const set = { ...overrides };
  // Lo que a la conservada le falta se completa con lo de las otras; nunca se pisa lo que tiene.
  for (const key of Object.keys(FIELDS)) {
    if (key in set || key === 'createdAt') continue;
    if (!known(keep[key])) {
      const donor = others.find((o) => known(o[key]));
      if (donor) set[key] = donor[key];
    }
  }
  if (!('createdAt' in set)) set.createdAt = Math.min(keep.createdAt, ...others.map((o) => o.createdAt));
  for (const [key, value] of Object.entries(set)) {
    prepared(`UPDATE songs SET ${FIELDS[key]} = ? WHERE id = ? AND user_id = ?`).run(value, keep.id, userId);
  }
  const wanted = tags ?? [...new Set([...keep.tags, ...others.flatMap((o) => o.tags)])];
  prepared('DELETE FROM song_tags WHERE song_id = ?').run(keep.id);
  for (const name of wanted) {
    prepared('INSERT OR IGNORE INTO tags (user_id, name) VALUES (?, ?)').run(userId, name);
    prepared('INSERT OR IGNORE INTO song_tags (song_id, tag_id) VALUES (?, ?)').run(keep.id, prepared('SELECT id FROM tags WHERE user_id = ? AND name = ?').get(userId, name).id);
  }
  if (others.some((o) => o.favourite)) prepared('UPDATE songs SET favourite = 1 WHERE id = ?').run(keep.id);
  const seen = prepared(`SELECT MAX(viewed_at) AS v FROM song_views WHERE user_id = ? AND song_id IN (${[keep.id, ...others.map((o) => o.id)].map(() => '?').join(',')})`)
    .get(userId, keep.id, ...others.map((o) => o.id)).v;
  if (seen) {
    prepared('INSERT INTO song_views (user_id, song_id, viewed_at) VALUES (?, ?, ?) ON CONFLICT (user_id, song_id) DO UPDATE SET viewed_at = excluded.viewed_at').run(userId, keep.id, seen);
  }
  prepared('UPDATE songs SET updated_at = ? WHERE id = ?').run(Date.now(), keep.id);
  // The other songs' own versions, setlist entries and (when asked) sheets stay with the one kept.
  for (const other of others) {
    prepared('UPDATE song_versions SET song_id = ? WHERE song_id = ?').run(keep.id, other.id);
    prepared('UPDATE setlist_items SET song_id = ? WHERE song_id = ?').run(keep.id, other.id);
    if (keepSheets) {
      prepared('INSERT INTO song_versions (song_id, label, body, song_key, capo, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(keep.id, other.title === keep.title ? null : other.title, other.body, other.songKey, other.capo, other.createdAt);
    }
  }
  trashSongs(userId, others.map((o) => o.id), reason);
  prepared('DELETE FROM tags WHERE user_id = ? AND id NOT IN (SELECT tag_id FROM song_tags)').run(userId);
}

/** Copia de la base antes de una operacion que borra: `pre-<motivo>-<fecha>.db`, se guardan 10. */
export async function snapshot(reason) {
  const directory = join(dirname(databasePath), 'backups');
  mkdirSync(directory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  await getDb().backup(join(directory, `pre-${reason}-${stamp}.db`));
  const stale = readdirSync(directory).filter((n) => n.startsWith('pre-') && n.endsWith('.db')).sort().slice(0, -10);
  for (const name of stale) rmSync(join(directory, name));
}

export function mergeInto(userId, keepId, otherIds, overrides, tags, reason = 'merged', keepSheets = false) {
  return getDb().transaction(() => absorb(userId, Number(keepId), otherIds.map(Number), overrides, tags, reason, keepSheets))();
}

/** Dos canciones como versiones de una: las dos quedan con la misma identidad y las mismas etiquetas. */
export function linkAsVersions(userId, ids, shared, tags) {
  return getDb().transaction(() => {
    for (const id of ids) {
      for (const [key, value] of Object.entries(shared)) {
        prepared(`UPDATE songs SET ${FIELDS[key]} = ? WHERE id = ? AND user_id = ?`).run(value, Number(id), userId);
      }
      prepared('DELETE FROM song_tags WHERE song_id = ?').run(Number(id));
      for (const name of tags) {
        prepared('INSERT OR IGNORE INTO tags (user_id, name) VALUES (?, ?)').run(userId, name);
        prepared('INSERT OR IGNORE INTO song_tags (song_id, tag_id) VALUES (?, ?)').run(Number(id), prepared('SELECT id FROM tags WHERE user_id = ? AND name = ?').get(userId, name).id);
      }
      prepared('UPDATE songs SET updated_at = ? WHERE id = ? AND user_id = ?').run(Date.now(), Number(id), userId);
    }
    prepared('DELETE FROM tags WHERE user_id = ? AND id NOT IN (SELECT tag_id FROM song_tags)').run(userId);
  })();
}

/** Dos o mas canciones para fusionar. La relacion es la peor de todas contra la primera. */
export function loadGroup(userId, ids) {
  const unique = [...new Set(ids.map(Number))];
  const songs = unique.map((id) => load(userId, id));
  if (unique.length < 2 || unique.length > 30 || songs.some((s) => !s)) return null;
  const summary = (s) => {
    const lines = tokenizeSheet(s.body);
    const { body, ...rest } = s;
    return { ...rest, lineCount: lines.length, chordCount: fingerprint(body).chords.split(' ').filter(Boolean).length, preview: body.split('\n').filter((l) => l.trim()).slice(0, 8).join('\n') };
  };
  const relations = songs.slice(1).map((s) => relation(songs[0], s));
  return {
    songs: songs.map(summary),
    relation: relations.includes('different') ? 'different' : relations.includes('version') ? 'version' : 'identical',
    sameGroup: songs.every((s) => baseTitle(s.title) === baseTitle(songs[0].title) && sameArtist(s.artist, songs[0].artist)),
  };
}

export function loadPair(userId, aId, bId) {
  const a = load(userId, aId);
  const b = load(userId, bId);
  if (!a || !b || a.id === b.id) return null;
  const summary = (s) => {
    const lines = tokenizeSheet(s.body);
    const { body, ...rest } = s;
    return { ...rest, lineCount: lines.length, chordCount: fingerprint(body).chords.split(' ').filter(Boolean).length, preview: body.split('\n').filter((l) => l.trim()).slice(0, 8).join('\n') };
  };
  return { a: summary(a), b: summary(b), relation: relation(a, b), sameGroup: baseTitle(a.title) === baseTitle(b.title) && sameArtist(a.artist, b.artist) };
}
