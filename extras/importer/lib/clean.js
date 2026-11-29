// Limpieza "inteligente": de cualquier texto con acordes a una hoja prolija en el formato de Chordy
// (acordes arriba de la letra, secciones entre corchetes, acordes en notacion americana).
import { isChord, parseChord, pitchOf, normaliseKey, chordproToText, detectFormat, tokenizeSheet, sheetChords, unrecognisedCount } from './chordy.js';
import { fold, normaliseChars, stripAccents, tidyCase } from './text.js';

// ---------------------------------------------------------------------------------------------
// Acordes
// ---------------------------------------------------------------------------------------------

const LATIN = { do: 'C', re: 'D', mi: 'E', fa: 'F', sol: 'G', la: 'A', si: 'B' };
const LATIN_ROOT = /^(do|re|mi|fa|sol|la|si)([#b]?)(.*)$/i;
const AMERICAN_ROOT = /^([A-Ga-g])([#b]?)(.*)$/;

// Sufijos que se escriben de otra forma en castellano/portugues o en otros cancioneros.
const SUFFIX_MAP = new Map(Object.entries({
  '7M': 'maj7', '7+': 'aug7', 'M7+': 'maj7#5', 'maj7+': 'maj7#5', 'Maj7': 'maj7', 'Maj': 'maj', 'MAJ7': 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7',
  'm7M': 'mmaj7', 'm(maj7)': 'mmaj7', 'm(7M)': 'mmaj7', 'mM7': 'mM7', 'min(maj7)': 'mmaj7', 'mi': 'm', 'mi7': 'm7', 'menor': 'm', 'men': 'm',
  'º': 'dim', '°': 'dim', 'o': 'dim', 'dis': 'dim', 'º7': 'dim7', 'o7': 'dim7', '°7': 'dim7',
  'ø': 'm7b5', 'ø7': 'm7b5', 'm7(b5)': 'm7b5', 'm7-5': 'm7b5', 'm7(5-)': 'm7b5', 'm7/5-': 'm7b5', 'm7(-5)': 'm7b5', '7(b5)': '7b5', '7(-5)': '7b5',
  '(9)': 'add9', '(add9)': 'add9', 'add2': 'add9', '(2)': 'add9', 'm(9)': 'madd9', 'm(add9)': 'madd9', 'madd2': 'madd9',
  '7(9)': '9', '7/9': '9', '79': '9', '7(b9)': '7b9', '7(9-)': '7b9', '7(-9)': '7b9', '7(#9)': '7#9', '7(9+)': '7#9', '7(+9)': '7#9',
  '7(13)': '13', '7(11)': '11', '7(#11)': '9#11', 'maj7(9)': 'maj9', '7M(9)': 'maj9', 'M7(9)': 'maj9', 'm7(9)': 'm9', 'm7/9': 'm9', 'm7(11)': 'm11',
  '7(4)': '7sus4', '7/4': '7sus4', '74': '7sus4', '7sus': '7sus', '(4)': 'sus4', 'sus4': 'sus4',
  '6(9)': '69', '6/9': '6/9', '6/9)': '6/9', 'm6(9)': 'm69', 'aum': 'aug', '(#5)': 'aug', '5+': 'aug', '+5': 'aug', '(+)': 'aug',
  'M': 'M', 'mayor': '', 'may': '',
  'm(b5)': 'dim', 'mb5': 'dim', 'm-5': 'dim', 'm°': 'dim', 'mº': 'dim', 'm(-5)': 'dim', '(b5)': 'dim',
  'm7+9': 'm9', '7+9': '7#9', 'M7+9': 'maj9', 'maj7+9': 'maj9', '9sus': '9', '9sus4': '9', '7add5': '7', 'add5': '', '8': '', '3': '',
  'mdim7': 'dim7', 'mdim': 'dim', '6sus4': '6', '6sus2': '6', 'm7(b13)': 'm7', '6#11': '6', 'b6': '', 'mb6': 'm', '5b': '5',
}));

function fixSuffix(suffix) {
  if (suffix === '') return [''];
  const out = [suffix];
  if (SUFFIX_MAP.has(suffix)) out.push(SUFFIX_MAP.get(suffix));
  // Ultimo recurso: sacar los parentesis (m7(b5) -> m7b5, 7(9) se cubre arriba).
  const noParens = suffix.replace(/[()]/g, '');
  if (noParens !== suffix) {
    out.push(noParens);
    if (SUFFIX_MAP.has(noParens)) out.push(SUFFIX_MAP.get(noParens));
  }
  return out;
}

function noteOf(raw, { latin, allowLower, allowLowerLatin }) {
  if (latin) {
    const m = LATIN_ROOT.exec(raw);
    if (!m) return null;
    const [, root, acc, rest] = m;
    const lower = root[0] !== root[0].toUpperCase();
    if (lower && !allowLower && !allowLowerLatin && !(acc || /^(m|7|9|6|4|2|maj|dim|sus|aug|M)/.test(rest))) return null;
    return { note: LATIN[root.toLowerCase()] + acc, rest, latin: true, lower, strong: Boolean(acc) || rest !== '' };
  }
  const m = AMERICAN_ROOT.exec(raw);
  if (!m) return null;
  const [, root, acc, rest] = m;
  if (root !== root.toUpperCase() && !allowLower) return null;
  return { note: root.toUpperCase() + acc, rest, latin: false };
}

/**
 * Lleva un token a un acorde que Chordy entienda, o devuelve null. Acepta notacion latina
 * (Do, Re, Mi...), sufijos alternativos (7M, m7(b5), º...) y bajos (Do/Mi, Am/G).
 */
export function normaliseChord(token, opts = {}) {
  let raw = token.replace(/[´`’']$/, '');
  // "/Am" (algunos cancioneros marcan asi el golpe) y "(Bb5" / "C5)" de grupos opcionales.
  if (raw.length > 1 && raw.startsWith('/')) raw = raw.slice(1);
  if (raw.length > 1 && /^[([]/.test(raw) && !/[)\]]/.test(raw)) raw = raw.slice(1);
  if (raw.length > 1 && /[)\]]$/.test(raw) && !/[([]/.test(raw)) raw = raw.slice(0, -1);
  // Bajo entre parentesis: D(F#) -> D/F#
  raw = raw.replace(/^([A-G][#b]?[^()]*)\(([A-G][#b]?)\)$/, '$1/$2');
  if (/^\([^()]+\)$/.test(raw) && opts.unwrap) raw = raw.slice(1, -1);
  if (isChord(raw) && !opts.latinOnly) return { chord: raw, latin: false, changed: raw !== token };

  for (const latin of opts.latinOnly ? [true] : [false, true]) {
    if (latin && !opts.latin) continue;
    const head = noteOf(raw, { latin, allowLower: opts.allowLower, allowLowerLatin: opts.allowLowerLatin });
    if (!head) continue;
    let rest = head.rest;
    let bass = '';
    const slash = rest.lastIndexOf('/');
    if (slash !== -1) {
      const b = noteOf(rest.slice(slash + 1), { latin, allowLower: true });
      if (b && b.rest === '') {
        bass = '/' + b.note;
        rest = rest.slice(0, slash);
      }
    }
    for (const suffix of fixSuffix(rest)) {
      const candidate = head.note + suffix + bass;
      if (isChord(candidate)) return { chord: candidate, latin, changed: candidate !== token, strong: Boolean(head.strong) };
    }
  }
  // Tiene forma de acorde aunque Chordy no lo conozca (E6sus4, Cmaj7#11): se deja como esta,
  // para que la linea no se tome por letra. Chordy lo cuenta como "no reconocido".
  // Tiene forma de acorde aunque Chordy no lo conozca ("Ddi", "E6sus4"): se lleva al mas cercano
  // que si conozca, porque un solo acorde desconocido hace que Chordy tome la linea entera por letra.
  const shape = /^([A-G][#b]?)((?:maj|min|dim|aug|sus|add|alt|di|m|M|[0-9]|[#b+°º\-()])*)(\/[A-G][#b]?)?$/.exec(raw);
  if (opts.chordish !== false && shape && shape[2] !== '') {
    const [, root, suf, bass = ''] = shape;
    const near = COMPLETIONS.filter((c) => c.startsWith(suf) && isChord(root + c + bass)).sort((a, b) => a.length - b.length)[0];
    let simple = near !== undefined ? root + near + bass : null;
    for (let i = suf.length - 1; !simple && i >= 0; i--) if (isChord(root + suf.slice(0, i) + bass)) simple = root + suf.slice(0, i) + bass;
    if (simple) return { chord: simple, latin: false, changed: true, simplifiedFrom: raw };
  }
  return null;
}

const COMPLETIONS = ['m', '7', 'm7', 'maj7', 'dim', 'dim7', 'sus4', 'sus2', 'add9', 'm7b5', 'aug', 'm9', 'm6', '7sus4', 'maj9', 'mmaj7', 'madd9', '6', '9', '11', '13', '69', '5'];

// Cosas que van en una linea de acordes y no son acordes (repeticiones, compases, flechas...).
const STRUCTURAL = /^(\|{1,2}|:\|{1,2}|\|{1,2}:|%|\/{1,2}|x\d*|\d+x?|x\d+\)?|N\.?C\.?|\(.*\)|\[.*\]|-+|–|—|-*>|=>|→|⇒|\.{2,}|…|\*+|bis|\|+-*)$/i;

function tokensOf(text) {
  const out = [];
  const re = /\S+/g;
  let m;
  while ((m = re.exec(text)) !== null) out.push({ text: m[0], col: m.index });
  return out;
}

/**
 * Decide si una linea es de acordes. Devuelve los tokens con el acorde normalizado, o null.
 * Como en Chordy, se tolera una nota al final ("Am G C F  repetir") si hay al menos dos acordes.
 */
export function classifyChordLine(text, opts = {}) {
  const first = classifyOnce(text, opts);
  if (first || !opts.latin || opts.allowLowerLatin) return first;
  // "sol7   do   mi#7": un acorde latino pelado en minuscula vale si la linea tiene otros claros.
  const again = classifyOnce(text, { ...opts, allowLowerLatin: true });
  return again && again.strongLatin > 0 ? again : null;
}

function classifyOnce(text, opts) {
  const toks = tokensOf(text);
  if (toks.length === 0) return null;
  let chords = 0;
  let latin = 0;
  let strongLatin = 0;
  let unknownChords = 0;
  const out = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    // Coma o guion pegados al acorde ("Am,", "G-")
    const core = t.text.replace(/[,;]$/, '').replace(/^[-–](?=[A-Za-z(])/, '').replace(/(?<=[A-Za-z0-9#)])[-–]$/, '').replace(/^\(([^()\s]+)\)$/, '$1');
    // Parentesis de varias palabras: si adentro hay solo acordes, se sacan los parentesis
    // ("( Em Bm Am Em ) x2"); si hay palabras es una nota ("(strum once)", "(2 veces)").
    if (/^\(/.test(t.text) && !/\)/.test(t.text)) {
      let j = i;
      while (j < toks.length && !/\)/.test(toks[j].text)) j++;
      if (j < toks.length) {
        const group = toks.slice(i, j + 1);
        const inner = [];
        for (const g of group) {
          let text = g.text;
          let col = g.col;
          if (text.startsWith('(')) {
            text = text.slice(1);
            col += 1;
          }
          const close = text.indexOf(')');
          const after = close >= 0 ? text.slice(close + 1) : '';
          if (close >= 0) text = text.slice(0, close);
          if (text) inner.push({ text, col });
          if (after) inner.push({ text: after, col: g.col + g.text.indexOf(')') + 1, after: true });
        }
        const norm = inner.map((x) => (STRUCTURAL.test(x.text) ? 'struct' : x.after ? null : normaliseChord(x.text.replace(/[-–]$/, ''), opts)));
        if (inner.length && norm.every(Boolean)) {
          inner.forEach((x, k) => {
            if (norm[k] === 'struct') out.push({ ...x, kind: 'struct' });
            else {
              chords += 1;
              out.push({ ...x, kind: 'chord', chord: norm[k].chord, changed: true, from: norm[k].simplifiedFrom ? [`${norm[k].simplifiedFrom} -> ${norm[k].chord}`] : [] });
            }
          });
        } else {
          const end = toks[j].col + toks[j].text.length;
          out.push({ text: text.slice(t.col, end), col: t.col, kind: 'note', movable: true });
        }
        i = j;
        continue;
      }
    }
    // "(Am)" suelto: Chordy lo toma como simbolo; sin parentesis queda como acorde.
    const single = /^\(([^()\s]+)\)$/.exec(t.text);
    if (single && normaliseChord(single[1], opts)) {
      const n = normaliseChord(single[1], opts);
      chords += 1;
      out.push({ text: single[1], col: t.col + 1, kind: 'chord', chord: n.chord, changed: true, from: [] });
      continue;
    }
    if (STRUCTURAL.test(t.text)) {
      out.push({ ...t, kind: 'struct' });
      continue;
    }
    // Acordes encadenados con guion: "Am-G-C"
    const pieces = core.includes('-') && !/^-|-$/.test(core) ? core.split('-') : [core];
    const normed = pieces.map((p) => normaliseChord(p, opts));
    if (normed.every(Boolean)) {
      chords += normed.length;
      unknownChords += normed.filter((n) => n.simplifiedFrom).length;
      for (const n of normed) {
        if (n.latin) {
          latin += 1;
          if (n.strong || pieces.length > 1) strongLatin += 1;
        }
      }
      // Encadenados ("G-A", "E-G#m-A"): cada uno en su columna, separados por espacio, porque
      // Chordy no corta en el guion. Ocupa el mismo ancho, asi que la alineacion no cambia.
      let offset = t.text.indexOf(core);
      pieces.forEach((p, k) => {
        const n = normed[k];
        out.push({ text: p, col: t.col + offset, kind: 'chord', chord: n.chord, changed: n.changed || pieces.length > 1, from: n.simplifiedFrom ? [`${n.simplifiedFrom} -> ${n.chord}`] : [] });
        offset += p.length + 1;
      });
      continue;
    }
    // Una nota al final de una linea de acordes.
    const rest = toks.slice(i);
    const restHasChord = rest.some((r) => normaliseChord(r.text.replace(/[,;]$/, ''), opts));
    if ((chords >= 2 || (chords >= 1 && rest[0].text.startsWith('('))) && !restHasChord) {
      // Con un solo acorde, Chordy no acepta la nota al final: va a su propia linea.
      for (const r of rest) out.push({ ...r, kind: 'note', movable: chords < 2 });
      break;
    }
    return null;
  }
  if (chords === 0 || unknownChords === chords) return null;
  return { tokens: out, chords, latin, strongLatin };
}

// Para el extractor web: cuantas lineas de acordes tiene un texto.
export function chordScore(text) {
  let n = 0;
  for (const line of String(text).split('\n')) {
    const c = classifyChordLine(line, { latin: true });
    if (c && (c.chords >= 2 || line.trim().length <= 4)) n += 1;
  }
  return n;
}

// ---------------------------------------------------------------------------------------------
// Secciones y metadatos
// ---------------------------------------------------------------------------------------------

const SECTION_WORDS = [
  'intro', 'introduccion', 'introducción', 'estrofa', 'verso', 'verse', 'estribillo', 'coro', 'chorus', 'pre-coro', 'precoro',
  'pre coro', 'pre-estribillo', 'pre-chorus', 'prechorus', 'pre chorus', 'puente', 'bridge', 'solo', 'interludio', 'interlude',
  'instrumental', 'final', 'outro', 'coda', 'riff', 'punteo', 'arpegio', 'rasgueo', 'refran', 'refrán', 'refrain', 'break',
  'hook', 'post-chorus', 'post chorus', 'parte', 'tag', 'vamp', 'fin', 'ending', 'segunda parte', 'primera parte',
  'versos', 'estrofas', 'estribo', 'coros', 'puentes', 'intros',
];
const SECTION_RE = new RegExp(
  `^\\s*[\\[(*_]*\\s*(${SECTION_WORDS.map((w) => w.replace(/[-]/g, '[- ]?').replace(/ /g, '\\s')).join('|')})` +
    `(?:\\s*(\\d+|[IVX]{1,3}))?\\s*[\\])*_]*\\s*(?:[:.\\-–]\\s*)?(?:[(\\[]?\\s*(x\\s*\\d+|\\d+\\s*x|bis)\\s*[)\\]]?)?\\s*[:\\-–]?\\s*(.*)$`,
  'i',
);

function sectionLabel(word, num, rep) {
  const w = word.replace(/\s+/g, ' ');
  let label = w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  if (num) label += ` ${num.toUpperCase()}`;
  if (rep) label += ` (${rep.replace(/\s+/g, '').toLowerCase()})`;
  return `[${label}]`;
}

// "ESTRIBILLO:", "Coro x2", "(Puente)", "Intro: Am G C" -> "[Estribillo]", "[Coro (x2)]"...
function splitSection(text, opts) {
  if (/^\s*\[[^\]]+\]\s*$/.test(text)) return null; // ya esta en el formato canonico
  const m = SECTION_RE.exec(text);
  if (!m) return null;
  const [, word, num, rep, rest] = m;
  if (rest === '') return { header: sectionLabel(word, num, rep), rest: null };
  const chordRest = classifyChordLine(rest, opts);
  if (chordRest) return { header: sectionLabel(word, num, rep), rest };
  return null;
}

const CAPO_RE = /^\s*[([]?\s*(?:capo|cejilla|cejuela|capotraste|traste)\s*(?:en|on|at|:|=|-)?\s*(?:el\s+|the\s+)?(\d{1,2})\s*(?:º|°|ª|er|do|ro|to|vo|mo|no|th|st|nd|rd)?\s*(?:traste|fret|casa)?\s*[)\]]?\s*$/i;
const CAPO_INLINE = /\b(?:capo|cejilla)\s*(?:en|on|:)?\s*(\d{1,2})\b/i;
const KEY_RE = /^\s*(?:tono|tonalidad|key|tom|tonality|tonalidade)\s*[:=]?\s*([A-G][#b]?m?|(?:do|re|mi|fa|sol|la|si)[#b]?m?(?:\s*(?:mayor|menor))?)\s*$/i;
const TEMPO_RE = /^\s*(?:bpm|tempo)\s*[:=]?\s*(\d{2,3})\s*(?:bpm)?\s*$/i;
const NOISE_RE = [
  /^\s*(?:https?:\/\/|www\.)\S+\s*$/i,
  /^\s*\S+\.(?:com|net|org|com\.ar|com\.br)\S*\s*$/i,
  /^\s*album\s*:\s*desconocido\s*$/i,
  /^\s*[a-z]{3,6}\d{3,5}\s*$/, // ids de lacuerda ("divi0492")
  /^\s*(?:acordes|chords|letra y acordes|cifra)\s*:?\s*$/i,
];

export function keyFromText(value) {
  if (!value) return null;
  const v = value.trim();
  const direct = normaliseKey(v);
  if (direct) return direct;
  const m = /^(do|re|mi|fa|sol|la|si)([#b]?)\s*(m|menor|mayor|may)?$/i.exec(v.replace(/\s+/g, ' '));
  if (m) return normaliseKey(LATIN[m[1].toLowerCase()] + m[2] + (/^m(enor)?$/i.test(m[3] ?? '') ? 'm' : ''));
  return null;
}

// ---------------------------------------------------------------------------------------------
// Tonalidad estimada a partir de los acordes
// ---------------------------------------------------------------------------------------------

const SPELL = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

function quality(suffix) {
  if (/^(m|min|-)(?!aj)/.test(suffix) && !/^maj/.test(suffix)) return /b5/.test(suffix) ? 'dim' : 'min';
  if (/^(dim|°)/.test(suffix)) return 'dim';
  return 'maj';
}

export function guessKey(chordNames) {
  const parsed = chordNames.map((c) => parseChord(c)).filter(Boolean);
  if (parsed.length === 0) return null;
  const items = parsed.map((p) => ({ root: pitchOf(p.root), q: quality(p.suffix), name: p.root }));
  const distinct = new Set(items.map((i) => `${i.root}${i.q}`));
  const MAJOR = [[0, 'maj'], [2, 'min'], [4, 'min'], [5, 'maj'], [7, 'maj'], [9, 'min'], [11, 'dim']];
  const scores = [];
  for (let t = 0; t < 12; t++) {
    for (const mode of ['maj', 'min']) {
      // La relativa menor comparte los grados del mayor que esta una tercera menor arriba.
      const base = mode === 'maj' ? t : (t + 3) % 12;
      const degrees = MAJOR.map(([d, q]) => [(base + d) % 12, q]);
      // En menor, el V suele ser mayor (armonica): se acepta tambien.
      if (mode === 'min') degrees.push([(t + 7) % 12, 'maj']);
      let s = 0;
      for (const it of items) {
        if (degrees.some(([r, q]) => r === it.root && q === it.q)) s += 1;
        else if (degrees.some(([r]) => r === it.root)) s += 0.3;
        else s -= 0.6;
      }
      const isTonic = (it) => it.root === t && it.q === mode;
      if (isTonic(items[0])) s += 3.5;
      if (isTonic(items[items.length - 1])) s += 2;
      if (distinct.size <= 2 && isTonic(items[0])) s += 2;
      scores.push({ t, mode, s });
    }
  }
  scores.sort((a, b) => b.s - a.s);
  const best = scores[0];
  const second = scores[1];
  const tonicName = items.find((i) => i.root === best.t)?.name ?? SPELL[best.t];
  return {
    key: tonicName + (best.mode === 'min' ? 'm' : ''),
    confident: best.s - second.s >= 1.5 || distinct.size <= 2,
  };
}

// ---------------------------------------------------------------------------------------------
// Re-alineacion para Word con fuente proporcional
// ---------------------------------------------------------------------------------------------

function plausibility(cols, lyric) {
  if (cols.length === 0) return 0;
  let s = 0;
  for (const c of cols) {
    if (c >= lyric.length) s += 0.5;
    else {
      const ch = lyric[c];
      const prev = c === 0 ? ' ' : lyric[c - 1];
      if (/\p{L}|\d/u.test(ch) && prev === ' ') s += 1;
      else if (/\p{L}/u.test(ch)) s += 0.55;
      else if (ch === ' ') s += 0.15;
      else s += 0.4;
    }
  }
  return s / cols.length;
}

function visualCol(text, index) {
  let col = 0;
  for (let i = 0; i < index && i < text.length; i++) col = text[i] === '\t' ? col + (8 - (col % 8)) : col + 1;
  return col;
}

function placeTokens(tokens, cols) {
  let out = '';
  let notes = '';
  tokens.forEach((t, i) => {
    if (t.movable) {
      notes = notes.padEnd(Math.max(cols[i], notes.length ? notes.length + 1 : 0)) + t.text;
      return;
    }
    const text = t.kind === 'chord' ? t.chord : t.kind === 'struct' ? t.text.replace(/^[–—]$/, '-') : t.text;
    const col = Math.max(cols[i], out.length === 0 ? cols[i] : out.length + 1);
    out = out.padEnd(col) + text;
  });
  return { line: out, notes };
}

// ---------------------------------------------------------------------------------------------
// La conversion completa
// ---------------------------------------------------------------------------------------------

/**
 * @param input.lines  [{text, xs?}]  xs = posicion x (twips) de cada caracter, solo en .docx
 * @param input.proportional  fraccion de texto en fuente proporcional (docx)
 * @param input.hints  {title, artist, songKey, capo, bpm} conocidos de antes (pagina, ChordPro...)
 */
export function convertSheet(input) {
  const warnings = [];
  const notes = [];
  const meta = { ...(input.hints ?? {}) };

  let lines = input.lines.map((l) => ({ text: normaliseChars(l.text).replace(/\n/g, ' '), xs: l.xs }));

  // 0. Encabezados de los cancioneros viejos de internet (.crd de los 90):
  //    "LAS PISADAS": | Artista | TITULO | Autor | Disco (1995) |
  //    atame.org:     * Artista * TITULO * ---???--- *
  //    Avisos "----NOTA----" ... "-----" y datos del transcriptor (nombre, mail, web): afuera.
  {
    const top = Math.min(lines.length, 30);
    const boxed = [];
    const remove = new Set();
    let inNote = false;
    for (let i = 0; i < top; i++) {
      const t = lines[i].text;
      if (/^\s*-{5,}\s*NOTA\s*-{5,}\s*$/i.test(t)) {
        inNote = true;
        remove.add(i);
        continue;
      }
      if (inNote) {
        remove.add(i);
        if (/^\s*-{10,}\s*$/.test(t)) inNote = false;
        continue;
      }
      if (/^\s*[=+*-]{3,}.*[=+*-]{3,}\s*$/.test(t) && !/[|]/.test(t.replace(/^\s*\+|\+\s*$/g, ''))) {
        if (/[=+]{5,}|\+-{5,}/.test(t)) remove.add(i);
        continue;
      }
      const m = /^\s*[|*]\s*(.*?)\s*[|*]\s*$/.exec(t.replace(/\t/g, ' '));
      if (m) {
        remove.add(i);
        const inner = m[1].trim();
        if (!inner || /TABLATURAS Y ACORDES|www\.|---\?\?\?---|^\(\)$/i.test(inner)) continue;
        boxed.push(inner);
      }
    }
    if (boxed.length >= 2) {
      if (!meta.artist) meta.artist = boxed[0];
      if (!meta.title) meta.title = tidyCase(boxed[1]);
      const album = boxed.find((b) => /\((1[89]\d\d|20\d\d)\)\s*$/.test(b));
      if (album) meta.year = Number(/\((\d{4})\)\s*$/.exec(album)[1]);
      notes.push('encabezado de cancionero viejo leido');
    }
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*(?:transcriptor|transcripci[oó]n|transcrito por|e-?mail|correo|home\s*page|p[aá]gina web|web)\s*:/i.test(lines[i].text)) remove.add(i);
    }
    if (remove.size) lines = lines.filter((_, i) => !remove.has(i));
  }

  // 1. ChordPro (o acordes entre corchetes dentro de la letra): se convierte con el codigo de Chordy.
  const flat = lines.map((l) => l.text).join('\n');
  if (detectFormat(flat) === 'chordpro') {
    const source = /^\s*\{\s*source\s*:\s*(.*?)\s*\}\s*$/im.exec(flat);
    if (source) meta.source = source[1];
    const expanded = flat.split('\n').map((l) => l.replace(/\t/g, '    ')).join('\n');
    const { body, meta: cpMeta } = chordproToText(expanded);
    for (const [k, v] of Object.entries(cpMeta)) if (v && !meta[k]) meta[k] = v;
    lines = body.split('\n').map((text) => ({ text }));
    notes.push('convertido desde ChordPro');
  }
  // Lo que sale del nombre del archivo vale menos que lo que dice el propio contenido.
  meta._fromFallback = new Set();
  for (const [k, v] of Object.entries(input.fallback ?? {})) {
    if (v != null && v !== '' && meta[k] == null) {
      meta[k] = v;
      meta._fromFallback.add(k);
    }
  }

  // 1b. Tablaturas escritas sin barra ("e-----3---"): se les agrega, para que Chordy las reconozca.
  const STRING_LINE = /^(\s*)([eBGDAEbgda])\s*([-–][-–0-9hpbrx/\\~().|]*[-–0-9])\s*(.*)$/;
  for (let i = 0; i < lines.length; i++) {
    let j = i;
    while (j < lines.length && STRING_LINE.test(lines[j].text) && /-{3,}/.test(lines[j].text)) j++;
    if (j - i >= 4) {
      for (let k = i; k < j; k++) {
        const m = STRING_LINE.exec(lines[k].text);
        if (!m[3].startsWith('|')) lines[k] = { text: `${m[1]}${m[2]}|${m[3]}${m[4] ? `  ${m[4]}` : ''}` };
      }
      if (!notes.includes('tablatura normalizada')) notes.push('tablatura normalizada');
    }
    i = Math.max(i, j - 1);
  }

  // 2. Notacion latina: se decide para todo el tema, no linea por linea.
  let latinLines = 0;
  let americanLines = 0;
  for (const l of lines) {
    const c = classifyChordLine(l.text, { latin: true });
    if (!c) continue;
    if (c.latin > 0 && (c.latin >= 2 || c.strongLatin > 0)) latinLines += 1;
    else if (c.latin === 0 && c.chords >= 2) americanLines += 1;
  }
  const latinMode = latinLines >= 2 && latinLines >= americanLines;
  const opts = { latin: latinMode };
  if (latinMode) notes.push('acordes pasados de Do-Re-Mi a notacion americana');

  // 3. Secciones con nombre y acordes en la misma linea.
  const expanded = [];
  for (const l of lines) {
    const sec = splitSection(l.text, opts);
    if (sec) {
      expanded.push({ text: sec.header, section: true });
      if (sec.rest) expanded.push({ text: sec.rest });
    } else expanded.push(l);
  }
  lines = expanded;

  // 4. Lineas de acordes: nombres normalizados y, en Word proporcional, re-alineados.
  let realigned = 0;
  let renamed = 0;
  const simplified = new Set();
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const c = l.section ? null : classifyChordLine(l.text, opts);
    if (!c) {
      out.push({ text: l.text.includes('\t') ? visualExpand(l.text) : l.text, xs: l.xs, kind: 'other' });
      continue;
    }
    // A veces una linea de letra corta parece acordes ("A", "Mi"): si esta en medio de un
    // parrafo de letra (letra arriba y abajo) y tiene un solo acorde, se deja como letra.
    const prev = lines[i - 1]?.text ?? '';
    const next = lines[i + 1];
    if (c.chords === 1 && c.tokens.length === 1 && prev.trim() && next?.text.trim()
        && !classifyChordLine(prev, opts) && !classifyChordLine(next.text, opts) && /^\S+\s*$/.test(l.text) && /^([A-G]|Do|Re|Mi|Fa|Sol|La|Si)$/.test(l.text.trim()) && /\p{Ll}{3}/u.test(prev)) {
      out.push({ text: l.text, kind: 'other' });
      continue;
    }
    let cols = c.tokens.map((t) => visualCol(l.text, t.col));
    const lyric = next && !next.section && !classifyChordLine(next.text, opts) ? next : null;
    if (l.xs && lyric?.xs && (input.proportional > 0.2 || l.text.includes('\t'))) {
      const lx = lyric.xs;
      const lyricText = lyric.text;
      const span = lx[lyricText.length] - lx[0];
      const avg = lyricText.length ? span / lyricText.length : 120;
      const xCols = c.tokens.map((t) => {
        const x = l.xs[t.col];
        if (x >= lx[lyricText.length]) return lyricText.length + Math.round((x - lx[lyricText.length]) / (avg || 120));
        let best = 0;
        for (let k = 0; k <= lyricText.length; k++) if (Math.abs(lx[k] - x) < Math.abs(lx[best] - x)) best = k;
        return best;
      });
      const chordIdx = c.tokens.map((t, k) => (t.kind === 'chord' ? k : -1)).filter((k) => k >= 0);
      const pMono = plausibility(chordIdx.map((k) => cols[k]), lyricText);
      const pProp = plausibility(chordIdx.map((k) => xCols[k]), lyricText);
      if (pProp > pMono + 0.08) {
        cols = xCols;
        realigned += 1;
      }
    }
    if (c.tokens.some((t) => t.kind === 'chord' && t.changed)) renamed += 1;
    for (const t of c.tokens) for (const f of t.from ?? []) simplified.add(f);
    const placed = placeTokens(c.tokens, cols);
    if (placed.notes.trim()) out.push({ text: placed.notes, kind: 'other' });
    out.push({ text: placed.line, kind: 'chords' });
  }
  if (simplified.size) warnings.push(`acordes que Chordy no conoce, simplificados: ${[...simplified].join(', ')}`);
  if (realigned) notes.push(`${realigned} lineas de acordes re-alineadas (Word con fuente proporcional)`);
  if (renamed && !latinMode) notes.push(`${renamed} lineas con acordes reescritos al formato de Chordy`);

  // 5. Metadatos sueltos: capo, tono, tempo, y basura de las paginas.
  const kept = [];
  for (const l of out) {
    const t = l.text;
    let m;
    if (l.kind !== 'chords' && (m = CAPO_RE.exec(t))) {
      meta.capo ??= Number(m[1]) || null;
      continue;
    }
    if (l.kind !== 'chords' && (m = KEY_RE.exec(t))) {
      meta.songKey ??= keyFromText(m[1]);
      continue;
    }
    if (l.kind !== 'chords' && (m = TEMPO_RE.exec(t))) {
      meta.bpm ??= Number(m[1]);
      continue;
    }
    if (l.kind !== 'chords' && NOISE_RE.some((re) => re.test(t))) continue;
    if (l.kind !== 'chords' && meta.capo == null && (m = CAPO_INLINE.exec(t)) && t.length < 60) meta.capo = Number(m[1]) || null;
    kept.push(l);
  }

  // 6. Encabezado: titulo y artista escritos arriba de todo, antes del primer acorde.
  const header = takeHeader(kept, meta, warnings);

  // 7. Espacios: sin espacios al final, sin lineas en blanco repetidas ni en los bordes.
  let body = header
    .map((l) => l.text.replace(/\s+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');

  // 8. Diagnostico con el propio tokenizador de Chordy.
  const tokens = tokenizeSheet(body);
  const chordLines = tokens.filter((t) => t.type === 'chords').length;
  const tabLines = tokens.filter((t) => t.type === 'tab').length;
  const lyricLines = tokens.filter((t) => t.type === 'lyrics').length;
  const unknown = unrecognisedCount(tokens);
  const chords = sheetChords(tokens);
  const allChords = [];
  for (const t of tokens) if (t.type === 'chords') for (const tok of t.tokens) if (tok.chord) allChords.push(tok.text);

  if (!meta.songKey && allChords.length) {
    const g = guessKey(allChords);
    // Un tono equivocado confunde mas que uno vacio: solo se pone si la estimacion es clara.
    if (g?.confident) {
      meta.songKey = normaliseKey(g.key) || null;
      meta.keyGuessed = true;
    } else if (g) notes.push(`tono sin definir (podria ser ${g.key})`);
  }
  if (meta.songKey) meta.songKey = keyFromText(meta.songKey);

  // Control cruzado: lineas que parecen de acordes pero Chordy va a mostrar como letra.
  const disagree = tokens.filter((t) => t.type === 'lyrics' && classifyChordLine(t.text, { latin: false, chordish: false })).length;
  if (disagree) warnings.push(`${disagree} lineas de acordes que Chordy va a mostrar como texto`);
  if (chordLines === 0 && tabLines < 4) warnings.push('no se encontraron acordes');
  else if (chordLines === 0) notes.push('solo tablatura');
  if (unknown > 0) warnings.push(`${unknown} acordes que Chordy no reconoce`);
  const odd = chords.filter((c) => /^(E#|B#|Fb|Cb)/.test(c));
  if (odd.length) warnings.push(`acordes poco comunes ${odd.join(', ')}: ¿error de tipeo?`);

  return { body, meta, warnings, notes, stats: { chordLines, tabLines, lyricLines, unknown, chords, latinMode } };
}

function visualExpand(text) {
  let out = '';
  for (const ch of text) out = ch === '\t' ? out.padEnd(out.length + (8 - (out.length % 8))) : out + ch;
  return out;
}

const HEADER_JUNK = /^\s*(?:autor|autores|letra|musica|música|compositor|album|álbum|disco|ritmo|genero|género|afinaci[oó]n|tuning|difficulty|dificultad)\s*:/i;
const EXPLICIT_ARTIST = /^\s*(?:artist|artista|int[eé]rprete|interprete|grupo|banda)\s*[:=]\s*(.+?)\s*$/i;
const EXPLICIT_TITLE = /^\s*(?:title|t[ií]tulo|tema|canci[oó]n|song)\s*[:=]\s*(.+?)\s*$/i;
const NOT_NAME = /\b(tono|key|capo\d*|intro|introducci[oó]n|versos?|estrofas?|estribo|letra|acordes?|chords?|autor|original|versi[oó]n|version|transcri\w*|por|tab|riff|verse|verso|coro|estribillo|refrain|chorus|solo|puente|bridge|final)\b/i;
const GENERIC_TITLE = /^(original|acordes?|chords?|letra|lyrics|tab|versi[oó]n|cancion|canción|tema)$/i;

// Un nombre de artista tiene pinta de nombre: corto, solo letras, palabras con mayuscula.
function looksLikeName(s, meta) {
  const t = String(s ?? '').trim();
  if (!t || t.length > 40) return false;
  if (!/^\p{L}[\p{L}.'’&\- ]*$/u.test(t)) return false;
  const words = t.split(/\s+/);
  if (words.length > 5) return false;
  if (NOT_NAME.test(t)) return false;
  if (meta.title && fold(t) === fold(meta.title)) return false;
  if (classifyChordLine(t, { latin: true })) return false;
  if (words.filter((w) => w.length > 3).some((w) => w[0] !== w[0].toUpperCase())) return false;
  return true;
}

function takeHeader(lines, meta, warnings) {
  let first = lines.findIndex((l) => l.kind === 'chords' || /^\s*\[[^\]]+\]\s*$/.test(l.text) || /\|-|-\|/.test(l.text));
  if (first === -1) first = lines.length;
  const headIdx = [];
  for (let i = 0; i < first && headIdx.length < 8; i++) {
    if (lines[i].text.trim() === '') {
      if (headIdx.length) break;
      continue;
    }
    headIdx.push(i);
  }
  if (headIdx.length === 0) return lines;
  if (headIdx.some((i) => lines[i].text.trim().length > 70)) return lines;

  const fromFallback = meta._fromFallback ?? new Set();
  const same = (a, b) => a && b && fold(a) && fold(a) === fold(b);
  const drop = new Set();
  let titleLine = -1;

  for (const i of headIdx) {
    const t = lines[i].text.trim().replace(/^[-–*\s"“”]+|[-–*\s"“”]+$/g, '');
    let m;
    if (HEADER_JUNK.test(t)) continue;
    if ((m = EXPLICIT_ARTIST.exec(t))) {
      if (!meta.artist || fromFallback.has('artist')) meta.artist = m[1];
      drop.add(i);
      continue;
    }
    if ((m = /^(?:by|por)\s+(.{2,40})$/i.exec(t)) && looksLikeName(m[1], meta)) {
      if (!meta.artist || fromFallback.has('artist')) meta.artist = m[1];
      drop.add(i);
      continue;
    }
    if ((m = EXPLICIT_TITLE.exec(t))) {
      if (!meta.title || fromFallback.has('title')) meta.title = m[1];
      drop.add(i);
      continue;
    }
    if (GENERIC_TITLE.test(t)) {
      drop.add(i);
      continue;
    }
    if (/https?:\/\/|www\./i.test(t)) {
      drop.add(i);
      continue;
    }
    // "GRITO SANTIAGUEÑO — en Em", "Black Hole Sun (en Ab)", "Ojala - Am": titulo + tono.
    if ((m = /^(.{2,60}?)\s*(?:[-–—]\s*|\(\s*)(?:en\s+)?([A-G][#b]?m?|(?:do|re|mi|fa|sol|la|si)[#b]?m?(?:\s*(?:mayor|menor))?)\s*\)?$/i.exec(t)) && keyFromText(m[2]) && !classifyChordLine(m[1], { latin: true })) {
      if (!meta.title || fromFallback.has('title') || same(m[1], meta.title)) meta.title = m[1];
      if (!meta.songKey || fromFallback.has('songKey')) meta.songKey = keyFromText(m[2]);
      drop.add(i);
      titleLine = i;
      continue;
    }
    if (same(t, meta.title)) {
      drop.add(i);
      titleLine = i;
      continue;
    }
    if (same(t, meta.artist)) {
      drop.add(i);
      continue;
    }
    // "Pyramid Song chords", "Karma police por Radiohead (acordes)".
    if (meta.title && fold(t).startsWith(fold(meta.title)) && /^\s*(chords?|acordes?|tab|cifra|letra( y acordes)?)?\s*$/i.test(fold(t).slice(fold(meta.title).length))) {
      drop.add(i);
      titleLine = i;
      continue;
    }
    // "Pera de goma (Alfredo Casero)".
    if ((m = /^(.+?)\s*\((.+)\)$/.exec(t)) && same(m[1], meta.title)) {
      if (!meta.artist && looksLikeName(m[2], meta)) meta.artist = m[2];
      drop.add(i);
      titleLine = i;
      continue;
    }
    // "Titulo - Artista", "Artista - Titulo", "Titulo por Artista".
    const parts = t.split(/\s*[-–—]\s+|\s+[-–—]\s*|\s+by\s+|\s+por\s+/i);
    if (parts.length === 2) {
      const [a, b] = parts.map((x) => x.trim());
      if (same(a, meta.title) || same(b, meta.title)) {
        const other = same(a, meta.title) ? b : a;
        if ((!meta.artist || fromFallback.has('artist')) && looksLikeName(other, meta)) meta.artist = other;
        drop.add(i);
        titleLine = i;
        continue;
      }
      if (same(a, meta.artist) || same(b, meta.artist)) {
        const other = same(a, meta.artist) ? b : a;
        if (!meta.title || fromFallback.has('title')) meta.title = other;
        drop.add(i);
        titleLine = i;
        continue;
      }
    }
  }

  let rest = headIdx.filter((i) => !drop.has(i) && !HEADER_JUNK.test(lines[i].text));
  if (titleLine < 0 && meta.title && fromFallback.has('title') && rest.length) {
    const t = lines[rest[0]].text.trim().replace(/^["“]+|["”]+$/g, '');
    const firstWord = (x) => fold(x).split(' ').find((w) => w.length >= 4);
    if (t.split(/\s+/).length <= 8 && firstWord(t) && firstWord(t) === firstWord(meta.title) && !classifyChordLine(t, { latin: true })) {
      meta.title = t;
      drop.add(rest[0]);
      titleLine = rest[0];
      rest = rest.slice(1);
    }
  }
  if (!meta.title && rest.length) {
    const t = lines[rest[0]].text.trim().replace(/^["“]+|["”]+$/g, '');
    if (t.split(/\s+/).length <= 10 && !classifyChordLine(t, { latin: true }) && !/^[([]/.test(t)) {
      const parts = t.split(/\s+[-–—]\s+/);
      if (parts.length === 2 && !meta.artist && looksLikeName(parts[1], { title: parts[0] })) {
        meta.title = parts[0];
        meta.artist = parts[1];
      } else meta.title = t;
      meta.titleGuessed = true;
      drop.add(rest[0]);
      titleLine = rest[0];
    }
  }
  // Artista: solo una linea con pinta de nombre, justo despues del titulo (o sola en el encabezado).
  if (!meta.artist) {
    const cand = titleLine >= 0 ? headIdx.find((i) => i > titleLine && !drop.has(i)) : rest.length === 1 ? rest[0] : undefined;
    if (cand !== undefined && looksLikeName(lines[cand].text, meta) && (titleLine < 0 || cand === titleLine + 1)) {
      meta.artist = lines[cand].text.trim();
      meta.artistGuessed = true;
      drop.add(cand);
    }
  }

  return lines.filter((_, i) => !drop.has(i));
}

export { tidyCase };
