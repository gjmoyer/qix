/**
 * Attract-mode script interpreter.
 * Token table + handlers built once per Game instance.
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

export const AttractCmd = Object.freeze({
  TEXT: 'text',
  SLEEP: 'sleep',
  WIPE: 'wipe',
  MOVE_STYX: 'moveStyx',
  WAIT: 'wait',
  HIGH_SCORE: 'highScore',
});

/** Commands that hold the script until they finish */
const BLOCKING_CMDS = new Set([
  AttractCmd.SLEEP,
  AttractCmd.WIPE,
  AttractCmd.MOVE_STYX,
  AttractCmd.WAIT,
]);

// Precompiled regexes (module-level, immutable)
const RX = Object.freeze({
  TXT: /TXT,\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)\s*-\s*\(\s*(\d+),\s*(\d+)\s*\)\s*,\s*"(.+)"/,
  DEL: /DEL,\s*\(\s*"(.+?)"\s*\)/,
  GO: /^(GO|FAST|SLOW),\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/,
  X: /X,\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/,
  sleep: /sleep\s*(\d+)/,
  wipe: /wipe (.+?) \((\d+) [Ff]rames\)\s*((from)\s+(\d+))?\s*((to)\s+(\d+))?/,
  INIT: /INIT\s*\(\s*(qix|sparx|fuse)\s*\)/,
  WAIT: /WAIT\s*\(\s*(sparx|fuse)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/,
  move_qix: /move_qix\((.+)\)/,
});

/**
 * True if drawBuf has a command that should pause script advance.
 * TXT / high-score painters are non-blocking (they stay on screen).
 * @param {any[]} drawBuf
 */
export function drawBufIsBlocking(drawBuf) {
  for (let i = 0; i < drawBuf.length; i++) {
    const e = drawBuf[i];
    if (!e || !e.length) continue;
    const head = e[0];
    if (typeof head === 'string' && BLOCKING_CMDS.has(head)) return true;
    // Bound wipe from startGameAnim uses AttractCmd.WIPE string — covered above.
    // Legacy function entries: treat zero-arg painters as non-blocking.
    if (typeof head === 'function' && e.length > 1) return true;
  }
  return false;
}

/**
 * Build stable helpers + token dispatch once per game.
 * @param {import('./game.js').Game} game
 */
