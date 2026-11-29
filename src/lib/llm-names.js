import { canonicalArtist } from './artist-canon.js';

// The local language model (Ollama on the home network, see docs/fork/ollama.md) as a reader of
// messy names: given "ATAME Bersuit Vergarabat-Perro amor explota" it returns the artist and the
// title. It only reads what the text says (the model is told never to add an artist from memory),
// and its answer is always a proposal for a person to accept: nothing is saved from here.
//
// What is sent: the song's title (and, to restore spaces, two lyric lines), to the server set in
// Settings (a machine on your own network). `cfg` is { enabled, url, model, restoreModel }.

const SCHEMA = {
  type: 'object',
  properties: { artist: { type: ['string', 'null'] }, title: { type: 'string' } },
  required: ['artist', 'title'],
};

export const llmReady = (cfg) => Boolean(cfg?.enabled && cfg?.url);
const base = (cfg) => String(cfg.url).replace(/\/$/, '');

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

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

export async function askNames(raw, cfg) {
  if (!llmReady(cfg)) throw new Error('The local model is not set up (Settings).');
  const response = await fetch(`${base(cfg)}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cfg.model || 'chordy-names',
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

export async function llmUp(cfg) {
  if (!cfg?.url) return false;
  try {
    return (await fetch(`${base(cfg)}/api/version`, { signal: AbortSignal.timeout(3000) })).ok;
  } catch {
    return false;
  }
}

/** For the settings page: is a server there at `url`, and which models does it have? */
export async function probeOllama(url) {
  const root = String(url).replace(/\/$/, '');
  const version = await fetch(`${root}/api/version`, { signal: AbortSignal.timeout(5000) });
  if (!version.ok) throw new Error(`The server answered ${version.status}.`);
  const tags = await fetch(`${root}/api/tags`, { signal: AbortSignal.timeout(5000) });
  const models = tags.ok ? ((await tags.json()).models ?? []).map((m) => m.name).sort() : [];
  return { version: (await version.json()).version ?? '?', models };
}

const squash = (s) => fold(s).replace(/\s+/g, '');

/** A title that may have lost its spaces: a single word of 8+ letters. Asking is cheap and the answer is checked, so a title that is fine just comes back unchanged. */
export const looksGlued = (title) => /^\p{L}{8,}(\s+\(.*\))?$/u.test(String(title ?? '').trim()) || /\p{L}{14,}/u.test(String(title ?? ''));

/**
 * Puts the spaces and accents back in a glued title ("Todoslosdiasunpoco" -> "Todos los días un poco").
 * The answer is accepted only if it has exactly the same letters as the original: spaces, accents and
 * capitals may change, nothing else. A model that "improves" the title into another one is dropped.
 */
export async function restoreTitle(title, lines = [], cfg) {
  if (!llmReady(cfg)) throw new Error('The local model is not set up (Settings).');
  const response = await fetch(`${base(cfg)}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: cfg.restoreModel || 'llama3.2:3b',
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
