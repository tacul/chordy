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

/** A new sort after a click on `column`: first click starts it, the next flips it. */
export function nextSort(current, column) {
  if (current?.column === column) return { column, dir: current.dir === 'asc' ? 'desc' : 'asc' };
  return { column, dir: firstDirection(column) };
}

/** `songs` ordered by a column. Ties fall back to the title, so the order is stable and readable. */
export function sortSongs(songs, { column, dir }) {
  const get = COLUMNS[column]?.value;
  if (!get) return songs;
  const sign = dir === 'desc' ? -1 : 1;
  return [...songs].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    if (x == null && y == null) return text.compare(a.title, b.title);
    if (x == null) return 1;
    if (y == null) return -1;
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : text.compare(String(x), String(y));
    return order * sign || text.compare(a.title, b.title);
  });
}

/** Keep only known column names, in table order, and never an empty table: Title is always there. */
export function cleanColumns(list) {
  const wanted = new Set(Array.isArray(list) ? list : []);
  wanted.add('title');
  return COLUMN_KEYS.filter((key) => wanted.has(key));
}
