import { tokenizeSheet } from './sheet/tokenize.js';

// Finds the song a few words of lyrics belong to, using the Genius API (https://docs.genius.com).
//
// What leaves this machine: 4–6 consecutive words of one lyric line (twice, from two different
// lines), plus your own free client access token. Never the whole lyrics, your list of songs or the
// files. The answer is title and artist; nothing is applied from here: it only proposes.

const BASE = 'https://api.genius.com/';
const UA = 'chordy-fork/1.0 (https://github.com/meceware/chordy)';
const MIN_GAP_MS = 1100;
let last = 0;

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export class LyricSearchError extends Error {}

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

/** Songs out of a Genius /search answer; throws a readable error for the failures that matter. */
export function parseHits(json, status = 200) {
  const code = json?.meta?.status ?? status;
  if (code === 401) throw new LyricSearchError('Genius rejected the token (wrong, or not a Client Access Token).');
  if (code === 403) throw new LyricSearchError('Genius refused the request (the token may be revoked).');
  if (code === 429) throw new LyricSearchError('Genius says too many requests. Wait a few minutes.');
  if (code !== 200) throw new LyricSearchError(`Genius answered ${code ?? 'nothing usable'}.`);
  const hits = json?.response?.hits ?? [];
  return hits
    .filter((h) => h.type === 'song' && h.result?.title)
    .map((h, i) => ({ title: h.result.title, artist: h.result.primary_artist?.name || h.result.artist_names || '', rating: 100 - i, snippet: h.highlights?.[0]?.value ?? '' }))
    .filter((t) => t.artist);
}

async function call(path, params, key) {
  const wait = last + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  let response;
  try {
    response = await fetch(`${BASE}${path}?${new URLSearchParams(params)}`, {
      signal: AbortSignal.timeout(15_000),
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', 'User-Agent': UA },
    });
  } catch (error) {
    throw new LyricSearchError(`Genius is not reachable (${error.message}).`);
  }
  return parseHits(await response.json().catch(() => ({})), response.status);
}

export const searchByLyrics = (key, words) => call('search', { q: words, per_page: '8' }, key);

/**
 * Tries the token with a line of a very famous song whose title does not contain it. Returns
 * { works: true, finds: boolean }: `works` means the token is accepted; `finds` whether the search
 * really found the song from its lyrics (if not, this option cannot help).
 */
export async function testToken(key) {
  const tracks = await searchByLyrics(key, 'is this the real life is this just fantasy');
  return { works: true, finds: tracks.some((t) => /bohemian/i.test(t.title)) };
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
 * `perWindow`: the songs each lyric window returned. A song is proposed when it comes back for two
 * different windows, or when its title is (nearly) ours. It is `confident` (ticked by default) when
 * both hold. Anything weaker is not proposed: a few common words match many songs.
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
  return { artist: best.artist, track: best.title, score: null, source: 'lyrics', confident: best.agreement >= 2 && best.titleMatch, agreement: best.agreement, similarity: Math.round(best.sim * 100) / 100, alternatives, ambiguous: false };
}
