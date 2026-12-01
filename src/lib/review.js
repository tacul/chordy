import { prepared } from './db.js';
import { tokenizeSheet, sheetChords } from './sheet/tokenize.js';
import { isChord } from './chords/parse.js';
import { normaliseKey } from './song-key.js';
import { recordHistory } from './history.js';

// Import review: songs that probably came out of the importer needing a look.

export const ISSUES = {
  'unknown-chords': 'Chords Chordy does not know',
  'no-chords': 'No chords found',
  'odd-title': 'Title looks like a file name',
  'no-artist': 'No artist',
  'no-key': 'No key',
};

const STRUCTURAL_ONLY = /^[|:%/\-x\d()[\].>=→⇒*+~^]+$/i;
const ODD_TITLE = /^(?:copia de\s+)?atame\b|(\b(crd|tab|tabs|chords?|acordes?|cifra|letra|pdf|doc|docx|txt)\b\.?\s*$)|www\.|\.com\b|https?:|_{1}|\s-\s*\S+\s-\s/i;

// A line Chordy shows as lyrics although it looks like chords: every word starts like a chord name
// (A-G), at least one is a real chord and at least one is not. That is the trap of an unknown chord.
const CHORDISH = /^[A-G][#b]?[^\s]{0,9}$/;

const unknown = (lines) => {
  const seen = new Set();
  for (const line of lines) {
    if (line.type !== 'lyrics') continue;
    const words = line.text.trim().split(/\s+/);
    if (words.length < 2 || !words.every((w) => CHORDISH.test(w) || STRUCTURAL_ONLY.test(w))) continue;
    if (!words.some((w) => isChord(w))) continue;
    for (const w of words) if (CHORDISH.test(w) && !isChord(w)) seen.add(w);
  }
  for (const line of lines) {
    if (line.type !== 'chords') continue;
    for (const t of line.tokens) if (!t.chord && !t.note && !STRUCTURAL_ONLY.test(t.text)) seen.add(t.text);
  }
  return [...seen];
};

function analyse(row) {
  const lines = tokenizeSheet(row.body);
  const chords = sheetChords(lines);
  const found = {};
  const bad = unknown(lines);
  if (bad.length) found['unknown-chords'] = bad.slice(0, 8).join(' ');
  if (chords.length === 0) found['no-chords'] = '';
  if (ODD_TITLE.test(row.title) || row.title.length > 70 || !/[A-Za-z\u00C0-\u024F]{3}/.test(row.title)) found['odd-title'] = row.title;
  if (!row.artist || row.artist === 'Unknown') found['no-artist'] = '';
  if (!row.songKey && chords.length > 0) found['no-key'] = '';
  return found;
}

const cache = new Map();
// One song's findings, kept while the song is as it was: a change anywhere re-reads only that song,
// not the whole library (a full pass is a quarter of a second, and the header asks on every page).
const analysed = new Map();

function scan(userId) {
  const sig = prepared('SELECT COUNT(*) AS n, COALESCE(MAX(updated_at), 0) AS m, COALESCE(SUM(LENGTH(body)), 0) AS l FROM songs WHERE user_id = ?').get(userId);
  const key = `${sig.n}:${sig.m}:${sig.l}`;
  const hit = cache.get(userId);
  if (hit && hit.key === key) return hit.rows;
  const ok = new Set(prepared('SELECT song_id FROM review_ok WHERE user_id = ?').all(userId).map((r) => r.song_id));
  const rows = [];
  for (const row of prepared('SELECT id, title, artist, song_key AS songKey, updated_at AS at, LENGTH(body) AS len, body FROM songs WHERE user_id = ?').all(userId)) {
    const memo = `${userId}:${row.id}`;
    const kept = analysed.get(memo);
    const stamp = `${row.at}:${row.len}:${row.title}:${row.artist}:${row.songKey}`;
    const issues = kept && kept.stamp === stamp ? kept.issues : analyse(row);
    if (!kept || kept.stamp !== stamp) analysed.set(memo, { stamp, issues });
    if (Object.keys(issues).length) rows.push({ id: row.id, title: row.title, artist: row.artist, songKey: row.songKey, issues, reviewed: ok.has(row.id) });
  }
  cache.set(userId, { key, rows });
  return rows;
}

const rows = (userId) => {
  const ok = new Set(prepared('SELECT song_id FROM review_ok WHERE user_id = ?').all(userId).map((r) => r.song_id));
  return scan(userId).map((r) => ({ ...r, reviewed: ok.has(r.id) }));
};

/** Counts per issue (not counting songs already marked as fine) and the list for one issue. */
export function reviewSummary(userId, issue = null, limit = 60, offset = 0) {
  const all = rows(userId).filter((r) => !r.reviewed);
  const counts = Object.fromEntries(Object.keys(ISSUES).map((k) => [k, all.filter((r) => k in r.issues).length]));
  const list = issue ? all.filter((r) => issue in r.issues).map((r) => ({ id: r.id, title: r.title, artist: r.artist, songKey: r.songKey, detail: r.issues[issue] })) : [];
  return { counts, total: issue ? list.length : null, items: list.slice(offset, offset + limit) };
}

/** How many songs have an issue worth a look (no key alone does not count). */
export function reviewCount(userId) {
  return rows(userId).filter((r) => !r.reviewed && Object.keys(r.issues).some((k) => k !== 'no-key' && k !== 'no-artist')).length;
}

export function markReviewed(userId, ids) {
  for (const id of ids) {
    if (prepared('SELECT 1 FROM songs WHERE id = ? AND user_id = ?').get(Number(id), userId)) {
      prepared('INSERT OR IGNORE INTO review_ok (song_id, user_id) VALUES (?, ?)').run(Number(id), userId);
    }
  }
}

/** Fixes title, artist and key of one song without touching the sheet. Returns an error message or null. */
export function quickFix(userId, id, { title, artist, songKey }) {
  const song = prepared('SELECT title, artist, song_key AS songKey FROM songs WHERE id = ? AND user_id = ?').get(Number(id), userId);
  if (!song) return 'That song is gone.';
  const next = {};
  if (title !== undefined) {
    next.title = String(title).trim().slice(0, 200);
    if (!next.title) return 'The title cannot be empty.';
  }
  if (artist !== undefined) next.artist = String(artist).trim().slice(0, 120) || 'Unknown';
  if (songKey !== undefined) {
    const key = normaliseKey(songKey);
    if (key === null) return 'Key must be a note from A to G, optionally with # or b and m for minor.';
    next.songKey = key === '' ? null : key;
  }
  recordHistory(userId, id, next);
  const merged = { ...song, ...next };
  // A new title deserves a new look-up of its artist.
  if (next.title && next.title !== song.title) prepared('DELETE FROM artist_checks WHERE song_id = ? AND user_id = ?').run(Number(id), userId);
  prepared('UPDATE songs SET title = ?, artist = ?, song_key = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(merged.title, merged.artist, merged.songKey, Date.now(), Number(id), userId);
  return null;
}
