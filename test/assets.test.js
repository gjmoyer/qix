import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeHighscores } from '../js/assets.js';

describe('normalizeHighscores', () => {
  it('rejects non-arrays', () => {
    assert.equal(normalizeHighscores(null), null);
    assert.equal(normalizeHighscores({}), null);
  });

  it('normalizes and pads to 10 entries', () => {
    const out = normalizeHighscores([
      [100, 'ab'],
      [500, 'xyz'],
      ['bad', 'no'],
    ]);
    assert.ok(out);
    assert.equal(out.length, 10);
    assert.equal(out[0][0], 500);
    assert.equal(out[0][1], 'XYZ');
    assert.equal(out[1][0], 100);
    assert.equal(out[1][1], 'AB.');
  });

  it('sorts descending by score', () => {
    const out = normalizeHighscores([
      [1, 'A'],
      [3, 'C'],
      [2, 'B'],
    ]);
    assert.deepEqual(
      out.slice(0, 3).map((r) => r[0]),
      [3, 2, 1],
    );
  });
});
