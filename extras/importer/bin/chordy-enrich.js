#!/usr/bin/env node
// chordy-enrich: completa pais (del artista), idioma (de la letra) y año (primera edicion) de las
// canciones de Chordy. Idioma: local. Pais y año: MusicBrainz, solo con artista y titulo.
// Nunca pisa un dato ya cargado, salvo --forzar. Sin --aplicar, solo muestra lo que haria.
import { writeFileSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';
import net from 'node:net';
import { join } from 'node:path';
import { db } from '../lib/chordy.js';
import { detectLanguage } from '../lib/language.js';
import { fold } from '../lib/text.js';

const args = process.argv.slice(2);
const apply = args.includes('--aplicar');
const force = args.includes('--forzar');
// --nuevas: modo automatico (timer). Solo canciones que no se revisaron, o a las que se les
// cambio el titulo o el artista desde la ultima vez. Sin informe; deja una linea en el journal.
const auto = args.includes('--nuevas');
const STATE = process.env.CHORDY_ENRICH_STATE || join(dirname(process.env.DATABASE_PATH || '/var/lib/chordy/chordy.db'), 'enrich-state.json');
let state = {};
try {
  state = JSON.parse(readFileSync(STATE, 'utf8'));
} catch {
  state = {};
}
const signature = (s) => `${s.title}\u0000${s.artist ?? ''}`;
const onlyId = (() => {
  const i = args.indexOf('--id');
  return i >= 0 ? Number(args[i + 1]) : null;
})();

// Node prueba IPv6 e IPv4 con 250 ms por intento: a MusicBrainz no le alcanza y da ETIMEDOUT.
net.setDefaultAutoSelectFamilyAttemptTimeout(2500);

const UA = 'chordy-fork/1.0 ( https://github.com/meceware/chordy )';
let last = 0;
async function mb(path) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = last + 1100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const res = await fetch(`https://musicbrainz.org/ws/2/${path}`, { headers: { 'user-agent': UA, accept: 'application/json' } });
    if (res.status === 503 || res.status === 429) {
      await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new Error(`MusicBrainz HTTP ${res.status}`);
    return res.json();
  }
  throw new Error('MusicBrainz no responde (limite de pedidos)');
}

const lucene = (s) => s.replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, '\\$1');
// "Redbone (en A, capo 1)", "Faveola (en Bm)", "Guarda Che Luna (2)": el nombre real de la cancion.
const baseTitle = (t) => t.replace(/\s*\((?:en [^)]*|version \d+|copia \d+|capo \d+|\d+)\)\s*$/gi, '').trim();

function similar(a, b) {
  const fa = fold(a);
  const fb = fold(b);
  if (!fa || !fb) return false;
  if (fa === fb || fa.includes(fb) || fb.includes(fa)) return true;
  const ta = new Set(fa.split(' ').filter((w) => w.length >= 3));
  const tb = fb.split(' ').filter((w) => w.length >= 3);
  const common = tb.filter((w) => ta.has(w)).length;
  return common > 0 && common / Math.max(ta.size, tb.length) >= 0.5;
}

// Nombres de artista: minusculas, sin tildes ni signos, sin sacar palabras.
const norm = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// Toda palabra del nombre que tenemos tiene que estar en el de MusicBrainz, cada una con una
// palabra distinta; una inicial ("j c") vale por la palabra completa ("juan carlos").
function covers(ours, theirs) {
  const pool = norm(theirs).split(' ').filter(Boolean);
  const want = norm(ours).split(' ').filter(Boolean);
  if (!want.length || !pool.length) return false;
  for (const w of want) {
    const i = pool.findIndex((p) => p === w || (w.length === 1 && p.startsWith(w)));
    if (i === -1) return false;
    pool.splice(i, 1);
  }
  return true;
}

const artistCache = new Map();
async function findArtist(name) {
  const key = norm(name);
  if (artistCache.has(key)) return artistCache.get(key);
  // Por palabras, no por frase exacta: "Luis A Spinetta" tiene que encontrar a "Luis Alberto Spinetta".
  const words = name.split(/\s+/).filter(Boolean).map(lucene).join(' ');
  const data = await mb(`artist/?fmt=json&limit=15&query=${encodeURIComponent(`artist:(${words}) OR alias:(${words})`)}`);
  const list = (data.artists ?? []).filter((a) => a.score >= 50);
  const names = (a) => [a.name, a['sort-name'], ...(a.aliases ?? []).map((x) => x.name)];
  // Candidatos: los de nombre igual; si no hay, los que contienen todas las palabras.
  let cands = list.filter((x) => names(x).some((n) => norm(n) === key));
  if (!cands.length) cands = list.filter((x) => names(x).some((n) => covers(name, n)));
  const found = cands.slice(0, 5).map((a) => ({ id: a.id, name: a.name, country: a.country ?? null, area: a.area ?? null }));
  artistCache.set(key, found);
  return found;
}

