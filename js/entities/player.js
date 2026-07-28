/**
 * Split from Game — methods use `this` as the Game instance.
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
} from '../constants.js';
import {
  calc1dPath,
  checkLineVsPoly,
  clonePoint,
  cutPath,
  findIntersectIndex,
  getFirstCollision,
  isInside,
  shuffleInPlace,
  vecAdd,
  vecEq,
} from '../geometry.js';


export const methods = {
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
  },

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
  },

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
  },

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
  },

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
  },

  resetPlayerPos() {
    if (this.playersPath.length) {
      this.playerCoords[this.currentPlayer] = this.playersPath[0];
      this.playersPath = [];
      this.moveMode[0] = MoveMode.GRID;
      this.fuse.active = false;
    }
  },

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
};
