import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Funciones propias del fork sobre una base temporal con las migraciones reales.
process.env.DATABASE_PATH = join(mkdtempSync(join(tmpdir(), 'chordy-test-')), 'test.db');

const { getDb } = await import('./db.js');
const songs = await import('./songs.js');
const trash = await import('./trash.js');
const history = await import('./history.js');
const merge = await import('./merge.js');
const { baseTitle, sameArtist, versionsOf } = await import('./versions.js');

const U = 'user-1';
const sheet = (lyrics, chords = 'G D') => `${chords}\n${lyrics}\n`;
const LYRICS = 'somewhere over the rainbow way up high';

function add(title, body, extra = {}, tags = []) {
  return songs.createSong(
    U,
    { title, artist: 'Unknown', body, sourceText: body, sourceFormat: 'text', songKey: null, capo: null, bpm: null, mediaUrl: null, tutorialUrl: null, ...extra },
    tags,
  );
}

// updateSong espera todos los campos del editor.
const FULL = { title: '', artist: 'Unknown', body: '', songKey: null, capo: null, bpm: null, mediaUrl: null, tutorialUrl: null };
const edit = (id, patch, tags = []) => songs.updateSong(U, id, { ...FULL, ...patch }, tags);

before(() => {
  const db = getDb();
  const dir = join(import.meta.dirname, '..', '..', 'migrations');
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(join(dir, name), 'utf8'));
});

test('base titles drop capo, key and version suffixes', () => {
  assert.equal(baseTitle('Redbone (en A, capo 1)'), 'redbone');
  assert.equal(baseTitle('Ojalá (2)'), 'ojala');
  assert.ok(sameArtist('Unknown', 'Pez'));
  assert.ok(!sameArtist('Sumo', 'Pez'));
});

test('bulk edit adds, removes and replaces tags, and prunes empty ones', () => {
  const a = add('Bulk A', sheet('alpha beta gamma delta epsilon zeta'), {}, ['old']);
  const b = add('Bulk B', sheet('one two three four five six seven'));
  assert.equal(songs.bulkUpdateSongs(U, [a, b], { addTags: ['new'] }), 2);
  assert.deepEqual(songs.getSong(U, a).tags.sort(), ['new', 'old']);
  songs.bulkUpdateSongs(U, [a], { removeTags: ['old'] });
  assert.deepEqual(songs.getSong(U, a).tags, ['new']);
  songs.bulkUpdateSongs(U, [a, b], { setTags: ['only'] });
  assert.deepEqual(songs.listTags(U), ['only']);
  songs.bulkUpdateSongs(U, [a], { year: 1999, createdAt: 1_600_000_000_000, country: null });
  const row = songs.getSong(U, a);
  assert.equal(row.year, 1999);
  assert.equal(row.createdAt, 1_600_000_000_000);
  assert.equal(songs.bulkUpdateSongs('someone-else', [a], { year: 1 }), 0);
});

test('deleting sends a song to the trash and restoring brings it back with tags and history', () => {
  const id = add('Trash me', sheet('trash lyrics that are long enough here'), {}, ['t1']);
  edit(id, { title: 'Trash me', body: sheet('trash lyrics that are long enough here', 'C F') }, ['t1']);
  assert.equal(history.listHistory(U, id).length, 1);
  songs.deleteSong(U, id);
  assert.equal(songs.getSong(U, id), null);
  const [entry] = trash.listTrash(U).filter((t) => t.title === 'Trash me');
  assert.ok(entry);
  const back = trash.restoreFromTrash(U, entry.id);
  assert.equal(back, id);
  assert.deepEqual(songs.getSong(U, back).tags, ['t1']);
  assert.equal(history.listHistory(U, back).length, 1);
  assert.equal(trash.listTrash(U).filter((t) => t.title === 'Trash me').length, 0);
});

test('trash entries expire after 30 days', () => {
  const id = add('Old trash', sheet('expired lyrics that are long enough too'));
  trash.trashSongs(U, [id], 'deleted');
  getDb().prepare('UPDATE trash SET deleted_at = ? WHERE title = ?').run(Date.now() - trash.RETENTION_MS - 1000, 'Old trash');
  assert.equal(trash.listTrash(U).filter((t) => t.title === 'Old trash').length, 0);
});

test('history is throttled, capped and restorable', () => {
  const id = add('Hist', sheet('history lyrics that are long enough now'));
  edit(id, { title: 'Hist', body: sheet('history lyrics that are long enough now', 'A E') });
  edit(id, { title: 'Hist', body: sheet('history lyrics that are long enough now', 'B F#') });
  assert.equal(history.listHistory(U, id).length, 1, 'a second edit within 10 minutes adds nothing');
  const [first] = history.listHistory(U, id);
  assert.ok(first.body.startsWith('G D'));
  assert.ok(history.restoreHistory(U, id, first.id));
  assert.ok(songs.getSong(U, id).body.startsWith('G D'));
  assert.equal(history.listHistory(U, id).length, 2, 'restoring saves the state it replaces');
  assert.equal(history.recordHistory(U, id, { body: songs.getSong(U, id).body }), false, 'an unchanged save is not recorded');
});

