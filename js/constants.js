/** @typedef {[number, number]} Point */
/** @typedef {Point[]} Polygon */

/** Canvas / display size in pixels */
export const SCREEN = Object.freeze({
  W: 1024,
  H: 1024,
});

/** Logical game coordinates (playfield space) */
export const GAME = Object.freeze({
  W: 256,
  H: 256,
});

/** Game → canvas pixel scale (draw at full resolution for crisp lines/text) */
export const SCALE = Object.freeze({
  X: SCREEN.W / GAME.W,
  Y: SCREEN.H / GAME.H,
});

export const TIMING = Object.freeze({
  TPS: 60,
  TICK_MS: 1000 / 60,
  MAX_SKIP: 5,
  MAX_TIME: 2000,
});

/** Color palette indices */
export const Color = Object.freeze({
  BLACK: 0,
  WHITE: 1,
  DARKGREY: 2,
  YELLOW: 3,
  MIDRED: 4,
  GREY: 5,
  RED: 6,
  BLUE: 7,
  GREEN: 8,
  DARKRED: 9,
  CYAN: 10,
});

export const COLOR_HEX = Object.freeze([
  '#000000', '#ffffff', '#494949', '#ffff49', '#d95c4a',
  '#808080', '#ff4949', '#4949ff', '#49ff49', '#912412', '#007f7f',
]);

export const Font = Object.freeze({
  NORMAL: 0,
  LARGE: 1,
  SCORE: 2,
});

/** Font CSS sizes for the 1024×1024 canvas */
export const FONT_CSS = Object.freeze({
  SMALL: '32px',
  LARGE: '32px',
  SCORE: '40px',
  FALLBACK_SMALL: '32px monospace',
  FALLBACK_LARGE: '32px monospace',
  FALLBACK_SCORE: '40px monospace',
});

export const Align = Object.freeze({
  CENTER_X: 1,
  CENTER_Y: 2,
  CENTER: 3,
  NO_BLIT: 4,
});

export const MoveMode = Object.freeze({
  GRID: 0,
  SLOW: 1,
  FAST: 2,
  VERTICAL: 3,
  HORIZONTAL: 4,
});

export const GameMode = Object.freeze({
  GAME: 0,
  FILL: 1,
  GAMEOVER: 2,
  HIGHSCORE: 3,
  HIGHSCORE_ENTRY: 4,
  LEVEL_ADVANCE: 5,
  ATTRACT: 6,
});

export const Vis = Object.freeze({
  QIX: 0,
  SPARX: 1,
  FUSE: 2,
  STYX: 3,
});

export const PLAY = Object.freeze({
  DEATHRAY_DIST: 4,
  NO_OF_DEATHRAYS: 8,
  DEATHRAY_PROLONG: 0.5,
  BUBBLE_RADIUS: Object.freeze([2, 4]),
  DEAD_RANGE: 16,
  DEAD_ANIM_SEGMENTS: 12,
  DEAD_ANIM_PAUSE: 2,
  PERCENT_NEEDED: 75,
  DEFAULT_LIVES: 3,
  MIN_LIVES: 3,
  MAX_LIVES: 9,
  MAX_CREDIT: 30,
  FUSE_SLEEP: 1000,
  NEW_PLAYFIELD: Object.freeze([
    Object.freeze([16, 39]),
    Object.freeze([16, 239]),
    Object.freeze([240, 239]),
    Object.freeze([240, 39]),
  ]),
  PLAYER_START: Object.freeze([128, 239]),
  ENTRY_CHARS: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ 012345789<.',
  HS_STORAGE_KEY: 'qix_highscore',
  DEFAULT_HIGHSCORE: Object.freeze([30000, 'QIX']),
});
