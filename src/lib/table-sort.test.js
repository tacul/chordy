import test from 'node:test';
import assert from 'node:assert/strict';
import { sortSongs, nextSort, cleanColumns, cleanSort } from './table-sort.js';

const songs = [
  { id: 1, title: 'Beta', artist: 'Zed', year: 1999, songKey: 'Em' },
  { id: 2, title: 'alpha', artist: 'Amy', year: null, songKey: null },
  { id: 3, title: 'Gamma', artist: 'Bob', year: 1985, songKey: 'C' },
];
const ids = (list) => list.map((s) => s.id);

test('text sorts without caring about case, both ways', () => {
  assert.deepEqual(ids(sortSongs(songs, { column: 'title', dir: 'asc' })), [2, 1, 3]);
  assert.deepEqual(ids(sortSongs(songs, { column: 'title', dir: 'desc' })), [3, 1, 2]);
});

test('numbers sort by value and empty cells stay last either way', () => {
  assert.deepEqual(ids(sortSongs(songs, { column: 'year', dir: 'asc' })), [3, 1, 2]);
  assert.deepEqual(ids(sortSongs(songs, { column: 'year', dir: 'desc' })), [1, 3, 2]);
  assert.deepEqual(ids(sortSongs(songs, { column: 'key', dir: 'asc' })), [3, 1, 2]);
});

test('the original array is not changed', () => {
  sortSongs(songs, { column: 'artist', dir: 'desc' });
  assert.deepEqual(ids(songs), [1, 2, 3]);
});

test('a header click starts a column and the next click flips it', () => {
  const first = nextSort(null, 'title');
  assert.deepEqual(first, { column: 'title', dir: 'asc' });
  assert.deepEqual(nextSort(first, 'title'), { column: 'title', dir: 'desc' });
  assert.deepEqual(nextSort(first, 'added'), { column: 'added', dir: 'desc' });
});

test('columns are cleaned: unknown dropped, title always kept, table order', () => {
  assert.deepEqual(cleanColumns(['opened', 'nope', 'key']), ['key', 'title', 'opened']);
  assert.deepEqual(cleanColumns(null), ['title']);
});

test('the previous order stays behind the new one', () => {
  const byKey = nextSort(null, 'key');
  const byArtist = nextSort(byKey, 'artist');
  assert.deepEqual(byArtist, { column: 'artist', dir: 'asc', then: [{ column: 'key', dir: 'asc' }] });
  // Flipping the main column keeps what is behind it.
  assert.deepEqual(nextSort(byArtist, 'artist'), { column: 'artist', dir: 'desc', then: [{ column: 'key', dir: 'asc' }] });
  // A third click keeps the two before it, and a column already behind moves to the front, not twice.
  const third = nextSort(byArtist, 'year');
  assert.deepEqual(third.then.map((t) => t.column), ['artist', 'key']);
  assert.deepEqual(nextSort(third, 'key').then.map((t) => t.column), ['year', 'artist']);
});

test('nothing is kept behind the title, but dates keep what came before', () => {
  // Added then Opened: the songs never opened stay in the order they were added.
  assert.deepEqual(nextSort(nextSort(null, 'added'), 'opened'), { column: 'opened', dir: 'desc', then: [{ column: 'added', dir: 'desc' }] });
  // Title A→Z is the implicit last tie-break, so it takes no place; Z→A does.
  assert.deepEqual(nextSort(nextSort(null, 'title'), 'artist'), { column: 'artist', dir: 'asc' });
  const zToA = nextSort(nextSort(null, 'title'), 'title');
  assert.deepEqual(nextSort(zToA, 'artist'), { column: 'artist', dir: 'asc', then: [{ column: 'title', dir: 'desc' }] });
  // Nothing is kept behind a title: Key, Title, Artist leaves just the artist.
  assert.deepEqual(nextSort(nextSort(nextSort(null, 'key'), 'title'), 'artist'), { column: 'artist', dir: 'asc' });
  // Sorting by the title makes what was before it pointless.
  assert.deepEqual(nextSort(nextSort(null, 'key'), 'title'), { column: 'title', dir: 'asc' });
});

test('songs are ordered by the main column, then by the ones behind it', () => {
  const rows = [
    { id: 1, title: 'A', artist: 'Zed', songKey: 'Em' },
    { id: 2, title: 'B', artist: 'Zed', songKey: 'C' },
    { id: 3, title: 'C', artist: 'Amy', songKey: 'Em' },
    { id: 4, title: 'D', artist: 'Amy', songKey: null },
  ];
  assert.deepEqual(ids(sortSongs(rows, { column: 'artist', dir: 'asc', then: [{ column: 'key', dir: 'asc' }] })), [3, 4, 2, 1]);
  assert.deepEqual(ids(sortSongs(rows, { column: 'artist', dir: 'asc', then: [{ column: 'key', dir: 'desc' }] })), [3, 4, 1, 2]);
});

test('a saved sort is cleaned on the way back in', () => {
  assert.equal(cleanSort(null), null);
  assert.equal(cleanSort({ column: 'nope', dir: 'asc' }), null);
  assert.deepEqual(cleanSort({ column: 'artist', dir: 'asc', then: [{ column: 'artist', dir: 'asc' }, { column: 'x', dir: 'asc' }, { column: 'key', dir: 'desc' }] }), { column: 'artist', dir: 'asc', then: [{ column: 'key', dir: 'desc' }] });
  assert.deepEqual(cleanSort({ column: 'title', dir: 'desc' }), { column: 'title', dir: 'desc' });
});

test('songs never opened keep the order they were added in', () => {
  const rows = [
    { id: 1, title: 'A', createdAt: 5, viewedAt: null },
    { id: 2, title: 'B', createdAt: 9, viewedAt: null },
    { id: 3, title: 'C', createdAt: 1, viewedAt: 100 },
    { id: 4, title: 'D', createdAt: 7, viewedAt: null },
  ];
  assert.deepEqual(ids(sortSongs(rows, { column: 'opened', dir: 'desc', then: [{ column: 'added', dir: 'desc' }] })), [3, 2, 4, 1]);
});
