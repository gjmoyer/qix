/**
 * Split from Game — methods use `this` as the Game instance.
 */
import {
  COLOR_HEX,
  Color,
  GameMode,
  MoveMode,
  PLAY,
} from '../constants.js';
import { calcArea, isInside, splitPolygon } from '../geometry.js';


export const methods = {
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
  },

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
  },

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
  },

  /**
   * @param {FillBucket[]} bucks
   * @param {number} inc
   */
  paintStepwisePoly(bucks, inc) {
    if (!bucks.length) return true;
    const r = this.renderer;
    const color = COLOR_HEX[this.polyFillColorIdx];
    let remaining = inc;
    for (let bi = 0; bi < bucks.length; bi++) {
      const b = bucks[bi];
      if (remaining > b.totalPx) {
        // Full bucket: one axis-aligned rect per horizontal span
        for (let li = 0; li < b.lines.length; li++) {
          const y1 = b.lines[li][0];
          const y2 = b.lines[li][1];
          r.drawRect([b.xStart, y1], [b.xEnd, y2], color);
        }
        let segArea = 0;
        for (let li = 0; li < b.lines.length; li++) {
          segArea += b.lines[li][1] - b.lines[li][0];
        }
        remaining -= (b.xEnd - b.xStart) * segArea;
      } else {
        // Partial bucket: draw N columns as wide strips (not per-column calls)
        let colCost = 0;
        for (let li = 0; li < b.lines.length; li++) {
          colCost += b.lines[li][1] - b.lines[li][0];
        }
        if (colCost <= 0) break;
        // Match original: keep drawing columns while cumulative pc <= remaining
        // ⇒ nCols = min(width, floor(remaining / colCost) + 1)
        const width = b.xEnd - b.xStart;
        let nCols = Math.floor(remaining / colCost) + 1;
        if (nCols > width) nCols = width;
        if (nCols > 0) {
          const xEnd = b.xStart + nCols;
          for (let li = 0; li < b.lines.length; li++) {
            const y1 = b.lines[li][0];
            const y2 = b.lines[li][1];
            r.drawRect([b.xStart, y1], [xEnd, y2], color);
          }
        }
        break;
      }
    }
    return inc >= bucks[bucks.length - 1].totalPx - 1;
  }
};
