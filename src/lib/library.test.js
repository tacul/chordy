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

const lyricsSearch = await import('./lyrics-search.js');
const review = await import('./review.js');
const artists = await import('./artist-lookup.js');
const rules = await import('./tag-rules.js');

test('lyrics search finds words inside the lyrics, ignores chords and accents', () => {
  add('Findable', 'Am G\nla luna cambia de sombrero cada noche\nC D\nbajo el cielo del camino\n');
  add('Other', sheet('nothing to see in this other song really'));
  const hits = lyricsSearch.searchLyrics(U, 'Sombrero  NOCHE');
  assert.equal(hits[0].title, 'Findable');
  assert.ok(hits[0].snippet.includes('sombrero'));
  assert.equal(lyricsSearch.searchLyrics(U, 'Am').length, 0, 'chords are not lyrics and short queries are ignored');
  assert.ok(lyricsSearch.searchLyrics(U, 'camino cielo').some((h) => h.title === 'Findable'), 'loose words match too');
  const [exact] = lyricsSearch.searchLyrics(U, 'cielo del camino');
  assert.equal(exact.score, 2);
});

test('review flags unknown chords, odd titles and missing artists, and can mark songs fine', () => {
  const bad = add('Mi cancion Crd.', 'Cxyz9 G\nesta linea tiene un acorde raro de verdad\n');
  const summary = review.reviewSummary(U, 'odd-title');
  assert.ok(summary.items.some((i) => i.id === bad));
  assert.ok(review.reviewSummary(U, 'unknown-chords').items.some((i) => i.id === bad));
  assert.equal(review.quickFix(U, bad, { title: 'Mi cancion', artist: 'Alguien', songKey: 'Am' }), null);
  assert.equal(songs.getSong(U, bad).artist, 'Alguien');
  assert.equal(songs.getSong(U, bad).songKey, 'Am');
  assert.ok(review.quickFix(U, bad, { songKey: 'H' }), 'a bad key is refused');
  review.markReviewed(U, [bad]);
  assert.ok(!review.reviewSummary(U, 'unknown-chords').items.some((i) => i.id === bad));
});

test('artist lookup: weird artists, title cleaning and proposals from candidates', () => {
  assert.ok(artists.weirdArtist('Unknown') && artists.weirdArtist('Tab Nutz Org') && artists.weirdArtist('Cerati, Gustavo'));
  assert.ok(!artists.weirdArtist('Luis Alberto Spinetta'));
  assert.equal(artists.cleanTitle('Boyzone -Father and Son Crd'), 'Father and Son');
  assert.equal(artists.cleanTitle('Redbone (en A, capo 1)'), 'Redbone');
  const ours = new Set('somewhere over the rainbow way up high there is a land that heard of once in lullaby'.split(' ').filter((w) => w.length >= 3));
  const theirs = (artistName, text) => ({ artistName, trackName: 'T', plainLyrics: text });
  const same = 'Somewhere over the rainbow, way up high. There is a land that I heard of once in a lullaby';
  const proposal = artists.pickProposal(ours, [theirs('Judy Garland', same), theirs('Other Band', 'completely different words here that match nothing at all')]);
  assert.equal(proposal.artist, 'Judy Garland');
  assert.equal(proposal.ambiguous, false);
  assert.equal(artists.pickProposal(ours, [theirs('X', 'unrelated lyrics only')]), null);
  assert.equal(artists.pickProposal(ours, [theirs('Judy Garland', same), theirs('Cover Artist', same)]).ambiguous, true, 'covers are flagged');
  assert.equal(artists.pickProposal(new Set(['few']), [theirs('A', same)]), null, 'too little lyrics to judge');
});

test('smart tags add a tag to matching songs, never remove, and previews first', () => {
  const old = add('Rule old', sheet('rule test lyrics number one with enough words'), { year: 1975, country: 'AR' });
  const young = add('Rule young', sheet('rule test lyrics number two with enough words'), { year: 2005, country: 'AR' });
  const preview = rules.previewRule(U, { tag: 'seventies', conditions: [{ field: 'year', op: '<', value: '1980' }, { field: 'country', op: 'is', value: 'ar' }] });
  assert.ok(preview.matching >= 1 && preview.newlyTagged >= 1);
  const id = rules.saveRule(U, { tag: 'seventies', conditions: [{ field: 'year', op: '<', value: '1980' }, { field: 'country', op: 'is', value: 'AR' }] });
  assert.ok(id);
  const result = rules.applyRules(U);
  assert.ok(result.added >= 1);
  assert.ok(songs.getSong(U, old).tags.includes('seventies'));
  assert.ok(!songs.getSong(U, young).tags.includes('seventies'));
  assert.equal(rules.applyRules(U).added, 0, 'applying again changes nothing');
  // A new matching song is tagged as soon as it is created.
  const another = add('Rule new', sheet('rule test lyrics number three with enough words'), { year: 1969, country: 'AR' });
  assert.ok(songs.getSong(U, another).tags.includes('seventies'));
  // Tags added by hand stay when the rule stops matching.
  songs.bulkUpdateSongs(U, [old], { year: 2010 });
  assert.ok(songs.getSong(U, old).tags.includes('seventies'));
  rules.setRuleEnabled(U, id, false);
  const late = add('Rule late', sheet('rule test lyrics number four with enough words'), { year: 1960, country: 'AR' });
  assert.ok(!songs.getSong(U, late).tags.includes('seventies'), 'a disabled rule does nothing');
});

