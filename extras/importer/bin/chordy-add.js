#!/usr/bin/env node
// chordy-add: agrega canciones a Chordy desde archivos (.docx, .doc, .txt, ChordPro, PDF, paginas
// guardadas, accesos directos .url) o direcciones web, de a una o por carpetas enteras.
// Sin --aplicar solo genera la vista previa y el informe; no toca la base.
import { readdirSync, statSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join, relative, basename, extname, resolve } from 'node:path';
import { readFile, readUrl, isUrl, parseFilename, SkipError } from '../lib/sources.js';
import { convertSheet } from '../lib/clean.js';
import { fold, tidyCase } from '../lib/text.js';
import { songs, db } from '../lib/chordy.js';
import { groupSongs, titleKey } from '../lib/group.js';
import { detectLanguage } from '../lib/language.js';
import { artistFromHeader, canonicalArtist } from '../lib/artist-hints.js';

const HELP = `Uso: chordy-add [opciones] <archivo | carpeta | url> ...

Sin --aplicar no guarda nada: muestra lo que haria y deja una vista previa de cada cancion.

  --aplicar              guarda las canciones en Chordy
  --tag NOMBRE           etiqueta para todo lo importado (se puede repetir)
  --titulo T             titulo (solo con un elemento)
  --artista A            artista (solo con un elemento)
  --todas                importa tambien las versiones repetidas, con "(version N)"
  --reemplazar           si ya existe en Chordy, la actualiza en vez de saltearla
  --solo-letra           acepta canciones sin acordes
  --salida DIR           donde dejar la vista previa (por defecto /informes/<fecha>)
  --usuario EMAIL        cuenta de Chordy (por defecto, la unica que hay)
`;

function parseArgs(argv) {
  const o = { inputs: [], tags: [], apply: false, all: false, replace: false, lyricsOnly: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`falta el valor de ${a}`);
      return argv[++i];
    };
    if (a === '--aplicar') o.apply = true;
    else if (a === '--tag') o.tags.push(next());
    else if (a === '--titulo') o.title = next();
    else if (a === '--artista') o.artist = next();
    else if (a === '--todas') o.all = true;
    else if (a === '--reemplazar') o.replace = true;
    else if (a === '--solo-letra') o.lyricsOnly = true;
    else if (a === '--salida') o.out = next();
    else if (a === '--usuario') o.user = next();
    else if (a === '--usuario-id') o.userId = next();
    else if (a === '--json') o.json = true;
    else if (a === '-h' || a === '--help') o.help = true;
    else o.inputs.push(a);
  }
  return o;
}

function walk(dir, acc = []) {
  for (const name of readdirSync(dir).sort((a, b) => a.localeCompare(b))) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) {
      // Carpetas de recursos de paginas guardadas ("X_files") y las de informes.
      if (/_files$|^_informes$|^\./.test(name)) continue;
      walk(p, acc);
    } else acc.push(p);
  }
  return acc;
}

const GENERIC_NAME = /^(capo\s*\d*|piano chords|acordes?( .*)?|temas?\s*\d+.*|untitled|documento.*|nuevo.*|cancion|canción|song|lyrics|letra)$/i;

function sourcePriority(origin) {
  if (/ChordPro/.test(origin)) return 1.5;
  if (/Word|texto/.test(origin)) return 1;
  if (/web/.test(origin)) return 1;
  if (/pagina guardada/.test(origin)) return 0.5;
  return 0;
}

function quality(r) {
  const s = r.result.stats;
  return s.chordLines - s.unknown * 3 + Math.min(s.lyricLines, 60) * 0.2 - r.result.warnings.length * 2 + sourcePriority(r.origin);
}

function shortPath(p, roots) {
  for (const root of roots) if (p.startsWith(root)) return relative(root, p) || basename(p);
  return p;
}

