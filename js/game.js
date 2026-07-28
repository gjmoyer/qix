/**
 * QIX game engine — all mutable state lives on the Game instance.
 */

import {
  COLOR_HEX,
  Color,
  GAME,
  GameMode,
  MoveMode,
  PLAY,
  SCALE,
  TIMING,
  Vis,
} from './constants.js';
import {
  calc1dPath,
  calcArea,
  calcVelocities,
  calcVertexFrom1dPath,
  checkLineVsPoly,
  clonePoint,
  cutPath,
  findIntersectIndex,
  getFirstCollision,
  getRandomVector,
  isInside,
  shuffleInPlace,
  splitPolygon,
  vecAdd,
  vecEq,
} from './geometry.js';
import { saveHighscores } from './assets.js';
import { AttractCmd, handleAttractMovement, paintAttractMode } from './attract.js';

/**
 * @typedef {object} Sparx
 * @property {number} x
 * @property {number} y
 * @property {number} speed
 * @property {boolean} isSuper
 * @property {boolean} onPlayerPath
 * @property {[number, number]|null} resumeAnchor
 * @property {[number, number][]|null} boundPoly
 */

/**
 * @typedef {object} Fuse
 * @property {number} x
 * @property {number} y
 * @property {number} timer
 * @property {boolean} active
 */

/**
 * @typedef {object} FillBucket
 * @property {number} xStart
 * @property {number} xEnd
 * @property {[number, number][]} lines
 * @property {number} totalPx
 * @property {number} vertPx
 */

export class Game {
  /**
   * @param {object} deps
   * @param {import('./renderer.js').Renderer} deps.renderer
   * @param {import('./audio.js').AudioSystem} deps.audio
   * @param {import('./input.js').InputController} deps.input
   * @param {string[]} deps.attractScript
   * @param {[number, string][]} deps.highscore
   */
  constructor({ renderer, audio, input, attractScript, highscore }) {
    this.renderer = renderer;
    this.audio = audio;
    this.input = input;
    this.attractScript = attractScript;
    this.highscore = highscore;

    // ── config (mutable lives count from dip switches) ──
    this.maxIcons = PLAY.DEFAULT_LIVES;
    this.fuseSleep = PLAY.FUSE_SLEEP;
    this.polyFillrate = Math.floor((GAME.W * GAME.H) / 256);

    // ── core ──
    this.frameCounter = 0;
    this.gameMode = GameMode.ATTRACT;
    this.fillReturnMode = GameMode.GAME;
    this.currentPlayer = 0;
    this.maxPlayer = 1;
    this.credit = 0;

    /** @type {number[]} */
    this.playerLives = [0, 0];
    /** @type {number[]} */
    this.scores = [0, 0];
    /** @type {[number, number][][]} */
    this.playfield = [[], []];
    /** @type {[number, number][][][]} */
    this.oldPolys = [[], []];
    /** @type {string[][]} */
    this.oldPolyColors = [[], []];
    /** @type {[number, number][]} */
    this.playerCoords = [[], []];
    this.playerSize = 3;
    /** @type {[number, number][]} */
    this.playersPath = [];
    /** @type {[number, number|null]} */
    this.moveMode = [MoveMode.GRID, MoveMode.SLOW];
    this.halfFrameRate = false;
    /** @type {[number, number][]|null} */
    this.splitPoly = null;

    /** @type {Fuse} */
    this.fuse = { x: 0, y: 0, timer: 0, active: false };

    /** @type {Sparx[]} */
    this.allSparx = [];
    this.sparxRespawn = 0;
    this.sparxSuperSpawn = 1;
    this.sparxSuperCounter = 1;

    /** @type {number[][][][]} qixCoords[player][qix][line] = [x1,y1,x2,y2,color] */
    this.qixCoords = [
      [[], []],
      [[], []],
    ];
    /** @type {number[]} */
    this.maxQix = [1, 1];
    /** @type {[[number, number], [number, number]][]} */
    this.qixSpeed = [];
    this.qixChangeCounter = 0;
    /** @type {number[]} */
    this.qixColorIndex = [0, 0];
    /** @type {object[]|null} */
    this.qixRC = null;
    this.qixRCindex = 0;
    this.qixRCcounter = 0;

    this.isDead = false;
    this.deadCounter = 0;
    this.deadCountDir = 1;
    this.killedByQix = false;
    /** @type {[number, number]} */
    this.pointOfDeath = [0, 0];
    /** @type {any[]} */
    this.deadBubbles = [];

    /** @type {number[]} */
    this.areaPoly = [0, 0];
    /** @type {number[]} */
    this.level = [1, 1];

    this.newHSEntry = '...';
    this.entryIdx = 0;
    this.entryAccum = 0;

    this.currentPolyFillrate = this.polyFillrate;
    this.polyFillColorIdx = 0;
    this.pixelAmount = 0;
    /** @type {FillBucket[]} */
    this.buckets = [];
    this.freezeTime = 0;

    /** @type {boolean[]} */
    this.elemVis = [false, false, false, false];
    /** @type {boolean[]} */
    this.elemMov = [false, false, false, false];
    this.attractIdx = 0;
    this.attractSleep = false;
    /** @type {any[]} */
    this.drawBuf = [];
    this.startGameWipe = 0;

    // paint timing
    this.waitCounter = -1;
    this.startTime = -1;
  }

  // ═══════════════════════════════════════════════════════════
  //  TIME / MODE
  // ═══════════════════════════════════════════════════════════

  getTime() {
    return this.frameCounter * TIMING.TICK_MS;
  }

  /** @param {number} mode */
  setGameMode(mode) {
    this.gameMode = mode;
    this.waitCounter = -1;
    this.startTime = -1;
  }

  // ═══════════════════════════════════════════════════════════
  //  SETUP
  // ═══════════════════════════════════════════════════════════

  /** @param {number} [idx] */
  resetPlayfield(idx) {
    const p = idx === undefined || idx < 0 ? this.currentPlayer : idx;
    this.playfield[p] = PLAY.NEW_PLAYFIELD.map(clonePoint);
    this.oldPolys[p] = [];
    this.oldPolyColors[p] = [];
    this.playersPath = [];
  }

  /** @param {number} idx */
  initLevel(idx) {
    this.resetPlayfield(idx);
    this.playerCoords[idx] = clonePoint(PLAY.PLAYER_START);
    this.resetSparx(idx);
    this.areaPoly[idx] = 0;
    this.moveMode = [MoveMode.GRID, MoveMode.SLOW];
    this.audio.stop();
    if (this.level[idx] > 2) {
      this.maxQix[idx] = 2;
      this.initQix(idx);
    }
  }

