// Paginas web: descarga (con un identificador honesto y sin esquivar bloqueos) y extraccion de
// la cancion. Hay extractores para los sitios conocidos y uno generico para el resto.
import { parse } from 'node-html-parser';
import { decodeEntities, normaliseChars, tidyCase, fold } from './text.js';
import { chordScore } from './clean.js';

const UA = 'Mozilla/5.0 (X11; Linux x86_64) chordy-import/1.0';
let lastFetch = 0;

export class BlockedError extends Error {}

export async function fetchPage(url) {
  // Una pagina por segundo como mucho, para no castigar a nadie en una carga masiva.
  const wait = lastFetch + 1000 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastFetch = Date.now();

  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'text/html,*/*;q=0.8' }, redirect: 'follow' });
  if (res.status === 403 || res.status === 429) throw new BlockedError(`el sitio no permite la descarga automatica (HTTP ${res.status})`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const type = res.headers.get('content-type') || '';
  let charset = (/charset=([\w-]+)/i.exec(type) || [])[1];
  if (!charset) {
    const head = buf.subarray(0, 4000).toString('latin1');
    charset = (/<meta[^>]+charset=["']?([\w-]+)/i.exec(head) || [])[1] || 'utf-8';
  }
  let html;
  try {
    html = new TextDecoder(charset.toLowerCase()).decode(buf);
  } catch {
    html = new TextDecoder('utf-8').decode(buf);
  }
  return { html, url: res.url || url };
}

// Texto de un nodo respetando saltos de linea y espacios (para <pre> y similares).
function preText(node) {
  let html = node.innerHTML;
  html = html.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|tr|h\d)>/gi, '\n');
  html = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, '');
  html = html.replace(/<[^>]+>/g, '');
  return normaliseChars(decodeEntities(html));
}

function ultimateGuitar(root) {
  const store = root.querySelector('.js-store');
  if (!store) return null;
  let data;
  try {
    data = JSON.parse(decodeEntities(store.getAttribute('data-content')));
  } catch {
    return null;
  }
  const page = data?.store?.page?.data;
  const content = page?.tab_view?.wiki_tab?.content;
  if (!content) return null;
  const tab = page.tab ?? {};
  const meta = page.tab_view?.meta ?? {};
  const text = content.replace(/\[\/?(ch|tab)\]/g, '');
  return {
    text,
    title: tab.song_name,
    artist: tab.artist_name,
    songKey: meta.tonality || tab.tonality_name || null,
    capo: meta.capo ? Number(meta.capo) || null : null,
    site: 'ultimate-guitar',
  };
}

function laCuerda(root) {
  const body = root.querySelector('#t_body pre') || root.querySelector('#t_body');
  if (!body) return null;
  const title = root.querySelector('#tH1 h1 a')?.text?.trim();
  const artist = root.querySelector('#tH1 h2 a')?.text?.trim();
  return { text: preText(body), title: decodeEntities(title ?? ''), artist: decodeEntities(artist ?? ''), site: 'lacuerda' };
}

function eChords(root) {
  const core = root.querySelector('pre#core') || root.querySelector('#core pre') || root.querySelector('pre.core');
  if (!core) return null;
  const title = root.querySelector('h1')?.text?.trim();
  const artist = root.querySelector('h2 a, .t3 a')?.text?.trim();
  return { text: preText(core), title, artist, site: 'e-chords' };
}

function cifraClub(root) {
  const pre = root.querySelector('pre[data-chord-content]') || root.querySelector('.cifra_cnt pre') || root.querySelector('div.cifra pre');
  if (!pre) return null;
  const title = (root.querySelector('h1.t1') || root.querySelector('h1'))?.text?.trim();
  const h2 = root.querySelectorAll('h2').find((h) => !/u-srOnly/.test(h.getAttribute('class') || ''));
  const artist = (root.querySelector('h2.t3 a') || h2)?.text?.trim();
  // Cada linea viene en su propio <div>, con el salto ya adentro.
  const html = pre.innerHTML.replace(/\n\s*<\/div>/g, '</div>');
  return { text: preText({ innerHTML: html }), title, artist, site: 'cifraclub' };
}