test('fingerprint separates lyrics from chords', () => {
  const a = merge.fingerprint(sheet(LYRICS, 'G D Em C'));
  const b = merge.fingerprint(sheet(LYRICS, 'A E F#m D'));
  assert.equal(a.lyrics, b.lyrics);
  assert.notEqual(a.chords, b.chords);
  assert.equal(merge.relation({ body: sheet(LYRICS) }, { body: sheet(LYRICS) }), 'identical');
  assert.equal(merge.relation({ body: sheet(LYRICS) }, { body: sheet(LYRICS, 'A E') }), 'version');
  assert.equal(merge.relation({ body: sheet(LYRICS) }, { body: sheet('completely different words about another thing') }), 'different');
});

test('duplicates: exact copies and unlinked same-lyrics songs are found, versions are left alone', () => {
  const lyrics = 'unique duplicate finder lyrics for the tests only';
  const best = add('Dup Song', sheet(lyrics), { artist: 'Band', country: 'AR', year: 1990 }, ['rock']);
  const copy = add('Dup Song', sheet(lyrics));
  const renamed = add('Dup Song Crd.', sheet(lyrics));
  const other = add('Dup Song', sheet(lyrics, 'A E'));
  const found = merge.findDuplicates(U).find((g) => g.songs.some((s) => s.id === best));
  assert.ok(found);
  assert.equal(found.keepId, best, 'the best-documented song is suggested');
  assert.ok(found.copies >= 2);
  assert.ok(found.songs.find((s) => s.id === other).identical === false, 'other chords are not exact copies');
  assert.ok(found.songs.find((s) => s.id === renamed).linked === false);

  merge.linkToBest(U, best, [copy, renamed, other]);
  const group = versionsOf(songs.getSong(U, best), songs.listSongs(U));
  assert.deepEqual(group.map((s) => s.id).sort((x, y) => x - y), [best, copy, renamed, other].sort((x, y) => x - y));
  assert.equal(songs.getSong(U, renamed).country, 'AR');
  assert.deepEqual(songs.getSong(U, renamed).tags, ['rock']);
});

test('merging two songs keeps the best data, unions tags and trashes the other', () => {
  const lyrics = 'merge test lyrics that are definitely long enough';
  const a = add('Merge A', sheet(lyrics), { year: 1980 }, ['x']);
  const b = add('Merge B', sheet(lyrics), { country: 'US' }, ['y']);
  merge.mergeInto(U, a, [b], { title: 'Merge' }, ['x', 'y'], 'merged');
  const kept = songs.getSong(U, a);
  assert.equal(kept.title, 'Merge');
  assert.equal(kept.year, 1980);
  assert.equal(kept.country, 'US', 'a gap is filled from the other song');
  assert.deepEqual(kept.tags.sort(), ['x', 'y']);
  assert.equal(songs.getSong(U, b), null);
  assert.ok(trash.listTrash(U).some((t) => t.title === 'Merge B' && t.reason === 'merged'));
});

const setlists = await import('./setlists.js');

test('setlists keep their own transpose and capo without touching the song', () => {
  const a = add('Set A', sheet('setlist song a lyrics long enough here'), { capo: 2 });
  const b = add('Set B', sheet('setlist song b lyrics long enough here'));
  const id = setlists.createSetlist(U, 'Friday');
  assert.equal(setlists.addSongs(U, id, [a, b, 999999]), 2, 'unknown songs are skipped');
  const [first, second] = setlists.getSetlist(U, id).items;
  assert.equal(first.capo, 2, 'the song capo is copied as the starting value');

  setlists.updateItem(U, first.id, { transpose: 3, capo: 5 });
  assert.equal(songs.getSong(U, a).capo, 2, 'the song itself is unchanged');
  assert.equal(setlists.getSetlist(U, id).items[0].transpose, 3);
  assert.equal(setlists.getSetlist(U, id).items[0].capo, 5);

  assert.ok(setlists.moveItem(U, first.id, 1));
  assert.deepEqual(setlists.getSetlist(U, id).items.map((i) => i.songId), [b, a]);
  const context = setlists.itemContext(U, id, a);
  assert.equal(context.index, 1);
  assert.equal(context.prev.songId, b);
  assert.equal(context.next, null);
  assert.equal(setlists.itemContext('someone-else', id, a), null);

  setlists.removeItem(U, second.id);
  assert.equal(setlists.getSetlist(U, id).items.length, 1);
  assert.equal(setlists.exportSetlist(U, id).items[0].body.includes('setlist song a'), true);
});

test('deleting a song removes it from setlists; deleting a setlist keeps the songs', () => {
  const a = add('Set C', sheet('setlist song c lyrics long enough here'));
  const id = setlists.createSetlist(U, 'Temp');
  setlists.addSongs(U, id, [a]);
  songs.deleteSong(U, a);
  assert.equal(setlists.getSetlist(U, id).items.length, 0);
  const b = add('Set D', sheet('setlist song d lyrics long enough here'));
  setlists.addSongs(U, id, [b]);
  setlists.deleteSetlist(U, id);
  assert.ok(songs.getSong(U, b));
});