const llm = await import('./llm-names.js');

test('local model answers are cleaned and never trusted blindly', () => {
  assert.deepEqual(llm.parseSuggestion('{"artist":"Guns N Roses","title":"November Rain (Cifra)"}'), { artist: "Guns N' Roses", title: 'November Rain' });
  assert.deepEqual(llm.parseSuggestion('{"artist":null,"title":"Hotel California"}'), { artist: null, title: 'Hotel California' });
  assert.equal(llm.parseSuggestion('{"artist":"Unknown","title":"X"}').artist, null);
  assert.equal(llm.parseSuggestion('not json'), null);
  assert.equal(llm.parseSuggestion('{"artist":"A","title":"  "}'), null);
  // An artist that is not in the name is the model talking from memory: dropped.
  assert.equal(llm.parseSuggestion('{"artist":"Los Piojos","title":"No le pidas al sol"}', 'No le pidas al sol (primera parte)').artist, null);
  assert.equal(llm.parseSuggestion('{"artist":"Soda Stereo","title":"Persiana Americana"}', 'ATAME Soda Stereo-Persiana Americana').artist, 'Soda Stereo');
  assert.equal(llm.parseSuggestion('{"artist":"Guns N Roses","title":"X"}', 'guns n roses - x (cifra)').artist, "Guns N' Roses");
  assert.equal(llm.llmReady({ enabled: true, url: '' }), false, 'without an address the feature is off');
  assert.equal(llm.llmReady({ enabled: false, url: 'http://x' }), false);
  assert.equal(llm.llmReady({ enabled: true, url: 'http://x' }), true);
});

test('glued titles are detected, and a changed-title lookup is forgotten', () => {
  assert.ok(llm.looksGlued('Cuandolosangelesviajan') && llm.looksGlued('Todoslosdiasunpoco'));
  assert.ok(!llm.looksGlued('Heart Shaped Box') && !llm.looksGlued('Alfonsina y el mar'));
  const id = add('Semillasdelcorazon', 'Am G\nte iras con las estrellas romperas el mundo');
  getDb().prepare("INSERT INTO artist_checks (song_id, user_id, status) VALUES (?, ?, 'none')").run(id, U);
  assert.equal(review.quickFix(U, id, { title: 'Semillas del corazón' }), null);
  assert.equal(getDb().prepare('SELECT COUNT(*) AS n FROM artist_checks WHERE song_id = ?').get(id).n, 0, 'a new title is looked up again');
});

const settings = await import('./settings.js');
const mxm = await import('./lyric-search.js');

