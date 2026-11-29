import { prepared } from './db.js';
import { lyricWords } from './lyrics-search.js';
import { getSetting } from './settings.js';

// Finds the artist of a song from the open LRCLIB lyrics service (https://lrclib.net).
//
// What leaves this machine: the song's title, cleaned of "Crd", "Tab" and capo notes. Never the
// lyrics, never the file or any account data. The lyrics are compared here, on this machine,
// against the candidates the service returns. Nothing is applied by this module: it only proposes.

const ENDPOINT = 'https://lrclib.net/api/search';
const UA = 'chordy-fork/1.0 (https://github.com/meceware/chordy)';
const MIN_GAP_MS = 1100;
let lastCall = 0;

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Songs whose artist is missing or looks wrong (a file-name leftover, "Surname, Name", a site). */
export function weirdArtist(artist) {
  if (!artist || artist === 'Unknown') return true;
  return /\b(crd|tab|chords?|acordes?|cifra|www|pdf|doc|txt)\b|\.com|https?:|_|^\d+$|-{4,}|\|/i.test(artist) || /^[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+,\s*[A-ZÁÉÍÓÚÑ][\wáéíóúñ]+$/.test(artist.trim());
}

export function cleanTitle(title) {
  let t = String(title ?? '');
  for (let i = 0; i < 3; i += 1) t = t.replace(/\s*\((?:en [^)]*|version \d+|versi[oó]n \d+|copia \d+|capo \d+|\d+)\)\s*$/i, '');
  t = t.replace(/\b(crd|tab|tabs|chords?|acordes?|cifra|letra)\.?\s*$/i, '').replace(/[_]+/g, ' ');
  // "Artist -Title": the part after the dash is the title.
  const dash = t.match(/^[^-]{2,40}\s-\s*(.{3,})$/);
  if (dash) t = dash[1];
  return t.replace(/\s+/g, ' ').trim();
}

export function candidates(userId, limit = 2000) {
  return prepared('SELECT id, title, artist FROM songs WHERE user_id = ? ORDER BY title COLLATE NOCASE').all(userId)
    .filter((s) => weirdArtist(s.artist)).slice(0, limit);
}

async function search(title) {
  const wait = lastCall + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
  const response = await fetch(`${ENDPOINT}?track_name=${encodeURIComponent(title)}`, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`service answered ${response.status}`);
  return response.json();
}

/** Containment of our lyric words in theirs: 1 means every word of ours is in the candidate. */
export function similarity(ours, theirsText) {
  if (ours.size < 12) return 0;
  const theirs = new Set(fold(theirsText).split(' ').filter((w) => w.length >= 3));
  let shared = 0;
  for (const w of ours) if (theirs.has(w)) shared += 1;
  return shared / ours.size;
}

/** Pure part of the decision, testable without the network: pick the proposal from candidates. */
export function pickProposal(ours, results) {
  const scored = (results ?? [])
    .filter((r) => r?.artistName && (r.plainLyrics || r.syncedLyrics))
    .map((r) => ({ artist: String(r.artistName).trim(), track: r.trackName, score: similarity(ours, r.plainLyrics || String(r.syncedLyrics).replace(/\[[^\]]*\]/g, ' ')) }))
    .filter((r) => r.score >= 0.6)
    .sort((a, b) => b.score - a.score);
  if (scored.length === 0) return null;
  const best = scored[0];
  const alternatives = [...new Map(scored.filter((r) => fold(r.artist) !== fold(best.artist) && best.score - r.score <= 0.1).map((r) => [fold(r.artist), r.artist])).values()].slice(0, 4);
  return { artist: best.artist, track: best.track, score: Math.round(best.score * 100) / 100, alternatives, ambiguous: alternatives.length > 0 };
}

export async function lookupArtist(userId, songId, { force = false } = {}) {
  if (!getSetting(userId, 'lrclib.enabled')) return { status: 'error', message: 'LRCLIB is turned off in Settings.' };
  const song = prepared('SELECT id, title, artist, body FROM songs WHERE id = ? AND user_id = ?').get(Number(songId), userId);
  if (!song) return { status: 'error', message: 'That song is gone.' };

  if (!force) {
    const cached = prepared('SELECT status, result FROM artist_checks WHERE song_id = ? AND user_id = ?').get(song.id, userId);
    if (cached && cached.status !== 'error') return { status: cached.status, proposal: cached.result ? JSON.parse(cached.result) : null, cached: true };
  }

  const title = cleanTitle(song.title);
  if (title.length < 2) return { status: 'none', proposal: null };
  try {
    const proposal = pickProposal(lyricWords(song.body), await search(title));
    const status = proposal ? 'found' : 'none';
    prepared('INSERT OR REPLACE INTO artist_checks (song_id, user_id, status, result) VALUES (?, ?, ?, ?)').run(song.id, userId, status, proposal ? JSON.stringify(proposal) : null);
    return { status, proposal };
  } catch (error) {
    // Not stored: "unavailable" must not look like "checked, nothing found".
    return { status: 'error', message: `The lyrics service is not available right now (${error.message}). Try again later.` };
  }
}
