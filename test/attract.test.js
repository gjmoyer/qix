import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  AttractCmd,
  drawBufIsBlocking,
  handleAttractMovement,
} from '../js/attract.js';
import { GameMode } from '../js/constants.js';

/** Minimal stub with only fields attract movement touches. */
function makeAttractStub(overrides = {}) {
  const game = {
    attractScript: [
      'CLS',
      'high_score_table',
      'sleep 1',
      'wipe right (1 Frames)',
    ],
    attractIdx: 0,
    attractSleep: false,
    startGameWipe: 0,
    drawBuf: [],
    frameCounter: 0,
    gameMode: GameMode.ATTRACT,
    fillReturnMode: GameMode.ATTRACT,
    currentPlayer: 0,
    playerCoords: [[128, 239], [128, 239]],
    playfield: [[], []],
    oldPolys: [[], []],
    oldPolyColors: [[], []],
    playersPath: [],
    moveMode: [0, 0],
    elemVis: [false, false, false, false],
    elemMov: [false, false, false, false],
    isDead: false,
    deadBubbles: [],
    killedByQix: false,
    pointOfDeath: [0, 0],
    fuse: { x: 0, y: 0, timer: 0, active: false },
    allSparx: [],
    maxPlayer: 2,
    playerLives: [3, 3],
    scores: [0, 0],
    maxQix: [1, 1],
    qixCoords: [[[], []], [[], []]],
    qixRC: null,
    qixRCcounter: 0,
    qixRCindex: 0,
    sparxRespawn: 0,
    sparxSuperCounter: 1,
    sparxSuperSpawn: 1,
    areaPoly: [0, 0],
    level: [1, 1],
    highscore: Array.from({ length: 10 }, () => [30000, 'QIX']),
    audio: { play() {} },
    input: {
      state: {},
      setMovement() {},
      resetMovement() {},
    },
    renderer: {
      printAt() {},
      paintHighscore() {},
    },
    getTime() {
      return this.frameCounter * (1000 / 60);
    },
    initAttractMode() {
      this.drawBuf = [];
      this.attractIdx = 0;
      this.attractSleep = false;
      this.isDead = false;
      this._inited = (this._inited || 0) + 1;
    },
    resetPlayfield() {},
    initQix() {},
    resetSparx() {},
    killPlayer() {},
    calcMaxExplodingLineSteps() {
      return 100;
    },
    paintWipe() {
      return true;
    },
    ...overrides,
  };
  return game;
}

describe('drawBufIsBlocking', () => {
  it('treats high-score / text painters as non-blocking', () => {
    assert.equal(drawBufIsBlocking([[() => {}]]), false);
    assert.equal(drawBufIsBlocking([[AttractCmd.TEXT, 'HI', 0, 0]]), false);
  });

  it('treats sleep/wipe/move/wait as blocking', () => {
    assert.equal(drawBufIsBlocking([[AttractCmd.SLEEP, 9999]]), true);
    assert.equal(drawBufIsBlocking([[AttractCmd.WIPE, 'up', 1, 0, 0, 0]]), true);
    assert.equal(
      drawBufIsBlocking([[AttractCmd.MOVE_STYX, 'up', null, [0, 0]]]),
      true,
    );
    assert.equal(
      drawBufIsBlocking([[AttractCmd.WAIT, 'fuse', [0, 0]]]),
      true,
    );
  });

  it('empty buffer is not blocking', () => {
    assert.equal(drawBufIsBlocking([]), false);
  });
});

describe('attract EOF restart', () => {
  it('restarts when past end with only non-blocking drawBuf entries', () => {
    const game = makeAttractStub({
      attractIdx: 99, // past end
      // No LEAVE_LOOP cmds — restart then idle without re-blocking
      attractScript: ['CLS', 'high_score_table'],
      drawBuf: [[() => {}]], // high-score style painter
      attractSleep: true, // stuck the old way
    });

    handleAttractMovement(game);

    assert.ok(game._inited >= 1, 'initAttractMode should run');
    // Unstuck: non-blocking buffer must not hold attractSleep
    assert.equal(game.attractSleep, false);
    // Script index should be back in range after restart + drain
    assert.ok(game.attractIdx <= game.attractScript.length);
  });

  it('does not restart while a blocking command is active', () => {
    const game = makeAttractStub({
      attractIdx: 99,
      attractScript: ['CLS'],
      drawBuf: [[AttractCmd.SLEEP, 999999]],
      attractSleep: true,
      _inited: 0,
    });

    handleAttractMovement(game);

    assert.equal(game._inited || 0, 0);
  });

  it('advances past high_score_table without getting stuck', () => {
    const game = makeAttractStub({
      attractScript: ['high_score_table', 'sleep 10'],
      attractIdx: 0,
      drawBuf: [],
      attractSleep: false,
    });

    handleAttractMovement(game);

    // Should have consumed high_score + sleep (leave loop on sleep)
    assert.ok(game.drawBuf.length >= 1);
    const hasSleep = game.drawBuf.some((e) => e && e[0] === AttractCmd.SLEEP);
    const hasHs = game.drawBuf.some(
      (e) => e && (e[0] === AttractCmd.HIGH_SCORE || typeof e[0] === 'function'),
    );
    assert.equal(hasSleep, true);
    assert.equal(hasHs, true);
    // Next call with non-blocking+sleep still blocking shouldn't EOF-restart
    game.attractIdx = game.attractScript.length;
    game._inited = 0;
    handleAttractMovement(game);
    assert.equal(game._inited || 0, 0);
  });
});