test('settings: saved value beats environment, secrets are encrypted and never read back by the page', () => {
  process.env.AUTH_SECRET = 'test-secret-for-settings-0123456789';
  process.env.OLLAMA_URL = 'http://env-host:11434';
  assert.equal(settings.getSetting(U, 'ollama.url'), 'http://env-host:11434', 'the environment is the fallback');
  assert.equal(settings.saveSettings(U, { 'ollama.url': 'http://192.168.0.10:11434/', 'trash.days': 14, 'musicbrainz.enabled': false }), null);
  assert.equal(settings.getSetting(U, 'ollama.url'), 'http://192.168.0.10:11434');
  assert.equal(settings.getSetting(U, 'trash.days'), 14);
  assert.equal(settings.getSetting(U, 'musicbrainz.enabled'), false);
  assert.ok(settings.saveSettings(U, { 'ollama.url': 'ftp://nope' }), 'only http(s)');
  assert.ok(settings.saveSettings(U, { 'ollama.url': 'http://user:pass@host' }), 'no credentials in the address');
  assert.ok(settings.saveSettings(U, { 'trash.days': 0 }) && settings.saveSettings(U, { 'trash.days': 9999 }), 'range checked');
  assert.ok(settings.saveSettings(U, { 'no.such': 1 }), 'unknown keys refused');

  assert.equal(settings.saveSettings(U, { 'genius.key': 'abcd1234efgh5678' }), null);
  assert.equal(settings.getSetting(U, 'genius.key'), 'abcd1234efgh5678');
  const raw = getDb().prepare("SELECT value FROM user_settings WHERE user_id = ? AND key = 'genius.key'").get(U).value;
  assert.ok(raw.startsWith('enc1:') && !raw.includes('abcd1234'), 'stored encrypted');
  assert.deepEqual(settings.settingsForPage(U)['genius.key'], { saved: true, fromEnvironment: false }, 'the page only learns that one is saved');
  assert.equal(settings.saveSettings(U, { 'genius.key': '' }), null);
  assert.equal(settings.getSetting(U, 'genius.key'), 'abcd1234efgh5678', 'an empty box keeps the key');
  assert.ok(settings.saveSettings(U, { 'genius.key': 'short' }), 'implausible keys refused');
  settings.saveSettings(U, { 'genius.key': null });
  assert.equal(settings.getSetting(U, 'genius.key'), null, 'null removes it');
  process.env.AUTH_SECRET = 'a-different-secret-0123456789abcd';
  settings.saveSettings(U, { 'genius.key': 'abcd1234efgh5678' });
  process.env.AUTH_SECRET = 'changed-after-saving-0123456789ab';
  assert.equal(settings.getSetting(U, 'genius.key'), null, 'a changed server secret means the key must be typed again');
  delete process.env.OLLAMA_URL;
  settings.saveSettings(U, { 'ollama.url': '' });
  assert.equal(settings.llmSettings(U).url, '');
});

test('lyric search (Genius): windows, answers, and which candidates are proposed', () => {
  const body = 'Am G\nsomewhere over the rainbow way up high\nC F\nthere is a land that I heard of once in a lullaby\nG\nshort one';
  assert.deepEqual(mxm.lyricWindows(body), ['somewhere over the rainbow way up', 'there is a land that I']);
  assert.deepEqual(mxm.lyricWindows('Am\nok\n'), []);
  const answer = (songs) => ({ meta: { status: 200 }, response: { hits: songs.map(([t, a]) => ({ type: 'song', result: { title: t, primary_artist: { name: a } } })) } });
  assert.deepEqual(mxm.parseHits(answer([['Sonne', 'Rammstein']])).map(({ title, artist }) => ({ title, artist })), [{ title: 'Sonne', artist: 'Rammstein' }]);
  assert.equal(mxm.parseHits({ meta: { status: 200 }, response: { hits: [{ type: 'artist', result: { title: 'x' } }] } }).length, 0, 'only songs');
  for (const code of [401, 403, 429, 500]) assert.throws(() => mxm.parseHits({ meta: { status: code } }), mxm.LyricSearchError);
  assert.equal(mxm.titleSimilarity('Mi historia entre tus dedos', 'Mi Historia Entre Tus Dedos'), 1);
  const a = mxm.parseHits(answer([['Mi Historia Entre Tus Dedos', 'Gianluca Grignani'], ['Otra cosa', 'Alguien']]));
  const b = mxm.parseHits(answer([['Mi Historia Entre Tus Dedos', 'Gianluca Grignani'], ['Distinta', 'Otro']]));
  const both = mxm.pickCandidate('Mi historia entre tus dedos', [a, b]);
  assert.equal(both.artist, 'Gianluca Grignani');
  assert.equal(both.confident, true);
  // A common phrase returns songs that share neither a title nor a second window: nothing is proposed.
  assert.equal(mxm.pickCandidate('Zumbale', [mxm.parseHits(answer([['Hit A', 'X']])), mxm.parseHits(answer([['Hit B', 'Y']]))]), null);
  // The same song in both windows but a different title (ours may be badly named): proposed, not ticked.
  const weak = mxm.pickCandidate('Sin nombre', [a, b]);
  assert.equal(weak.artist, 'Gianluca Grignani');
  assert.equal(weak.confident, false);
});

const names = await import('./name-check.js');

