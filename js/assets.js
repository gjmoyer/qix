/**
 * Asset loading helpers — pure functions returning loaded resources.
 */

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
    small: '32px monospace',
    large: '32px monospace',
    score: '32px monospace',
  };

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
      small: '32px qix-s',
      large: '32px qix-l',
      score: '40px qix-l',
    };
  } catch {
    /* keep monospace fallback */
  }

  const [logo, gameOver, liveW, liveR] = await Promise.all([
    loadImageOptional('data/qix_logo.png'),
    loadImageOptional('data/qix_game_over.png'),
    loadImageOptional('data/qix_live_w.png'),
    loadImageOptional('data/qix_live_r.png'),
  ]);

  const fuse = [];
  for (let i = 1; i <= 8; i++) {
    const img = await loadImageOptional(`data/fuse/fuse_${i}.png`);
    if (img) fuse.push(img);
  }

  const sparx = [];
  for (let j = 1; j <= 14; j++) {
    const img = await loadImageOptional(
      `data/sparx/sparx_${String(j).padStart(2, '0')}.png`,
    );
    if (img) sparx.push(img);
  }

  const superSparx = [];
  for (let k = 1; k <= 16; k++) {
    const img = await loadImageOptional(
      `data/super_sparx/super_sparx_${String(k).padStart(2, '0')}.png`,
    );
    if (img) superSparx.push(img);
  }

  let attractScript = [
    'CLS',
    'TXT, (72, 56)-(190,61), "QIX HTML5"',
    'sleep 240',
    'wipe up (16 Frames)',
  ];
  try {
    const r = await fetch('data/attract_script.txt');
    attractScript = (await r.text()).split('\n');
  } catch {
    /* keep fallback */
  }

  return {
    fonts,
    images: { logo, gameOver, liveW, liveR, fuse, sparx, superSparx },
    attractScript,
  };
}

/**
 * @returns {[number, string][]}
 */
export function loadHighscores() {
  try {
    const h = JSON.parse(localStorage.getItem('qix_highscore'));
    if (Array.isArray(h)) return h;
  } catch {
    /* ignore */
  }
  return Array.from({ length: 10 }, () => [30000, 'QIX']);
}

/**
 * @param {[number, string][]} highscore
 */
export function saveHighscores(highscore) {
  localStorage.setItem('qix_highscore', JSON.stringify(highscore));
}
