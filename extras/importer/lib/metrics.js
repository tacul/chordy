// Anchos aproximados de caracteres (milesimas de em) para las fuentes proporcionales comunes.
// Sirven para saber en que posicion horizontal caia cada acorde en el Word original, cuando el
// autor alineo los acordes "a ojo" con una fuente que no es de ancho fijo.
import { stripAccents } from './text.js';

const HELVETICA = {
  ' ': 278, a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222, k: 500, l: 222, m: 833,
  n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556, M: 833, N: 722,
  O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  0: 556, 1: 556, 2: 556, 3: 556, 4: 556, 5: 556, 6: 556, 7: 556, 8: 556, 9: 556,
  '.': 278, ',': 278, ':': 278, ';': 278, "'": 191, '"': 355, '-': 333, '(': 333, ')': 333, '!': 278, '?': 556,
  '/': 278, '#': 556, '[': 278, ']': 278, '|': 260, '¿': 611, '¡': 333, '´': 333, '`': 333, '*': 389, '+': 584,
};

const CALIBRI = {
  ' ': 226, a: 479, b: 525, c: 423, d: 525, e: 498, f: 305, g: 471, h: 525, i: 229, j: 239, k: 455, l: 229, m: 799,
  n: 525, o: 527, p: 525, q: 525, r: 349, s: 391, t: 335, u: 525, v: 452, w: 715, x: 433, y: 453, z: 395,
  A: 579, B: 544, C: 533, D: 615, E: 488, F: 459, G: 631, H: 623, I: 252, J: 319, K: 520, L: 420, M: 855, N: 646,
  O: 662, P: 517, Q: 673, R: 543, S: 459, T: 487, U: 642, V: 567, W: 890, X: 519, Y: 487, Z: 468,
  0: 507, 1: 507, 2: 507, 3: 507, 4: 507, 5: 507, 6: 507, 7: 507, 8: 507, 9: 507,
  '.': 252, ',': 250, ':': 268, ';': 268, "'": 221, '"': 401, '-': 306, '(': 303, ')': 303, '!': 326, '?': 463,
  '/': 386, '#': 498, '[': 307, ']': 307, '|': 460, '¿': 463, '¡': 326, '´': 300, '`': 300, '*': 498, '+': 498,
};

const TIMES = {
  ' ': 250, a: 444, b: 500, c: 444, d: 500, e: 444, f: 333, g: 500, h: 500, i: 278, j: 278, k: 500, l: 278, m: 778,
  n: 500, o: 500, p: 500, q: 500, r: 333, s: 389, t: 278, u: 500, v: 500, w: 722, x: 500, y: 500, z: 444,
  A: 722, B: 667, C: 667, D: 722, E: 611, F: 556, G: 722, H: 722, I: 333, J: 389, K: 722, L: 611, M: 889, N: 722,
  O: 722, P: 556, Q: 722, R: 667, S: 556, T: 611, U: 722, V: 722, W: 944, X: 722, Y: 722, Z: 611,
  0: 500, 1: 500, 2: 500, 3: 500, 4: 500, 5: 500, 6: 500, 7: 500, 8: 500, 9: 500,
  '.': 250, ',': 250, ':': 278, ';': 278, "'": 180, '"': 408, '-': 333, '(': 333, ')': 333, '!': 333, '?': 444,
  '/': 278, '#': 500, '[': 333, ']': 333, '|': 200, '¿': 444, '¡': 333, '´': 333, '`': 333, '*': 500, '+': 564,
};

function scaled(base, factor, space) {
  const out = {};
  for (const [k, v] of Object.entries(base)) out[k] = Math.round(v * factor);
  out[' '] = space;
  return out;
}

const TABLES = {
  helvetica: HELVETICA,
  calibri: CALIBRI,
  times: TIMES,
  verdana: scaled(HELVETICA, 1.1, 352),
  trebuchet: scaled(HELVETICA, 0.97, 301),
  georgia: scaled(TIMES, 1.08, 241),
};

const MONO = /courier|mono|consol|lucida console|lucida sans typewriter|monaco|menlo|fixedsys|terminal|andale|inherit/i;

export function familyOf(fontName) {
  const f = (fontName || '').toLowerCase();
  if (!f || MONO.test(f)) return 'mono';
  if (f.includes('calibri') || f.includes('carlito') || f.includes('aptos')) return 'calibri';
  if (f.includes('times') || f.includes('cambria') || f.includes('garamond') || f.includes('book antiqua')) return 'times';
  if (f.includes('georgia')) return 'georgia';
  if (f.includes('verdana') || f.includes('tahoma')) return 'verdana';
  if (f.includes('trebuchet')) return 'trebuchet';
  return 'helvetica';
}

// Ancho en milesimas de em.
export function charWidth(family, ch) {
  if (family === 'mono') return 600;
  const table = TABLES[family] ?? HELVETICA;
  if (table[ch] !== undefined) return table[ch];
  const base = stripAccents(ch);
  if (table[base] !== undefined) return table[base];
  return ch === ch.toUpperCase() ? 667 : 520;
}
