/**
 * Attract-mode script interpreter.
 * Operates on a Game instance — no module-level shared state.
 */

import { COLOR_HEX, Color, Font, MoveMode, TIMING, Vis } from './constants.js';
import { getDirection } from './util.js';
import { vecEq, vecSub } from './geometry.js';

const Flag = Object.freeze({
  DIRECT_CALL: 1,
  ADD_TO_BUFFER: 2,
  LEAVE_LOOP: 4,
  DIRECT_TO_BUFFER: 8,
});

/** Stable command ids for draw-buffer identity (DEL matching). */
export const AttractCmd = Object.freeze({
  TEXT: 'text',
  SLEEP: 'sleep',
  WIPE: 'wipe',
  MOVE_STYX: 'moveStyx',
  WAIT: 'wait',
  HIGH_SCORE: 'highScore',
});

/**
 * Ensure game has stable attract command handlers (once per game).
 * @param {import('./game.js').Game} game
 */
function ensureHelpers(game) {
  if (game._attractHelpers) return game._attractHelpers;

  const helpers = {
    [AttractCmd.TEXT](text, x, y) {
      game.renderer.printAt(text, x, y, COLOR_HEX[Color.YELLOW], 0, Font.NORMAL);
      return false;
    },

    [AttractCmd.SLEEP](until) {
      if (game.getTime() > until) {
        game.attractSleep = false;
        return true;
      }
      return false;
    },

    [AttractCmd.WIPE](dir, duration, startTime, aStart, aEnd, fullscreen) {
      return game.paintWipe(dir, duration, startTime, aStart, aEnd, fullscreen);
    },

    [AttractCmd.MOVE_STYX](dir, speed, target) {
      game.input.setMovement({
        up: false,
        down: false,
        left: false,
        right: false,
        fireSlow: false,
        fireFast: false,
      });
      if (speed === 'fast') game.input.state.fireFast = true;
      if (speed === 'slow') game.input.state.fireSlow = true;
      if (dir === 'up') game.input.state.up = true;
      if (dir === 'down') game.input.state.down = true;
      if (dir === 'left') game.input.state.left = true;
      if (dir === 'right') game.input.state.right = true;

      const delta = vecSub(target, game.playerCoords[game.currentPlayer]);
      const curDir = getDirection(delta);
      if (curDir !== dir || !dir) {
        game.attractSleep = false;
        game.input.resetMovement();
        game.playerCoords[game.currentPlayer] = target;
        return true;
      }
      game.attractSleep = true;
      return false;
    },

    [AttractCmd.WAIT](entity, position) {
      let ep;
      if (entity === 'fuse') ep = [game.fuse.x, game.fuse.y];
      else ep = [game.allSparx[0].x, game.allSparx[0].y];
      if (vecEq(ep, position, 2.5)) {
        if (entity === 'sparx') {
          game.allSparx[0].speed = 0;
          game.allSparx[1].speed = 0;
        } else {
          game.fuse.timer = game.fuseSleep * 0.95;
        }
        game.attractSleep = false;
        return true;
      }
      game.attractSleep = true;
      return false;
    },

    [AttractCmd.HIGH_SCORE]() {
      game.renderer.paintHighscore(game.highscore);
    },
  };

  game._attractHelpers = helpers;
  return helpers;
}

/**
 * Resolve a draw-buf entry to a callable.
 * Supports [fn, ...args], [cmdId, ...args], and [fn] forms.
 * @param {import('./game.js').Game} game
 * @param {any[]} elem
 */
function runDrawEntry(game, elem) {
  const helpers = ensureHelpers(game);
  const head = elem[0];
  const args = elem.slice(1);

  if (typeof head === 'function') {
    return head.length === 0 && args.length === 0
      ? head()
      : head.apply(null, args);
  }
  if (typeof head === 'string' && helpers[head]) {
    return helpers[head](...args);
  }
  return false;
}

/**
 * @param {import('./game.js').Game} game
 */