  /** @param {number} numPlayers */
  reset(numPlayers) {
    this.maxPlayer = numPlayers;
    this.currentPlayer = 0;
    this.credit -= numPlayers;
    this.level = [1, 1];
    this.moveMode = [MoveMode.GRID, MoveMode.SLOW];
    this.fuse = { x: 0, y: 0, timer: 0, active: false };
    this.scores = [0, 0];
    this.maxQix = [1, 1];
    this.qixCoords = [
      [[], []],
      [[], []],
    ];
    this.playerLives = [this.maxIcons, this.maxIcons];
    for (let i = 0; i < numPlayers; i++) {
      this.initQix(i);
      this.initLevel(i);
    }
    this.setGameMode(GameMode.GAME);
    this.fillReturnMode = GameMode.GAME;
    this.input.resetMovement();
    this.isDead = false;
    this.deadCounter = this.calcMaxExplodingLineSteps();
    this.deadCountDir = -1;
    this.isDead = true;
    this.elemVis = [true, true, true, true];
    this.elemMov = [true, true, true, true];
    this.audio.play('spawn', 0);
  }

  initAttractMode() {
    this.drawBuf = [];
    this.maxPlayer = 2;
    this.playerLives = [3, 3];
    this.scores = [195654, 71280];
    this.maxQix = [1, 1];
    this.playerCoords = [
      [128, 239],
      [128, 239],
    ];
    this.currentPlayer = 0;
    this.initQix(0);
    this.resetPlayfield(0);
    this.resetSparx(0);
    this.moveMode = [MoveMode.GRID, 0];
    this.setGameMode(GameMode.ATTRACT);
    this.fillReturnMode = GameMode.ATTRACT;
    this.attractIdx = 0;
    this.attractSleep = false;
    this.elemVis = [false, false, false, false];
    this.elemMov = [false, false, false, false];
    this.isDead = false;
    this.deadBubbles = [];
    this.killedByQix = false;
    this.pointOfDeath = [0, 0];
    this.fuse = { x: 0, y: 0, timer: 0, active: false };
    this.qixRC = null;
    this.qixRCcounter = 0;
    this.qixRCindex = 0;
    this.sparxRespawn = 0;
    this.sparxSuperCounter = 1;
    this.playersPath = [];
    this.oldPolys = [[], []];
    this.oldPolyColors = [[], []];
    this.areaPoly = [0, 0];
  }

  /** @param {number} playerCount */
  startGameAnim(playerCount) {
    this.elemMov = [false, false, false, false];
    this.startGameWipe = playerCount;
    this.drawBuf.push([
      AttractCmd.WIPE,
      'right',
      15 * TIMING.TICK_MS,
      this.getTime(),
      0,
      0,
      true,
    ]);
  }

  // ═══════════════════════════════════════════════════════════
  //  DEATH
  // ═══════════════════════════════════════════════════════════

  calcMaxExplodingLineSteps() {
    const p = this.playerCoords[this.currentPlayer];
    const mp = Math.max(
      Math.min(p[0], p[1]),
      Math.min(p[1], GAME.W - p[0]),
      Math.min(GAME.H - p[1], GAME.W - p[0]),
      Math.min(GAME.H - p[1], p[0]),
    );
    let s = mp / PLAY.DEATHRAY_DIST + PLAY.NO_OF_DEATHRAYS;
    s += (s * PLAY.DEATHRAY_PROLONG) / PLAY.DEATHRAY_DIST;
    return TIMING.TICK_MS * 3 * s;
  }

  /**
   * @param {[number, number]} center
   * @param {number} width
   */
  generateLines(center, width) {
    /** @type {[[number, number], [number, number]][]} */
    const lines = [];
    for (let x = 0; x < width; x++) {
      lines.push([vecAdd(center, [x, -width]), vecAdd(center, [-x, width])]);
    }
    for (let y = -width; y < width; y++) {
      lines.push([vecAdd(center, [width, y]), vecAdd(center, [-width, -y])]);
    }
    for (let x = width; x > 0; x--) {
      lines.push([vecAdd(center, [x, width]), vecAdd(center, [-x, -width])]);
    }
    return shuffleInPlace(lines);
  }

  /** @param {boolean} [qixKill] */
  killPlayer(qixKill = true) {
    this.audio.play('kill', 0);
    this.isDead = true;
    this.deadCountDir = 1;
    this.killedByQix = qixKill;
    if (qixKill) {
      this.deadBubbles = [];
      let idx = 0;
      if (vecEq(this.pointOfDeath, this.playerCoords[this.currentPlayer])) {
        const lines1 = this.generateLines(
          this.playerCoords[this.currentPlayer],
          PLAY.BUBBLE_RADIUS[1],
        );
        this.deadBubbles.push([
          this.playerCoords[this.currentPlayer],
          PLAY.BUBBLE_RADIUS[1],
          1,
          lines1,
        ]);
        this.deadBubbles.push([
          this.playerCoords[this.currentPlayer],
          PLAY.BUBBLE_RADIUS[0],
          1,
          lines1,
        ]);
        idx++;
      }
      for (let b = idx; b < 3; b++) {
        const cx = Math.floor(
          this.pointOfDeath[0] + (Math.random() - 0.5) * 2 * PLAY.DEAD_RANGE,
        );
        const cy = Math.floor(
          this.pointOfDeath[1] + (Math.random() - 0.5) * 2 * PLAY.DEAD_RANGE,
        );
        const lines2 = this.generateLines([cx, cy], PLAY.BUBBLE_RADIUS[1]);
        this.deadBubbles.push([[cx, cy], PLAY.BUBBLE_RADIUS[1], 1, lines2]);
        this.deadBubbles.push([[cx, cy], PLAY.BUBBLE_RADIUS[0], 1, lines2]);
      }
    }
  }

  deathAnim() {
    const r = this.renderer;
    const maxCount = this.calcMaxExplodingLineSteps();
    const iEnd = Math.floor(this.deadCounter / TIMING.TICK_MS);

    if (this.killedByQix) {
      r.drawRect(
        vecAdd(this.pointOfDeath, [-1, -1]),
        vecAdd(this.pointOfDeath, [1, 1]),
        COLOR_HEX[Color.WHITE],
      );
      const phase =
        Math.min(this.deadCounter / maxCount, 1) * PLAY.DEAD_ANIM_SEGMENTS;
      for (let b = 1; b <= this.deadBubbles.length; b++) {
        if (phase > b + 1) {
          const c = this.deadBubbles[b - 1][0];
          const rad = this.deadBubbles[b - 1][1];
          const g = r.g;
          g.fillStyle = COLOR_HEX[Color.WHITE];
          g.beginPath();
          g.ellipse(
            c[0] * SCALE.X,
            c[1] * SCALE.Y,
            rad * SCALE.X,
            rad * SCALE.Y,
            0,
            0,
            Math.PI * 2,
          );
          g.fill();
        }
      }
      if (phase > 6 + PLAY.DEAD_ANIM_PAUSE && this.deadBubbles.length) {
        const drawN = Math.floor(
          ((phase - (6 + PLAY.DEAD_ANIM_PAUSE)) /
            (PLAY.DEAD_ANIM_SEGMENTS - 6 - PLAY.DEAD_ANIM_PAUSE)) *
            this.deadBubbles[0][3].length,
        );
        for (let i = 0; i < drawN; i++) {
          for (let b2 = 0; b2 < 3; b2++) {
            r.drawLine(
              this.deadBubbles[2 * b2][3][i][0],
              this.deadBubbles[2 * b2][3][i][1],
              '#000000',
            );
          }
        }
      }
    }

    const iStart = iEnd < 10 ? 1 : iEnd - PLAY.NO_OF_DEATHRAYS;
    for (let i = iStart; i < iEnd; i++) {
      const dirs = [
        [1, 1],
        [-1, -1],
        [-1, 1],
        [1, -1],
      ];
      for (const [d1, d2] of dirs) {
        const pe = [
          this.playerCoords[this.currentPlayer][0] + d1 * i * PLAY.DEATHRAY_DIST,
          this.playerCoords[this.currentPlayer][1] + d2 * i * PLAY.DEATHRAY_DIST,
        ];
        const p1 = [
          pe[0] - PLAY.DEATHRAY_PROLONG * d1 * i,
          pe[1] + PLAY.DEATHRAY_PROLONG * d2 * i,
        ];
        const p2 = [
          pe[0] + PLAY.DEATHRAY_PROLONG * d1 * i,
          pe[1] - PLAY.DEATHRAY_PROLONG * d2 * i,
        ];
        r.drawLine(p1, p2, '#ffffff');
      }
    }

    if (this.deadCounter > maxCount && this.gameMode !== GameMode.ATTRACT) {
      this.revivePlayer();
      this.killedByQix = false;
      this.deadCounter = this.calcMaxExplodingLineSteps();
    }
  }

