// Artist hints for songs whose artist the converter could not find: header lines of the old
// Usenet / OLGA tab files ("Band: Wheatus", "By: Pink Floyd", "ARTIST/GROUP: Nirvana"), the path in
// their "Subject:" line, and one spelling per artist (accents, capitals, "The", plurals).
// Shared with the app's one-off clean-up, so both agree.

export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// [canonical, ...variants]
export const CANON = [
  ['Alejandro Lerner', 'A. Lerner', 'Lerner'], ['Andrés Calamaro', 'Andres Calamaro', 'Calamaro'], ['Ariel Ramírez', 'Ariel Ramirez'],
  ['Joaquín Sabina', 'Joaquin Sabina'], ['Juan Carlos Baglietto', 'Baglietto', 'J C Baglietto'], ['Árbol', 'Arbol'],
  ['Los Auténticos Decadentes', 'Autenticos', 'Los Autenticos Decadentes'],
  ['The Beatles', 'Beatles', 'Lennon & McCartney', 'Lennon/McCartney', 'John Lennon/Paul McCartney'],
  ['Bersuit Vergarabat', 'Bersuit'], ['Enrique Bunbury', 'Bunbury'], ['Charly García', 'Charly Garcia'],
  ['Creedence Clearwater Revival', 'Credence Clearwater Revival'], ['Fatboy Slim', 'FatBoy Slim'], ['Fito Páez', 'Fito Paez', 'Páez', 'Paez'],
  ["Guns N' Roses", "Guns 'n Roses", "Guns 'n' Roses", 'Guns N Roses'], ['Héroes del Silencio', 'Heroes del Silencio'],
  ['The Rolling Stones', 'Rolling Stones'], ['Bon Jovi', 'Jon Bon Jovi'], ['León Gieco', 'Leon Gieco'], ['Los Rodríguez', 'Los Rodriguez'],
  ['Los Piojos', 'los Piojos'], ['Patricio Rey y sus Redonditos de Ricota', 'Los Redonditos de Ricota', 'Los Redondos', 'Patricio Rey'],
  ['La Renga', 'la Renga'], ['La Ley', 'la Ley'], ['Los Fabulosos Cadillacs', 'Fabulosos'], ['Los Abuelos de la Nada', 'Abuelos de La Nada'],
  ['Luis Alberto Spinetta', 'Luis A Spinetta'], ['Spinetta y los Socios del Desierto'], ['Maná', 'Mana'], ['Pablo Milanés', 'Pablo Milanes'],
  ['R.E.M.', 'REM'], ['Silvio Rodríguez', 'Silvio Rodriguez'], ['System of a Down'], ['2 Minutos', 'Dos Minutos'],
  ['Red Hot Chili Peppers', 'The Red Hot Chili Peppers', 'Red Hot Chilli Peppers'], ['Alice in Chains'], ['The Offspring', 'Offspring'], ['The Police', 'Police'],
];
const canon = new Map();
for (const [c, ...vs] of CANON) { canon.set(fold(c), c); for (const v of vs) canon.set(fold(v), c); }

/** The spelling this library uses for an artist, or the name as given (tidied). */
export const canonicalArtist = (name) => canon.get(fold(name)) ?? String(name ?? '').replace(/\s+/g, ' ').trim();

const HEADER = [
  /^\W*(?:ARTIST\s*\/\s*GROUP|Author\/Artist)\s*[:=]\s*(.+)$/im,
  /^\W*(?:Band|Artist|Artista|Group|Grupo|Banda|Interprete|Intérprete|Cantante|Performed by|As recorded by|By|Written by|Words and music by)\s*[:=]\s*(.+)$/im,
  /^Subject:\s*(?:w\/|[a-z]\/)?([a-z0-9_.-]+)\/[^\s]+\.(?:tab|crd|txt)/im,
];
const NOT_AN_ARTIST = /^(unknown|various|n\/?a|none|-+|\?+|traditional|anonymous|me|yo|tabbed by.*)$/i;

/** Artist named in the first lines of a sheet's text, or null. */
export function artistFromHeader(text) {
  const head = String(text ?? '').split('\n').slice(0, 60).join('\n');
  for (const [i, re] of HEADER.entries()) {
    const m = head.match(re);
    if (!m) continue;
    let v = m[1].replace(/[*#|]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[-:\s]+|[-:\s.]+$/g, '');
    if (i === 2) v = v.replace(/[_.]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    if (v && v.length < 50 && !NOT_AN_ARTIST.test(v)) return canonicalArtist(v);
  }
  return null;
}