async function countryOf(a) {
  if (a.country === null && a.area) a.country = (await countryOfArea(a.area.id)) ?? '';
  return a.country || null;
}

// Hay varios "Sumo" en MusicBrainz: vale el que tiene grabada esta cancion. Si ninguno la tiene,
// solo se usa el artista si era el unico candidato.
async function resolve(name, title) {
  const cands = await findArtist(name);
  for (const a of cands) {
    const year = await firstYear(title, a.id);
    if (year) return { artist: a, year, country: await countryOf(a) };
  }
  if (cands.length === 1) return { artist: cands[0], year: null, country: await countryOf(cands[0]) };
  return { artist: null, ambiguous: cands.length > 1 };
}

// Sube por "parte de" hasta llegar a un pais (ciudad -> provincia -> pais).
async function countryOfArea(id, depth = 0) {
  if (depth > 4) return null;
  const area = await mb(`area/${id}?fmt=json&inc=area-rels`);
  if (area['iso-3166-1-codes']?.length) return area['iso-3166-1-codes'][0];
  const parent = (area.relations ?? []).find((r) => r.type === 'part of' && r.direction === 'backward' && r.area);
  return parent ? countryOfArea(parent.area.id, depth + 1) : null;
}

async function firstYear(title, artistId) {
  const q = `recording:(${title.split(/\s+/).filter(Boolean).map(lucene).join(' ')}) AND arid:${artistId}`;
  const data = await mb(`recording/?fmt=json&limit=100&query=${encodeURIComponent(q)}`);
  let year = null;
  for (const r of data.recordings ?? []) {
    if (r.score < 80 || !similar(r.title, title)) continue;
    const y = Number(String(r['first-release-date'] ?? '').slice(0, 4));
    if (y >= 1900 && (!year || y < year)) year = y;
  }
  return year;
}

const database = await db();
// Ajuste de cada usuario (Settings en Chordy): quien apago MusicBrainz no manda nada afuera.
const mbOff = new Set();
try {
  for (const r of database.prepare("SELECT user_id FROM user_settings WHERE key = 'musicbrainz.enabled' AND value = '0'").all()) mbOff.add(r.user_id);
} catch {
  // sin tabla de ajustes todavia: todo encendido
}
const rows = database
  .prepare(`SELECT id, user_id, title, artist, body, country, language, year FROM songs ${onlyId ? 'WHERE id = ?' : ''} ORDER BY id`)
  .all(...(onlyId ? [onlyId] : []));
const update = database.prepare('UPDATE songs SET country = ?, language = ?, year = ? WHERE id = ?');

