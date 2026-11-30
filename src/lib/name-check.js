// Compares what a song is called in the library with what the lyric search says it is, and turns the
// difference into proposed changes (artist, title) for a person to accept. Pure functions: the
// network lives in lyric-search.js and the server actions.

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const squash = (s) => fold(s).replace(/ /g, '');

/** "Heart Shaped Box (en Dm, capo 3)" -> { base: "Heart Shaped Box", suffix: " (en Dm, capo 3)" }. */
export function splitSuffix(title) {
  const m = String(title ?? '').match(/^(.*?)((?:\s*\((?:en [^)]*|version \d+|versi[oó]n \d+|copia \d+|capo \d+|\d+)\))+)\s*$/i);
  return m ? { base: m[1].trim(), suffix: m[2].replace(/^\s*/, ' ') } : { base: String(title ?? '').trim(), suffix: '' };
}

/** Genius titles minus the noise of editions: "Roxanne - Remastered", "Gira y gira (Live)". */
export function cleanGeniusTitle(title) {
  return String(title ?? '')
    .replace(/\s*[-–—(\[]\s*(?:live|en vivo|remaster(?:ed)?|\d{4} remaster|acoustic|ac[uú]stico|bonus|demo|version|versi[oó]n|mono|stereo)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const knownArtist = (a) => Boolean(a) && a !== 'Unknown';

/** Same artist, allowing "Bunbury" vs "Enrique Bunbury" and accents/capitals. */
export function sameArtistLoose(a, b) {
  const x = fold(a);
  const y = fold(b);
  return Boolean(x) && Boolean(y) && (x === y || x.includes(y) || y.includes(x));
}

/**
 * `proposal`: what pickCandidate returned for the song. Returns null when nothing should change, else
 * { artist?: { from, to, kind }, title?: { from, to, kind } } where kind is
 *   artist: "missing" (none now) | "different" (the library says someone else, and Genius is sure)
 *   title:  "format" (same letters: spaces, accents, capitals) | "rename" (a different title)
 */
export function classifyNames(song, proposal) {
  if (!proposal) return null;
  const out = {};

  const names = [proposal.artist, ...(proposal.alternatives ?? [])];
  if (!knownArtist(song.artist)) out.artist = { from: 'Unknown', to: proposal.artist, kind: 'missing' };
  else if (proposal.confident && !names.some((n) => sameArtistLoose(song.artist, n))) out.artist = { from: song.artist, to: proposal.artist, kind: 'different' };

  const { base, suffix } = splitSuffix(song.title);
  const theirs = cleanGeniusTitle(proposal.track);
  if (theirs && base !== theirs) {
    if (squash(base) === squash(theirs)) out.title = { from: song.title, to: `${theirs}${suffix}`, kind: 'format' };
    else if ((proposal.agreement ?? 0) >= 2) out.title = { from: song.title, to: `${theirs}${suffix}`, kind: 'rename' };
  }
  return Object.keys(out).length ? out : null;
}
