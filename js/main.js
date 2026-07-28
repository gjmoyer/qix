/**
 * QIX HTML5 — entry point.
 * Wires canvas, assets, input, audio, and the game loop.
 * No shared module-level mutable game state.
 */

import { GameMode, PLAY, SCREEN, TIMING } from './constants.js';
import { loadAllAssets, loadHighscores } from './assets.js';
import { AudioSystem } from './audio.js';
import { InputController } from './input.js';
import { Renderer } from './renderer.js';
import { Game } from './game.js';

async function main() {
  const canvas = document.getElementById('c');
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error('Canvas #c not found');
  }
  canvas.width = SCREEN.W;
  canvas.height = SCREEN.H;
  const displayCtx = canvas.getContext('2d');
  if (!displayCtx) throw new Error('2D context unavailable');

  const gameCanvas = document.createElement('canvas');
  gameCanvas.width = SCREEN.W;
  gameCanvas.height = SCREEN.H;
  const gameCtx = gameCanvas.getContext('2d');
  if (!gameCtx) throw new Error('Offscreen 2D context unavailable');

  const assets = await loadAllAssets();
  const highscore = loadHighscores();

  /** @type {Game | null} */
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

  const renderer = new Renderer(gameCtx, assets.fonts, assets.images);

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

    renderer.clear();
    game.paintGame();
    displayCtx.clearRect(0, 0, SCREEN.W, SCREEN.H);
    displayCtx.drawImage(gameCanvas, 0, 0);
  }

  requestAnimationFrame(loop);
}

main().catch((err) => {
  console.error('Failed to start QIX:', err);
});
