import { canonicalArtist } from './artist-canon.js';

// The local language model (Ollama on the home network, see docs/fork/ollama.md) as a reader of
// messy names: given "ATAME Bersuit Vergarabat-Perro amor explota" it returns the artist and the
// title. It only reads what the text says (the model is told never to add an artist from memory),
// and its answer is always a proposal for a person to accept: nothing is saved from here.
//
// What is sent: the song's title, to the server named in OLLAMA_URL (a machine on your own network).

const SCHEMA = {
  type: 'object',
  properties: { artist: { type: ['string', 'null'] }, title: { type: 'string' } },
  required: ['artist', 'title'],
};

export const llmConfigured = () => Boolean(process.env.OLLAMA_URL);

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Turns the model's JSON into a clean { artist, title }, or null when it is unusable.
 * `raw` is the text the model was given: an artist that does not appear in it is dropped, because
 * a small model asked about a title it does not know tends to answer with an artist it has just
 * seen in its examples. The artist has to be in the name; guessing who plays what is not its job.
 */
export function parseSuggestion(content, raw = null) {
  let out;
  try {
    out = JSON.parse(content);
  } catch {
    return null;
  }
  const title = String(out?.title ?? '').replace(/\s*\((?:cifra|acordes|chords|tab)\)\s*$/i, '').replace(/\s+/g, ' ').trim();
  let artist = out?.artist == null ? '' : String(out.artist).replace(/\s+/g, ' ').trim();
  if (/^(null|none|unknown|n\/a|desconocido|-)$/i.test(artist) || artist.length > 60) artist = '';
  if (artist && raw !== null && !fold(raw).includes(fold(artist))) artist = '';
  if (!title) return null;
  return { artist: artist ? canonicalArtist(artist) : null, title };
}

export async function askNames(raw) {
  const base = process.env.OLLAMA_URL;
  if (!base) throw new Error('The local model is not configured (OLLAMA_URL).');
  const response = await fetch(`${base.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OLLAMA_MODEL || 'chordy-names',
      stream: false,
      format: SCHEMA,
      messages: [{ role: 'user', content: String(raw).slice(0, 300) }],
    }),
    // The first call after a pause loads the model onto the GPU.
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`The local model answered ${response.status}.`);
  const data = await response.json();
  return parseSuggestion(data?.message?.content ?? '', raw);
}

export async function llmUp() {
  const base = process.env.OLLAMA_URL;
  if (!base) return false;
  try {
    return (await fetch(`${base.replace(/\/$/, '')}/api/version`, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
}

const squash = (s) => fold(s).replace(/\s+/g, '');

/** A title that may have lost its spaces: a single word of 8+ letters. Asking is cheap and the answer is checked, so a title that is fine just comes back unchanged. */
export const looksGlued = (title) => /^\p{L}{8,}(\s+\(.*\))?$/u.test(String(title ?? '').trim()) || /\p{L}{14,}/u.test(String(title ?? ''));

/**
 * Puts the spaces and accents back in a glued title ("Todoslosdiasunpoco" -> "Todos los días un poco").
 * The answer is accepted only if it has exactly the same letters as the original: spaces, accents and
 * capitals may change, nothing else. A model that "improves" the title into another one is dropped.
 */
export async function restoreTitle(title, lines = []) {
  const base = process.env.OLLAMA_URL;
  if (!base) throw new Error('The local model is not configured (OLLAMA_URL).');
  const response = await fetch(`${base.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.OLLAMA_RESTORE_MODEL || 'llama3.2:3b',
      stream: false,
      format: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
      options: { temperature: 0 },
      messages: [
        { role: 'system', content: "You fix song titles that lost their spaces and accents because they come from file names, e.g. 'Cuandolosangelesviajan' -> 'Cuando los ángeles viajan'. Use the first lines of the lyrics only to know the language and the spelling. Return JSON {\"title\": string} with the same letters, only adding spaces, accents and capitals. If the title is already fine, return it unchanged." },
        { role: 'user', content: `Title: ${String(title).slice(0, 120)}\nLyrics: ${lines.map((l) => String(l).slice(0, 70)).slice(0, 2).join(' / ')}` },
      ],
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error(`The local model answered ${response.status}.`);
  let out;
  try {
    out = JSON.parse((await response.json())?.message?.content ?? '');
  } catch {
    return null;
  }
  const fixed = String(out?.title ?? '').replace(/\s+/g, ' ').trim();
  return fixed && squash(fixed) === squash(title) ? fixed : null;
}
