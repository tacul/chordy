// Puente con el codigo de Chordy: se usa su propio parser, su conversion de ChordPro y sus
// funciones de base de datos, asi lo importado queda exactamente igual que lo pegado a mano.
const LIB = process.env.CHORDY_LIB || '/opt/chordy/src/src/lib';

export const { detectFormat } = await import(`${LIB}/sheet/detect.js`);
export const { chordproToText } = await import(`${LIB}/sheet/chordpro-to-text.js`);
export const { tokenizeSheet, sheetChords, unrecognisedCount } = await import(`${LIB}/sheet/tokenize.js`);
export const { isChord, parseChord, pitchOf } = await import(`${LIB}/chords/parse.js`);
export const { normaliseKey } = await import(`${LIB}/song-key.js`);

let songsModule = null;
export async function songs() {
  songsModule ??= await import(`${LIB}/songs.js`);
  return songsModule;
}

export async function db() {
  const { getDb } = await import(`${LIB}/db.js`);
  return getDb();
}

// Mismo criterio que la app: tabulaciones a columnas de 8.
export function expandTabs(text) {
  return text
    .split('\n')
    .map((line) => {
      let out = '';
      for (const char of line) {
        if (char === '\t') out = out.padEnd(out.length + (8 - (out.length % 8)));
        else out += char;
      }
      return out;
    })
    .join('\n');
}
