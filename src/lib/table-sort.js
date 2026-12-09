import { artistOf } from './display.js';

// The columns of the table view. `value` is what the column sorts by: text sorts A→Z, numbers small
// to large, and a song with nothing in that column goes to the end whichever way it is sorted.
export const COLUMNS = {
  fav: { label: 'Favourite', short: '★', value: (s) => (s.favourite ? 1 : 0), first: 'desc' },
  key: { label: 'Key', short: 'Key', value: (s) => s.songKey || null },
  title: { label: 'Title', short: 'Title', value: (s) => s.title },
  artist: { label: 'Artist', short: 'Artist', value: (s) => artistOf(s) },
  tags: { label: 'Tags', short: 'Tags', value: (s) => (s.tags?.length ? s.tags.join(', ') : null) },
  capo: { label: 'Capo', short: 'Capo', value: (s) => (s.capo ? Number(s.capo) : null) },
  year: { label: 'Year', short: 'Year', value: (s) => (s.year ? Number(s.year) : null) },
  language: { label: 'Language', short: 'Lang', value: (s) => s.language || null },
  country: { label: 'Country', short: 'Country', value: (s) => s.country || null },
  added: { label: 'Recently added', short: 'Added', value: (s) => s.createdAt ?? null, first: 'desc' },
  opened: { label: 'Opened', short: 'Opened', value: (s) => s.viewedAt ?? null, first: 'desc' },
};

export const COLUMN_KEYS = Object.keys(COLUMNS);
export const DEFAULT_COLUMNS = ['fav', 'key', 'title', 'artist', 'tags', 'added', 'opened'];

const text = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** The direction a column starts in when its header is first clicked. */
export const firstDirection = (column) => COLUMNS[column]?.first ?? 'asc';

// Only the title is close to unique: nothing is left for a later criterion to decide after it. Dates
// are not (many songs have no "opened" yet and tie), so the order before them stays as a tie-break.
const UNIQUE = new Set(['title']);
const MAX_THEN = 2;

/**
 * A new sort after a click on `column`. The first click starts it and the next flips it. Clicking
 * another column makes it the main order and keeps the previous ones behind it (`then`), so
 * Artist after Key reads as "by artist, within an artist by key".
 */
export function nextSort(current, column) {
  if (current?.column === column) return { ...current, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  const before = current ? [{ column: current.column, dir: current.dir }, ...(current.then ?? [])] : [];
  const then = [];
  for (const step of before) {
    if (step.column === column || then.some((t) => t.column === step.column)) continue;
    // Title A→Z is already the last tie-break of every order, so it is not worth a place.
    if (step.column === 'title' && step.dir === 'asc') break;
    then.push(step);
    if (UNIQUE.has(step.column)) break;
  }
  const next = { column, dir: firstDirection(column) };
  return then.length > 0 && !UNIQUE.has(column) ? { ...next, then: then.slice(0, MAX_THEN) } : next;
}

/** One criterion as a comparison: empty values go last whichever way it runs. */
function byColumn({ column, dir }) {
  const get = COLUMNS[column]?.value;
  if (!get) return null;
  const sign = dir === 'desc' ? -1 : 1;
  return (a, b) => {
    const x = get(a);
    const y = get(b);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (typeof x === 'number' && typeof y === 'number' ? x - y : text.compare(String(x), String(y))) * sign;
  };
}

/** `songs` ordered by a column, then by the ones kept behind it. Ties fall back to the title. */
export function sortSongs(songs, sort) {
  const steps = [sort, ...(sort?.then ?? [])].map((step) => step && byColumn(step)).filter(Boolean);
  if (steps.length === 0) return songs;
  return [...songs].sort((a, b) => {
    for (const compare of steps) {
      const order = compare(a, b);
      if (order) return order;
    }
    return text.compare(a.title, b.title);
  });
}

/** A saved sort checked on the way back in: known columns only, directions asc or desc. */
export function cleanSort(value) {
  const step = (v) => (v && COLUMN_KEYS.includes(v.column) && ['asc', 'desc'].includes(v.dir) ? { column: v.column, dir: v.dir } : null);
  const main = step(value);
  if (!main) return null;
  const then = (Array.isArray(value.then) ? value.then : []).map(step).filter(Boolean).filter((t, i, all) => t.column !== main.column && all.findIndex((o) => o.column === t.column) === i).slice(0, MAX_THEN);
  return then.length > 0 ? { ...main, then } : main;
}

/** Keep only known column names, in table order, and never an empty table: Title is always there. */
export function cleanColumns(list) {
  const wanted = new Set(Array.isArray(list) ? list : []);
  wanted.add('title');
  return COLUMN_KEYS.filter((key) => wanted.has(key));
}
