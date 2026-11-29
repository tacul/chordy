#!/usr/bin/env node
// Vuelve a convertir canciones ya guardadas desde su texto original (source_text), para aplicar
// mejoras del importador. Solo cambia titulo, artista, año y hoja si la conversion nueva encontro
// un artista que antes no habia. Uso: chordy-reprocess [--aplicar] <id> ...
import { convertSheet } from '../lib/clean.js';
import { db } from '../lib/chordy.js';
import { tidyCase } from '../lib/text.js';

const args = process.argv.slice(2);
const apply = args.includes('--aplicar');
const ids = args.filter((a) => /^\d+$/.test(a)).map(Number);
const database = await db();
const get = database.prepare('SELECT id, title, artist, year, body, source_text AS sourceText FROM songs WHERE id = ?');
const put = database.prepare('UPDATE songs SET title = ?, artist = ?, year = COALESCE(year, ?), body = ?, updated_at = ? WHERE id = ?');
for (const id of ids) {
  const s = get.get(id);
  if (!s?.sourceText) {
    console.log(`${id}: sin texto original`);
    continue;
  }
  const title = s.title.replace(/\.(crd|txt|cho|chopro|pro)$/i, '');
  const res = convertSheet({ lines: s.sourceText.split('\n').map((text) => ({ text })), hints: {}, fallback: { title } });
  const artist = res.meta.artist ? tidyCase(res.meta.artist.trim()) : null;
  // El titulo que ya tenia se respeta (puede llevar "(en D)"); solo se le saca la extension.
  const newTitle = title;
  const better = artist && (!s.artist || s.artist === 'Unknown');
  console.log(`${id}: "${s.title}" / ${s.artist} -> "${newTitle}" / ${artist ?? '-'}${res.meta.year ? ` (${res.meta.year})` : ''}${better ? '' : '  [sin cambios]'}`);
  if (apply && better) put.run(newTitle, artist, res.meta.year ?? null, res.body, Date.now(), id);
}
