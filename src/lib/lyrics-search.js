import { prepared } from './db.js';
import { tokenizeSheet } from './sheet/tokenize.js';

// Search inside the lyrics (not the chords). The index lives in memory, per user, and is rebuilt
// when the number of songs, the latest edit or the total size of the sheets changes.

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const indexes = new Map();

function signature(userId) {
  const r = prepared('SELECT COUNT(*) AS n, COALESCE(MAX(updated_at), 0) AS m, COALESCE(SUM(LENGTH(body)), 0) AS l FROM songs WHERE user_id = ?').get(userId);
  return `${r.n}:${r.m}:${r.l}`;
}

function build(userId) {
  const rows = prepared('SELECT id, title, artist, song_key AS songKey, body FROM songs WHERE user_id = ?').all(userId);
  return rows.map((row) => {
    const lines = tokenizeSheet(row.body)
      .filter((l) => l.type === 'lyrics' && l.text.trim())
      .map((l) => ({ raw: l.text.trim(), folded: fold(l.text) }));
    return { id: row.id, title: row.title, artist: row.artist, songKey: row.songKey, lines, text: lines.map((l) => l.folded).join(' ') };
  });
}

export function lyricsIndex(userId) {
  const sig = signature(userId);
  const hit = indexes.get(userId);
  if (hit && hit.sig === sig) return hit.songs;
  const songs = build(userId);
  indexes.set(userId, { sig, songs });
  return songs;
}

/** Songs whose lyrics contain the words (all of them), best first: the exact phrase beats loose words. */
export function searchLyrics(userId, query, limit = 30) {
  const words = fold(query).split(' ').filter((w) => w.length >= 2);
  const phrase = words.join(' ');
  if (phrase.length < 4 || !words.some((w) => w.length >= 3)) return [];

  const hits = [];
  for (const song of lyricsIndex(userId)) {
    const exact = song.text.includes(phrase);
    if (!exact && !words.every((w) => song.text.includes(w))) continue;
    const line = (exact && song.lines.find((l) => l.folded.includes(phrase))) || song.lines.find((l) => words.some((w) => l.folded.includes(w)));
    hits.push({ id: song.id, title: song.title, artist: song.artist, songKey: song.songKey, snippet: line?.raw.slice(0, 140) ?? '', score: exact ? 2 : 1 });
  }
  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit);
}

/** The words of a song's lyrics (folded, 3+ letters), for comparing against another text. */
export function lyricWords(body) {
  const text = fold(tokenizeSheet(body).filter((l) => l.type === 'lyrics').map((l) => l.text).join(' '));
  return new Set(text.split(' ').filter((w) => w.length >= 3));
}
