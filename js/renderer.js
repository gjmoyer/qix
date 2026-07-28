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
 * Canvas drawing helpers. Game coords → screen pixels via SCALE (4×).
 * Batched strokes + text metric cache for efficiency; full 1024 resolution.
 */
export class Renderer {
  /** @type {CanvasRenderingContext2D} */
  #g;
  /** @type {{ small: string, large: string, score: string }} */
  #fonts;
  /** @type {object} */
  #images;
  /** @type {Map<string, number>} font|text → width */
  #textWidthCache = new Map();
  /** @type {Map<string, number>} font → line height */
  #fontHeightCache = new Map();
  /** Animation phase driven by game frame counter */
  #frame = 0;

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

  /** @param {number} frame */
  setFrame(frame) {
    this.#frame = frame;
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
   * Single path stroke for a polyline/polygon (batched).
   * @param {[number, number][]} lst
   * @param {string} color
   * @param {boolean} [closed]
   * @param {number} [start]
   * @param {number} [end] exclusive index into lst for open paths
   */
  drawList(lst, color, closed = true, start = 0, end = -1) {
    const n = lst.length;
    if (n < 2) return;
    const g = this.#g;
    const sx = SCALE.X;
    const sy = SCALE.Y;
    g.strokeStyle = color;
    g.lineWidth = 1;
    g.beginPath();
    if (closed) {
      g.moveTo(lst[0][0] * sx, lst[0][1] * sy);
      for (let i = 1; i < n; i++) g.lineTo(lst[i][0] * sx, lst[i][1] * sy);
      g.closePath();
      g.stroke();
      return;
    }
    const last = end < 0 ? n : end;
    if (last - start < 2) return;
    g.moveTo(lst[start][0] * sx, lst[start][1] * sy);
    for (let i = start + 1; i < last; i++) {
      g.lineTo(lst[i][0] * sx, lst[i][1] * sy);
    }
    g.stroke();
  }

  /**
   * @param {[number, number][]} lst
   * @param {string} color
   */
  fillPoly(lst, color) {
    if (lst.length < 3) return;
    const g = this.#g;
    const sx = SCALE.X;
    const sy = SCALE.Y;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(lst[0][0] * sx, lst[0][1] * sy);
    for (let i = 1; i < lst.length; i++) {
      g.lineTo(lst[i][0] * sx, lst[i][1] * sy);
    }
    g.closePath();
    g.fill();
  }

  /**
   * @param {string} font
   * @param {string} text
   */
  #measureWidth(font, text) {
    const key = font + '\0' + text;
    let w = this.#textWidthCache.get(key);
    if (w !== undefined) return w;
    const g = this.#g;
    const prev = g.font;
    g.font = font;
    w = g.measureText(text).width;
    g.font = prev;
    if (this.#textWidthCache.size > 512) this.#textWidthCache.clear();
    this.#textWidthCache.set(key, w);
    return w;
  }

  /** @param {string} font */
  #measureHeight(font) {
    let h = this.#fontHeightCache.get(font);
    if (h !== undefined) return h;
    const g = this.#g;
    const prev = g.font;
    g.font = font;
    h = g.measureText('M').width * 1.5;
    g.font = prev;
    this.#fontHeightCache.set(font, h);
    return h;
  }

  /** @param {number} useFont */
  #fontFor(useFont) {
    if (useFont === Font.LARGE) return this.#fonts.large;
    if (useFont === Font.SCORE) return this.#fonts.score;
    return this.#fonts.small;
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
    const f = this.#fontFor(useFont);
    const w = this.#measureWidth(f, text);
    const h = this.#measureHeight(f);
    let xc = x;
    let yc = y;
    if (centerFlags & Align.CENTER_X) xc = (SCREEN.W - w) / 2 / SCALE.X;
    if (centerFlags & Align.CENTER_Y) yc = (SCREEN.H - h) / 2 / SCALE.Y;
    if (centerFlags === Align.NO_BLIT) return [w, h];

