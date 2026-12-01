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
