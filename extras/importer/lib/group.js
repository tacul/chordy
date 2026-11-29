// Agrupa lo leido en canciones: detecta la misma cancion venida de varios archivos, y dentro de
// ella las versiones de verdad (transpuestas, o marcadas con tono/capo en el nombre).
import { fold } from './text.js';
import { parseChord, pitchOf, tokenizeSheet } from './chordy.js';

// Clave de titulo tolerante: "camino2t" = "camino", "Pomenia" = "Pomeña", "Gipsy" = "Gypsy",
// "Fragment" = "Fragments".
export function titleKey(t) {
  const base = fold(t);
  const k = base
    .replace(/\s*\d+[a-z]{0,2}$/, '')
    .replace(/ni([aeiou])/g, 'n$1')
    .replace(/y/g, 'i')
    .split(' ')
    .map((w) => (w.length > 3 ? w.replace(/s$/, '') : w))
    .join(' ')
    .trim();
  return k || base;
}

function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

export function similarTitle(a, b) {
  const ka = titleKey(a);
  const kb = titleKey(b);
  if (ka === kb) return true;
  const [s, l] = ka.length <= kb.length ? [ka, kb] : [kb, ka];
  if (s.length >= 5 && l.startsWith(`${s} `)) return true; // "Runaway" / "Runaway U I"
  return Math.min(ka.length, kb.length) >= 6 && lev(ka, kb) <= 1; // "Mirta" / "Marta"
}

const STOP = new Set(['band', 'banda', 'grupo', 'feat', 'socios', 'desierto', 'redonditos', 'ricota', 'with', 'and']);
export function sameArtist(a, b) {
  if (!a || !b) return true;
  if (fold(a) === fold(b)) return true;
  const ta = new Set(fold(a).split(' ').filter((w) => w.length >= 4 && !STOP.has(w)));
  return fold(b).split(' ').some((w) => ta.has(w));
}

function lyricWords(body) {
  const words = new Set();
  for (const t of tokenizeSheet(body)) {
    if (t.type !== 'lyrics') continue;
    for (const w of fold(t.text).split(' ')) if (w.length >= 3) words.add(w);
  }
  return words;
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  return inter / (a.size + b.size - inter);
}

function chordSet(chords) {
  const out = [];
  for (const c of chords) {
    const p = parseChord(c);
    if (!p) continue;
    out.push({ pc: pitchOf(p.root), q: /^(m(?!aj)|min|-)/.test(p.suffix) ? 'm' : /dim|°|m7b5/.test(p.suffix) ? 'd' : 'M' });
  }
  return out;
}

// La mejor transposicion entre dos juegos de acordes: { k, j } (semitonos, parecido 0..1).
export function bestShift(ca, cb) {
  const b = new Set(cb.map((c) => `${c.pc}${c.q}`));
  let best = { k: 0, j: -1 };
  for (let k = 0; k < 12; k++) {
    const a = new Set(ca.map((c) => `${(c.pc + k) % 12}${c.q}`));
    const j = jaccard(a, b);
    if (j > best.j + 1e-9) best = { k, j };
  }
  const a0 = new Set(ca.map((c) => `${c.pc}${c.q}`));
  return { ...best, j0: jaccard(a0, b) };
}

function profile(r) {
  r._lyrics ??= lyricWords(r.result.body);
  r._chords ??= chordSet(r.result.stats.chords);
  return r;
}

// Misma cancion: letra parecida; si casi no hay letra, acordes parecidos (en algun tono).
export function sameSong(x, y) {
  profile(x);
  profile(y);
  if (x._lyrics.size >= 12 && y._lyrics.size >= 12) return jaccard(x._lyrics, y._lyrics) >= 0.3;
  if (x._chords.length && y._chords.length) return bestShift(x._chords, y._chords).j >= 0.5;
  return true;
}

/**
 * @param items  elementos ya convertidos, con .result, .confidence, .variant, .quality
 * @returns lista de canciones: { title, artist, versions: [{ main, dups: [], suffix }] , warnings }
 */
const SPELL = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
function shiftKey(key, k) {
  const p = parseChord(key.replace(/m$/, '') || key);
  if (!p) return null;
  return SPELL[(((pitchOf(p.root) + k) % 12) + 12) % 12] + (key.endsWith('m') ? 'm' : '');
}

// Para elegir el nombre: a igual confianza, el que tiene tildes y eñes bien escritas.
const richness = (s) => (String(s ?? '').match(/[^\x00-\x7f]/g) || []).length;

export function groupSongs(items) {
  const songs = [];
  const ordered = [...items].sort((x, y) => y.confidence - x.confidence || Boolean(y.result.meta.artist) - Boolean(x.result.meta.artist) || richness(y.result.meta.title) - richness(x.result.meta.title) || y.quality - x.quality);
  for (const r of ordered) {
    const m = r.result.meta;
    // Mismo titulo y mismo artista (los dos conocidos) es la misma cancion aunque el arreglo
    // sea otro; si falta el artista o el titulo es parecido, se exige que la letra coincida.
    const exact = (s) => titleKey(s.title) === titleKey(m.title) && s.artist && m.artist && fold(s.artist) === fold(m.artist);
    const home = songs.find((s) => exact(s) || (similarTitle(s.title, m.title) && sameArtist(s.artist, m.artist) && s.members.some((o) => sameSong(o, r))));
    if (home) {
      home.members.push(r);
      if (!home.artist && m.artist) home.artist = m.artist;
      // Mismo nombre pero mejor escrito ("Santiaguenio" -> "Santiagueño").
      if (r.confidence >= home.confidence && titleKey(m.title) === titleKey(home.title) && richness(m.title) > richness(home.title)) home.title = m.title;
    } else songs.push({ title: m.title, artist: m.artist, members: [r], confidence: r.confidence });
  }

  for (const s of songs) {
    // Versiones: la mejor de cada tono; lo demas son copias.
    const members = [...s.members].sort((x, y) => y.quality - x.quality);
    const versions = [];
    for (const r of members) {
      profile(r);
      const explicitKey = r.variant?.songKey ?? null;
      const target = versions.find((v) => {
        if (explicitKey && v.explicit && explicitKey !== v.key) return false;
        if (v.main.variant?.capo && r.variant?.capo && v.main.variant.capo !== r.variant.capo) return false;
        if (!r._chords.length || !v.main._chords.length) return true;
        const sh = bestShift(r._chords, v.main._chords);
        // Si con otra transposicion encaja mucho mejor, es otra version.
        return !(sh.k !== 0 && sh.j >= 0.6 && sh.j > sh.j0 + 0.2);
      });
      if (target) target.dups.push(r);
      else {
        // Tono de la version: el explicito, el propio, o el de la principal corrido.
        let key = explicitKey ?? r.result.meta.songKey ?? null;
        if (!key && versions[0]?.key && r._chords.length && versions[0].main._chords.length) {
          const sh = bestShift(r._chords, versions[0].main._chords);
          key = shiftKey(versions[0].key, -sh.k);
        }
        versions.push({ main: r, dups: [], key, explicit: Boolean(explicitKey) });
      }
    }
    s.versions = versions;
  }

  // Dos canciones distintas con el mismo titulo: la segunda lleva un numero.
  const byTitle = new Map();
  for (const s of songs) {
    const k = `${titleKey(s.title)}|${fold(s.artist)}`;
    const n = (byTitle.get(k) ?? 0) + 1;
    byTitle.set(k, n);
    s.collision = n > 1 ? n : 0;
  }
  return songs;
}
