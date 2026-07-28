import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calc1dPath,
  calcArea,
  checkLineVsPoly,
  findIntersectIndex,
  isInside,
  splitPolygon,
  vecAdd,
  vecEq,
} from '../js/geometry.js';
import { PLAY } from '../js/constants.js';

describe('vec helpers', () => {
  it('adds and compares points', () => {
    assert.deepEqual(vecAdd([1, 2], [3, 4]), [4, 6]);
    assert.equal(vecEq([0, 0], [0, 0]), true);
    assert.equal(vecEq([0, 0], [1, 0], 0.5), false);
  });
});

describe('isInside', () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  it('detects interior points', () => {
    assert.equal(isInside(square, [5, 5]), true);
  });

  it('detects exterior points', () => {
    assert.equal(isInside(square, [-1, 5]), false);
    assert.equal(isInside(square, [11, 11]), false);
  });

  it('respects strict edge membership', () => {
    assert.equal(isInside(square, [0, 5], true), false);
    assert.equal(isInside(square, [0, 5], false), true);
  });
});

describe('playfield geometry', () => {
  const pf = PLAY.NEW_PLAYFIELD.map((p) => [...p]);

  it('has expected area', () => {
    assert.equal(Math.abs(calcArea(pf)), 44800);
  });

  it('places player start on an edge', () => {
    const hits = findIntersectIndex(pf, [...PLAY.PLAYER_START]);
    assert.ok(hits.length > 0);
  });

  it('splits a claim path into two regions', () => {
    const path = [
      [128, 239],
      [128, 100],
      [200, 100],
      [200, 239],
    ];
    const [a, b] = splitPolygon(
      pf.map((p) => [...p]),
      path.map((p) => [...p]),
    );
    assert.ok(a.length >= 3);
    assert.ok(b.length >= 3);
    const sum = Math.abs(calcArea(a)) + Math.abs(calcArea(b));
    assert.ok(Math.abs(sum - 44800) < 1);
  });
});

describe('checkLineVsPoly', () => {
  const poly = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  it('finds intersection with boundary', () => {
    const hits = checkLineVsPoly([5, -5], [5, 15], poly, true);
    assert.ok(hits.length >= 1);
  });
});

describe('calc1dPath', () => {
  const square = [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ];

  it('preserves original closed double-count of wrap edge', () => {
    // 4 edges * 10 = 40, plus extra wrap 10 when close=true → 50
    assert.equal(calc1dPath(square, true), 50);
    assert.equal(calc1dPath(square, false), 40);
  });
});
