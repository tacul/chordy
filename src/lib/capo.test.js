import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOpenShape, suggestCapo } from './capo.js';

test('open shapes', () => {
  for (const name of ['C', 'Am', 'G7', 'Em', 'D', 'E7', 'A', 'Dm', 'B7', 'Cmaj7']) assert.ok(isOpenShape(name), name);
  for (const name of ['F', 'Bm', 'F#m', 'Bb', 'C#', 'B', 'Ab']) assert.ok(!isOpenShape(name), name);
});

test('a song already in open chords gets no suggestion', () => {
  assert.equal(suggestCapo(['G', 'C', 'D', 'Em']), null);
});

test('barre-heavy chords get a capo that makes them open', () => {
  // F#m D E B: with a capo on 2 they play as Em C D A.
  const suggestion = suggestCapo(['F#m', 'D', 'E', 'B']);
  assert.ok(suggestion);
  assert.ok(suggestion.ratio >= 0.75);
  assert.ok(suggestion.ratio - suggestion.base >= 0.25);
  assert.equal(suggestion.shapes.length, 4);
});

test('Bb F Gm Eb become open shapes with a capo on 3', () => {
  const suggestion = suggestCapo(['Bb', 'F', 'Gm', 'Eb']);
  // Bb F Gm Eb down 3 -> G D Em C: all open.
  assert.deepEqual(suggestion?.shapes, ['G', 'D', 'Em', 'C']);
  assert.equal(suggestion.capo, 3);
});

test('respects the transposition room and tiny chord sets', () => {
  assert.equal(suggestCapo(['Bb', 'F', 'Gm', 'Eb'], 0), null);
  // With room for a single step the best option is capo 1 (A E F#m D: three open shapes of four).
  assert.equal(suggestCapo(['Bb', 'F', 'Gm', 'Eb'], 1)?.capo, 1);
  assert.equal(suggestCapo(['Bb', 'F']), null);
});

test('power chords never trigger a suggestion', () => {
  assert.equal(suggestCapo(['A5', 'F5', 'D5']), null);
  assert.equal(suggestCapo(['F5', 'Bb5', 'C5', 'G5']), null);
});
