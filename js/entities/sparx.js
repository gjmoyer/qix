/**
 * Split from Game — methods use `this` as the Game instance.
 */
import { PLAY, Vis } from '../constants.js';
import {
  calcArea,
  calcVertexFrom1dPath,
  cutPath,
  findIntersectIndex,
  vecEq,
} from '../geometry.js';

function makeSparx(x, y, speed) {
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

export const methods = {

  /** @param {number} idx */
  resetSparx(idx) {
    this.sparxRespawn = 0;
    this.sparxSuperCounter = this.sparxSuperSpawn;
    const cx = (PLAY.NEW_PLAYFIELD[0][0] + PLAY.NEW_PLAYFIELD[2][0]) / 2;
    const cy = PLAY.NEW_PLAYFIELD[0][1];
    const spd = 1 + Math.floor(this.level[idx] / 4);
    this.allSparx = [
      makeSparx(cx, cy, -spd),
      makeSparx(cx, cy, spd),
    ];
  },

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
      this.allSparx.push(makeSparx(cx, cy, leftSpd));
      this.allSparx.push(makeSparx(cx, cy, rightSpd));
      if (this.sparxSuperCounter < 0) {
        for (const s of this.allSparx) s.isSuper = true;
      }
    }
  },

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
  },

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
  },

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
  },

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
};
