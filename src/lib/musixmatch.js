import { tokenizeSheet } from './sheet/tokenize.js';

// Searches Musixmatch (https://docs.musixmatch.com) for the song a few words of lyrics belong to.
//
// What leaves this machine: 4–6 consecutive words of one lyric line (twice, from two different
// lines), plus your API key. Never the whole lyrics, the title list or anything of yours. The answer
// is title and artist only (lyric bodies are restricted on self-serve plans and are not requested).
// Nothing is applied from here: it only proposes.

const BASE = 'https://api.musixmatch.com/ws/1.1/';
const MIN_GAP_MS = 1100;
let last = 0;

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export class MusixmatchError extends Error {}

/** Up to `count` windows of `size` words, each from a different lyric line (lines with 5+ words, not credits). */
export function lyricWindows(body, count = 2, size = 6) {
  const skip = /^[#*\-=_|]|please note|tabbed|received|from:|date:|subject:|^\W*(band|song|by|artist)\b|@|https?:|www\./i;
  const out = [];
  const seen = new Set();
  for (const line of tokenizeSheet(body ?? '')) {
    if (line.type !== 'lyrics') continue;
    const text = line.text.trim();
    if (skip.test(text) || !/[a-záéíóúñ]{3}/i.test(text)) continue;
    const words = text.replace(/[^\p{L}\p{N}'’\s]/gu, ' ').split(/\s+/).filter(Boolean);
    if (words.length < 5) continue;
    const window = words.slice(0, size).join(' ');
    if (seen.has(fold(window))) continue;
    seen.add(fold(window));
    out.push(window);
    if (out.length >= count) break;
  }
  return out;
}

/** Tracks out of a track.search answer; throws a readable error for the failures that matter. */
export function parseTracks(json) {
  const header = json?.message?.header;
  const code = header?.status_code;
  if (code === 401) throw new MusixmatchError('Musixmatch rejected the key (invalid or not active yet).');
  if (code === 402) throw new MusixmatchError('Musixmatch says the daily limit of this key is used up. Try again tomorrow.');
  if (code === 403) throw new MusixmatchError('Musixmatch refused the request (this key may not be allowed to use lyric search).');
  if (code === 429) throw new MusixmatchError('Musixmatch says too many requests. Wait a minute.');
  if (code !== 200) throw new MusixmatchError(`Musixmatch answered ${code ?? 'nothing usable'}.`);
  const list = json.message.body?.track_list ?? [];
  return list.map(({ track }) => ({ title: track?.track_name ?? '', artist: track?.artist_name ?? '', rating: Number(track?.track_rating ?? 0) })).filter((t) => t.title && t.artist);
}

async function call(method, params, key) {
  const wait = last + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const url = `${BASE}${method}?${new URLSearchParams({ ...params, apikey: key, format: 'json' })}`;
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { Accept: 'application/json' } });
  } catch (error) {
    throw new MusixmatchError(`Musixmatch is not reachable (${error.message}).`);
  }
  return parseTracks(await response.json().catch(() => ({})));
}

export const searchByLyrics = (key, words) => call('track.search', { q_lyrics: words, f_has_lyrics: '1', s_track_rating: 'desc', page_size: '8' }, key);

/** One cheap call to see whether the key works (counts as one request of the plan). */
export async function testKey(key) {
  await call('track.search', { q_track: 'hello', page_size: '1' }, key);
  return true;
}

const bigrams = (s) => {
  const t = fold(s).replace(/ /g, '');
  const out = new Map();
  for (let i = 0; i < t.length - 1; i += 1) out.set(t.slice(i, i + 2), (out.get(t.slice(i, i + 2)) ?? 0) + 1);
  return out;
};

/** 0..1 similarity of two titles (Dice over letter pairs; one containing the other counts as 1). */
export function titleSimilarity(a, b) {
  const x = fold(a);
  const y = fold(b);
  if (!x || !y) return 0;
  if (x === y || (x.length >= 6 && y.includes(x)) || (y.length >= 6 && x.includes(y))) return 1;
  const p = bigrams(a);
  const q = bigrams(b);
  let shared = 0;
  for (const [k, n] of p) shared += Math.min(n, q.get(k) ?? 0);
  const total = [...p.values()].reduce((s, n) => s + n, 0) + [...q.values()].reduce((s, n) => s + n, 0);
  return total ? (2 * shared) / total : 0;
}

/**
 * `perWindow`: the track list each lyric window returned. A song is proposed when it comes back for
 * two different windows, or when its title is (nearly) ours. It is `confident` (ticked by default)
 * when both hold. Anything weaker is not proposed: a few common words match many songs.
 */
export function pickCandidate(ourTitle, perWindow) {
  const seen = new Map();
  perWindow.forEach((tracks, i) => {
    for (const t of tracks) {
      const id = `${fold(t.artist)}|${fold(t.title)}`;
      const entry = seen.get(id) ?? { ...t, windows: new Set(), sim: titleSimilarity(ourTitle, t.title) };
      entry.windows.add(i);
      seen.set(id, entry);
    }
  });
  const ranked = [...seen.values()]
    .map((e) => ({ ...e, agreement: e.windows.size, titleMatch: e.sim >= 0.8 }))
    .filter((e) => e.agreement >= 2 || e.titleMatch)
    .sort((a, b) => Number(b.agreement >= 2 && b.titleMatch) - Number(a.agreement >= 2 && a.titleMatch) || b.agreement - a.agreement || b.sim - a.sim || b.rating - a.rating);
  if (!ranked.length) return null;
  const best = ranked[0];
  const alternatives = [...new Map(ranked.slice(1).filter((e) => fold(e.artist) !== fold(best.artist)).map((e) => [fold(e.artist), e.artist])).values()].slice(0, 4);
  return { artist: best.artist, track: best.title, score: null, source: 'lyrics', confident: best.agreement >= 2 && best.titleMatch, alternatives, ambiguous: false };
}
