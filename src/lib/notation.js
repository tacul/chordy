// Chord notation (homelab). Sheets are stored with letters (C D E F G A B); some people read them
// as Do Re Mi Fa Sol La Si. The switch only changes what is shown: the sheet itself is untouched,
// and a tapped chord still looks up its diagram by the letter name.
import { parseChord } from './chords/parse.js';

export const NOTATIONS = ['american', 'latin'];

const LATIN = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };
const note = (n) => LATIN[n[0]] + n.slice(1);

/** "F#m7/C#" -> "Fa#m7/Do#" ('latin'); anything else comes back as it was. */
export function chordLabel(name, notation) {
  if (notation !== 'latin') return name;
  const chord = parseChord(name);
  if (!chord) return name;
  return note(chord.root) + chord.suffix + (chord.bass ? `/${note(chord.bass)}` : '');
}

/**
 * The sheet's chord lines with their names relabelled. A longer name (G -> Sol) pushes only the
 * chords after it, by the least it needs, so the ones before keep their place over the lyrics.
 * Each chord keeps its letter name in `name`, for looking its shapes up.
 */
export function notateSheet(lines, notation) {
  if (notation !== 'latin') return lines;
  return lines.map((line) => {
    if (line.type !== 'chords') return line;
    let out = '';
    const tokens = [];
    for (const token of line.tokens) {
      if (out.length < token.column) out = out.padEnd(token.column);
      else if (out.length > 0) out += ' ';
      const text = token.chord ? chordLabel(token.text, notation) : token.text;
      tokens.push({ ...token, text, column: out.length, ...(token.chord ? { name: token.text } : {}) });
      out += text;
    }
    return { ...line, text: out, tokens };
  });
}
