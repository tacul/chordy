// Versiones de una misma cancion (homelab): mismo titulo base y mismo artista (o uno sin artista).
// Se calcula al vuelo, asi que cualquier cancion nueva se suma sola a su grupo.

const fold = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** "Redbone (en A, capo 1)" -> "redbone"; "Que Ves 3" -> "que ves"; "Ojalá (2)" -> "ojala". */
export function baseTitle(title) {
  let t = String(title ?? '');
  for (let i = 0; i < 3; i++) t = t.replace(/\s*\((?:en [^)]*|version \d+|versi[oó]n \d+|copia \d+|capo \d+|\d+)\)\s*$/i, '');
  t = fold(t);
  if (t.split(' ').length >= 2) t = t.replace(/\s+\d$/, '');
  return t;
}

const knownArtist = (a) => (a && a !== 'Unknown' ? fold(a) : null);

export function sameArtist(a, b) {
  const x = knownArtist(a);
  const y = knownArtist(b);
  return !x || !y || x === y;
}

/** Las versiones de `song` dentro de `songs` (incluida ella), de la mas vieja a la mas nueva. */
export function versionsOf(song, songs) {
  const base = baseTitle(song.title);
  if (!base) return [song];
  const list = songs.filter((s) => baseTitle(s.title) === base && sameArtist(s.artist, song.artist));
  // Si hay artistas conocidos distintos entre las candidatas, se queda solo con el de esta.
  return list.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id - b.id);
}
