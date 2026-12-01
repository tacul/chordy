import test from 'node:test';
import assert from 'node:assert/strict';
import { isChorusLabel, sectionKind } from './sections.js';

test('chorus labels in English and Spanish', () => {
  for (const label of ['Chorus', 'ESTRIBILLO', 'Estribillo 2', 'Coro', 'Refrán', 'refrain', 'Chorus x2', 'Hook']) {
    assert.equal(isChorusLabel(label), true, label);
  }
});

test('verses and other sections are not choruses', () => {
  for (const label of ['Verse', 'VERSOS', 'Bridge', 'Intro', 'Corazón', 'Coronel', '']) {
    assert.equal(isChorusLabel(label), false, label);
  }
});

test('verses and bridges are told apart from choruses', () => {
  for (const label of ['Verse', 'Verse 1', 'verso 2', 'Versos', 'Estrofa 3', 'VERSE 2 x2']) assert.equal(sectionKind(label), 'verse', label);
  for (const label of ['Bridge', 'puente', 'Puente 2', 'Middle 8']) assert.equal(sectionKind(label), 'bridge', label);
  for (const label of ['Chorus', 'Estribillo', 'Pre-Chorus']) assert.equal(sectionKind(label), 'chorus', label);
  for (const label of ['Intro', 'Solo', 'Versatile', 'Bridges to nowhere?'.slice(0, 0) || 'Outro']) assert.equal(sectionKind(label), null, label);
});
