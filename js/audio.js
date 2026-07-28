/**
 * Web Audio API wrapper. Instance-owned — no module-level shared state.
 * Prefetches decoded buffers on first user gesture to avoid SFX stutter.
 */
export class AudioSystem {
  #ctx = null;
  #buffers = new Map();
  #raw = new Map();
  #currentSound = '';
  #currentSource = null;
  #enabled = true;
  #muted = false;
  #userInteracted = false;
  #prefetchStarted = false;
  /** @type {() => boolean} */
  #shouldSkipBackground;

  /**
   * @param {object} [opts]
   * @param {() => boolean} [opts.shouldSkipBackground]
   */
  constructor({ shouldSkipBackground = () => false } = {}) {
    this.#shouldSkipBackground = shouldSkipBackground;
  }

  markInteracted() {
    if (this.#userInteracted) return;
    this.#userInteracted = true;
    this.#prefetchDecoded();
  }

  get enabled() {
    return this.#enabled;
  }

  get muted() {
    return this.#muted;
  }

  get userInteracted() {
    return this.#userInteracted;
  }

  /** @returns {boolean} new muted state */
  toggleMute() {
    this.#muted = !this.#muted;
    if (this.#muted) this.stop();
    return this.#muted;
  }

  /** @param {boolean} value */
  setMuted(value) {
    this.#muted = !!value;
    if (this.#muted) this.stop();
  }

  #getContext() {
    if (!this.#userInteracted) return null;
    if (!this.#ctx) {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        this.#ctx = new Ctx();
      } catch {
        this.#enabled = false;
        return null;
      }
    }
    if (this.#ctx.state === 'suspended') this.#ctx.resume();
    return this.#ctx;
  }

  /**
   * Decode all loaded raw buffers in the background after first gesture.
   */
  #prefetchDecoded() {
    if (this.#prefetchStarted) return;
    this.#prefetchStarted = true;
    const names = [...this.#raw.keys()];
    Promise.all(names.map((n) => this.#ensureDecoded(n).catch(() => {})));
  }

  /**
   * @param {string} name
   * @returns {Promise<AudioBuffer>}
   */
  async #ensureDecoded(name) {
    if (this.#buffers.has(name)) return this.#buffers.get(name);
    if (!this.#raw.has(name)) throw new Error(`No raw audio for ${name}`);
    const ctx = this.#getContext();
    if (!ctx) throw new Error('No audio context');
    const buf = await ctx.decodeAudioData(this.#raw.get(name).slice(0));
    this.#buffers.set(name, buf);
    return buf;
  }

  /** @param {string} name */
  async loadFile(name) {
    try {
      const res = await fetch(`data/sfx/qix_${name}.wav`);
      const buf = await res.arrayBuffer();
      this.#raw.set(name, buf);
    } catch {
      this.#enabled = false;
    }
  }

  /**
   * @param {string} name
   * @param {number} [repeat] -1 = loop
   */
  play(name, repeat = -1) {
    if (this.#muted || !this.#enabled || !this.#raw.has(name)) return;
    this.#ensureDecoded(name)
      .then(() => {
        if (this.#muted) return;
        if (name === this.#currentSound) return;
        if (this.#currentSource) {
          try {
            this.#currentSource.stop();
          } catch {
            /* already stopped */
          }
        }
        this.#currentSound = name;
        if (!name) return;
        if (name === 'background' && this.#shouldSkipBackground()) return;
        const ctx = this.#getContext();
        if (!ctx) return;
        this.#currentSource = ctx.createBufferSource();
        this.#currentSource.buffer = this.#buffers.get(name);
        this.#currentSource.loop = repeat === -1;
        this.#currentSource.connect(ctx.destination);
        this.#currentSource.start();
      })
      .catch(() => {});
  }

  stop() {
    if (this.#currentSource) {
      try {
        this.#currentSource.stop();
      } catch {
        /* already stopped */
      }
    }
    this.#currentSource = null;
    this.#currentSound = '';
  }
}