// Generico: el bloque con mas pinta de cancion con acordes. Primero los <pre>; si no hay, el
// tramo del cuerpo de la pagina con mas lineas de acordes.
function generic(root) {
  let best = null;
  for (const pre of root.querySelectorAll('pre')) {
    const text = preText(pre);
    const score = chordScore(text);
    if (!best || score > best.score) best = { text, score };
  }
  if (!best || best.score < 3) {
    const body = root.querySelector('body') ?? root;
    for (const bad of body.querySelectorAll('script,style,noscript,nav,header,footer,iframe,form')) bad.remove();
    const text = preText(body);
    const lines = text.split('\n');
    // Ventana alrededor de las lineas de acordes.
    const flags = lines.map((l) => chordScore(l) > 0);
    const first = flags.indexOf(true);
    const last = flags.lastIndexOf(true);
    if (first !== -1) {
      const from = Math.max(0, first - 3);
      const to = Math.min(lines.length, last + 4);
      const cand = lines.slice(from, to).join('\n');
      const score = chordScore(cand);
      if (!best || score > best.score) best = { text: cand, score };
    }
  }
  if (!best) return null;
  return { text: best.text, site: 'generico' };
}

function titleHints(root) {
  const og = root.querySelector('meta[property="og:title"]')?.getAttribute('content');
  const t = og || root.querySelector('title')?.text || '';
  return parseTitleString(decodeEntities(t));
}

// "ESPERAR, Arbol: Acordes", "WORK SONG CHORDS by Hozier @ Ultimate-Guitar.Com",
// "Videotape - Radiohead - Cifra Club", "Mercedes Sosa, La Pomeña: Letra y Acordes"...
export function parseTitleString(raw) {
  let s = normaliseChars(raw).replace(/\s+/g, ' ').trim();
  s = s.replace(/^\(\d+\)\s*/, '');
  s = s.replace(/\s*(@|en|at|para)\s+Ultimate-Guitar(\.Com)?.*$/i, '');
  s = s.replace(/\s+(para guitarra|for guitar).*$/i, '');
  s = s.replace(/\s*[-|]\s*(Cifra Club|E-Chords|Chordify|YouTube|LaCuerda(\.net)?|Acordes\.net)\s*$/i, '');
  s = s.replace(/\s*\((acordes|chords|cifra)\)/i, '');
  let m;
  m = /^(.+?)\s+(?:ACOUSTIC\s+|ACUSTICO\s+)?(?:CHORDS|ACORDES|TAB|TABS|TABLATURA)\b(?:\s*\(ver \d+\))?\s+(?:by|por)\s+(.+)$/i.exec(s);
  if (m) return { title: tidyCase(m[1].trim()), artist: m[2].trim() };
  if (/^(documento sin t[ií]tulo|sin t[ií]tulo|untitled( document)?|nuevo documento)$/i.test(s)) return { title: null, artist: null, ambiguous: true };
  // "ATAME: Pedro Aznar/Ya no hay forma de pedir perdón" (sitio: artista/tema)
  // Tambien "ATAME Artista-Titulo" y "Copia de ATAME ..." (nombres de archivo del mismo sitio).
  m = /^(?:Copia de )?ATAME:?\s+(.+?)\s*[-/]\s*(.+)$/i.exec(s);
  if (m) return { title: m[2].trim(), artist: m[1].trim() };
  m = /^[A-Z][A-Za-z]+:\s*(.+?)\s*\/\s*(.+)$/.exec(s);
  if (m) return { title: m[2].trim(), artist: m[1].trim() };
  // Lacuerda: "TITULO, Artista- Acordes" (el titulo puede tener comas: "A STAROSTA, EL IDIOTA, Pescado Rabioso")
  m = /^(.+),\s*([^,]+?)\s*[-:_]\s*(?:Letra y )?(?:Acordes|Tablatura|Chords|Tab)\s*$/i.exec(s);
  if (m) return { title: tidyCase(m[1].trim()), artist: m[2].trim(), lacuerdaStyle: true };
  m = /^(.+?)\s+-\s+(.+)$/.exec(s);
  if (m) return { title: m[1].trim(), artist: m[2].trim(), ambiguous: true };
  return { title: s || null, artist: null, ambiguous: true };
}

