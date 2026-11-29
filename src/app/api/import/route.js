// Importar canciones desde archivos o una direccion web, con el importador del homelab
// (/opt/chordy/importer). Corre como proceso aparte para no meter su codigo en el bundle.
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { sessionFor } from '@/lib/session';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IMPORTER = process.env.CHORDY_IMPORTER || '/opt/chordy/importer/bin/chordy-add.js';
const MAX_FILES = 50;
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_TOTAL_BYTES = 100 * 1024 * 1024;
const TIMEOUT_MS = 5 * 60 * 1000;

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [IMPORTER, ...args], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), TIMEOUT_MS);
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(err.split('\n').filter(Boolean).pop() || `el importador termino con codigo ${code}`));
      try {
        resolve(JSON.parse(out));
      } catch {
        reject(new Error('respuesta invalida del importador'));
      }
    });
  });
}

// Ruta relativa de un archivo subido como carpeta: cada tramo se limpia y no puede salirse de la
// carpeta de trabajo (nada de "..", ni rutas absolutas, ni caracteres de control).
function safePath(relative, fallback) {
  const parts = String(relative || '')
    .split(/[\\/]+/)
    .map((p) => p.replace(/[\u0000-\u001f]/g, '_').slice(0, 180))
    .filter((p) => p && p !== '.' && p !== '..');
  return parts.length ? parts.slice(-8) : [fallback];
}

// Solo el nombre, sin rutas ni caracteres raros: el nombre se usa para deducir titulo y artista.
function safeName(name, i) {
  const base = basename(String(name || `archivo-${i}`)).replace(/[\u0000-\u001f/\\]/g, '_').slice(0, 180);
  return base || `archivo-${i}`;
}

export async function POST(request) {
  const session = await sessionFor(request);
  const userId = session?.user?.id;
  if (!userId) return Response.json({ error: 'Hay que iniciar sesion.' }, { status: 401 });

  let form;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: 'No se pudo leer el envio.' }, { status: 400 });
  }
  const save = form.get('mode') === 'save';
  const tag = String(form.get('tag') || '').trim().slice(0, 40);
  const url = String(form.get('url') || '').trim();
  const files = form.getAll('files').filter((f) => typeof f === 'object' && f && typeof f.arrayBuffer === 'function');
  // Fecha de modificacion que informa el navegador, para ordenar por "Recently added".
  const mtimes = form.getAll('mtimes').map((m) => Number(m));
  // Ruta dentro de la carpeta elegida (subir carpeta); vacia cuando son archivos sueltos.
  const paths = form.getAll('paths').map(String);

  if (!url && files.length === 0) return Response.json({ error: 'Falta un archivo o una direccion.' }, { status: 400 });
  if (url && !/^https?:\/\/[^\s]+$/i.test(url)) return Response.json({ error: 'La direccion tiene que empezar con http:// o https://' }, { status: 400 });
  if (files.length > MAX_FILES) return Response.json({ error: `Como mucho ${MAX_FILES} archivos por vez.` }, { status: 400 });
  let total = 0;
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) return Response.json({ error: `"${f.name}" pesa mas de 15 MB.` }, { status: 400 });
    total += f.size;
  }
  if (total > MAX_TOTAL_BYTES) return Response.json({ error: 'Los archivos suman mas de 100 MB.' }, { status: 400 });

  const dir = await mkdtemp(join(tmpdir(), 'chordy-import-'));
  try {
    const inputs = [];
    if (url) inputs.push(url);
    const upload = join(dir, 'archivos');
    if (files.length) {
      await import('node:fs/promises').then((fs) => fs.mkdir(upload));
      const used = new Set();
      for (const [i, f] of files.entries()) {
        const parts = paths[i] ? safePath(paths[i], safeName(f.name, i)) : [safeName(f.name, i)];
        let rel = parts.join('/');
        // Mismo nombre en la misma carpeta: se desambigua con una carpeta, sin tocar el nombre del archivo.
        if (used.has(rel)) rel = [`copia-${i}`, ...parts].join('/');
        used.add(rel);
        const target = join(upload, ...rel.split('/'));
        await import('node:fs/promises').then((fs) => fs.mkdir(join(target, '..'), { recursive: true }));
        await writeFile(target, Buffer.from(await f.arrayBuffer()));
        const t = mtimes[i];
        if (Number.isFinite(t) && t > 0 && t <= Date.now() + 86400000) await utimes(target, new Date(), new Date(t));
      }
      inputs.push(upload);
    }
    const args = ['--json', '--usuario-id', userId, '--salida', join(dir, 'informe')];
    if (save) args.push('--aplicar');
    if (save && tag) args.push('--tag', tag);
    const result = await run([...args, ...inputs]);
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: `No se pudo importar: ${e.message}` }, { status: 500 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
