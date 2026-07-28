/**
 * Split from Game — methods use `this` as the Game instance.
 */
import { MoveMode, TIMING, Vis } from '../constants.js';
import { calcVertexFrom1dPath, vecEq } from '../geometry.js';


export const methods = {
  moveFuse() {
    if (!this.elemMov[Vis.FUSE] || this.moveMode[0] === MoveMode.GRID) return;
    this.audio.play('fuse');
    if (this.fuse.timer > this.fuseSleep) {
      this.fuse.active = true;
      const np = calcVertexFrom1dPath(
        this.playersPath,
        [this.fuse.x, this.fuse.y],
        1,
        false,
      );
      this.fuse.x = np[0];
      this.fuse.y = np[1];
      if (vecEq([this.fuse.x, this.fuse.y], this.playerCoords[this.currentPlayer])) {
        this.killPlayer(false);
      }
    } else {
      this.fuse.timer += TIMING.TICK_MS;
    }
  }
};
