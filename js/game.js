/**
 * QIX game engine — orchestration and shared state.
 * Entity logic lives in js/entities/* (attached to Game.prototype).
 */

import {
  COLOR_HEX,
  Color,
  GAME,
  GameMode,
  MoveMode,
  PLAY,
  TIMING,
  Vis,
} from './constants.js';
import { clonePoint, vecEq } from './geometry.js';
import { saveHighscores } from './assets.js';
import { AttractCmd, handleAttractMovement, paintAttractMode } from './attract.js';
import { methods as playerMethods } from './entities/player.js';
import { methods as fillMethods } from './entities/fill.js';
import { methods as sparxMethods } from './entities/sparx.js';
import { methods as qixMethods } from './entities/qix.js';
import { methods as fuseMethods } from './entities/fuse.js';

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
      // Clear in place so paintAttractMode's buffer reference stays valid
      this.drawBuf.length = 0;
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


Object.assign(
  Game.prototype,
  playerMethods,
  fillMethods,
  sparxMethods,
  qixMethods,
  fuseMethods,
);