  revivePlayer() {
    if (this.playerLives[this.currentPlayer] > 0) {
      this.playerLives[this.currentPlayer]--;
      this.resetPlayerPos();
    }
    if (this.gameMode !== GameMode.ATTRACT) {
      this.currentPlayer = (this.currentPlayer + 1) % this.maxPlayer;
    }
    if (this.playerLives[this.currentPlayer] > 0) {
      this.deadCountDir = -1;
      this.resetPlayerPos();
      this.audio.play('spawn', 0);
      this.resetSparx(this.currentPlayer);
    } else {
      this.currentPlayer = (this.currentPlayer + 1) % this.maxPlayer;
      this.setGameMode(GameMode.GAMEOVER);
    }
  }

  resetPlayerPos() {
    if (this.playersPath.length) {
      this.playerCoords[this.currentPlayer] = this.playersPath[0];
      this.playersPath = [];
      this.moveMode[0] = MoveMode.GRID;
      this.fuse.active = false;
    }
  }

  // ═══════════════════════════════════════════════════════════
  //  PLAYER MOVEMENT
  // ═══════════════════════════════════════════════════════════

  /**
   * @param {[number, number]} movement
   * @returns {[number, number]}
   */
  movePlayer(movement) {
    this.halfFrameRate = false;
    if (movement[0] === 0 && movement[1] === 0) {
      return this.playerCoords[this.currentPlayer];
    }
    if (
      this.moveMode[0] !== MoveMode.GRID &&
      this.moveMode[1] === MoveMode.SLOW &&
      this.frameCounter % 2 === 1
    ) {
      this.halfFrameRate = true;
      return this.playerCoords[this.currentPlayer];
    }

    const { fireSlow, fireFast } = this.input.state;
    let possibleMove = [];
    if (this.moveMode[0] === MoveMode.GRID) {
      possibleMove = findIntersectIndex(
        this.playfield[this.currentPlayer],
        this.playerCoords[this.currentPlayer],
      );
    }

    let candidate = vecAdd(this.playerCoords[this.currentPlayer], movement);

    if (possibleMove.length > 0) {
      const newResult = findIntersectIndex(
        this.playfield[this.currentPlayer],
        candidate,
      );
      const intersect = possibleMove.filter((pi) => newResult.includes(pi));

      if (!intersect.length) {
        const shortCandidate = clonePoint(
          this.playerCoords[this.currentPlayer],
        );
        if (movement[0]) shortCandidate[0] += Math.sign(movement[0]);
        if (movement[1]) shortCandidate[1] += Math.sign(movement[1]);

        if (
          isInside(this.playfield[this.currentPlayer], shortCandidate, true) &&
          (fireSlow || fireFast)
        ) {
          this.moveMode[0] = MoveMode.HORIZONTAL;
          if (movement[0] === 0) this.moveMode[0] = MoveMode.VERTICAL;
          this.moveMode[1] = fireSlow ? MoveMode.SLOW : MoveMode.FAST;
          const collision = checkLineVsPoly(
            this.playerCoords[this.currentPlayer],
            shortCandidate,
            this.playfield[this.currentPlayer],
            true,
          );
          const startPoint = getFirstCollision(
            collision,
            this.playerCoords[this.currentPlayer],
          );
          this.playersPath = [startPoint, startPoint];
          this.fuse = {
            x: startPoint[0],
            y: startPoint[1],
            timer: 0,
            active: false,
          };
          possibleMove = [];
        } else {
          const pf = this.playfield[this.currentPlayer];
          const plen = pf.length;
          const tmp = [pf[(possibleMove[0] - 1 + plen) % plen]];
          for (const mi of possibleMove) tmp.push(pf[mi]);
          tmp.push(pf[(possibleMove[possibleMove.length - 1] + 1) % plen]);
          candidate = getFirstCollision(
            checkLineVsPoly(
              this.playerCoords[this.currentPlayer],
              candidate,
              tmp,
              false,
            ),
            this.playerCoords[this.currentPlayer],
          );
        }
      }

      if (this.moveMode[0] === MoveMode.GRID) {
        const dpCCW = cutPath(
          this.playfield[this.currentPlayer],
          this.playerCoords[this.currentPlayer],
          candidate,
          1,
        );
        const dpCW = cutPath(
          this.playfield[this.currentPlayer],
          this.playerCoords[this.currentPlayer],
          candidate,
          -1,
        );
        const deltaPath =
          calc1dPath(dpCCW, false) > calc1dPath(dpCW, false) ? dpCW : dpCCW;
        for (const s of this.allSparx) {
          if (findIntersectIndex(deltaPath, [s.x, s.y], false).length) {
            this.killPlayer(false);
            break;
          }
        }
      }
    }

    if (!possibleMove.length) {
      if (fireSlow || fireFast) {
        this.fuse.active = false;
        const oldMoveMode = this.moveMode[0];
        if (movement[0] !== 0) {
          this.moveMode[0] = MoveMode.HORIZONTAL;
          movement = [movement[0], 0];
        } else if (movement[1] !== 0) {
          this.moveMode[0] = MoveMode.VERTICAL;
        }
        candidate = vecAdd(this.playerCoords[this.currentPlayer], movement);

        if (oldMoveMode !== this.moveMode[0]) {
          this.playersPath.pop();
          this.playersPath.push(
            clonePoint(this.playerCoords[this.currentPlayer]),
          );
          this.playersPath.push(
            clonePoint(this.playerCoords[this.currentPlayer]),
          );
        } else {
          this.playersPath.pop();
          this.playersPath.push(
            clonePoint(this.playerCoords[this.currentPlayer]),
          );
        }

        const col1 = checkLineVsPoly(
          this.playerCoords[this.currentPlayer],
          candidate,
          this.playersPath,
          false,
        );
        const ct1 = getFirstCollision(
          col1,
          this.playerCoords[this.currentPlayer],
        );
        if (
          !vecEq(ct1, this.playerCoords[this.currentPlayer]) &&
          !vecEq(ct1, this.playersPath[0])
        ) {
          candidate = clonePoint(this.playerCoords[this.currentPlayer]);
        }

        this.playersPath.pop();
        this.playersPath.push([candidate[0], candidate[1]]);

        const col2 = checkLineVsPoly(
          this.playerCoords[this.currentPlayer],
          candidate,
          this.playfield[this.currentPlayer],
          true,
        );
        const ct2 = getFirstCollision(
          col2,
          this.playerCoords[this.currentPlayer],
        );
        if (
          !vecEq(ct2, this.playerCoords[this.currentPlayer]) &&
          !vecEq(ct2, this.playersPath[0])
        ) {
          this.playersPath.pop();
          this.playersPath.push([ct2[0], ct2[1]]);
          this.playersPath = this.playersPath.map((p) => [
            Math.round(p[0]),
            Math.round(p[1]),
          ]);
          candidate = this.playersPath[this.playersPath.length - 1];
          this.fuse.x = this.playersPath[0][0];
          this.fuse.y = this.playersPath[0][1];
          return this.enterFillPoly(candidate);
        }
      } else {
        candidate = clonePoint(this.playerCoords[this.currentPlayer]);
      }
    }

    if (!isInside(this.playfield[this.currentPlayer], candidate, false)) {
      candidate = this.playerCoords[this.currentPlayer];
    }

    return candidate;
  }

