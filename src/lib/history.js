import { prepared } from './db.js';

// Historial: antes de una edicion que cambia la hoja o los datos principales se guarda el estado
// anterior. Si ya hay una copia de hace menos de 10 minutos no se agrega otra (el editor guarda
// solo mientras se escribe), y por cancion se conservan las ultimas 30.

const MIN_GAP_MS = 10 * 60 * 1000;
const KEEP = 30;
const WATCHED = ['title', 'artist', 'body', 'songKey', 'capo', 'bpm'];

const norm = (v) => (v === undefined || v === '' ? null : v);

/** `next` usa los nombres del editor (songKey…). Llamar antes de actualizar la fila. */
export function recordHistory(userId, songId, next, { force = false } = {}) {
  const current = prepared('SELECT title, artist, body, song_key AS songKey, capo, bpm FROM songs WHERE id = ? AND user_id = ?').get(Number(songId), userId);
  if (!current) return false;
  if (!force && !WATCHED.some((key) => key in next && norm(next[key]) !== norm(current[key]))) return false;

  const last = prepared('SELECT saved_at FROM song_history WHERE song_id = ? ORDER BY saved_at DESC LIMIT 1').get(Number(songId));
  if (!force && last && Date.now() - last.saved_at < MIN_GAP_MS) return false;

  prepared('INSERT INTO song_history (song_id, user_id, title, artist, body, song_key, capo, bpm) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(Number(songId), userId, current.title, current.artist, current.body, current.songKey, current.capo, current.bpm);
  prepared('DELETE FROM song_history WHERE song_id = ? AND id NOT IN (SELECT id FROM song_history WHERE song_id = ? ORDER BY saved_at DESC, id DESC LIMIT ?)')
    .run(Number(songId), Number(songId), KEEP);
  return true;
}

export function listHistory(userId, songId) {
  return prepared('SELECT id, saved_at AS savedAt, title, artist, body, song_key AS songKey, capo, bpm FROM song_history WHERE song_id = ? AND user_id = ? ORDER BY saved_at DESC, id DESC')
    .all(Number(songId), userId);
}

/** Vuelve a un estado guardado; antes guarda el actual (siempre), asi restaurar tambien se puede deshacer. */
export function restoreHistory(userId, songId, historyId) {
  const entry = prepared('SELECT * FROM song_history WHERE id = ? AND song_id = ? AND user_id = ?').get(Number(historyId), Number(songId), userId);
  if (!entry) return false;
  recordHistory(userId, songId, {}, { force: true });
  prepared('UPDATE songs SET title = ?, artist = ?, body = ?, song_key = ?, capo = ?, bpm = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .run(entry.title, entry.artist, entry.body, entry.song_key, entry.capo, entry.bpm, Date.now(), Number(songId), userId);
  return true;
}