test('check names: what to propose when the lyric search disagrees with the library', () => {
  assert.deepEqual(names.splitSuffix('Heart Shaped Box (en Dm, capo 3)'), { base: 'Heart Shaped Box', suffix: ' (en Dm, capo 3)' });
  assert.equal(names.cleanGeniusTitle('Roxanne - Remastered 2003'), 'Roxanne');
  assert.equal(names.cleanGeniusTitle('Gira y gira (Live)'), 'Gira y gira');
  assert.ok(names.sameArtistLoose('Bunbury', 'Enrique Bunbury') && names.sameArtistLoose('Fito Paez', 'Fito Páez') && !names.sameArtistLoose('Sumo', 'Pez'));
  const proposal = (extra) => ({ artist: 'León Gieco', track: 'Del mismo barro', confident: false, agreement: 2, alternatives: [], ...extra });
  // glued title and missing artist
  const glued = names.classifyNames({ title: 'Delmismobarro', artist: 'Unknown' }, proposal());
  assert.deepEqual(glued.artist, { from: 'Unknown', to: 'León Gieco', kind: 'missing' });
  assert.deepEqual(glued.title, { from: 'Delmismobarro', to: 'Del mismo barro', kind: 'format' });
  // our version suffix is kept
  assert.equal(names.classifyNames({ title: 'Cuandolosangelesviajan (en G)', artist: 'León Gieco' }, proposal({ track: 'Cuando los ángeles viajan' })).title.to, 'Cuando los ángeles viajan (en G)');
  // a different title is a rename, only when the song came back for both windows
  assert.equal(names.classifyNames({ title: 'Capitanbeto', artist: 'Invisible' }, proposal({ artist: 'Invisible', track: 'El Anillo del Capitán Beto' })).title.kind, 'rename');
  assert.equal(names.classifyNames({ title: 'Capitanbeto', artist: 'Invisible' }, proposal({ artist: 'Invisible', track: 'El Anillo del Capitán Beto', agreement: 1 })), null);
  // an artist that is among those who sing it is left alone; a confident different one is flagged
  assert.equal(names.classifyNames({ title: 'Del mismo barro', artist: 'Mercedes Sosa' }, proposal({ alternatives: ['Mercedes Sosa'], confident: true })), null);
  assert.equal(names.classifyNames({ title: 'Del mismo barro', artist: 'Sumo' }, proposal({ confident: true })).artist.kind, 'different');
  assert.equal(names.classifyNames({ title: 'Del mismo barro', artist: 'Sumo' }, proposal({ confident: false })), null, 'not sure: not flagged');
  assert.equal(names.classifyNames({ title: 'Del mismo barro', artist: 'León Gieco' }, proposal({ confident: true })), null, 'already right');
});

test('folds: per song, guarded by length, capped', async () => {
  const { withFolds, foldsOf } = await import('./folds.js');
  let t = withFolds('', 5, [100, 2, 9]);
  assert.deepEqual(foldsOf(t, 5), [100, 2, 9]);
  assert.equal(foldsOf(t, 6), null);
  t = withFolds(t, 5, null);
  assert.equal(foldsOf(t, 5), null);
  for (let i = 1; i <= 320; i += 1) t = withFolds(t, i, [1, 0]);
  assert.equal(Object.keys(JSON.parse(t)).length, 300);
  assert.equal(foldsOf('not json', 1), null);
});

test('merging with sheets keeps the other sheets as versions; default can be swapped; trash restores them', async () => {
  const sv = await import('./song-versions.js');
  const lyrics = 'grito lyrics that are long enough to be a real song';
  const a = add('Grito (en Em)', sheet(lyrics, 'Em B7'), { songKey: 'Em' });
  const b = add('Grito (en Am)', sheet(lyrics, 'Am E7'), { songKey: 'Am', capo: 2 });
  merge.mergeInto(U, a, [b], { title: 'Grito' }, [], 'merged', true);
  assert.equal(songs.getSong(U, b), null, 'only one song is left');
  const list = sv.listVersions(U, a);
  assert.equal(list.length, 1);
  assert.equal(list[0].songKey, 'Am');
  assert.equal(list[0].capo, 2);

  assert.equal(sv.makeDefault(U, a, list[0].id), true);
  assert.equal(songs.getSong(U, a).songKey, 'Am');
  assert.ok(songs.getSong(U, a).body.includes('Am E7'));
  const swapped = sv.listVersions(U, a)[0];
  assert.equal(swapped.songKey, 'Em', 'the old default took its place');

  // Deleting the song and restoring it brings the versions back.
  songs.deleteSong(U, a);
  const entry = trash.listTrash(U).find((t) => t.title === 'Grito');
  const restored = trash.restoreFromTrash(U, entry.id);
  assert.equal(sv.listVersions(U, restored).length, 1);

  // Without the option nothing is kept.
  const c = add('Plain C', sheet(lyrics), {});
  const d = add('Plain D', sheet(lyrics, 'C F'), {});
  merge.mergeInto(U, c, [d], {}, [], 'merged', false);
  assert.equal(sv.listVersions(U, c).length, 0);
  // Another user cannot touch them.
  assert.equal(sv.removeVersion('someone-else', restored, sv.listVersions(U, restored)[0].id), 0);
});