export function handleAttractMovement(game) {
  const helpers = ensureHelpers(game);
  let leaveLoop = false;

  const fnGO = (m) => {
    game.attractSleep = true;
    let sp = null;
    if (m[1] === 'SLOW') sp = 'slow';
    if (m[1] === 'FAST') sp = 'fast';
    const d = getDirection(
      vecSub([+m[2], +m[3]], game.playerCoords[game.currentPlayer]),
    );
    return [AttractCmd.MOVE_STYX, d, sp, [+m[2], +m[3]]];
  };

  /** @type {Record<string, [RegExp|string, Function, number]>} */
  const tokens = {
    TXT: [
      /TXT,\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)\s*-\s*\(\s*(\d+),\s*(\d+)\s*\)\s*,\s*"(.+)"/,
      (m) => [AttractCmd.TEXT, m[5], +m[1], +m[2]],
      Flag.ADD_TO_BUFFER,
    ],
    CLS: ['', () => game.resetPlayfield(), Flag.DIRECT_CALL],
    KILL: [
      '',
      () => {
        game.pointOfDeath = [...game.playerCoords[game.currentPlayer]];
        game.killPlayer();
      },
      Flag.DIRECT_CALL,
    ],
    DEL: [
      /DEL,\s*\(\s*"(.+?)"\s*\)/,
      (m) => {
        const t = m[1];
        for (let i = game.drawBuf.length - 1; i >= 0; i--) {
          const e = game.drawBuf[i];
          if (e && e[0] === AttractCmd.TEXT && e[1] === t) {
            game.drawBuf.splice(i, 1);
          }
        }
      },
      0,
    ],
    GO: [
      /^(GO|FAST|SLOW),\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/,
      fnGO,
      Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    ],
    SLOW: [
      /^(GO|FAST|SLOW),\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/,
      fnGO,
      Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    ],
    FAST: [
      /^(GO|FAST|SLOW),\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/,
      fnGO,
      Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    ],
    X: [
      /X,\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/,
      (m) => {
        const x = +m[1];
        const y = +m[2];
        game.playerCoords[game.currentPlayer] = [x, y];
        game.deadCounter = game.calcMaxExplodingLineSteps();
        game.deadCountDir = -1;
        game.isDead = true;
        game.audio.play('spawn', 0);
        game.elemVis[Vis.STYX] = true;
        game.attractSleep = true;
        game.moveMode[0] = MoveMode.GRID;
        // Original uses absolute game-time 1500ms (not relative)
        return [AttractCmd.SLEEP, 1500];
      },
      Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    ],
    high_score_table: [
      '',
      () => helpers[AttractCmd.HIGH_SCORE](),
      Flag.DIRECT_TO_BUFFER,
    ],
    sleep: [
      /sleep\s*(\d+)/,
      (m) => {
        game.attractSleep = true;
        return [AttractCmd.SLEEP, game.getTime() + +m[1] * TIMING.TICK_MS];
      },
      Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    ],
    wipe: [
      /wipe (.+?) \((\d+) [Ff]rames\)\s*((from)\s+(\d+))?\s*((to)\s+(\d+))?/,
      (m) => {
        let ws = 0;
        let we = 0;
        if (m[5]) ws = +m[5];
        if (m[8]) we = +m[8];
        return [
          AttractCmd.WIPE,
          m[1],
          +m[2] * TIMING.TICK_MS,
          game.getTime(),
          ws,
          we,
        ];
      },
      Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    ],
    INIT: [
      /INIT\s*\(\s*(qix|sparx|fuse)\s*\)/,
      (m) => {
        const idx = { qix: Vis.QIX, sparx: Vis.SPARX, fuse: Vis.FUSE }[m[1]];
        if (idx === Vis.QIX) game.initQix(game.currentPlayer);
        if (idx === Vis.SPARX) game.resetSparx(game.currentPlayer);
        game.elemVis[idx] = !game.elemVis[idx];
        game.elemMov[idx] = game.elemVis[idx];
      },
      0,
    ],
    WAIT: [
      /WAIT\s*\(\s*(sparx|fuse)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/,
      (m) => [AttractCmd.WAIT, m[1], [+m[2], +m[3]]],
      Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    ],
    move_qix: [
      /move_qix\((.+)\)/,
      (m) => {
        fetch(`data/${m[1]}`)
          .then((r) => r.json())
          .then((d) => {
            const ci = { BLUE: Color.BLUE, GREEN: Color.GREEN, RED: Color.RED };
            for (const it of d) {
              it.color = COLOR_HEX[ci[it.color]];
            }
            game.elemVis[Vis.QIX] = true;
            game.elemMov[Vis.QIX] = true;
            game.initQix(game.currentPlayer, d);
          });
      },
      Flag.LEAVE_LOOP,
    ],
  };

  if (game.drawBuf.length === 0) game.attractSleep = false;
  if (!game.attractSleep && !game.startGameWipe) {
    while (true) {
      const line = nextScriptLine(game);
      if (!line || !line.length) continue;
      if (line[0] === '#') continue;
      for (const [tid, [rx, fn, flags]] of Object.entries(tokens)) {
        if (!line.startsWith(tid)) continue;
        if (flags & Flag.LEAVE_LOOP) leaveLoop = true;
        if (flags & Flag.DIRECT_CALL) {
          fn();
        } else if (flags & Flag.DIRECT_TO_BUFFER) {
          game.drawBuf.push([fn]);
        } else {
          const re = new RegExp(/** @type {RegExp} */ (rx));
          const m = line.match(re);
          if (m) {
            const result = fn(m);
            if (flags & Flag.ADD_TO_BUFFER) game.drawBuf.push(result);
          }
        }
        break;
      }
      if (leaveLoop) break;
    }
  }
}

/**
 * @param {import('./game.js').Game} game
 */
function nextScriptLine(game) {
  if (game.attractIdx >= game.attractScript.length) game.initAttractMode();
  const line = game.attractScript[game.attractIdx].trim();
  game.attractIdx++;
  return line;
}

/**
 * @param {import('./game.js').Game} game
 */
export function paintAttractMode(game) {
  if (game.elemVis[Vis.STYX]) {
    game.paintPlayerPath();
    game.paintPlayer();
  }
  game.paintSparx();
  game.paintQix();

  const removeIndexes = [];
  for (let i = 0; i < game.drawBuf.length; i++) {
    const elem = game.drawBuf[i];
    if (!elem) continue;
    if (elem.length === 1 && typeof elem[0] === 'function') {
      elem[0]();
    } else if (runDrawEntry(game, elem)) {
      removeIndexes.push(i);
    }
  }
  for (let j = removeIndexes.length - 1; j >= 0; j--) {
    game.drawBuf.splice(removeIndexes[j], 1);
  }
}