// Copias sin artista de una cancion que si lo tiene (mismo titulo base): heredan el artista, asi
// tambien se pueden filtrar. Solo si hay un unico artista posible.
{
  const { baseTitle } = await import(`${process.env.CHORDY_LIB || '/opt/chordy/src/src/lib'}/versions.js`);
  const all = database.prepare('SELECT id, title, artist FROM songs').all();
  const setArtist = database.prepare("UPDATE songs SET artist = ? WHERE id = ? AND (artist IS NULL OR artist = 'Unknown')");
  for (const s of all) {
    if (s.artist && s.artist !== 'Unknown') continue;
    const base = baseTitle(s.title);
    const known = new Map();
    for (const o of all) if (o.id !== s.id && o.artist && o.artist !== 'Unknown' && baseTitle(o.title) === base) known.set(fold(o.artist), o.artist);
    if (known.size !== 1) continue;
    const artist = [...known.values()][0];
    if (apply || auto) setArtist.run(artist, s.id);
    s.artist = artist;
    process.stdout.write(`${s.title}: artista heredado de su otra version -> ${artist}\n`);
  }
  // Las filas que se procesan abajo tienen que ver el artista nuevo.
  const byId = new Map(all.map((x) => [x.id, x.artist]));
  for (const r of rows) r.artist = byId.get(r.id) ?? r.artist;
}
const pending = auto ? rows.filter((s) => state[s.id] !== signature(s)) : rows;
if (auto && pending.length === 0) process.exit(0);
rows.length = 0;
rows.push(...pending);
// Pasadas cortas en modo automatico: el estado se guarda seguido y una pasada no pasa de 120 canciones,
// asi que si el servicio tarda o falla no se pierde el avance ni se vuelve a empezar de cero.
if (auto && rows.length > 120) rows.length = 120;
const saveState = () => {
  const tmp = `${STATE}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, STATE);
};
let errorsInRow = 0;
const report = [];
let n = 0;
for (const s of rows) {
  n += 1;
  if (n % 20 === 0) process.stderr.write(`  ${n}/${rows.length}\n`);
  const out = { id: s.id, title: s.title, artist: s.artist, country: s.country, language: s.language, year: s.year, notes: [] };
  if (force || !out.language) {
    const l = detectLanguage(s.body);
    if (l) out.language = l;
    else out.notes.push('idioma: poca letra o mezcla');
  }
  const hasArtist = s.artist && s.artist !== 'Unknown';
  const mbOffForSong = mbOff.has(s.user_id);
  if (mbOffForSong) out.notes.push('MusicBrainz apagado en Settings: no se busca pais ni año');
  else if (hasArtist && (force || !out.country || !out.year)) {
    try {
      const r = await resolve(s.artist, baseTitle(s.title));
      if (!r.artist) out.notes.push(r.ambiguous ? 'varios artistas con ese nombre y ninguno tiene la cancion: no se completa' : 'artista no encontrado en MusicBrainz');
      else {
        if ((force || !out.country) && r.country) out.country = r.country;
        if (!r.country) out.notes.push(`sin pais en MusicBrainz (${r.artist.name})`);
        if (force || !out.year) {
          if (r.year) out.year = r.year;
          else out.notes.push('año: cancion no encontrada');
        }
        out.mbArtist = r.artist.name;
      }
    } catch (e) {
      out.notes.push(`error: ${e.message}`);
    }
  } else if (!hasArtist) out.notes.push('sin artista: no se busca pais ni año');
  // Solo se escribe lo que estaba vacio y se encontro; lo cargado a mano queda como esta.
  const changed = out.country !== s.country || out.language !== s.language || out.year !== s.year;
  if ((apply || auto) && changed) update.run(out.country ?? null, out.language ?? null, out.year ?? null, s.id);
  // Con MusicBrainz apagado no se marca como revisada: al volver a encenderlo se completa.
  if (!out.notes.some((x) => x.startsWith('error')) && !mbOffForSong) state[s.id] = signature(s);
  report.push(out);
  errorsInRow = out.notes.some((x) => x.startsWith('error')) ? errorsInRow + 1 : 0;
  if (auto && n % 10 === 0) saveState();
  if (auto && errorsInRow >= 5) {
    process.stderr.write('MusicBrainz no responde: se corta esta pasada y se sigue en la proxima\n');
    break;
  }
}

saveState();
if (auto) {
  for (const r of report) process.stdout.write(`${r.title} / ${r.artist ?? '-'}: pais ${r.country ?? '-'}, idioma ${r.language ?? '-'}, año ${r.year ?? '-'}${r.notes.length ? ` (${r.notes.join('; ')})` : ''}\n`);
  process.exit(0);
}
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
mkdirSync('/informes', { recursive: true });
const file = join('/informes', `explorar-${stamp}${apply ? '' : '-vista-previa'}.md`);
const count = (k) => report.filter((r) => r[k]).length;
writeFileSync(
  file,
  [
    `# Datos para Explorar (${apply ? 'aplicado' : 'vista previa'})`,
    '',
    `- Canciones: ${report.length}`,
    `- Con pais: ${count('country')} · con idioma: ${count('language')} · con año: ${count('year')}`,
    '',
    '| Titulo | Artista | Pais | Idioma | Año | Artista en MusicBrainz | Notas |',
    '|---|---|---|---|---|---|---|',
    ...report.map((r) => `| ${r.title} | ${r.artist ?? ''} | ${r.country ?? ''} | ${r.language ?? ''} | ${r.year ?? ''} | ${r.mbArtist ?? ''} | ${r.notes.join('; ')} |`),
    '',
  ].join('\n'),
);
process.stdout.write(`Canciones: ${report.length}; con pais ${count('country')}, idioma ${count('language')}, año ${count('year')}.\nInforme: ${file}\n`);
