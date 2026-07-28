/**
 * Split from Game — methods use `this` as the Game instance.
 */
import {
  COLOR_HEX,
  Color,
  GAME,
  MoveMode,
  PLAY,
  Vis,
} from '../constants.js';
import {
  calcVelocities,
  checkLineVsPoly,
  getFirstCollision,
  getRandomVector,
  isInside,
} from '../geometry.js';


export const methods = {
  /** @param {number} idx */
  qixChangeColor(idx) {
    if (this.qixRC) return this.qixRC[this.qixRCindex].color;
    const cols = [Color.MIDRED, Color.BLUE, Color.GREEN];
    if (Math.random() * 100 < 7) {
      this.qixColorIndex[idx] = (this.qixColorIndex[idx] + 1) % cols.length;
    }
    return COLOR_HEX[cols[this.qixColorIndex[idx]]];
  },

  qixSetTarget() {
    const mm = PLAY.NEW_PLAYFIELD;
    let pt1;
    while (true) {
      pt1 = [
        Math.random() * (mm[2][0] - mm[0][0]),
        Math.random() * (mm[2][1] - mm[0][1]),
      ];
      if (isInside(this.playfield[this.currentPlayer], pt1)) break;
    }
    let maxDist = /** @type {[number, number]} */ ([GAME.W / 4, GAME.H / 4]);
    let loopCounter = 0;
    let pt2;
    while (true) {
      pt2 = getRandomVector(1, 1);
      pt2 = [
        pt1[0] + pt2[0] * Math.random() * maxDist[0],
        pt1[1] + pt2[1] * Math.random() * maxDist[1],
      ];
      if (isInside(this.playfield[this.currentPlayer], pt2)) break;
      if (++loopCounter > 5) {
        maxDist = [maxDist[0] - 2, maxDist[1] - 2];
      }
    }
    return [pt1, pt2];
  },

  qixMoveRC() {
    this.qixRCcounter++;
    if (this.qixRCcounter === this.qixRC[this.qixRCindex].framecount) {
      this.qixRCcounter = 0;
      this.qixRCindex++;
      if (this.qixRCindex >= this.qixRC.length) {
        this.qixRCindex--;
        this.elemMov[Vis.QIX] = false;
      }
    }
    const qc = this.qixCoords[this.currentPlayer][0];
    const last = qc[qc.length - 1];
    return [
      last[0] + this.qixRC[this.qixRCindex].v1[0],
      last[1] + this.qixRC[this.qixRCindex].v1[1],
      last[2] + this.qixRC[this.qixRCindex].v2[0],
      last[3] + this.qixRC[this.qixRCindex].v2[1],
    ];
  },

  /** @param {number} q */
  qixMove(q) {
    if (this.qixRC) return this.qixMoveRC();

    const qc = this.qixCoords[this.currentPlayer][q];
    const last = qc[qc.length - 1];
    const dx = Math.abs(last[0] - last[2]);
    const dy = Math.abs(last[1] - last[3]);
    this.qixChangeCounter--;

    let loopDetect = 0;
    let velCands = [
      [0, 0],
      [0, 0],
    ];
    let ptCands = [
      [0, 0],
      [0, 0],
    ];

    if (
      this.qixChangeCounter < 0 ||
      dx * dx + dy * dy >
        (GAME.W / 4) * (GAME.W / 4) + (GAME.H / 4) * (GAME.H / 4)
    ) {
      const tgts = this.qixSetTarget();
      this.qixChangeCounter = Math.random() * (15 - 3) + 3;
      this.qixSpeed[q][0] = calcVelocities([last[0], last[1]], tgts[0]);
      this.qixSpeed[q][1] = calcVelocities([last[2], last[3]], tgts[1]);
    }

    velCands[0] = [this.qixSpeed[q][0][0], this.qixSpeed[q][0][1]];
    velCands[1] = [this.qixSpeed[q][1][0], this.qixSpeed[q][1][1]];
    ptCands[0] = [last[0] + velCands[0][0], last[1] + velCands[0][1]];
    ptCands[1] = [last[2] + velCands[1][0], last[3] + velCands[1][1]];

    let cands = checkLineVsPoly(
      ptCands[0],
      ptCands[1],
      this.playfield[this.currentPlayer],
      true,
    );
    let col1 = isInside(this.playfield[this.currentPlayer], ptCands[0]);
    let col2 = isInside(this.playfield[this.currentPlayer], ptCands[1]);

    while (!col1 || !col2 || cands.length) {
      if (++loopDetect > 10) break;
      const tgts2 = this.qixSetTarget();
      this.qixChangeCounter = Math.random() * 15 + 15;
      velCands[0] = calcVelocities(ptCands[0], tgts2[0]);
      velCands[1] = calcVelocities(ptCands[1], tgts2[1]);
      ptCands[0] = [last[0] + velCands[0][0], last[1] + velCands[0][1]];
      ptCands[1] = [last[2] + velCands[1][0], last[3] + velCands[1][1]];
      cands = checkLineVsPoly(
        ptCands[0],
        ptCands[1],
        this.playfield[this.currentPlayer],
        true,
      );
      col1 = isInside(this.playfield[this.currentPlayer], ptCands[0]);
      col2 = isInside(this.playfield[this.currentPlayer], ptCands[1]);
    }

    this.qixSpeed[q][0] = velCands[0];
    this.qixSpeed[q][1] = velCands[1];
    return [ptCands[0][0], ptCands[0][1], ptCands[1][0], ptCands[1][1]];
  },

  moveQix() {
    if (!this.elemMov[Vis.QIX] || this.frameCounter % 3 !== 0) return;
    for (let q = 0; q < this.maxQix[this.currentPlayer]; q++) {
      const qixLine = this.qixMove(q);
      qixLine.push(this.qixChangeColor(q));
      this.qixCoords[this.currentPlayer][q].push(qixLine);
      this.qixCoords[this.currentPlayer][q].shift();
      if (this.moveMode[0] !== MoveMode.GRID) {
        const lineArr = this.qixCoords[this.currentPlayer][q];
        for (const line of lineArr) {
          const col = checkLineVsPoly(
            [line[0], line[1]],
            [line[2], line[3]],
            this.playersPath,
            false,
          );
          if (col.length) {
            this.pointOfDeath = getFirstCollision(col);
            this.killPlayer(true);
          }
        }
      }
    }
  },

  /**
   * @param {number} [idx]
   * @param {object[]|null} [remoteControl]
   */
  initQix(idx, remoteControl = null) {
    if (idx === undefined || idx === -1) idx = this.currentPlayer;
    if (!remoteControl) {
      this.qixRC = null;
      for (let q = 0; q < this.maxQix[idx]; q++) {
        this.qixSpeed[q] = [getRandomVector(15, 5), getRandomVector(15, 5)];
        this.qixCoords[idx][q] = [];
        for (let i = 0; i < 7; i++) {
          this.qixCoords[idx][q].push([
            GAME.W * 0.45 + i * this.qixSpeed[q][0][0],
            GAME.H * 0.45 + i * this.qixSpeed[q][0][1],
            GAME.W * 0.45 + i * this.qixSpeed[q][1][0],
            GAME.H * 0.45 + i * this.qixSpeed[q][1][1],
            COLOR_HEX[this.qixColorIndex[q]],
          ]);
          this.qixChangeColor(q);
        }
        this.qixSpeed[q] = [getRandomVector(15, 5), getRandomVector(15, 5)];
      }
    } else {
      this.qixRC = remoteControl;
      this.qixRCcounter = 0;
      this.qixRCindex = 0;
      for (let q2 = 0; q2 < this.maxQix[idx]; q2++) {
        this.qixSpeed[q2] = [
          [remoteControl[0].v1[0], remoteControl[0].v1[1]],
          [remoteControl[0].v2[0], remoteControl[0].v2[1]],
        ];
        this.qixCoords[idx][q2] = [];
        for (let i2 = 0; i2 < 7; i2++) {
          this.qixCoords[idx][q2].push([
            remoteControl[0].p1[0],
            remoteControl[0].p1[1],
            remoteControl[0].p2[0],
            remoteControl[0].p2[1],
            remoteControl[0].color,
          ]);
        }
      }
    }
  }
};
