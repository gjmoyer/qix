# QIX - HTML5

A faithful browser port of the Taito arcade classic **QIX** (1981). Modern ES modules, no build step or dependencies.

![QIX Demo](Qix-demo.gif)

## Play

Serve the directory with any HTTP server and open in a browser:

```
python3 -m http.server 8000
# or
npx serve .
```

Then open `http://localhost:8000`.

> Must be served via HTTP — `fetch` and `FontFace` require it. Opening `index.html` directly from disk won't work.

## Controls

| Key | Action |
|-----|--------|
| Arrow keys | Move Styx |
| Shift (either) | Fast draw |
| Alt / Option (either) | Slow draw |
| M | Mute / unmute audio |
| 5 | Insert 1 credit |
| 6 | Insert 2 credits |
| 1 | Start 1-player game |
| 2 | Start 2-player game |
| 8 | Decrease starting lives (min 3) |
| 9 | Increase starting lives (max 9) |

Press any key once to unlock sound (browser autoplay policy).

## Gameplay

Claim 75% of the playfield by drawing lines with Styx. Avoid the three opponents:

- **Qix** — a writhing line cluster that flies randomly inside unclaimed territory
- **Sparx** — two sparks patrolling the playfield perimeter (more spawn every 37 seconds, turn into blue super sparx after 74 seconds)
- **Fuse** — chases you along your path if you pause too long while drawing

## Features

- Canvas 2D rendering at 1024×1024 (256×256 game logic)
- Full attract mode with scripted demo sequences
- 2-player alternating mode
- Level progression (2 Qix from level 3)
- Stepwise polygon fill animation
- High score persistence (localStorage)
- Web Audio API sound effects

## Develop

```bash
npm test          # geometry, attract, assets unit tests (Node ≥18)
npm start         # python3 -m http.server 8000
```

## Code layout

ES modules under `js/` — no bundler required:

| Module | Role |
|--------|------|
| `main.js` | Bootstrap, game loop, load-error UI |
| `game.js` | Game class (state + orchestration) |
| `entities/` | Player, fill, sparx, qix, fuse logic |
| `constants.js` | Frozen enums / tuning |
| `geometry.js` | Pure vector / polygon math |
| `renderer.js` | Canvas drawing |
| `audio.js` | Web Audio + mute |
| `input.js` | Keyboard controller |
| `attract.js` | Attract-mode script interpreter |
| `assets.js` | Fonts, images, high scores |

## Credits

Original game by Randy and Sandy Pfeiffer, released by Taito in 1981. Python reference implementation by [YogaSurfTech/pyqix](https://github.com/YogaSurfTech/pyqix).
