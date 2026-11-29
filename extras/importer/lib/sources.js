// De un archivo o una URL a "lineas + pistas". Cada formato tiene su lector.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, extname } from 'node:path';
import { decodeBuffer, normaliseChars, tidyCase } from './text.js';
import { readDocx } from './readers/docx.js';
import { fetchPage, extractFromHtml, htmlFromMhtml, parseTitleString, BlockedError } from './web.js';
import { keyFromText } from './clean.js';

export class SkipError extends Error {}

const TEXT_EXT = new Set(['.txt', '.text', '.crd', '.tab', '.chord', '.chords', '.md']);
const CHORDPRO_EXT = new Set(['.cho', '.chopro', '.chordpro', '.pro', '.crd']);
const IGNORE_EXT = new Set(['.exe', '.lnk', '.cdr', '.jpg', '.jpeg', '.png', '.gif', '.svg', '.css', '.js', '.rns', '.mp3', '.wav', '.mid', '.midi', '.zip', '.rar', '.ini', '.db']);

function textLines(text) {
  return normaliseChars(text).split('\n').map((t) => ({ text: t }));
}

function run(cmd, args) {
  return execFileSync(cmd, args, { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

export function isUrl(s) {
  return /^https?:\/\//i.test(s);
}

// Paginas que no son de acordes y que no tiene sentido bajar.
const NOT_CHORDS = /youtube\.com|youtu\.be|google\.[a-z.]+\/search|chordify\.net|spotify\.com|instagram\.com|facebook\.com/i;

export async function readUrl(url) {
  if (NOT_CHORDS.test(url)) throw new SkipError('enlace que no es una pagina de acordes (YouTube, Google, Chordify...)');
  let page;
  try {
    page = await fetchPage(url);
  } catch (e) {
    if (e instanceof BlockedError) throw new SkipError(e.message);
    throw e;
  }
  const got = extractFromHtml(page.html, page.url);
  if (!got) throw new SkipError('la pagina no tiene una cancion con acordes reconocible');
  return {
    lines: textLines(got.text),
    weak: { title: got.weakTitle, artist: got.weakArtist },
    hints: { title: got.title, artist: got.artist, songKey: keyFromText(got.songKey), capo: got.capo, source: page.url },
    origin: `web (${got.site})`,
    sourceUrl: page.url,
  };
}

export async function readFile(path) {
  const ext = extname(path).toLowerCase();
  if (IGNORE_EXT.has(ext)) throw new SkipError(`tipo de archivo que no es una cancion (${ext})`);
  const buf = readFileSync(path);

  if (ext === '.url') {
    const m = /^URL=(.+)$/im.exec(decodeBuffer(buf));
    if (!m) throw new SkipError('acceso directo sin direccion');
    const url = m[1].trim();
    const res = await readUrl(url);
    return { ...res, origin: `${res.origin}, desde acceso directo` };
  }

  if (ext === '.docx' || ext === '.docm') {
    const { lines, proportional } = readDocx(buf);
    return { lines: lines.map((l) => ({ text: normaliseChars(l.text), xs: l.xs })), proportional, origin: 'Word (.docx)' };
  }

  if (ext === '.odt') {
    throw new SkipError('formato .odt todavia no soportado');
  }

  if (ext === '.doc') {
    let out;
    try {
      out = run('antiword', ['-w', '0', '-m', 'UTF-8.txt', path]);
    } catch {
      out = run('catdoc', ['-w', '-d', 'utf-8', path]);
    }
    return { lines: textLines(out.toString('utf8')), origin: 'Word viejo (.doc)' };
  }

  if (ext === '.rtf') {
    const out = run('unrtf', ['--text', '--nopict', path]).toString('utf8').replace(/^[\s\S]*?-{10,}\n/, '');
    return { lines: textLines(out), origin: 'RTF' };
  }

  if (ext === '.pdf') {
    const info = run('pdfinfo', [path]).toString('utf8');
    const pages = Number((/Pages:\s+(\d+)/.exec(info) || [])[1] || 0);
    if (pages > 8) throw new SkipError(`PDF de ${pages} paginas: parece un libro o un manual, no una cancion`);
    const out = run('pdftotext', ['-layout', '-enc', 'UTF-8', path, '-']).toString('utf8');
    if (out.trim().length < 20) throw new SkipError('PDF sin texto (escaneado o partitura)');
    return { lines: textLines(out.replace(/\f/g, '\n')), origin: 'PDF' };
  }

  if (ext === '.html' || ext === '.htm' || ext === '.php' || ext === '.mht' || ext === '.mhtml') {
    let html = decodeBuffer(buf);
    let url = (/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i.exec(html) || /saved from url=\(\d+\)(\S+)/i.exec(html) || [])[1] || '';
    if (ext === '.mht' || ext === '.mhtml') {
      const parts = htmlFromMhtml(buf.toString('latin1'));
      if (!parts.length) throw new SkipError('pagina guardada sin contenido HTML');
      let best = null;
      for (const part of parts) {
        const g = extractFromHtml(part.html, part.url || url);
        if (g && (!best || g.text.length > best.got.text.length)) best = { got: g, url: part.url || url };
      }
      if (!best) {
        if (parts.some((x) => /e-chords\.com/i.test(x.url) && /var cifra\s*=/.test(x.html))) {
          throw new SkipError('E-Chords guarda la cancion cifrada a proposito: hay que pegarla a mano en Chordy');
        }
        throw new SkipError('la pagina guardada no tiene una cancion con acordes reconocible');
      }
      return {
        lines: textLines(best.got.text),
        weak: { title: best.got.weakTitle, artist: best.got.weakArtist },
        hints: { title: best.got.title, artist: best.got.artist, songKey: keyFromText(best.got.songKey), capo: best.got.capo, source: best.url || undefined },
        origin: `pagina guardada (${best.got.site})`,
        sourceUrl: best.url || null,
      };
    }
    const got = extractFromHtml(html, url);
    if (!got) throw new SkipError('la pagina guardada no tiene una cancion con acordes reconocible');
    return {
      lines: textLines(got.text),
      weak: { title: got.weakTitle, artist: got.weakArtist },
    hints: { title: got.title, artist: got.artist, songKey: keyFromText(got.songKey), capo: got.capo, source: url || undefined },
      origin: `pagina guardada (${got.site})`,
      sourceUrl: url || null,
    };
  }

  if (TEXT_EXT.has(ext) || CHORDPRO_EXT.has(ext) || ext === '') {
    const text = decodeBuffer(buf);
    if (/[\u0000-\u0008\u000E-\u001F]/.test(text.slice(0, 2000))) throw new SkipError('archivo binario');
    return { lines: textLines(text), origin: CHORDPRO_EXT.has(ext) ? 'ChordPro' : 'texto' };
  }

  throw new SkipError(`tipo de archivo no soportado (${ext || 'sin extension'})`);
}

// ---------------------------------------------------------------------------------------------
// Pistas desde el nombre del archivo
// ---------------------------------------------------------------------------------------------

const LATIN_KEY = /^(do|re|mi|fa|sol|la|si)\s*(#|b|sostenido|bemol)?\s*(m|menor|mayor|may)?$/i;

function asKey(part) {
  const p = part.trim().replace(/^en\s+/i, '');
  const k = keyFromText(p.replace(/sostenido/i, '#').replace(/bemol/i, 'b'));
  if (k && (p.length <= 3 || LATIN_KEY.test(p))) return k;
  return null;
}

/**
 * "Fiona Apple - Criminal", "Guarda Che Luna - Em", "redbone en A (capo 1)", "01 - Carne naturaleza",
 * "No le pidas al sol - REm - TD-Boldo", "Black Hole Sun en Ab", "Point of view LA MAYOR".
 * Devuelve titulo/artista tentativos y la variante (tono/capo) si el nombre la indica.
 */
export function parseFilename(path) {
  let stem = basename(path, extname(path));
  const variant = {};
  stem = stem
    .replace(/\(Copia en conflicto[^)]*\)/gi, '')
    .replace(/\s*-\s*Acceso directo$/i, '')
    .replace(/^\(\d+\)\s*/, '')
    .replace(/^\d{1,3}\s*[.)-]\s+(?=\S)/, '')
    .replace(/\s+-\s+(Cifra Club|E-Chords|Chordify|YouTube|LaCuerda(\.net)?)\s*$/i, '')
    .replace(/\s*\((acordes|chords|cifra)\)/gi, '')
    .replace(/\s*\(\d+\)$/, '')
    .replace(/\.(crd|txt|cho|chopro|pro|tab|doc|docx|pdf)$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/(\S)[-]\d$/, '$1') // "BAJAN-2"
    .trim();
  if (/solo letras?/i.test(stem)) variant.lyricsOnly = true;

  const titleFromString = parseTitleString(stem);
  if (!titleFromString.ambiguous && titleFromString.artist) {
    return { title: titleFromString.title, artist: titleFromString.artist, confident: true, variant };
  }

  let m;
  const versionNote = /\s+(version\s+\S+|versi[oó]n\s+\S+|posicion acordes|piano)$/i.exec(stem);
  if (versionNote) {
    variant.label = versionNote[1];
    stem = stem.slice(0, versionNote.index).trim();
  }
  if ((m = /\(\s*capo\s*(\d+)\s*\)/i.exec(stem))) {
    variant.capo = Number(m[1]);
    stem = stem.replace(m[0], '').trim();
  }
  if ((m = /\s+en\s+([A-G][#b]?m?|(?:do|re|mi|fa|sol|la|si)[#b]?m?)\s*$/i.exec(stem))) {
    const k = asKey(m[1]);
    if (k) {
      variant.songKey = k;
      stem = stem.slice(0, m.index).trim();
    }
  }
  if ((m = /\s+((?:do|re|mi|fa|sol|la|si)\s*(?:#|b)?\s*(?:mayor|menor))\s*$/i.exec(stem))) {
    const k = asKey(m[1]);
    if (k) {
      variant.songKey = k;
      stem = stem.slice(0, m.index).trim();
    }
  }
  // Tono pegado al final: "naranjo en florA", "grito santiagueno em", "algo rem".
  if ((m = /^(.*[a-z])([A-G][#b]?m?)$/.exec(stem)) && !/\s/.test(m[2])) {
    variant.songKey = keyFromText(m[2]);
    stem = m[1].trim();
  } else if ((m = /^(.+)\s+([b-gB-G][#b]?m|(?:re|la|mi|sol|fa|si|do)[#b]?m)$/.exec(stem)) && keyFromText(m[2])) {
    variant.songKey = keyFromText(m[2]);
    stem = m[1].trim();
  }
  stem = stem.replace(/\s*[-–]\s*$/, '');
  stem = stem.replace(/\s+(chords|acordes|cifra|tab|letra)\s*$/i, '').replace(/\s*\[[^\]]*\]\s*/g, ' ').trim();

  // "Karma police por Radiohead": titulo por artista.
  if ((m = /^(.+?)\s+(?:por|by)\s+(.+)$/i.exec(stem)) && !stem.includes(' - ')) {
    return { a: m[2].trim(), b: m[1].trim(), confident: false, variant };
  }
  let parts = stem.split(/\s+-\s+/).map((p) => p.trim()).filter(Boolean);
  // Numero de pista al principio.
  if (parts.length > 1 && /^\d{1,3}$/.test(parts[0])) parts = parts.slice(1);
  // Tonos sueltos: "Guarda Che Luna - Em", "No le pidas al sol - REm - TD-Boldo".
  parts = parts.filter((p, i) => {
    const capo = /^(?:capo|cejilla)\s*(?:en\s*)?(\d{1,2})\b/i.exec(p);
    if (capo && i > 0) {
      variant.capo = Number(capo[1]);
      return false;
    }
    if (i === 0) return true;
    const k = asKey(p);
    if (k) {
      variant.songKey = k;
      return false;
    }
    return true;
  });
  if (parts.length > 2) {
    variant.label = parts.slice(2).join(' - ');
    parts = parts.slice(0, 2);
  }
  if (parts.length === 2) return { a: parts[0], b: parts[1], confident: false, variant };
  return { title: tidyCase(parts[0] ?? stem), artist: null, confident: false, variant };
}
