/**
 * Keyboard input controller. Owns its own key state; notifies via callbacks.
 */

const DIRS = Object.freeze([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
]);

const isShift = (code) => code === 'ShiftLeft' || code === 'ShiftRight';
const isAlt = (code) => code === 'AltLeft' || code === 'AltRight';

/**
 * @typedef {object} InputState
 * @property {boolean} up
 * @property {boolean} down
 * @property {boolean} left
 * @property {boolean} right
 * @property {boolean} fireSlow
 * @property {boolean} fireFast
 * @property {boolean} trigUp
 * @property {boolean} trigDown
 * @property {boolean} trigFast
 */

/**
 * @typedef {object} InputCallbacks
 * @property {() => void} [onInteract]
 * @property {() => boolean} [isAttract]
 * @property {(n: number) => void} [onCredit]
 * @property {(delta: number) => void} [onLivesAdjust]
 * @property {(players: number) => void} [onStartGame]
 * @property {() => void} [onMuteToggle]
 */

export class InputController {
  /** @type {Record<string, boolean>} */
  #keys = Object.create(null);

  /** @type {InputState} */
  state = {
    up: false,
    down: false,
    left: false,
    right: false,
    fireSlow: false,
    fireFast: false,
    trigUp: false,
    trigDown: false,
    trigFast: false,
  };

  /** @type {InputCallbacks} */
  #cb;

  /** @param {KeyboardEvent} e */
  #onKeyDown = (e) => {
    this.#cb.onInteract?.();
    this.#keys[e.code] = true;
    const attract = this.#cb.isAttract?.() ?? false;

    if (!attract) {
      if (e.code === 'ArrowLeft') this.state.left = true;
      if (e.code === 'ArrowRight') this.state.right = true;
      if (e.code === 'ArrowUp') {
        this.state.up = true;
        this.state.trigUp = true;
      }
      if (e.code === 'ArrowDown') {
        this.state.down = true;
        this.state.trigDown = true;
      }
      if (isAlt(e.code)) this.state.fireSlow = true;
      if (isShift(e.code)) {
        this.state.fireFast = true;
        this.state.trigFast = true;
      }
    }

    if (e.code === 'Digit5') this.#cb.onCredit?.(1);
    if (e.code === 'Digit6') this.#cb.onCredit?.(2);
    if (e.code === 'Digit8') this.#cb.onLivesAdjust?.(-1);
    if (e.code === 'Digit9') this.#cb.onLivesAdjust?.(1);
    // Mute on keydown so it works in attract and in-game
    if (e.code === 'KeyM') this.#cb.onMuteToggle?.();
    e.preventDefault();
  };

  /** @param {KeyboardEvent} e */
  #onKeyUp = (e) => {
    this.#keys[e.code] = false;
    const attract = this.#cb.isAttract?.() ?? false;

    if (!attract) {
      if (isAlt(e.code)) {
        this.state.fireSlow =
          !!this.#keys.AltLeft || !!this.#keys.AltRight;
      }
      if (isShift(e.code)) {
        this.state.fireFast =
          !!this.#keys.ShiftLeft || !!this.#keys.ShiftRight;
      }

      const active = DIRS.filter((d) => this.#keys[d]);
      this.state.left = false;
      this.state.right = false;
      this.state.up = false;
      this.state.down = false;
      if (active.length) {
        const k = active[active.length - 1];
        if (k === 'ArrowLeft') this.state.left = true;
        if (k === 'ArrowRight') this.state.right = true;
        if (k === 'ArrowUp') this.state.up = true;
        if (k === 'ArrowDown') this.state.down = true;
      }
    }

    if (e.code === 'Digit1' && attract) this.#cb.onStartGame?.(1);
    if (e.code === 'Digit2' && attract) this.#cb.onStartGame?.(2);
    e.preventDefault();
  };

  /** @param {InputCallbacks} [callbacks] */
  constructor(callbacks = {}) {
    this.#cb = callbacks;
  }

  attach() {
    document.addEventListener('keydown', this.#onKeyDown);
    document.addEventListener('keyup', this.#onKeyUp);
  }

  detach() {
    document.removeEventListener('keydown', this.#onKeyDown);
    document.removeEventListener('keyup', this.#onKeyUp);
  }

  /** Clear one-frame trigger flags (call once per tick after handling). */
  clearTriggers() {
    this.state.trigUp = false;
    this.state.trigDown = false;
    this.state.trigFast = false;
  }

  /** Reset directional / fire state (e.g. on new game). */
  resetMovement() {
    Object.assign(this.state, {
      up: false,
      down: false,
      left: false,
      right: false,
      fireSlow: false,
      fireFast: false,
      trigUp: false,
      trigDown: false,
      trigFast: false,
    });
  }

  /**
   * Attract-mode script may drive input directly.
   * @param {Partial<InputState>} partial
   */
  setMovement(partial) {
    Object.assign(this.state, partial);
  }
}