  // ═══════════════════════════════════════════════════════════
  //  POLYGON FILL
  // ═══════════════════════════════════════════════════════════

  /**
   * @param {[number, number]} candidate
   * @returns {[number, number]}
   */
  enterFillPoly(candidate) {
    const [poly1, poly2] = splitPolygon(
      this.playfield[this.currentPlayer],
      this.playersPath,
    );

    if (
      this.maxQix[this.currentPlayer] > 1 &&
      isInside(poly1, this.qixCoords[this.currentPlayer][0][0]) !==
        isInside(poly1, this.qixCoords[this.currentPlayer][1][0])
    ) {
      this.level[this.currentPlayer]++;
      this.setGameMode(GameMode.LEVEL_ADVANCE);
      this.audio.play('', -1);
      return this.playerCoords[this.currentPlayer];
    }

    if (isInside(poly1, this.qixCoords[this.currentPlayer][0][0])) {
      this.playfield[this.currentPlayer] = poly1;
      this.splitPoly = poly2;
    } else {
      this.playfield[this.currentPlayer] = poly2;
      this.splitPoly = poly1;
    }

    this.buckets = this.initStepwisePoly(this.splitPoly);
    this.polyFillColorIdx = Color.CYAN;
    this.pixelAmount = 0;
    let sfxName = 'fill_fast';
    if (this.moveMode[1] === MoveMode.SLOW) {
      this.polyFillColorIdx = Color.DARKRED;
      sfxName = 'fill_slow';
    }

    this.fillReturnMode = this.fillReturnMode || this.gameMode;
    this.gameMode = GameMode.FILL;
    this.moveMode[0] = MoveMode.GRID;
    this.freezeTime = this.getTime() + 150 + Math.random() * 250;
    this.audio.play(sfxName, -1);
    return candidate;
  }

  exitPolyFill() {
    this.setGameMode(this.fillReturnMode || GameMode.GAME);
    const fillCol =
      this.moveMode[1] === MoveMode.SLOW ? Color.DARKRED : Color.CYAN;
    const mult = this.moveMode[1] === MoveMode.SLOW ? 2 : 1;

    const pfArea = Math.abs(calcArea(this.playfield[this.currentPlayer]));
    const complete = Math.abs(calcArea(PLAY.NEW_PLAYFIELD));
    const npArea = Math.abs(calcArea(this.splitPoly));
    const oldPct = ((pfArea + npArea) * 100) / complete;
    const newPct = (pfArea * 100) / complete;
    const bonus = Math.floor((oldPct - newPct) * 100) * mult;

    if (this.gameMode !== GameMode.ATTRACT) {
      this.scores[this.currentPlayer] += bonus;
    }
    this.areaPoly[this.currentPlayer] =
      100 - Math.floor((100 * pfArea) / complete);
    this.oldPolyColors[this.currentPlayer].push(COLOR_HEX[fillCol]);
    this.oldPolys[this.currentPlayer].push(this.splitPoly);
    this.checkSuperSparxAfterSplit(this.playersPath, this.allSparx);
    this.moveMode[1] = null;
    this.playersPath = [];

    if (
      this.areaPoly[this.currentPlayer] >= PLAY.PERCENT_NEEDED &&
      this.gameMode !== GameMode.ATTRACT
    ) {
      this.level[this.currentPlayer]++;
      this.setGameMode(GameMode.LEVEL_ADVANCE);
      this.audio.play('', -1);
    } else {
      this.audio.play('background', -1);
    }
  }

  /**
   * @param {[number, number][]} poly
   * @returns {FillBucket[]}
   */
  initStepwisePoly(poly) {
    /** @type {[[number, number], [number, number]][]} */
    const horiz = [];
    /** @type {[[number, number], [number, number]][]} */
    const vert = [];
    let lastHorizontal = null;
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      const dx = p2[0] - p1[0];
      const dy = p2[1] - p1[1];
      if (dx !== 0 && dy !== 0) {
        /* skip non-axis-aligned */
      } else if (dx !== 0) {
        if (lastHorizontal === true) {
          horiz[horiz.length - 1] = [horiz[horiz.length - 1][0], p2];
        } else {
          horiz.push([p1, p2]);
        }
        lastHorizontal = true;
      } else {
        if (lastHorizontal === false) {
          vert[vert.length - 1] = [vert[vert.length - 1][0], p2];
        } else {
          vert.push([p1, p2]);
        }
        lastHorizontal = false;
      }
    }
    horiz.sort(
      (a, b) =>
        Math.min(a[0][1], a[1][1]) - Math.min(b[0][1], b[1][1]),
    );
    vert.sort(
      (a, b) =>
        Math.min(a[0][0], a[1][0]) - Math.min(b[0][0], b[1][0]),
    );

