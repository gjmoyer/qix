import {
  Align,
  COLOR_HEX,
  Color,
  Font,
  GAME,
  SCALE,
  SCREEN,
} from './constants.js';
import { findIntersectIndex } from './geometry.js';

/**
 * Canvas drawing helpers. Owns the offscreen context; no game state.
 */
export class Renderer {
  /** @type {CanvasRenderingContext2D} */
  #g;
  /** @type {{ small: string, large: string, score: string }} */
  #fonts;
  /** @type {import('./assets.js').loadAllAssets extends (...args: any) => Promise<infer R> ? R['images'] : never} */
  #images;

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{ small: string, large: string, score: string }} fonts
   * @param {object} images
   */
  constructor(ctx, fonts, images) {
    this.#g = ctx;
    this.#fonts = fonts;
    this.#images = images;
  }

  get g() {
    return this.#g;
  }

  get images() {
    return this.#images;
  }

  clear() {
    this.#g.clearRect(0, 0, SCREEN.W, SCREEN.H);
  }

  /**
   * @param {[number, number]} p1
   * @param {[number, number]} p2
   * @param {string} color
   */
  drawLine(p1, p2, color) {
    const g = this.#g;
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(p1[0] * SCALE.X, p1[1] * SCALE.Y);
    g.lineTo(p2[0] * SCALE.X, p2[1] * SCALE.Y);
    g.stroke();
  }

  /**
   * @param {[number, number]} p1
   * @param {[number, number]} p2
   * @param {string} color
   */
  drawRect(p1, p2, color) {
    this.#g.fillStyle = color;
    this.#g.fillRect(
      p1[0] * SCALE.X,
      p1[1] * SCALE.Y,
      (p2[0] - p1[0]) * SCALE.X,
      (p2[1] - p1[1]) * SCALE.Y,
    );
  }

  /**
   * @param {[number, number][]} lst
   * @param {string} color
   * @param {boolean} [closed]
   */
  drawList(lst, color, closed = true) {
    const lim = closed ? lst.length : lst.length - 1;
    for (let i = 0; i < lim; i++) {
      this.drawLine(lst[i], lst[(i + 1) % lst.length], color);
    }
  }

  /**
   * @param {[number, number][]} lst
   * @param {string} color
   */
  fillPoly(lst, color) {
    if (lst.length < 3) return;
    const g = this.#g;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(lst[0][0] * SCALE.X, lst[0][1] * SCALE.Y);
    for (let i = 1; i < lst.length; i++) {
      g.lineTo(lst[i][0] * SCALE.X, lst[i][1] * SCALE.Y);
    }
    g.closePath();
    g.fill();
  }

  /**
   * @param {string} text
   * @param {number} x
   * @param {number} y
   * @param {string} [txtColor]
   * @param {number} [centerFlags]
   * @param {number} [useFont]
   * @returns {[number, number]}
   */
  printAt(
    text,
    x,
    y,
    txtColor = COLOR_HEX[Color.YELLOW],
    centerFlags = 0,
    useFont = Font.NORMAL,
  ) {
    const f =
      useFont === Font.LARGE
        ? this.#fonts.large
        : useFont === Font.SCORE
          ? this.#fonts.score
          : this.#fonts.small;
    const g = this.#g;
    g.fillStyle = txtColor;
    g.font = f;

    const m = g.measureText(text);
    const w = m.width;
    const h = g.measureText('M').width * 1.5;
    let xc = x;
    let yc = y;
    if (centerFlags & Align.CENTER_X) xc = (SCREEN.W - w) / 2 / SCALE.X;
    if (centerFlags & Align.CENTER_Y) yc = (SCREEN.H - h) / 2 / SCALE.Y;
    if (centerFlags === Align.NO_BLIT) return [w, h];

    g.fillText(text, xc * SCALE.X, yc * SCALE.Y + h);
    return [w, h];
  }

  /**
   * @param {HTMLImageElement[]} sprites
   * @param {[number, number]} pos
   */
  showSprite(sprites, pos) {
    const s = sprites[Math.floor(Math.random() * sprites.length)];
    if (!s) return;
    const w = s.width * SCALE.X;
    const h = s.height * SCALE.Y;
    this.#g.drawImage(
      s,
      (pos[0] - s.width / 2) * SCALE.X,
      (pos[1] - s.height / 2) * SCALE.Y,
      w,
      h,
    );
  }

  drawLogo() {
    const { logo } = this.#images;
    if (logo) {
      this.#g.drawImage(
        logo,
        24 * SCALE.X,
        9 * SCALE.Y,
        60 * SCALE.X,
        22 * SCALE.Y,
      );
    }
  }

  drawGameOver() {
    const { gameOver } = this.#images;
    if (gameOver) {
      this.#g.drawImage(
        gameOver,
        81 * SCALE.X,
        98 * SCALE.Y,
        91 * SCALE.X,
        17 * SCALE.Y,
      );
    }
  }

  /**
   * @param {object} opts
   * @param {[number, number][]} opts.playfield
   * @param {[number, number][][]} opts.oldPolys
   * @param {string[]} opts.oldPolyColors
   */
  paintPlayfield({ playfield, oldPolys, oldPolyColors }) {
    for (let i = 0; i < oldPolys.length; i++) {
      this.fillPoly(oldPolys[i], oldPolyColors[i]);
    }
    for (const poly of oldPolys) {
      this.drawList(poly, COLOR_HEX[Color.WHITE]);
    }
    this.drawList(playfield, COLOR_HEX[Color.WHITE]);
  }

  /**
   * @param {object} opts
   * @param {[number, string][]} opts.highscore
   * @param {number} opts.maxPlayer
   * @param {number[]} opts.scores
   * @param {number} opts.sparxRespawn
   */
  paintScore({ highscore, maxPlayer, scores, sparxRespawn }) {
    this.printAt(
      `${highscore[0][0]}  ${highscore[0][1]}`,
      0,
      2,
      COLOR_HEX[Color.YELLOW],
      Align.CENTER_X,
      Font.NORMAL,
    );
    for (let i = 0; i < maxPlayer; i++) {
      const dim = this.printAt(
        String(scores[i]),
        0,
        0,
        COLOR_HEX[Color.WHITE],
        Align.NO_BLIT,
        Font.SCORE,
      );
      this.printAt(
        String(scores[i]),
        232 - dim[0] / SCALE.X,
        5 + i * 11,
        COLOR_HEX[Color.WHITE],
        0,
        Font.SCORE,
      );
    }
    const x1 = Math.min(17 + 3 * sparxRespawn, GAME.W / 2);
    const x2 = Math.max(238 - 3 * sparxRespawn, GAME.W / 2);
    if (x1 < x2) {
      this.drawRect([x1, 33], [x2, 34], COLOR_HEX[Color.MIDRED]);
    }
  }

  /**
   * @param {object} opts
   * @param {number} opts.areaPct
   * @param {number} opts.percentNeeded
   * @param {number} opts.maxPlayer
   * @param {number} opts.maxIcons
   * @param {number[]} opts.playerLives
   */
  paintClaimedAndLives({
    areaPct,
    percentNeeded,
    maxPlayer,
    maxIcons,
    playerLives,
  }) {
    this.printAt('CLAIMED', 0, 11, COLOR_HEX[Color.YELLOW], Align.CENTER_X);
    this.printAt(
      `${areaPct}%  ${percentNeeded}%`,
      0,
      18,
      COLOR_HEX[Color.YELLOW],
      Align.CENTER_X,
    );
    const { liveW, liveR } = this.#images;
    if (!liveW || !liveR) return;
    for (let pl = 0; pl < maxPlayer; pl++) {
      for (let i = 0; i < maxIcons; i++) {
        const sx = 234 + Math.floor(i / 3) * 4;
        const sy = 14 + 11 * pl + (i % 3) * 4;
        const img = playerLives[pl] === maxIcons - i ? liveW : liveR;
        this.#g.drawImage(
          img,
          sx * SCALE.X,
          sy * SCALE.Y,
          img.width * SCALE.X,
          img.height * SCALE.Y,
        );
      }
    }
  }

  /**
   * @param {[number, string][]} highscore
   */
  paintHighscore(highscore) {
    this.printAt('qix KICKERS', 84, 60, COLOR_HEX[Color.WHITE], Align.CENTER_X, Font.LARGE);
    this.printAt('SCORE', 59, 90, COLOR_HEX[Color.WHITE], 0, Font.LARGE);
    this.printAt('INITIALS', 147, 90, COLOR_HEX[Color.WHITE], 0, Font.LARGE);
    for (let i = 0; i < 10; i++) {
      const [pts, inits] = highscore[i];
      const dim = this.printAt(String(pts), 86, 109 + i * 7, COLOR_HEX[Color.YELLOW], Align.NO_BLIT);
      this.printAt(String(pts), 100 - dim[0] / SCALE.X, 109 + i * 7, COLOR_HEX[Color.YELLOW]);
      this.printAt(inits, 168, 109 + i * 7, COLOR_HEX[Color.YELLOW]);
    }
  }

  /**
   * @param {[number, string][]} highscore
   * @param {string} entry
   */
  paintHighscoreEntry(highscore, entry) {
    this.paintHighscore(highscore);
    this.printAt('SIGN UP', 104, 72);
    this.printAt('MOVE JOYSTICK UP OR DOWN', 48, 216);
    this.printAt('PRESS FAST TO ENTER', 66, 226);
    this.printAt(entry, 116, 196, COLOR_HEX[Color.WHITE], 0, Font.LARGE);
  }

  /**
   * @param {number} credit
   */
  paintCredits(credit) {
    this.printAt('CREDITS', 0, 11, COLOR_HEX[Color.YELLOW], Align.CENTER_X);
    this.printAt(
      String(credit).padStart(2, '0'),
      0,
      18,
      COLOR_HEX[Color.YELLOW],
      Align.CENTER_X,
    );
  }

  /**
   * Player path with fuse split coloring.
   * @param {object} opts
   * @param {[number, number][]} opts.playersPath
   * @param {{ x: number, y: number, active: boolean }} opts.fuse
   * @param {number|null} opts.drawSpeedMode
   * @param {boolean} opts.showFuse
   */
  paintPlayerPath({ playersPath, fuse, drawSpeedMode, showFuse }) {
    const col =
      drawSpeedMode === 2 /* FAST */ ? Color.CYAN : Color.DARKRED;
    const fs = findIntersectIndex(playersPath, [fuse.x, fuse.y], false);
    const fi = fs.length ? fs[0] + 1 : 0;
    this.drawList(playersPath.slice(0, fi), COLOR_HEX[Color.DARKGREY], false);
    this.drawList(playersPath.slice(fi), COLOR_HEX[col], false);
    if (fi > 0 && fi < playersPath.length) {
      this.drawLine(playersPath[fi - 1], [fuse.x, fuse.y], COLOR_HEX[Color.DARKGREY]);
      this.drawLine([fuse.x, fuse.y], playersPath[fi], COLOR_HEX[col]);
    }
    if (fuse.active && showFuse) {
      this.showSprite(this.#images.fuse, [fuse.x, fuse.y]);
    }
  }

  /**
   * @param {[number, number]} pos
   * @param {number} playerSize
   */
  paintStyx(pos, playerSize) {
    const diamond = [
      [pos[0] - playerSize, pos[1]],
      [pos[0], pos[1] + playerSize],
      [pos[0] + playerSize, pos[1]],
      [pos[0], pos[1] - playerSize],
    ];
    this.drawList(diamond, COLOR_HEX[Color.RED]);
    if (SCALE.X > 1) {
      this.drawRect([pos[0] - 1, pos[1] - 1], [pos[0] + 1, pos[1] + 1], COLOR_HEX[Color.WHITE]);
    } else {
      this.drawRect(pos, [pos[0] + 1, pos[1] + 1], COLOR_HEX[Color.WHITE]);
    }
  }

  /**
   * @param {{ x: number, y: number, isSuper: boolean }[]} sparxList
   */
  paintSparx(sparxList) {
    for (const s of sparxList) {
      const sprites = s.isSuper ? this.#images.superSparx : this.#images.sparx;
      this.showSprite(sprites, [s.x, s.y]);
    }
  }

  /**
   * @param {number[][][]} qixLines  per-qix list of [x1,y1,x2,y2,color]
   * @param {number} maxQix
   */
  paintQix(qixLines, maxQix) {
    for (let q = 0; q < maxQix; q++) {
      const lines = qixLines[q];
      for (const line of lines) {
        this.drawList(
          [
            [line[0], line[1]],
            [line[2], line[3]],
          ],
          line[4],
          false,
        );
      }
    }
  }
}
