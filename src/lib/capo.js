import { parseChord, transposeName } from './chords/parse.js';

// A capo suggestion that stays out of the way: it only speaks when the chords as written are mostly
// barre chords and a capo would turn most of them into open shapes.

const OPEN_MAJOR = new Set(['C', 'D', 'E', 'G', 'A']);
const OPEN_MINOR = new Set(['A', 'D', 'E']);
const MAJOR_SUFFIXES = new Set(['', '7', 'maj7', 'M7', 'sus2', 'sus4', 'add9', '6', '5', '9']);
const MINOR_SUFFIXES = new Set(['m', 'min', '-', 'm7', 'min7', 'm6', 'madd9']);

/** Whether a chord is a comfortable open shape (C, A, G, E, D, Am, Em, Dm, E7, B7 and their kin). */
export function isOpenShape(name) {
  const chord = parseChord(name);
  if (!chord) return false;
  // Power chords are two-note shapes that move anywhere on the neck: a capo gains nothing.
  if (chord.suffix === '5') return true;
  if (chord.root === 'B' && (chord.suffix === '7' || chord.suffix === '')) return chord.suffix === '7';
  if (MINOR_SUFFIXES.has(chord.suffix)) return OPEN_MINOR.has(chord.root);
  if (MAJOR_SUFFIXES.has(chord.suffix)) return OPEN_MAJOR.has(chord.root);
  return false;
}

export function openRatio(chords) {
  const known = chords.filter((c) => parseChord(c));
  if (known.length === 0) return 0;
  return known.filter(isOpenShape).length / known.length;
}

/**
 * `chords`: the chord names as they are shown now. `room`: how many semitones further down the
 * song may still be transposed. Returns { capo, shapes, ratio, base } or null when nothing is worth
 * saying: at least 25 points better, at least 75% open, and the current ratio under 70%.
 */
export function suggestCapo(chords, room = 6) {
  if (chords.length < 3) return null;
  const base = openRatio(chords);
  if (base >= 0.7) return null;

  let best = null;
  for (let capo = 1; capo <= Math.min(7, room); capo += 1) {
    const shapes = chords.map((c) => transposeName(c, -capo));
    const ratio = openRatio(shapes);
    // A lower capo wins unless a higher one is clearly better.
    if (!best || ratio > best.ratio + 0.05) best = { capo, ratio, shapes };
  }
  if (!best || best.ratio < 0.75 || best.ratio - base < 0.25) return null;
  return { capo: best.capo, ratio: best.ratio, base, shapes: best.shapes };
}