const escHtml = (x) => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function htmlReport(rows, summary, applied) {
  const colors = { OK: '#1a7f37', REVISAR: '#9a6700', 'YA EXISTE': '#57606a', DUPLICADO: '#57606a', SALTEADO: '#57606a', ERROR: '#cf222e' };
  const states = [...new Set(rows.map((r) => r.estado))];
  const file = (r) => (r.vista ? r.vista.split('/').map(encodeURIComponent).join('/') : null);
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Importacion a Chordy</title><style>
body{font:14px/1.4 system-ui,sans-serif;margin:16px;color:#1f2328;background:#fff}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #d0d7de;padding:4px 6px;text-align:left;vertical-align:top}
th{position:sticky;top:0;background:#f6f8fa}.st{font-weight:600;white-space:nowrap}.det{color:#57606a;font-size:12px}
label{margin-right:12px;white-space:nowrap}ul{margin:0 0 12px}
@media (prefers-color-scheme:dark){body{background:#0d1117;color:#e6edf3}th{background:#161b22}td,th{border-color:#30363d}.det{color:#8b949e}}
</style></head><body><h1>Importacion a Chordy ${applied ? '(aplicada)' : '(vista previa)'}</h1>
<ul>${summary.filter((l) => l.startsWith('- ')).map((l) => `<li>${escHtml(l.slice(2))}</li>`).join('')}</ul>
<p>${states.map((st) => `<label><input type="checkbox" checked data-st="${escHtml(st)}"> ${escHtml(st)} (${rows.filter((r) => r.estado === st).length})</label>`).join('')}</p>
<p>Tono con * = estimado. Clic en el titulo para ver como queda la cancion.</p>
<table><thead><tr><th>Estado</th><th>Titulo</th><th>Artista</th><th>Tono</th><th>Capo</th><th>Archivo de origen</th></tr></thead><tbody>
${rows.map((r) => `<tr data-st="${escHtml(r.estado)}"><td class="st" style="color:${colors[r.estado] ?? 'inherit'}">${escHtml(r.estado)}</td><td>${file(r) ? `<a href="${file(r)}">${escHtml(r.titulo)}</a>` : escHtml(r.titulo)}</td><td>${escHtml(r.artista)}</td><td>${escHtml(r.tono)}</td><td>${escHtml(r.capo)}</td><td>${escHtml(r.origen)}<div class="det">${escHtml(r.detalle)}</div></td></tr>`).join('\n')}
</tbody></table><script>
for (const cb of document.querySelectorAll('input[data-st]')) cb.addEventListener('change', () => {
  for (const tr of document.querySelectorAll('tr[data-st="' + CSS.escape(cb.dataset.st) + '"]')) tr.hidden = !cb.checked;
});
</script></body></html>`;
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (o.help || o.inputs.length === 0) {
    process.stdout.write(HELP);
    process.exit(o.help ? 0 : 1);
  }

  // 1. Que hay que leer.
  const roots = [];
  const items = [];
  for (const input of o.inputs) {
    if (isUrl(input)) {
      items.push({ kind: 'url', ref: input });
      continue;
    }
    const p = resolve(input);
    const st = statSync(p);
    if (st.isDirectory()) {
      roots.push(p.endsWith('/') ? p : p + '/');
      for (const f of walk(p)) items.push({ kind: 'file', ref: f });
    } else {
      roots.push(resolve(p, '..') + '/');
      items.push({ kind: 'file', ref: p });
    }
  }
  if ((o.title || o.artist) && items.length !== 1) throw new Error('--titulo y --artista son para un solo elemento');
  process.stderr.write(`Leyendo ${items.length} elementos...\n`);

  // 2. Lectura (las paginas web se bajan una sola vez).
  const read = [];
  for (const [n, it] of items.entries()) {
    const label = it.kind === 'url' ? it.ref : shortPath(it.ref, roots);
    if (items.length > 10 && n % 25 === 0) process.stderr.write(`  ${n}/${items.length}\n`);
    try {
      const got = it.kind === 'url' ? await readUrl(it.ref) : await readFile(it.ref);
      read.push({ ...it, label, ...got });
    } catch (e) {
      read.push({ ...it, label, skipped: e instanceof SkipError ? e.message : `error: ${e.message}`, isError: !(e instanceof SkipError) });
    }
  }

  // 3. Primera pasada: que artistas conocemos con seguridad (ChordPro, paginas, nombres tipo UG).
  const knownArtists = new Set();
  const knownTitles = new Set();
  // "No le pidas al sol" es conocido si hay un "No le pidas al sol (primera parte)".
  const bareKey = (t) => titleKey(String(t).replace(/\s*[([].*[)\]]\s*$/, ''));
  const isKnownTitle = (t) => [...knownTitles].some((k) => k === bareKey(t) || k.startsWith(`${bareKey(t)} `));
  const convertOne = (r, fallback) =>
    convertSheet({ lines: r.lines, proportional: r.proportional ?? 0, hints: r.hints ?? {}, fallback });
  for (const r of read) {
    if (r.skipped) continue;
    const res = convertOne(r, {});
    r.pass1 = res;
    if (res.meta.artist && !res.meta.artistGuessed && !res.meta.titleGuessed) knownArtists.add(fold(res.meta.artist));
    if (res.meta.title && !res.meta.titleGuessed) knownTitles.add(bareKey(res.meta.title));
    if (r.kind === 'file') {
      const f = parseFilename(r.ref);
      if (f.confident && f.artist) knownArtists.add(fold(f.artist));
      if (f.confident && f.title) knownTitles.add(bareKey(f.title));
      if (f.title && !f.a) knownTitles.add(bareKey(f.title));
    }
  }

  // 4. Segunda pasada, con lo que dice el nombre del archivo como respaldo.
  for (const r of read) {
    if (r.skipped) continue;
    const fallback = {};
    let filenameGuess = false;
    r.confidence = r.hints?.title ? 3 : r.pass1.meta.title && !r.pass1.meta.titleGuessed ? 3 : 0.5;
    if (r.kind === 'file') {
      const f = parseFilename(r.ref);
      r.variant = f.variant;
      const stem = basename(r.ref, extname(r.ref));
      if (f.variant.lyricsOnly && !o.lyricsOnly) {
        r.skipped = 'el nombre dice que es solo letra';
        continue;
      }
      if (f.a !== undefined) {
        // "A - B": cual es el artista. Primero, artistas conocidos; despues, lo que dice el
        // encabezado del propio archivo; si no, se asume "Artista - Titulo".
        const aKnown = knownArtists.has(fold(f.a));
        const bKnown = knownArtists.has(fold(f.b));
        const headTitle = fold(r.pass1.meta.title);
        let titleIsA = bKnown && !aKnown;
        const BANDISH = /\b(club|band|banda|brothers|sisters|boys|girls|orchestra|orquesta|trio|cuarteto|quartet|y los|and the|& the)\b/i;
        if (!aKnown && !bKnown) {
          if (headTitle && headTitle === fold(f.a)) titleIsA = true;
          else if (headTitle && headTitle === fold(f.b)) titleIsA = false;
          else if (isKnownTitle(f.a) && !isKnownTitle(f.b)) titleIsA = true;
          else if (isKnownTitle(f.b) && !isKnownTitle(f.a)) titleIsA = false;
          else if (BANDISH.test(f.b) && !BANDISH.test(f.a)) titleIsA = true;
        }
        Object.assign(fallback, titleIsA ? { title: f.a, artist: f.b } : { title: f.b, artist: f.a });
        filenameGuess = !(aKnown || bKnown);
        if (r.confidence < 3) r.confidence = filenameGuess ? 1 : 1.5;
      } else if (f.title && !GENERIC_NAME.test(f.title) && !GENERIC_NAME.test(stem)) {
        fallback.title = f.title;
        if (f.artist) fallback.artist = f.artist;
        if (r.confidence < 3) r.confidence = f.confident ? 2 : 1;
      }
      if (f.variant.songKey) fallback.songKey = f.variant.songKey;
      if (f.variant.capo) fallback.capo = f.variant.capo;
    }
    for (const [k, v] of Object.entries(r.weak ?? {})) if (v && fallback[k] == null) fallback[k] = v;
    if (o.title) r.hints = { ...(r.hints ?? {}), title: o.title };
    if (o.artist) r.hints = { ...(r.hints ?? {}), artist: o.artist };
    r.result = convertOne(r, fallback);
    const m = r.result.meta;
    // "Mercedes Sosa, La Pomeña": si el "titulo" es un artista conocido, estan al reves.
    if (m.title && m.artist && knownArtists.has(fold(m.title)) && !knownArtists.has(fold(m.artist))) [m.title, m.artist] = [m.artist, m.title];
    if (filenameGuess && fallback.artist && m.artist === fallback.artist) r.result.warnings.push('artista y titulo deducidos del nombre del archivo: revisar el orden');
    if (m.titleGuessed) r.result.warnings.push('titulo tomado de la primera linea: revisar');
    if (m.artistGuessed) r.result.warnings.push('artista tomado del encabezado: revisar');
    m.title = tidyCase((m.title || '').trim().replace(/^["“]+|["”]+$/g, '')) || null;
    m.artist = tidyCase((m.artist || '').trim()) || null;
    // Sin artista: el encabezado de los archivos viejos (Band:, By:, ARTIST/GROUP:) lo dice.
    if (!m.artist) {
      const hinted = artistFromHeader(r.lines.map((l) => l.text).join('\n'));
      if (hinted) { m.artist = hinted; r.result.warnings.push('artista tomado del encabezado del archivo: revisar'); }
    }
    if (m.artist) m.artist = canonicalArtist(m.artist);
    if (!m.title) {
      r.skipped = 'no se pudo determinar el titulo';
      continue;
    }
    if (r.result.stats.chordLines === 0 && r.result.stats.tabLines < 4 && !o.lyricsOnly) r.skipped = 'no tiene acordes (solo letra u otro contenido)';
    r.quality = quality(r);
  }

  // 5. Canciones, versiones y copias.
  const songsFound = groupSongs(read.filter((r) => !r.skipped));
  const plan = [];
  for (const s of songsFound) {
    const baseTitle = s.collision ? `${s.title} (${s.collision})` : s.title;
    s.versions.forEach((v, vi) => {
      const vm = v.main.result.meta;
      let suffix = '';
      if (vi > 0) {
        const key = v.key ?? vm.songKey;
        const capo = v.main.variant?.capo ?? vm.capo;
        suffix = key ? ` (en ${key}${capo ? `, capo ${capo}` : ''})` : capo ? ` (capo ${capo})` : ` (version ${vi + 1})`;
      }
      const all = [v.main, ...v.dups];
      all.forEach((r, ri) => {
        r.result.meta.artist = s.artist ?? r.result.meta.artist;
        const entry = { r, title: baseTitle + suffix, files: (ri === 0 ? all : [r]).filter((x) => x.kind === 'file').map((x) => x.ref) };
        if (s.collision && ri === 0) r.result.warnings.push('hay otra cancion distinta con el mismo titulo: revisar');
        if (ri === 0 || o.all) {
          if (ri > 0) entry.title += ` (copia ${ri + 1})`;
          entry.action = 'importar';
        } else {
          entry.action = 'duplicado';
          entry.dupOf = v.main.label;
        }
        plan.push(entry);
      });
    });
  }

  // 6. Videos de YouTube sueltos: se enganchan a su cancion como tutorial o grabacion.
  for (const r of read) {
    if (!r.skipped || r.kind !== 'file' || extname(r.ref).toLowerCase() !== '.url') continue;
    const url = (/^URL=(.+)$/im.exec(readFileSync(r.ref, 'latin1')) || [])[1]?.trim();
    if (!url || !/youtube\.com|youtu\.be/i.test(url)) continue;
    const name = fold(basename(r.ref, '.url').replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/i, ''));
    // La cancion cuyo titulo aparece en el nombre del video (el titulo mas largo gana).
    const match = plan
      .filter((e) => e.action === 'importar' && !e.r.result.meta.mediaUrl && fold(e.r.result.meta.title).length >= 4)
      .filter((e) => name.includes(fold(e.r.result.meta.title)))
      .sort((x, y) => fold(y.r.result.meta.title).length - fold(x.r.result.meta.title).length)[0];
    if (!match) continue;
    const field = /tutorial|lesson|leccion|clase|como tocar|cover/i.test(basename(r.ref)) ? 'tutorialUrl' : 'mediaUrl';
    if (match.r.result.meta[field]) continue;
    match.r.result.meta[field] = url;
    match.r.result.notes.push(`${field === 'tutorialUrl' ? 'tutorial' : 'grabacion'} de YouTube: ${r.label}`);
    r.skipped = `video de YouTube enganchado a "${match.title}"`;
  }

  // 7. Contra lo que ya hay en Chordy.
  const { findDuplicate, createSong, updateSong } = await songs();
  const database = await db();
  let userId;
  const users = database.prepare('SELECT id, email FROM user').all();
  if (o.userId) userId = users.find((u) => u.id === o.userId)?.id;
  else if (o.user) userId = users.find((u) => u.email.toLowerCase() === o.user.toLowerCase())?.id;
  else if (users.length === 1) userId = users[0].id;
  if (!userId) throw new Error(o.user ? 'no existe esa cuenta en Chordy' : 'hay mas de una cuenta: indicar --usuario');

  for (const e of plan) {
    if (e.action !== 'importar') continue;
    const dup = findDuplicate(userId, e.title, e.r.result.meta.artist ?? 'Unknown');
    if (dup) {
      e.existing = dup.id;
      e.action = o.replace ? 'reemplazar' : 'ya existe';
    }
  }

  // 8. Vista previa e informe.
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const outDir = o.out ?? join('/informes', `${stamp}${o.apply ? '' : '-vista-previa'}`);
  mkdirSync(join(outDir, 'canciones'), { recursive: true });
  const safe = (s) => s.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120);
  for (const e of plan) {
    const m = e.r.result.meta;
    const head = [
      `Titulo:  ${e.title}`,
      `Artista: ${m.artist ?? '(sin artista)'}`,
      `Tono:    ${m.songKey ?? '-'}${m.keyGuessed ? ' (estimado)' : ''}`,
      m.capo ? `Capo:    ${m.capo}` : null,
      `Origen:  ${e.r.label} [${e.r.origin}]`,
      e.r.result.notes.length ? `Cambios: ${e.r.result.notes.join('; ')}` : null,
      e.r.result.warnings.length ? `Revisar: ${e.r.result.warnings.join('; ')}` : null,
      '='.repeat(60),
      '',
    ].filter((x) => x !== null);
    const dir = e.action === 'duplicado' ? 'duplicados' : 'canciones';
    mkdirSync(join(outDir, dir), { recursive: true });
    const name = safe(`${m.artist ?? 'Sin artista'} - ${e.title}${e.action === 'duplicado' ? ` [${basename(e.r.label)}]` : ''}`);
    e.preview = `${dir}/${name}.txt`;
    writeFileSync(join(outDir, e.preview), head.join('\n') + e.r.result.body + '\n');
  }

  // 9. Guardar.
  let saved = 0;
  if (o.apply) {
    for (const e of plan) {
      if (e.action !== 'importar' && e.action !== 'reemplazar') continue;
      const m = e.r.result.meta;
      const fields = {
        title: e.title,
        artist: m.artist ?? 'Unknown',
        body: e.r.result.body,
        songKey: m.songKey ?? null,
        capo: m.capo ?? null,
        bpm: m.bpm ?? null,
        mediaUrl: m.mediaUrl ?? null,
        tutorialUrl: m.tutorialUrl ?? null,
        year: m.year ?? null,
        language: detectLanguage(e.r.result.body),
      };
      if (e.action === 'reemplazar') {
        updateSong(userId, e.existing, fields, o.tags);
        e.savedId = e.existing;
      } else {
        e.savedId = createSong(userId, { ...fields, sourceText: e.r.lines.map((l) => l.text).join('\n'), sourceFormat: 'text' }, o.tags);
        // "Recently added" = ultima modificacion del archivo original (la mas reciente si vino de varios).
        const times = e.files.map((f) => statSync(f).mtimeMs).filter((t) => t > 0);
        if (times.length) database.prepare('UPDATE songs SET created_at = ? WHERE id = ? AND user_id = ?').run(Math.round(Math.max(...times)), e.savedId, userId);
      }
      saved += 1;
    }
  }

  // 10. Informe.
  const rows = [];
  const status = (e) => {
    if (e.action === 'duplicado') return 'DUPLICADO';
    if (e.action === 'ya existe') return 'YA EXISTE';
    return e.r.result.warnings.length ? 'REVISAR' : 'OK';
  };
  for (const e of plan) {
    const m = e.r.result.meta;
    rows.push({
      estado: status(e),
      titulo: e.title,
      artista: m.artist ?? '',
      tono: (m.songKey ?? '') + (m.keyGuessed ? '*' : ''),
      capo: m.capo ?? '',
      origen: e.r.label,
      tipo: e.r.origin,
      detalle: [e.dupOf ? `misma cancion que: ${e.dupOf}` : null, ...e.r.result.warnings, ...e.r.result.notes].filter(Boolean).join('; '),
      id: e.savedId ?? e.existing ?? '',
      vista: e.preview ?? '',
    });
  }
  for (const r of read.filter((x) => x.skipped)) {
    rows.push({ estado: r.isError ? 'ERROR' : 'SALTEADO', titulo: '', artista: '', tono: '', capo: '', origen: r.label, tipo: '', detalle: r.skipped, id: '', vista: '' });
  }
  const order = { OK: 0, REVISAR: 1, 'YA EXISTE': 2, DUPLICADO: 3, SALTEADO: 4, ERROR: 5 };
  rows.sort((a, b) => order[a.estado] - order[b.estado] || a.artista.localeCompare(b.artista) || a.titulo.localeCompare(b.titulo) || a.origen.localeCompare(b.origen));

  const count = (s) => rows.filter((r) => r.estado === s).length;
  const md = [
    `# Importacion a Chordy (${o.apply ? 'aplicada' : 'vista previa, no se guardo nada'})`,
    '',
    `- Elementos leidos: ${items.length}`,
    `- Canciones a importar: ${count('OK') + count('REVISAR')} (${count('OK')} OK, ${count('REVISAR')} para revisar)`,
    `- Ya existian en Chordy: ${count('YA EXISTE')}`,
    `- Duplicados dentro de la tanda: ${count('DUPLICADO')}`,
    `- Salteados (no son canciones o no se pudieron leer): ${count('SALTEADO')}`,
    `- Errores: ${count('ERROR')}`,
    o.apply ? `- Guardadas: ${saved}` : '',
    '',
    'Tono con * = estimado a partir de los acordes.',
    '',
    '| Estado | Titulo | Artista | Tono | Capo | Archivo | Detalle |',
    '|---|---|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.estado} | ${r.titulo} | ${r.artista} | ${r.tono} | ${r.capo} | ${r.origen.replace(/\|/g, '/')} | ${r.detalle.replace(/\|/g, '/')} |`),
    '',
  ].join('\n');
  writeFileSync(join(outDir, 'informe.md'), md);
  writeFileSync(join(outDir, 'informe.json'), JSON.stringify(rows, null, 2));
  writeFileSync(join(outDir, 'informe.html'), htmlReport(rows, md.split('\n').slice(0, 10), o.apply));

  if (o.json) {
    // Para la app: lo mismo que el informe, mas el contenido de cada cancion.
    const songsOut = plan.map((e) => {
      const m = e.r.result.meta;
      return {
        action: e.action,
        title: e.title,
        artist: m.artist ?? null,
        songKey: m.songKey ?? null,
        capo: m.capo ?? null,
        bpm: m.bpm ?? null,
        mediaUrl: m.mediaUrl ?? null,
        tutorialUrl: m.tutorialUrl ?? null,
        year: m.year ?? null,
        language: detectLanguage(e.r.result.body),
        body: e.r.result.body,
        sourceText: e.r.lines.map((l) => l.text).join('\n'),
        origin: e.r.origin,
        label: e.r.label,
        warnings: e.r.result.warnings,
        notes: e.r.result.notes,
        dupOf: e.dupOf ?? null,
        existing: e.existing ?? null,
        savedId: e.savedId ?? null,
      };
    });
    const skippedOut = read.filter((r) => r.skipped).map((r) => ({ label: r.label, reason: r.skipped, error: Boolean(r.isError) }));
    process.stdout.write(JSON.stringify({ songs: songsOut, skipped: skippedOut, saved }));
    return;
  }
  process.stdout.write(md.split('\n').slice(0, 10).join('\n') + '\n');
  process.stdout.write(`\nInforme y vista previa en: ${outDir}\n`);
}

main().catch((e) => {
  process.stderr.write(`chordy-add: ${e.message}\n`);
  process.exit(1);
});
