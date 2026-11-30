import test from 'node:test';
import assert from 'node:assert/strict';
import { sortSongs, nextSort, cleanColumns } from './table-sort.js';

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