    const g = this.#g;
    g.fillStyle = txtColor;
    g.font = f;
    g.fillText(text, xc * SCALE.X, yc * SCALE.Y + h);
    return [w, h];
  }

  /**
   * @param {HTMLImageElement[]} sprites
   * @param {[number, number]} pos
   */
  showSprite(sprites, pos) {
    if (!sprites.length) return;
    const s = sprites[this.#frame % sprites.length];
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
   * Game-Y for a bottom HUD line so printAt's baseline stays on-canvas.
   * printAt draws at (yc * SCALE.Y + fontPxHeight); keep that ≤ SCREEN.H.
   * @param {number} [useFont]
   */
  #bottomTextY(useFont = Font.NORMAL) {
    const f = this.#fontFor(useFont);
    const hPx = this.#measureHeight(f);
    // small padding above the canvas edge
    return (SCREEN.H - hPx - 4) / SCALE.Y;
  }

  /**
   * First-run prompt — browsers block audio until a gesture.
   * @param {number} frame
   */
  paintSoundHint(frame) {
    const pulse = Math.floor(frame / 30) % 2 === 0;
    if (!pulse) return;
    this.printAt(
      'PRESS ANY KEY FOR SOUND',
      0,
      this.#bottomTextY(Font.NORMAL),
      COLOR_HEX[Color.YELLOW],
      Align.CENTER_X,
      Font.NORMAL,
    );
  }

  /** @param {boolean} muted */
  paintMuteBadge(muted) {
    if (!muted) return;
    this.printAt(
      'MUTE',
      4,
      this.#bottomTextY(Font.NORMAL),
      COLOR_HEX[Color.GREY],
      0,
      Font.NORMAL,
    );
  }

  /**
   * Fatal load error on canvas (no console-only failure).
   * @param {string} message
   */
  paintLoadError(message) {
    this.clear();
    this.printAt('LOAD ERROR', 0, 110, COLOR_HEX[Color.RED], Align.CENTER_X, Font.LARGE);
    this.printAt(
      String(message).slice(0, 40),
      0,
      140,
      COLOR_HEX[Color.YELLOW],
      Align.CENTER_X,
      Font.NORMAL,
    );
    this.printAt(
      'SERVE VIA HTTP AND RELOAD',
      0,
      160,
      COLOR_HEX[Color.WHITE],
      Align.CENTER_X,
      Font.NORMAL,
    );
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
    for (let i = 0; i < oldPolys.length; i++) {
      this.drawList(oldPolys[i], COLOR_HEX[Color.WHITE]);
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
    const g = this.#g;
    for (let pl = 0; pl < maxPlayer; pl++) {
      for (let i = 0; i < maxIcons; i++) {
        const sx = 234 + Math.floor(i / 3) * 4;
        const sy = 14 + 11 * pl + (i % 3) * 4;
        const img = playerLives[pl] === maxIcons - i ? liveW : liveR;
        g.drawImage(
          img,
          sx * SCALE.X,
          sy * SCALE.Y,
          img.width * SCALE.X,
          img.height * SCALE.Y,
        );
      }
    }
  }

  /** @param {[number, string][]} highscore */
  paintHighscore(highscore) {
    this.printAt(
      'qix KICKERS',
      84,
      60,
      COLOR_HEX[Color.WHITE],
      Align.CENTER_X,
      Font.LARGE,
    );
    this.printAt('SCORE', 59, 90, COLOR_HEX[Color.WHITE], 0, Font.LARGE);
    this.printAt('INITIALS', 147, 90, COLOR_HEX[Color.WHITE], 0, Font.LARGE);
    for (let i = 0; i < 10; i++) {
      const [pts, inits] = highscore[i];
      const dim = this.printAt(
        String(pts),
        86,
        109 + i * 7,
        COLOR_HEX[Color.YELLOW],
        Align.NO_BLIT,
      );
      this.printAt(
        String(pts),
        100 - dim[0] / SCALE.X,
        109 + i * 7,
        COLOR_HEX[Color.YELLOW],
      );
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

  /** @param {number} credit */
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
    this.drawList(playersPath, COLOR_HEX[Color.DARKGREY], false, 0, fi);
    this.drawList(playersPath, COLOR_HEX[col], false, fi, playersPath.length);
    if (fi > 0 && fi < playersPath.length) {
      this.drawLine(
        playersPath[fi - 1],
        [fuse.x, fuse.y],
        COLOR_HEX[Color.DARKGREY],
      );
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
      this.drawRect(
        [pos[0] - 1, pos[1] - 1],
        [pos[0] + 1, pos[1] + 1],
        COLOR_HEX[Color.WHITE],
      );
    } else {
      this.drawRect(pos, [pos[0] + 1, pos[1] + 1], COLOR_HEX[Color.WHITE]);
    }
  }

  /**
   * @param {{ x: number, y: number, isSuper: boolean }[]} sparxList
   */
  paintSparx(sparxList) {
    for (let i = 0; i < sparxList.length; i++) {
      const s = sparxList[i];
      const sprites = s.isSuper ? this.#images.superSparx : this.#images.sparx;
      this.showSprite(sprites, [s.x, s.y]);
    }
  }

  /**
   * @param {number[][][]} qixLines
   * @param {number} maxQix
   */
  paintQix(qixLines, maxQix) {
    const g = this.#g;
    const sx = SCALE.X;
    const sy = SCALE.Y;
    g.lineWidth = 1;
    for (let q = 0; q < maxQix; q++) {
      const lines = qixLines[q];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        g.strokeStyle = line[4];
        g.beginPath();
        g.moveTo(line[0] * sx, line[1] * sy);
        g.lineTo(line[2] * sx, line[3] * sy);
        g.stroke();
      }
    }
  }
}
