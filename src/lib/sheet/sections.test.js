import test from 'node:test';
import assert from 'node:assert/strict';
import { isChorusLabel } from './sections.js';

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
