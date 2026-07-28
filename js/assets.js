/**
 * Asset loading helpers — parallel fetches, game-res font sizes.
 */

import { FONT_CSS } from './constants.js';

/**
 * @param {string} path
 * @returns {Promise<HTMLImageElement>}
 */
export function loadImage(path) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = path;
  });
}

/**
 * @param {string} path
 * @returns {Promise<HTMLImageElement|null>}
 */
export async function loadImageOptional(path) {
  try {
    return await loadImage(path);
  } catch {
    return null;
  }
}

/**
 * @param {string[]} paths
 * @returns {Promise<HTMLImageElement[]>}
 */
async function loadImageList(paths) {
  const results = await Promise.all(paths.map(loadImageOptional));
  return results.filter(Boolean);
}

/**
 * @returns {Promise<{
 *   fonts: { small: string, large: string, score: string },
 *   images: {
 *     logo: HTMLImageElement|null,
 *     gameOver: HTMLImageElement|null,
 *     liveW: HTMLImageElement|null,
 *     liveR: HTMLImageElement|null,
 *     fuse: HTMLImageElement[],
 *     sparx: HTMLImageElement[],
 *     superSparx: HTMLImageElement[],
 *   },
 *   attractScript: string[],
 * }>}
 */
export async function loadAllAssets() {
  let fonts = {
    small: FONT_CSS.FALLBACK_SMALL,
    large: FONT_CSS.FALLBACK_LARGE,
    score: FONT_CSS.FALLBACK_SCORE,
  };

  const fontPromise = (async () => {
    try {
      const [fa, fb] = await Promise.all([
        fetch('data/qix-small.ttf').then((r) => r.arrayBuffer()),
        fetch('data/qix-large.ttf').then((r) => r.arrayBuffer()),
      ]);
      const fSmall = new FontFace('qix-s', fa);
      const fLarge = new FontFace('qix-l', fb);
      await Promise.all([fSmall.load(), fLarge.load()]);
      document.fonts.add(fSmall);
      document.fonts.add(fLarge);
      fonts = {
        small: `${FONT_CSS.SMALL} qix-s`,
        large: `${FONT_CSS.LARGE} qix-l`,
        score: `${FONT_CSS.SCORE} qix-l`,
      };
    } catch {
      /* keep monospace fallback */
    }
  })();

  const fusePaths = Array.from(
    { length: 8 },
    (_, i) => `data/fuse/fuse_${i + 1}.png`,
  );
  const sparxPaths = Array.from(
    { length: 14 },
    (_, j) => `data/sparx/sparx_${String(j + 1).padStart(2, '0')}.png`,
  );
  const superPaths = Array.from(
    { length: 16 },
    (_, k) =>
      `data/super_sparx/super_sparx_${String(k + 1).padStart(2, '0')}.png`,
  );

  const attractPromise = (async () => {
    try {
      const r = await fetch('data/attract_script.txt');
      return (await r.text()).split('\n');
    } catch {
      return [
        'CLS',
        'TXT, (72, 56)-(190,61), "QIX HTML5"',
        'sleep 240',
        'wipe up (16 Frames)',
      ];
    }
  })();

  const [
    ,
    logo,
    gameOver,
    liveW,
    liveR,
    fuse,
    sparx,
    superSparx,
    attractScript,
  ] = await Promise.all([
    fontPromise,
    loadImageOptional('data/qix_logo.png'),
    loadImageOptional('data/qix_game_over.png'),
    loadImageOptional('data/qix_live_w.png'),
    loadImageOptional('data/qix_live_r.png'),
    loadImageList(fusePaths),
    loadImageList(sparxPaths),
    loadImageList(superPaths),
    attractPromise,
  ]);

  return {
    fonts,
    images: { logo, gameOver, liveW, liveR, fuse, sparx, superSparx },
    attractScript,
  };
}

/**
 * Validate and normalize a high-score table.
 * @param {unknown} raw
 * @returns {[number, string][]|null}
 */
export function normalizeHighscores(raw) {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  /** @type {[number, string][]} */
  const out = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const score = Number(row[0]);
    const name = String(row[1] ?? '???').slice(0, 3).toUpperCase();
    if (!Number.isFinite(score) || score < 0) continue;
    out.push([Math.floor(score), name.padEnd(3, '.').slice(0, 3)]);
  }
  if (!out.length) return null;
  out.sort((a, b) => b[0] - a[0]);
  while (out.length < 10) out.push([30000, 'QIX']);
  return out.slice(0, 10);
}

/** @returns {[number, string][]} */
export function loadHighscores() {
  try {
    const h = JSON.parse(localStorage.getItem('qix_highscore'));
    const normalized = normalizeHighscores(h);
    if (normalized) return normalized;
  } catch {
    /* ignore */
  }
  return Array.from({ length: 10 }, () => [30000, 'QIX']);
}

/** @param {[number, string][]} highscore */
export function saveHighscores(highscore) {
  localStorage.setItem('qix_highscore', JSON.stringify(highscore));
}
