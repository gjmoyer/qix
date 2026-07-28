/**
 * QIX HTML5 — entry point.
 * Full-resolution 1024×1024 offscreen buffer + display blit.
 */

import { GameMode, PLAY, SCREEN, TIMING } from './constants.js';
import { loadAllAssets, loadHighscores } from './assets.js';
import { AudioSystem } from './audio.js';
import { InputController } from './input.js';
import { Renderer } from './renderer.js';
import { Game } from './game.js';

/** @returns {CanvasRenderingContext2D} */
function get2d(canvas) {
  const ctx = canvas.getContext('2d', {
    alpha: false,
    desynchronized: true,
  });
  if (!ctx) throw new Error('2D context unavailable');
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

async function main() {
  const canvas = document.getElementById('c');
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('Canvas #c not found');
  }
  canvas.width = SCREEN.W;
  canvas.height = SCREEN.H;
  const displayCtx = get2d(canvas);

  const gameCanvas = document.createElement('canvas');
  gameCanvas.width = SCREEN.W;
  gameCanvas.height = SCREEN.H;
  const gameCtx = get2d(gameCanvas);

  let renderer;
  try {
    const assets = await loadAllAssets();
    const highscore = loadHighscores();

    /** @type {import('./game.js').Game | null} */
    let game = null;

    const audio = new AudioSystem({
      shouldSkipBackground: () => game?.gameMode === GameMode.ATTRACT,
    });

    const soundNames = [
      'background',
      'fuse',
      'fill_fast',
      'fill_slow',
      'kill',
      'spawn',
      'win',
    ];
    await Promise.all(soundNames.map((n) => audio.loadFile(n)));

    renderer = new Renderer(gameCtx, assets.fonts, assets.images);

    const input = new InputController({
      onInteract: () => audio.markInteracted(),
      isAttract: () => game?.gameMode === GameMode.ATTRACT,
      onCredit: (n) => {
        if (!game) return;
        game.credit = Math.min(game.credit + n, PLAY.MAX_CREDIT);
      },
      onLivesAdjust: (delta) => {
        if (!game) return;
        game.maxIcons = Math.min(
          PLAY.MAX_LIVES,
          Math.max(PLAY.MIN_LIVES, game.maxIcons + delta),
        );
      },
      onStartGame: (players) => {
        if (!game) return;
        if (players === 1 && game.credit > 0) game.startGameAnim(1);
        if (players === 2 && game.credit > 1) game.startGameAnim(2);
      },
      onMuteToggle: () => {
        audio.markInteracted();
        audio.toggleMute();
      },
    });
    input.attach();

    game = new Game({
      renderer,
      audio,
      input,
      attractScript: assets.attractScript,
      highscore,
    });
    game.initAttractMode();

    let nextGameTick = performance.now();
    let oneSecTick = game.getTime() + 1000;
    let lastTime = 0;

    /** @param {DOMHighResTimeStamp} timestamp */
    function loop(timestamp) {
      requestAnimationFrame(loop);
      if (lastTime === 0) lastTime = timestamp;

      let loops = 0;
      while (timestamp > nextGameTick && loops < TIMING.MAX_SKIP) {
        game.tick();
        if (game.getTime() - oneSecTick > 0) {
          if (
            !game.isDead &&
            game.playerLives[game.currentPlayer] > 0 &&
            game.gameMode === GameMode.GAME
          ) {
            game.tickSparxRespawn();
          }
          oneSecTick = game.getTime() + 1000;
        }
        nextGameTick += TIMING.TICK_MS;
        if (timestamp > nextGameTick + TIMING.MAX_TIME) {
          nextGameTick = timestamp + TIMING.TICK_MS;
        }
        loops++;
      }

      renderer.setFrame(game.frameCounter);
      renderer.clear();
      game.paintGame();
      if (!audio.userInteracted) {
        renderer.paintSoundHint(game.frameCounter);
      }
      renderer.paintMuteBadge(audio.muted);

      displayCtx.clearRect(0, 0, SCREEN.W, SCREEN.H);
      displayCtx.drawImage(gameCanvas, 0, 0);
    }

    requestAnimationFrame(loop);
  } catch (err) {
    console.error('Failed to start QIX:', err);
    // Best-effort on-canvas error if fonts/renderer partially available
    try {
      const fallbackFonts = {
        small: '32px monospace',
        large: '32px monospace',
        score: '40px monospace',
      };
      renderer = new Renderer(gameCtx, fallbackFonts, {
        logo: null,
        gameOver: null,
        liveW: null,
        liveR: null,
        fuse: [],
        sparx: [],
        superSparx: [],
      });
      renderer.paintLoadError(err?.message || String(err));
      displayCtx.clearRect(0, 0, SCREEN.W, SCREEN.H);
      displayCtx.drawImage(gameCanvas, 0, 0);
    } catch {
      /* console already logged */
    }
  }
}

main();