// "/tab/hozier/work-song-chords-1477621", "/mercedes_sosa/la_pomenia.shtml", "/radiohead/videotape/"
export function slugHints(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const words = (s) => decodeURIComponent(s).replace(/[-_]+/g, ' ').trim();
  let m;
  if (/ultimate-guitar/.test(u.hostname) && (m = /\/tab\/([^/]+)\/(.+?)-(?:chords|tabs?|bass|ukulele|official|power)(?:-\d+)?$/.exec(u.pathname))) return { artist: words(m[1]), title: words(m[2]) };
  if (/lacuerda/.test(u.hostname) && (m = /^\/([^/]+)\/([^/.]+?)(?:-\d+)?\.shtml$/.exec(u.pathname))) return { artist: words(m[1]), title: words(m[2]) };
  if (/cifraclub/.test(u.hostname) && (m = /^\/([^/]+)\/([^/]+)\/?/.exec(u.pathname))) return { artist: words(m[1]), title: words(m[2]) };
  return null;
}

export function extractFromHtml(html, url = '') {
  const root = parse(html, { comment: false, blockTextElements: { script: true, style: true, pre: true } });
  const host = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  })();
  const hints = titleHints(root);
  const tries = [];
  if (/ultimate-guitar/.test(host) || root.querySelector('.js-store')) tries.push(ultimateGuitar);
  if (/lacuerda/.test(host) || root.querySelector('#t_body')) tries.push(laCuerda);
  if (/e-chords/.test(host) || root.querySelector('pre#core')) tries.push(eChords);
  if (/cifraclub/.test(host) || root.querySelector('.cifra_cnt')) tries.push(cifraClub);
  tries.push(generic);
  const canonical = root.querySelector('link[rel="canonical"]')?.getAttribute('href') || root.querySelector('meta[property="og:url"]')?.getAttribute('content') || url;
  const slug = slugHints(canonical) || slugHints(url);
  const near = (a, b) => a && b && (fold(a) === fold(b) || fold(a).replace(/ni/g, 'n') === fold(b).replace(/ni/g, 'n'));
  for (const fn of tries) {
    const got = fn(root);
    if (got && got.text && chordScore(got.text) > 0) {
      let title = got.title || (hints.ambiguous && !slug ? null : hints.title);
      let artist = got.artist || (hints.ambiguous ? null : hints.artist);
      // La direccion manda para saber cual es cual.
      if (slug && near(title, slug.artist) && (!artist || near(artist, slug.title) || !near(artist, slug.artist))) [title, artist] = [artist, title];
      if (slug && hints.ambiguous && !got.title) {
        title = near(hints.title, slug.artist) ? hints.artist : hints.title;
        artist = near(hints.title, slug.artist) ? hints.title : hints.artist;
      }
      // Lo generico (el <title> de cualquier pagina) vale como respaldo, no como dato.
      const weak = got.site === 'generico';
      return { ...got, title: weak ? null : title, artist: weak ? null : artist, weakTitle: weak ? title : null, weakArtist: weak ? artist : null, slug, hints };
    }
  }
  return null;
}

// Paginas guardadas como .mht / .mhtml: se busca la parte text/html y se decodifica.
export function htmlFromMhtml(raw) {
  // Puede haber multipart anidado (IE8 guarda multipart/related > multipart/alternative).
  const boundaries = [...raw.matchAll(/boundary="?([^"\r\n;]+)"?/gi)].map((m) => m[1]);
  let parts = [raw];
  for (const b of boundaries) parts = parts.flatMap((p) => p.split(`--${b}`));
  const found = [];
  for (const part of parts) {
    const headerEnd = part.search(/\r?\n\r?\n/);
    if (headerEnd === -1) continue;
    const headers = part.slice(0, headerEnd);
    if (!/content-type:\s*text\/html/i.test(headers)) continue;
    let body = part.slice(headerEnd).replace(/^\r?\n\r?\n/, '');
    const charset = (/charset="?([\w-]+)/i.exec(headers) || [])[1] || 'utf-8';
    const location = (/content-location:\s*(\S+)/i.exec(headers) || [])[1] || '';
    let bytes;
    if (/quoted-printable/i.test(headers)) {
      body = body.replace(/=\r?\n/g, '');
      bytes = Buffer.from(body.replace(/=([0-9A-F]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16))), 'latin1');
    } else if (/base64/i.test(headers)) {
      bytes = Buffer.from(body.replace(/\s+/g, ''), 'base64');
    } else {
      bytes = Buffer.from(body, 'latin1');
    }
    let html;
    try {
      html = new TextDecoder(charset.toLowerCase()).decode(bytes);
    } catch {
      html = bytes.toString('utf8');
    }
    found.push({ html, url: location });
  }
  return found;
}
