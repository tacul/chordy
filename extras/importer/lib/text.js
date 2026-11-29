// Decodificacion y limpieza de caracteres, comun a todas las fuentes.

export function decodeBuffer(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
  } catch {
    // Los .txt viejos de Windows vienen en Windows-1252 (Latin-1 con comillas tipograficas).
    return new TextDecoder('windows-1252').decode(buf);
  }
}

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ntilde: 'ñ', Ntilde: 'Ñ',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É',
  Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', uuml: 'ü', Uuml: 'Ü', iexcl: '¡', iquest: '¿',
  ordm: 'º', ordf: 'ª', deg: '°', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', acute: '´', ccedil: 'ç', Ccedil: 'Ç',
  agrave: 'à', egrave: 'è', ograve: 'ò', auml: 'ä', ouml: 'ö', sharp: '#', flat: '♭', copy: '©',
};

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e] ?? m;
  });
}

// Espacios raros a espacio comun, invisibles fuera, saltos de linea a \n.
export function normaliseChars(text) {
  return decodeEntities(text)
    .replace(/\r\n?/g, '\n')
    .replace(/[  -   　]/g, ' ')
    .replace(/[​-‍⁠﻿­]/g, '')
    .replace(/[♯]/g, '#')
    .replace(/[♭]/g, 'b')
    .replace(/\f/g, '\n');
}

export function stripAccents(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Para comparar titulos y artistas entre fuentes distintas.
export function fold(s) {
  return stripAccents(String(s ?? ''))
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\b(the|los|las|el|la|y|and)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const SMALL = new Set(['a', 'al', 'de', 'del', 'el', 'en', 'la', 'las', 'los', 'y', 'o', 'que', 'con', 'por', 'para', 'un', 'una',
  'the', 'of', 'and', 'or', 'in', 'on', 'to', 'for', 'at', 'by', 'from', 'is', 'my', 'me', 'you', 'it', 'as', 'with', 'an']);

// Solo se toca lo que viene todo en mayusculas o todo en minusculas; lo demas se respeta.
export function tidyCase(s) {
  if (!s) return s;
  const letters = s.replace(/[^\p{L}]/gu, '');
  if (!letters) return s;
  const allUpper = letters === letters.toUpperCase();
  const allLower = letters === letters.toLowerCase();
  if (!allUpper && !allLower) return s;
  return s
    .toLowerCase()
    .split(/(\s+)/)
    .map((w, i) => {
      if (/^\s+$/.test(w)) return w;
      if (i > 0 && SMALL.has(w)) return w;
      if (/^(i{1,3}|iv|v|vi{1,3}|ix|x)$/.test(w)) return w.toUpperCase();
      return w.replace(/^(\P{L}*)(\p{L})/u, (m, pre, c) => pre + c.toUpperCase());
    })
    .join('');
}