    /** @type {FillBucket[]} */
    const ret = [];
    const visited = new Set();
    let totalPixelCount = 0;
    for (let i = 0; i < vert.length - 1; i++) {
      const xStart = vert[i][0][0];
      if (visited.has(xStart)) continue;
      visited.add(xStart);
      let xEnd = -1;
      for (let j = i + 1; j < vert.length; j++) {
        if (vert[j][0][0] !== xStart) {
          xEnd = vert[j][0][0];
          break;
        }
      }
      /** @type {FillBucket} */
      const bucket = {
        xStart,
        xEnd,
        lines: [],
        totalPx: 0,
        vertPx: 0,
      };
      let onPoly = false;
      let yStart = -1;
      let totalLength = 0;
      for (const hl of horiz) {
        const hx1 = Math.min(hl[0][0], hl[1][0]);
        const hx2 = Math.max(hl[0][0], hl[1][0]);
        if (hx1 <= xStart && hx2 >= xEnd) {
          if (onPoly) {
            const yEnd = Math.max(hl[0][1], hl[1][1]);
            bucket.lines.push([yStart, yEnd]);
            totalLength += yEnd - yStart;
            onPoly = false;
          } else {
            yStart = hl[1][1];
            onPoly = true;
          }
        }
      }
      totalPixelCount += (xEnd - xStart) * totalLength;
      bucket.vertPx = totalLength;
      bucket.totalPx = totalPixelCount;
      this.currentPolyFillrate = this.polyFillrate;
      if (totalPixelCount / this.polyFillrate < 3) {
        this.currentPolyFillrate = Math.max(1, totalPixelCount / 3);
      }
      ret.push(bucket);
    }
    return ret;
  }

  /**
   * @param {FillBucket[]} bucks
   * @param {number} inc
   */
  paintStepwisePoly(bucks, inc) {
    if (!bucks.length) return true;
    const r = this.renderer;
    let remaining = inc;
    for (const b of bucks) {
      if (remaining > b.totalPx) {
        for (const [y1, y2] of b.lines) {
          r.fillPoly(
            [
              [b.xStart, y1],
              [b.xStart, y2],
              [b.xEnd, y2],
              [b.xEnd, y1],
            ],
            COLOR_HEX[this.polyFillColorIdx],
          );
        }
        let segArea = 0;
        for (const [y1, y2] of b.lines) segArea += y2 - y1;
        remaining -= (b.xEnd - b.xStart) * segArea;
      } else {
        let pc = 0;
        for (let x = b.xStart; x < b.xEnd; x++) {
          for (const [y1, y2] of b.lines) {
            r.drawRect(
              [x, y1],
              [x + 1, y2],
              COLOR_HEX[this.polyFillColorIdx],
            );
            pc += y2 - y1;
          }
          if (pc > remaining) break;
        }
        break;
      }
    }
    return inc >= bucks[bucks.length - 1].totalPx - 1;
  }

  // ═══════════════════════════════════════════════════════════
  //  SPARX
  // ═══════════════════════════════════════════════════════════

  /**
   * @param {number} idx
   * @returns {Sparx}
   */
  #makeSparx(x, y, speed) {
    return {
      x,
      y,
      speed,
      isSuper: false,
      onPlayerPath: false,
      resumeAnchor: null,
      boundPoly: null,
    };
  }

  /** @param {number} idx */
  resetSparx(idx) {
    this.sparxRespawn = 0;
    this.sparxSuperCounter = this.sparxSuperSpawn;
    const cx = (PLAY.NEW_PLAYFIELD[0][0] + PLAY.NEW_PLAYFIELD[2][0]) / 2;
    const cy = PLAY.NEW_PLAYFIELD[0][1];
    const spd = 1 + Math.floor(this.level[idx] / 4);
    this.allSparx = [
      this.#makeSparx(cx, cy, -spd),
      this.#makeSparx(cx, cy, spd),
    ];
  }

  tickSparxRespawn() {
    this.sparxRespawn++;
    if (this.sparxRespawn > 37) {
      this.sparxRespawn = 0;
      this.sparxSuperCounter--;
      const cx = (PLAY.NEW_PLAYFIELD[0][0] + PLAY.NEW_PLAYFIELD[2][0]) / 2;
      const cy = PLAY.NEW_PLAYFIELD[0][1];
      const n = this.allSparx.length;
      const leftSpd = this.allSparx[n - 2] ? this.allSparx[n - 2].speed : 1;
      const rightSpd = this.allSparx[n - 1] ? this.allSparx[n - 1].speed : 1;
      this.allSparx.push(this.#makeSparx(cx, cy, leftSpd));
      this.allSparx.push(this.#makeSparx(cx, cy, rightSpd));
      if (this.sparxSuperCounter < 0) {
        for (const s of this.allSparx) s.isSuper = true;
      }
    }
  }

  moveSparx() {
    if (!this.elemMov[Vis.SPARX]) return;
    for (const s of this.allSparx) {
      if (s.onPlayerPath) {
        const np = calcVertexFrom1dPath(
          this.playersPath,
          [s.x, s.y],
          Math.abs(s.speed),
          false,
        );
        s.x = np[0];
        s.y = np[1];
        if (vecEq([s.x, s.y], this.playerCoords[this.currentPlayer])) {
          this.killPlayer(false);
          s.x = this.playersPath[0][0];
          s.y = this.playersPath[0][1];
        }
      } else {
        const oldVal = /** @type {[number, number]} */ ([s.x, s.y]);
        const searchPolys = s.boundPoly
          ? [s.boundPoly]
          : [this.playfield[this.currentPlayer]].concat(
              this.oldPolys[this.currentPlayer].slice().reverse(),
            );
        for (const sp of searchPolys) {
          const np2 = calcVertexFrom1dPath(sp, [s.x, s.y], s.speed, true);
          s.x = np2[0];
          s.y = np2[1];
          if (!vecEq(oldVal, [s.x, s.y])) {
            const deltaPath = cutPath(sp, oldVal, [s.x, s.y], s.speed);
            if (
              findIntersectIndex(
                deltaPath,
                this.playerCoords[this.currentPlayer],
                false,
              ).length
            ) {
              this.killPlayer(false);
            }
            this.resumeSuperSparxNormal(deltaPath, s);
            this.checkPlayerPathSuperSparx(oldVal, s);
            break;
          }
        }
      }
    }
  }

  /**
   * @param {[number, number]} oldVal
   * @param {Sparx} sparx
   */
  checkPlayerPathSuperSparx(oldVal, sparx) {
    if (sparx.isSuper && this.playersPath.length) {
      if (
        findIntersectIndex(
          [oldVal, [sparx.x, sparx.y]],
          this.playersPath[0],
          false,
        ).length
      ) {
        sparx.x = this.playersPath[0][0];
        sparx.y = this.playersPath[0][1];
        sparx.onPlayerPath = true;
      }
    }
  }

  /**
   * @param {[number, number][]} path
   * @param {Sparx[]} sparxList
   */
  checkSuperSparxAfterSplit(path, sparxList) {
    for (const s of sparxList) {
      if (!s.onPlayerPath) continue;
      s.onPlayerPath = false;
      const polyOrient = Math.sign(calcArea(path));
      const sparxDir = Math.sign(s.speed);
      if (polyOrient !== sparxDir) {
        s.resumeAnchor = path[0];
        s.boundPoly = this.splitPoly;
      } else {
        s.resumeAnchor = null;
        s.boundPoly = null;
      }
    }
  }

  /**
   * @param {[number, number][]} deltaPath
   * @param {Sparx} sparx
   */
  resumeSuperSparxNormal(deltaPath, sparx) {
    if (
      sparx.resumeAnchor &&
      findIntersectIndex(deltaPath, sparx.resumeAnchor, false).length
    ) {
      sparx.onPlayerPath = false;
      sparx.resumeAnchor = null;
      sparx.boundPoly = null;
    }
  }

  // ═══════════════════════════════════════════════════════════
  //  QIX
  // ═══════════════════════════════════════════════════════════

  /** @param {number} idx */
  qixChangeColor(idx) {
    if (this.qixRC) return this.qixRC[this.qixRCindex].color;
    const cols = [Color.MIDRED, Color.BLUE, Color.GREEN];
    if (Math.random() * 100 < 7) {
      this.qixColorIndex[idx] = (this.qixColorIndex[idx] + 1) % cols.length;
    }
    return COLOR_HEX[cols[this.qixColorIndex[idx]]];
  }

  qixSetTarget() {
    const mm = PLAY.NEW_PLAYFIELD;
    let pt1;
    while (true) {
      pt1 = [
        Math.random() * (mm[2][0] - mm[0][0]),
        Math.random() * (mm[2][1] - mm[0][1]),
      ];
      if (isInside(this.playfield[this.currentPlayer], pt1)) break;
    }
    let maxDist = /** @type {[number, number]} */ ([GAME.W / 4, GAME.H / 4]);
    let loopCounter = 0;
    let pt2;
    while (true) {
      pt2 = getRandomVector(1, 1);
      pt2 = [
        pt1[0] + pt2[0] * Math.random() * maxDist[0],
        pt1[1] + pt2[1] * Math.random() * maxDist[1],
      ];
      if (isInside(this.playfield[this.currentPlayer], pt2)) break;
      if (++loopCounter > 5) {
        maxDist = [maxDist[0] - 2, maxDist[1] - 2];
      }
    }
    return [pt1, pt2];
  }

  qixMoveRC() {
    this.qixRCcounter++;
    if (this.qixRCcounter === this.qixRC[this.qixRCindex].framecount) {
      this.qixRCcounter = 0;
      this.qixRCindex++;
      if (this.qixRCindex >= this.qixRC.length) {
        this.qixRCindex--;
        this.elemMov[Vis.QIX] = false;
      }
    }
    const qc = this.qixCoords[this.currentPlayer][0];
    const last = qc[qc.length - 1];
    return [
      last[0] + this.qixRC[this.qixRCindex].v1[0],
      last[1] + this.qixRC[this.qixRCindex].v1[1],
      last[2] + this.qixRC[this.qixRCindex].v2[0],
      last[3] + this.qixRC[this.qixRCindex].v2[1],
    ];
  }

  /** @param {number} q */
  qixMove(q) {
    if (this.qixRC) return this.qixMoveRC();

    const qc = this.qixCoords[this.currentPlayer][q];
    const last = qc[qc.length - 1];
    const dx = Math.abs(last[0] - last[2]);
    const dy = Math.abs(last[1] - last[3]);
    this.qixChangeCounter--;

    let loopDetect = 0;
    let velCands = [
      [0, 0],
      [0, 0],
    ];
    let ptCands = [
      [0, 0],
      [0, 0],
    ];

    if (
      this.qixChangeCounter < 0 ||
      dx * dx + dy * dy >
        (GAME.W / 4) * (GAME.W / 4) + (GAME.H / 4) * (GAME.H / 4)
    ) {
      const tgts = this.qixSetTarget();
      this.qixChangeCounter = Math.random() * (15 - 3) + 3;
      this.qixSpeed[q][0] = calcVelocities([last[0], last[1]], tgts[0]);
      this.qixSpeed[q][1] = calcVelocities([last[2], last[3]], tgts[1]);
    }

    velCands[0] = [this.qixSpeed[q][0][0], this.qixSpeed[q][0][1]];
    velCands[1] = [this.qixSpeed[q][1][0], this.qixSpeed[q][1][1]];
    ptCands[0] = [last[0] + velCands[0][0], last[1] + velCands[0][1]];
    ptCands[1] = [last[2] + velCands[1][0], last[3] + velCands[1][1]];

    let cands = checkLineVsPoly(
      ptCands[0],
      ptCands[1],
      this.playfield[this.currentPlayer],
      true,
    );
    let col1 = isInside(this.playfield[this.currentPlayer], ptCands[0]);
    let col2 = isInside(this.playfield[this.currentPlayer], ptCands[1]);

    while (!col1 || !col2 || cands.length) {
      if (++loopDetect > 10) break;
      const tgts2 = this.qixSetTarget();
      this.qixChangeCounter = Math.random() * 15 + 15;
      velCands[0] = calcVelocities(ptCands[0], tgts2[0]);
      velCands[1] = calcVelocities(ptCands[1], tgts2[1]);
      ptCands[0] = [last[0] + velCands[0][0], last[1] + velCands[0][1]];
      ptCands[1] = [last[2] + velCands[1][0], last[3] + velCands[1][1]];
      cands = checkLineVsPoly(
        ptCands[0],
        ptCands[1],
        this.playfield[this.currentPlayer],
        true,
      );
      col1 = isInside(this.playfield[this.currentPlayer], ptCands[0]);
      col2 = isInside(this.playfield[this.currentPlayer], ptCands[1]);
    }

    this.qixSpeed[q][0] = velCands[0];
    this.qixSpeed[q][1] = velCands[1];
    return [ptCands[0][0], ptCands[0][1], ptCands[1][0], ptCands[1][1]];
  }

  moveQix() {
    if (!this.elemMov[Vis.QIX] || this.frameCounter % 3 !== 0) return;
    for (let q = 0; q < this.maxQix[this.currentPlayer]; q++) {
      const qixLine = this.qixMove(q);
      qixLine.push(this.qixChangeColor(q));
      this.qixCoords[this.currentPlayer][q].push(qixLine);
      this.qixCoords[this.currentPlayer][q].shift();
      if (this.moveMode[0] !== MoveMode.GRID) {
        const lineArr = this.qixCoords[this.currentPlayer][q];
        for (const line of lineArr) {
          const col = checkLineVsPoly(
            [line[0], line[1]],
            [line[2], line[3]],
            this.playersPath,
            false,
          );
          if (col.length) {
            this.pointOfDeath = getFirstCollision(col);
            this.killPlayer(true);
          }
        }
      }
    }
  }

  /**
   * @param {number} [idx]
   * @param {object[]|null} [remoteControl]
   */
  initQix(idx, remoteControl = null) {
    if (idx === undefined || idx === -1) idx = this.currentPlayer;
    if (!remoteControl) {
      this.qixRC = null;
      for (let q = 0; q < this.maxQix[idx]; q++) {
        this.qixSpeed[q] = [getRandomVector(15, 5), getRandomVector(15, 5)];
        this.qixCoords[idx][q] = [];
        for (let i = 0; i < 7; i++) {
          this.qixCoords[idx][q].push([
            GAME.W * 0.45 + i * this.qixSpeed[q][0][0],
            GAME.H * 0.45 + i * this.qixSpeed[q][0][1],
            GAME.W * 0.45 + i * this.qixSpeed[q][1][0],
            GAME.H * 0.45 + i * this.qixSpeed[q][1][1],
            COLOR_HEX[this.qixColorIndex[q]],
          ]);
          this.qixChangeColor(q);
        }
        this.qixSpeed[q] = [getRandomVector(15, 5), getRandomVector(15, 5)];
      }
    } else {
      this.qixRC = remoteControl;
      this.qixRCcounter = 0;
      this.qixRCindex = 0;
      for (let q2 = 0; q2 < this.maxQix[idx]; q2++) {
        this.qixSpeed[q2] = [
          [remoteControl[0].v1[0], remoteControl[0].v1[1]],
          [remoteControl[0].v2[0], remoteControl[0].v2[1]],
        ];
        this.qixCoords[idx][q2] = [];
        for (let i2 = 0; i2 < 7; i2++) {
          this.qixCoords[idx][q2].push([
            remoteControl[0].p1[0],
            remoteControl[0].p1[1],
            remoteControl[0].p2[0],
            remoteControl[0].p2[1],
            remoteControl[0].color,
          ]);
        }
      }
    }
  }

  // ═══════════════════════════════════════════════════════════
  //  FUSE
  // ═══════════════════════════════════════════════════════════

  moveFuse() {
    if (!this.elemMov[Vis.FUSE] || this.moveMode[0] === MoveMode.GRID) return;
    this.audio.play('fuse');
    if (this.fuse.timer > this.fuseSleep) {
      this.fuse.active = true;
      const np = calcVertexFrom1dPath(
        this.playersPath,
        [this.fuse.x, this.fuse.y],
        1,
        false,
      );
      this.fuse.x = np[0];
      this.fuse.y = np[1];
      if (vecEq([this.fuse.x, this.fuse.y], this.playerCoords[this.currentPlayer])) {
        this.killPlayer(false);
      }
    } else {
      this.fuse.timer += TIMING.TICK_MS;
    }
  }

  // ═══════════════════════════════════════════════════════════
  //  WIPE / PAINT HELPERS
  // ═══════════════════════════════════════════════════════════

  /**
   * @param {string} dir
   * @param {number} duration
   * @param {number} startTime
   * @param {number} aStart
   * @param {number} aEnd
   * @param {boolean} [fullscreen]
   */
  paintWipe(dir, duration, startTime, aStart, aEnd, fullscreen = false) {
    const progress = (this.getTime() - startTime) / duration;
    if (progress >= 1) {
      this.attractSleep = false;
      this.drawBuf = [];
      if (this.startGameWipe) {
        this.reset(this.startGameWipe);
        this.startGameWipe = 0;
      }
      return true;
    }
    this.attractSleep = true;
    let rect = [
      [PLAY.NEW_PLAYFIELD[0][0] + 1, PLAY.NEW_PLAYFIELD[0][1] + 1],
      [PLAY.NEW_PLAYFIELD[2][0] - 1, PLAY.NEW_PLAYFIELD[2][1] - 1],
    ];
    let as = aStart;
    let ae = aEnd;
    if (fullscreen) {
      rect = [
        [0, 0],
        [GAME.W, GAME.H],
      ];
      as = 0;
      ae = 0;
    }
    const dx = (rect[1][0] - rect[0][0] - as - ae) * progress;
    const dy = (rect[1][1] - rect[0][1] - as - ae) * progress;
    if (dir === 'up') {
      rect[1][1] = rect[1][1] - as;
      rect[0][1] = rect[1][1] - dy;
    }
    if (dir === 'down') {
      rect[0][1] = rect[0][1] + as;
      rect[1][1] = rect[0][1] + dy;
    }
    if (dir === 'left') {
      rect[1][0] = rect[1][0] - as;
      rect[0][0] = rect[1][0] - dx;
    }
    if (dir === 'right') {
      rect[0][0] = rect[0][0] + as;
      rect[1][0] = rect[0][0] + dx;
    }
    this.renderer.drawRect(rect[0], rect[1], '#000000');
    return false;
  }

  paintPlayerPath() {
    this.renderer.paintPlayerPath({
      playersPath: this.playersPath,
      fuse: this.fuse,
      drawSpeedMode: this.moveMode[1],
      showFuse: this.elemVis[Vis.FUSE],
    });
  }

  paintPlayer() {
    if (!this.elemVis[Vis.STYX]) return;
    if (this.isDead) {
      this.deathAnim();
      return;
    }
    this.renderer.paintStyx(
      this.playerCoords[this.currentPlayer],
      this.playerSize,
    );
  }

  paintSparx() {
    if (!this.elemVis[Vis.SPARX]) return;
    this.renderer.paintSparx(this.allSparx);
  }

  paintQix() {
    if (!this.elemVis[Vis.QIX]) return;
    this.renderer.paintQix(
      this.qixCoords[this.currentPlayer],
      this.maxQix[this.currentPlayer],
    );
  }

  // ═══════════════════════════════════════════════════════════
  //  TICK / PAINT / LOOP
  // ═══════════════════════════════════════════════════════════

  handleMovement() {
    if (this.gameMode === GameMode.ATTRACT) handleAttractMovement(this);

    if (this.gameMode === GameMode.FILL) {
      if (this.getTime() > this.freezeTime) {
        this.pixelAmount += this.currentPolyFillrate;
      }
    } else if (this.gameMode === GameMode.HIGHSCORE_ENTRY) {
      this.#handleHighscoreEntry();
    } else if (this.gameMode === GameMode.LEVEL_ADVANCE) {
      return;
    } else {
      if (this.isDead) {
        this.deadCounter += this.deadCountDir * TIMING.TICK_MS;
        if (this.deadCounter <= 0) {
          this.deadCountDir = 0;
          this.isDead = false;
          this.audio.play('background');
        }
        if (this.deadCountDir < 0) this.moveQix();
      } else {
        const { left, right, up, down, fireFast } = this.input.state;
        const mv = /** @type {[number, number]} */ ([0, 0]);
        if (fireFast && this.moveMode[1] === MoveMode.SLOW) {
          this.moveMode[1] = MoveMode.FAST;
        }
        if (left) mv[0] -= 1;
        if (right) mv[0] += 1;
        if (up) mv[1] -= 1;
        if (down) mv[1] += 1;

        if (this.playerLives[this.currentPlayer] > 0) {
          const cand = this.movePlayer(mv);
          if (
            this.moveMode[0] === MoveMode.VERTICAL ||
            this.moveMode[0] === MoveMode.HORIZONTAL
          ) {
            if (
              vecEq(cand, this.playerCoords[this.currentPlayer]) &&
              !this.halfFrameRate
            ) {
              this.moveFuse();
            } else {
              this.audio.play('background');
            }
          }
          this.playerCoords[this.currentPlayer] = cand;
          this.moveSparx();
          this.moveQix();
        }
      }
    }
  }

  #handleHighscoreEntry() {
    this.entryAccum++;
    const { up, down, trigDown, trigUp, trigFast } = this.input.state;
    if (
      this.entryAccum > TIMING.TPS / 8 ||
      trigDown ||
      trigUp ||
      trigFast
    ) {
      this.entryAccum = 0;
      let dir = 0;
      if (up) dir = 1;
      if (down) dir = -1;
      if (trigFast) {
        this.entryIdx++;
        if (this.entryIdx < 3) {
          const a = this.newHSEntry.split('');
          a[this.entryIdx] = a[this.entryIdx - 1];
          this.newHSEntry = a.join('');
        } else {
          this.entryIdx = 0;
          for (let i = 0; i < this.highscore.length; i++) {
            if (this.highscore[i][0] < this.scores[this.currentPlayer]) {
              this.highscore.splice(i, 0, [
                this.scores[this.currentPlayer],
                this.newHSEntry,
              ]);
              this.highscore = this.highscore.slice(0, 10);
              this.newHSEntry = '...';
              this.scores[this.currentPlayer] = 0;
              saveHighscores(this.highscore);
              break;
            }
          }
          this.setGameMode(GameMode.HIGHSCORE);
        }
      }
      const a2 = this.newHSEntry.split('');
      const ci = PLAY.ENTRY_CHARS.indexOf(a2[this.entryIdx]);
      a2[this.entryIdx] =
        PLAY.ENTRY_CHARS[
          (ci + dir + PLAY.ENTRY_CHARS.length) % PLAY.ENTRY_CHARS.length
        ];
      this.newHSEntry = a2.join('');
    }
  }

  paintGame() {
    const r = this.renderer;
    const p = this.currentPlayer;
    r.drawLogo();
    r.paintScore({
      highscore: this.highscore,
      maxPlayer: this.maxPlayer,
      scores: this.scores,
      sparxRespawn: this.sparxRespawn,
    });

    if (this.gameMode === GameMode.FILL) {
      if (this.paintStepwisePoly(this.buckets, this.pixelAmount)) {
        this.exitPolyFill();
      }
      r.drawList(this.splitPoly, COLOR_HEX[Color.GREY]);
    }

    r.paintPlayfield({
      playfield: this.playfield[p],
      oldPolys: this.oldPolys[p],
      oldPolyColors: this.oldPolyColors[p],
    });

    if (this.gameMode === GameMode.GAME || this.gameMode === GameMode.FILL) {
      if (this.fillReturnMode === GameMode.GAME) {
        r.paintClaimedAndLives({
          areaPct: this.areaPoly[p],
          percentNeeded: PLAY.PERCENT_NEEDED,
          maxPlayer: this.maxPlayer,
          maxIcons: this.maxIcons,
          playerLives: this.playerLives,
        });
      }
      this.paintSparx();
      this.paintPlayerPath();
      this.paintPlayer();
      this.paintQix();
    }

    if (
      this.gameMode === GameMode.ATTRACT ||
      this.fillReturnMode === GameMode.ATTRACT
    ) {
      r.paintCredits(this.credit);
      paintAttractMode(this);
    }

    if (this.gameMode === GameMode.LEVEL_ADVANCE) {
      this.#paintLevelAdvance();
    }

    if (this.gameMode === GameMode.GAMEOVER) {
      this.#paintGameOver();
    }

    if (this.gameMode === GameMode.HIGHSCORE_ENTRY) {
      r.paintClaimedAndLives({
        areaPct: this.areaPoly[p],
        percentNeeded: PLAY.PERCENT_NEEDED,
        maxPlayer: this.maxPlayer,
        maxIcons: this.maxIcons,
        playerLives: this.playerLives,
      });
      if (
        this.scores[p] > this.highscore[this.highscore.length - 1][0]
      ) {
        r.paintHighscoreEntry(this.highscore, this.newHSEntry);
      } else {
        this.setGameMode(GameMode.HIGHSCORE);
      }
    }

    if (this.gameMode === GameMode.HIGHSCORE) {
      this.#paintHighscoreScreen();
    }
  }

  #paintLevelAdvance() {
    const r = this.renderer;
    const p = this.currentPlayer;
    if (this.waitCounter === -1) {
      this.waitCounter = this.frameCounter;
      this.startTime = this.getTime();
    }
    const frames = this.frameCounter - this.waitCounter;
    r.paintClaimedAndLives({
      areaPct: this.areaPoly[p],
      percentNeeded: PLAY.PERCENT_NEEDED,
      maxPlayer: this.maxPlayer,
      maxIcons: this.maxIcons,
      playerLives: this.playerLives,
    });
    if (frames < 75 && this.startTime !== -1) {
      if (this.paintWipe('right', 50 * TIMING.TICK_MS, this.startTime, 0, 0)) {
        this.startTime = -1;
        this.resetPlayfield(p);
      }
    } else {
      r.paintPlayfield({
        playfield: this.playfield[p],
        oldPolys: this.oldPolys[p],
        oldPolyColors: this.oldPolyColors[p],
      });
      const bonus = Math.max(
        0,
        (this.areaPoly[p] - PLAY.PERCENT_NEEDED) * 1000,
      );
      r.printAt('PERCENTAGE', 80, 90);
      r.printAt('THRESHOLD', 80, 100);
      r.printAt('BONUS', 80, 110);
      r.printAt(`${this.areaPoly[p]}%`, 157, 90);
      r.printAt(`${PLAY.PERCENT_NEEDED}%`, 157, 100);
      r.printAt(
        `${this.areaPoly[p] - PLAY.PERCENT_NEEDED} X 1000`,
        157,
        110,
      );
      r.printAt(String(bonus), 115, 130);
      if (frames > 230) {
        if (this.startTime === -1) this.startTime = this.getTime();
        if (this.paintWipe('up', 50 * TIMING.TICK_MS, this.startTime, 0, 0)) {
          this.scores[p] += bonus;
          this.setGameMode(GameMode.GAME);
          this.initLevel(p);
          this.audio.play('background');
        }
      }
    }
  }

  #paintGameOver() {
    const r = this.renderer;
    const p = this.currentPlayer;
    if (this.waitCounter === -1) this.waitCounter = this.frameCounter;
    r.paintPlayfield({
      playfield: this.playfield[p],
      oldPolys: this.oldPolys[p],
      oldPolyColors: this.oldPolyColors[p],
    });
    r.paintCredits(this.credit);
    r.drawGameOver();
    this.audio.stop();
    if (this.frameCounter - this.waitCounter > 2.5 * TIMING.TPS) {
      if (this.startTime === -1) this.startTime = this.getTime();
      if (this.paintWipe('right', 45 * TIMING.TICK_MS, this.startTime, 0, 0)) {
        this.resetPlayfield(p);
        this.setGameMode(GameMode.HIGHSCORE_ENTRY);
      }
    }
  }

  #paintHighscoreScreen() {
    const r = this.renderer;
    const p = this.currentPlayer;
    if (this.waitCounter === -1) this.waitCounter = this.frameCounter;
    r.paintPlayfield({
      playfield: this.playfield[p],
      oldPolys: this.oldPolys[p],
      oldPolyColors: this.oldPolyColors[p],
    });
    r.paintCredits(this.credit);
    r.paintHighscore(this.highscore);
    if (this.frameCounter - this.waitCounter > 2.5 * TIMING.TPS) {
      if (this.startTime === -1) this.startTime = this.getTime();
      if (this.paintWipe('up', 45 * TIMING.TICK_MS, this.startTime, 0, 0)) {
        this.initAttractMode();
      }
    }
  }

  /**
   * Fixed-timestep update for one logic tick.
   */
  tick() {
    this.handleMovement();
    this.input.clearTriggers();
    this.frameCounter++;
  }
}
