import test from 'node:test';
import assert from 'node:assert/strict';
import { chordLabel, notateSheet } from './notation.js';
import { tokenizeSheet } from './sheet/tokenize.js';

test('chords are relabelled in Latin notation and left alone otherwise', () => {
  assert.equal(chordLabel('C', 'latin'), 'Do');
  assert.equal(chordLabel('F#m7', 'latin'), 'Fa#m7');
  assert.equal(chordLabel('Bb/D', 'latin'), 'Sib/Re');
  assert.equal(chordLabel('G', 'latin'), 'Sol');
  assert.equal(chordLabel('G', 'american'), 'G');
  assert.equal(chordLabel('hola', 'latin'), 'hola');
});

test('relabelled chord lines keep the letter name and do not overlap', () => {
  const lines = notateSheet(tokenizeSheet('G C D\nla la la'), 'latin');
  const chords = lines[0];
  assert.deepEqual(chords.tokens.map((t) => t.text), ['Sol', 'Do', 'Re']);
  assert.deepEqual(chords.tokens.map((t) => t.name), ['G', 'C', 'D']);
  assert.equal(chords.text, 'Sol Do Re');
  assert.equal(lines[1].text, 'la la la');
});

test('chords far apart keep their columns', () => {
  const [line] = notateSheet(tokenizeSheet('G         C\nhola mundo bello'), 'latin');
  assert.deepEqual(line.tokens.map((t) => t.column), [0, 10]);
});

import { transposeName } from './chords/parse.js';
import { transposeSheet } from './sheet/transpose.js';

test('flats or sharps are forced, with or without transposing', () => {
  assert.equal(transposeName('A#m7/D#', 0, 'flat'), 'Bbm7/Eb');
  assert.equal(transposeName('Bb', 0, 'sharp'), 'A#');
  assert.equal(transposeName('C', 1, 'flat'), 'Db');
  assert.equal(transposeName('C', 1, 'sharp'), 'C#');
  assert.equal(transposeName('Bb', 0), 'Bb');
  assert.equal(transposeName('C', 1), 'C#');
  assert.equal(transposeName('hola', 0, 'flat'), 'hola');
  assert.equal(transposeName('E#', 0, 'flat'), 'F');
  const [line] = transposeSheet(tokenizeSheet('A#   D#\nla la'), 0, 'flat');
  assert.deepEqual(line.tokens.map((t) => t.text), ['Bb', 'Eb']);
  assert.equal(line.tokens[1].column, 5);
});