function ensureAttract(game) {
  if (game._attract) return game._attract;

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

  /** @type {Array<{ id: string, rx: RegExp|null, fn: Function, flags: number }>} */
  const tokenList = [
    {
      id: 'TXT',
      rx: RX.TXT,
      fn: (m) => [AttractCmd.TEXT, m[5], +m[1], +m[2]],
      flags: Flag.ADD_TO_BUFFER,
    },
    {
      id: 'CLS',
      rx: null,
      fn: () => game.resetPlayfield(),
      flags: Flag.DIRECT_CALL,
    },
    {
      id: 'KILL',
      rx: null,
      fn: () => {
        game.pointOfDeath = [
          game.playerCoords[game.currentPlayer][0],
          game.playerCoords[game.currentPlayer][1],
        ];
        game.killPlayer();
      },
      flags: Flag.DIRECT_CALL,
    },
    {
      id: 'DEL',
      rx: RX.DEL,
      fn: (m) => {
        const t = m[1];
        for (let i = game.drawBuf.length - 1; i >= 0; i--) {
          const e = game.drawBuf[i];
          if (e && e[0] === AttractCmd.TEXT && e[1] === t) {
            game.drawBuf.splice(i, 1);
          }
        }
      },
      flags: 0,
    },
    {
      id: 'GO',
      rx: RX.GO,
      fn: fnGO,
      flags: Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    },
    {
      id: 'SLOW',
      rx: RX.GO,
      fn: fnGO,
      flags: Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    },
    {
      id: 'FAST',
      rx: RX.GO,
      fn: fnGO,
      flags: Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    },
    {
      id: 'X',
      rx: RX.X,
      fn: (m) => {
        game.playerCoords[game.currentPlayer] = [+m[1], +m[2]];
        game.deadCounter = game.calcMaxExplodingLineSteps();
        game.deadCountDir = -1;
        game.isDead = true;
        game.audio.play('spawn', 0);
        game.elemVis[Vis.STYX] = true;
        game.attractSleep = true;
        game.moveMode[0] = MoveMode.GRID;
        // Relative sleep so loop restarts still wait for the spawn anim
        return [AttractCmd.SLEEP, game.getTime() + 1500];
      },
      flags: Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    },
    {
      id: 'high_score_table',
      rx: null,
      fn: () => helpers[AttractCmd.HIGH_SCORE](),
      flags: Flag.DIRECT_TO_BUFFER,
    },
    {
      id: 'sleep',
      rx: RX.sleep,
      fn: (m) => {
        game.attractSleep = true;
        return [AttractCmd.SLEEP, game.getTime() + +m[1] * TIMING.TICK_MS];
      },
      flags: Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    },
    {
      id: 'wipe',
      rx: RX.wipe,
      fn: (m) => {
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
      flags: Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    },
    {
      id: 'INIT',
      rx: RX.INIT,
      fn: (m) => {
        const idx = { qix: Vis.QIX, sparx: Vis.SPARX, fuse: Vis.FUSE }[m[1]];
        if (idx === Vis.QIX) game.initQix(game.currentPlayer);
        if (idx === Vis.SPARX) game.resetSparx(game.currentPlayer);
        game.elemVis[idx] = !game.elemVis[idx];
        game.elemMov[idx] = game.elemVis[idx];
      },
      flags: 0,
    },
    {
      id: 'WAIT',
      rx: RX.WAIT,
      fn: (m) => [AttractCmd.WAIT, m[1], [+m[2], +m[3]]],
      flags: Flag.LEAVE_LOOP | Flag.ADD_TO_BUFFER,
    },
    {
      id: 'move_qix',
      rx: RX.move_qix,
      fn: (m) => {
        fetch(`data/${m[1]}`)
          .then((r) => r.json())
          .then((d) => {
            const ci = { BLUE: Color.BLUE, GREEN: Color.GREEN, RED: Color.RED };
            for (let i = 0; i < d.length; i++) {
              d[i].color = COLOR_HEX[ci[d[i].color]];
            }
            game.elemVis[Vis.QIX] = true;
            game.elemMov[Vis.QIX] = true;
            game.initQix(game.currentPlayer, d);
          });
      },
      flags: Flag.LEAVE_LOOP,
    },
  ];

  // Longer ids first so "SLOW" is not shadowed (order in list already OK;
  // "sleep" vs "SLOW" differ by case).
  game._attract = { helpers, tokenList };
  return game._attract;
}

/**
 * @param {import('./game.js').Game} game
 * @param {any[]} elem
 */
function runDrawEntry(game, elem) {
  const { helpers } = ensureAttract(game);
  const head = elem[0];
  if (typeof head === 'function') {
    return elem.length === 1 ? head() : head.apply(null, elem.slice(1));
  }
  if (typeof head === 'string' && helpers[head]) {
    return helpers[head](...elem.slice(1));
  }
  return false;
}

/**
 * @param {import('./game.js').Game} game
 */
export function handleAttractMovement(game) {
  const { tokenList } = ensureAttract(game);

  // Pause script only while a blocking cmd (sleep/wipe/move/wait) is active.
  // Permanent painters (TXT, high score) must NOT hold the script — that was
  // the freeze after the final layout: high_score stayed in drawBuf forever,
  // so the old `drawBuf.length === 0` unstick never ran and attractSleep
  // could leave the interpreter wedged past EOF.
  const blocking = drawBufIsBlocking(game.drawBuf);
  if (!blocking) {
    game.attractSleep = false;
  }

  // Past end of script and nothing left to play out → full restart
  if (
    game.attractIdx >= game.attractScript.length &&
    !blocking &&
    !game.startGameWipe
  ) {
    game.initAttractMode();
  }

  if (!blocking && !game.attractSleep && !game.startGameWipe) {
    let leaveLoop = false;
    // Cap lines per tick so a comment-only stretch can't hang the tab
    const guardMax = Math.max(64, game.attractScript.length + 8);
    let guard = 0;

    while (!leaveLoop && guard++ < guardMax) {
      if (game.attractIdx >= game.attractScript.length) {
        // Finished the script mid-drain — restart cleanly next tick
        game.initAttractMode();
        break;
      }

      const line = game.attractScript[game.attractIdx].trim();
      game.attractIdx++;

      if (!line.length) continue;
      if (line[0] === '#') continue;

      for (let ti = 0; ti < tokenList.length; ti++) {
        const tok = tokenList[ti];
        if (!line.startsWith(tok.id)) continue;

        if (tok.flags & Flag.LEAVE_LOOP) leaveLoop = true;

        if (tok.flags & Flag.DIRECT_CALL) {
          tok.fn();
        } else if (tok.flags & Flag.DIRECT_TO_BUFFER) {
          game.drawBuf.push([tok.fn]);
        } else if (tok.rx) {
          const m = line.match(tok.rx);
          if (m) {
            const result = tok.fn(m);
            if (tok.flags & Flag.ADD_TO_BUFFER && result) {
              game.drawBuf.push(result);
            }
          }
        }
        break;
      }
    }
  }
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

  const buf = game.drawBuf;
  let w = 0;
  for (let i = 0; i < buf.length; i++) {
    const elem = buf[i];
    if (!elem) continue;
    let done = false;
    if (elem.length === 1 && typeof elem[0] === 'function') {
      elem[0]();
    } else {
      done = !!runDrawEntry(game, elem);
    }
    // If wipe cleared drawBuf mid-iteration, stop compacting the old array
    if (game.drawBuf !== buf) return;
    if (!done) {
      if (w !== i) buf[w] = elem;
      w++;
    }
  }
  buf.length = w;
}
