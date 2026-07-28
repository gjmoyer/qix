/**
 * Pure vector / polygon math — no shared mutable state.
 * Hot paths avoid intermediate pair allocations.
 * @typedef {[number, number]} Point
 * @typedef {Point[]} Polygon
 */

/** @param {Point} a @param {Point} b @returns {Point} */
export const vecAdd = (a, b) => [a[0] + b[0], a[1] + b[1]];

/** @param {Point} a @param {Point} b @returns {Point} */
export const vecSub = (a, b) => [a[0] - b[0], a[1] - b[1]];

/** @param {Point} a @param {Point} b @param {number} [eps] */
export const vecEq = (a, b, eps = 0.00001) => {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy < eps;
};

/** @param {number} n */
export const vecSign = (n) => (n ? (n > 0 ? 1 : -1) : 1);

/**
 * @param {Polygon} arr
 * @returns {[Point, Point][]}
 */
export const pairwise = (arr) => {
  const n = arr.length;
  const res = new Array(n);
  for (let i = 0; i < n; i++) {
    res[i] = [arr[i], arr[(i + 1) % n]];
  }
  return res;
};

/**
 * @param {Point} p1
 * @param {Point} p2
 * @param {Point} p3
 * @param {Point} p4
 * @param {boolean} [strict]
 * @returns {Point[]}
 */
export function intersectLine(p1, p2, p3, p4, strict = false) {
  const d1x = p2[0] - p1[0];
  const d1y = p2[1] - p1[1];
  const d2x = p4[0] - p3[0];
  const d2y = p4[1] - p3[1];
  const det = d1x * d2y - d2x * d1y;

  if (det === 0) {
    const d3x = p3[0] - p1[0];
    const d3y = p3[1] - p1[1];
    const d4x = p4[0] - p2[0];
    const d4y = p4[1] - p2[1];
    if (d1x * d3y - d3x * d1y === 0 && d2x * d4y - d4x * d2y === 0) {
      let t1 = 2;
      let t2 = 2;
      if (d1x !== 0) {
        t1 = (p3[0] - p1[0]) / d1x;
        t2 = (p4[0] - p1[0]) / d1x;
      } else if (d1y !== 0) {
        t1 = (p3[1] - p1[1]) / d1y;
        t2 = (p4[1] - p1[1]) / d1y;
      } else if (d2x !== 0) {
        t1 = (p1[0] - p3[0]) / d2x;
        t2 = (p2[0] - p3[0]) / d2x;
      } else if (d2y !== 0) {
        t1 = (p1[1] - p3[1]) / d2y;
        t2 = (p2[1] - p3[1]) / d2y;
      } else if (p1[0] === p3[0] && p1[1] === p3[1]) {
        return [p1];
      }
      if (Math.min(t1, t2) <= 1 && Math.max(t1, t2) >= 0) {
        const ta = Math.max(Math.min(t1, t2), 0);
        const tb = Math.min(Math.max(t1, t2), 1);
        const ra = /** @type {Point} */ ([p1[0] + ta * d1x, p1[1] + ta * d1y]);
        const rb = /** @type {Point} */ ([p1[0] + tb * d1x, p1[1] + tb * d1y]);
        return vecEq(ra, rb) ? [ra] : [ra, rb];
      }
    }
    return [];
  }

  const s = (d2x * (p1[1] - p3[1]) - d2y * (p1[0] - p3[0])) / det;
  const t = (d1x * (p1[1] - p3[1]) - d1y * (p1[0] - p3[0])) / det;
  if (strict) {
    if (s >= 0 && s < 1 && t >= 0 && t < 1) {
      return [[p3[0] + t * d2x, p3[1] + t * d2y]];
    }
  } else if (s >= 0 && s <= 1 && t >= 0 && t <= 1) {
    return [[p3[0] + t * d2x, p3[1] + t * d2y]];
  }
  return [];
}

/**
 * @param {Point} a
 * @param {Point} b
 * @param {number} x
 * @param {number} y
 */
function pointOnSegment(a, b, x, y) {
  const minX = a[0] < b[0] ? a[0] : b[0];
  const maxX = a[0] > b[0] ? a[0] : b[0];
  const minY = a[1] < b[1] ? a[1] : b[1];
  const maxY = a[1] > b[1] ? a[1] : b[1];
  if (x < minX || x > maxX || y < minY || y > maxY) return false;
  const cross = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  return cross * cross < 1e-8;
}

/**
 * Point-in-polygon via even-odd ray cast.
 * @param {Polygon} polygon
 * @param {Point} candidate  uses [0],[1] as x,y
 * @param {boolean} [strict]
 */
export function isInside(polygon, candidate, strict = true) {
  const x = candidate[0];
  const y = candidate[1];
  const n = polygon.length;

  for (let i = 0; i < n; i++) {
    if (pointOnSegment(polygon[i], polygon[(i + 1) % n], x, y)) {
      return !strict;
    }
  }

  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const yi = polygon[i][1];
    const yj = polygon[j][1];
    if (yi === yj) continue;
    if ((yi > y) !== (yj > y)) {
      const xi = polygon[i][0];
      const xj = polygon[j][0];
      const xInt = ((xj - xi) * (y - yi)) / (yj - yi) + xi;
      if (x < xInt) inside = !inside;
    }
  }
  return inside;
}

/**
 * @param {Polygon} poly
 * @param {Point} pt
 * @param {boolean} [close]
 * @returns {number[]}
 */
export function findIntersectIndex(poly, pt, close = true) {
  const res = [];
  const lim = close ? poly.length : poly.length - 1;
  const px = pt[0];
  const py = pt[1];
  for (let i = 0; i < lim; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const minX = a[0] < b[0] ? a[0] : b[0];
    const maxX = a[0] > b[0] ? a[0] : b[0];
    const minY = a[1] < b[1] ? a[1] : b[1];
    const maxY = a[1] > b[1] ? a[1] : b[1];
    if (minX <= px && px <= maxX && minY <= py && py <= maxY) {
      res.push(i);
    }
  }
  return res;
}

/**
 * @param {unknown[]} collisions
 * @param {Point} [ignorePt]
 * @returns {Point}
 */
export function getFirstCollision(collisions, ignorePt = [-1, -1]) {
  for (let ci = 0; ci < collisions.length; ci++) {
    const c = collisions[ci];
    if (Array.isArray(c[0]) && typeof c[0][0] === 'number') {
      const arr = /** @type {Point[]} */ (c);
      for (let vi = 0; vi < arr.length; vi++) {
        if (!vecEq(arr[vi], ignorePt)) return arr[vi];
      }
    } else if (typeof c[0] === 'number') {
      const pt = /** @type {Point} */ (c);
      if (!vecEq(pt, ignorePt)) return pt;
    }
  }
  return ignorePt;
}

/**
 * @param {Point} p1
 * @param {Point} p2
 * @param {Polygon} poly
 * @param {boolean} [close] preserved for API; edges always include wrap
 *   (matches original pairwise behavior)
 */
export function checkLineVsPoly(p1, p2, poly, close = true) {
  const res = [];
  const n = poly.length;
  // Original pairwise always wrapped; keep that semantics.
  for (let i = 0; i < n; i++) {
    const r = intersectLine(p1, p2, poly[i], poly[(i + 1) % n]);
    if (r.length > 0) {
      res.push(Array.isArray(r[0]) && r[0].length > 2 ? r : r[0]);
    }
  }
  // Original also re-tested the closing edge when close=true (duplicate).
  // Skip the redundant pass — same first-collision result, less work.
  void close;

  res.sort((a, b) => {
    const da = Array.isArray(a[0])
      ? (a[0][0] - p1[0]) ** 2 + (a[0][1] - p1[1]) ** 2
      : (a[0] - p1[0]) ** 2 + (a[1] - p1[1]) ** 2;
    const db = Array.isArray(b[0])
      ? (b[0][0] - p1[0]) ** 2 + (b[0][1] - p1[1]) ** 2
      : (b[0] - p1[0]) ** 2 + (b[1] - p1[1]) ** 2;
    return da - db;
  });
  return res;
}

/**
 * Path length in manhattan edge sum.
 * Preserves original close=true double-count of the wrap edge.
 * @param {Polygon} poly
 * @param {boolean} [close]
 */
export function calc1dPath(poly, close = true) {
  const n = poly.length;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    total += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  }
  // Original double-counted the closing edge when close=true
  if (close && n > 0) {
    const a = poly[n - 1];
    const b = poly[0];
    total += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  }
  return total;
}

/**
 * @param {Polygon} poly
 * @param {Point} startVertex
 * @param {number} offset
 * @param {boolean} [close]
 * @returns {Point}
 */
export function calcVertexFrom1dPath(poly, startVertex, offset, close = true) {
  const ret = /** @type {Point} */ ([startVertex[0], startVertex[1]]);
  const idx = findIntersectIndex(poly, startVertex, close);
  if (!idx.length) return ret;

  let dir = Math.sign(offset);
  let i = idx[idx.length - 1];
  let p1 = startVertex;
  let remaining = offset;
  if (remaining < 0) {
    i = (i + 1) % poly.length;
    remaining = -remaining;
  }

  while (remaining > 0) {
    const i2 = (i + dir + poly.length) % poly.length;
    const p2 = poly[i2];
    const segLen = Math.abs(p2[0] - p1[0]) + Math.abs(p2[1] - p1[1]);

    if (segLen < remaining) {
      remaining -= segLen;
      i = i2;
      p1 = poly[i];
      if (!close && i2 === poly.length - 1) {
        ret[0] = p2[0];
        ret[1] = p2[1];
        remaining = 0;
      }
    } else {
      const ddx = p2[0] - p1[0];
      const ddy = p2[1] - p1[1];
      let fx = Math.min(Math.abs(ddx), 1);
      if (ddx < 0) fx = -fx;
      let fy = Math.min(Math.abs(ddy), 1);
      if (ddy < 0) fy = -fy;
      ret[0] = p1[0] + remaining * fx;
      ret[1] = p1[1] + remaining * fy;
      remaining = 0;
    }
  }
  return ret;
}

/**
 * @param {Polygon} poly
 * @param {Point} start
 * @param {Point} end
 * @param {number} [dir]
 * @returns {Polygon}
 */
export function cutPath(poly, start, end, dir = 1) {
  const si = findIntersectIndex(poly, start, true)[0];
  const ei = findIntersectIndex(poly, end, true)[0];
  if (si === undefined || ei === undefined) return [];
  if (si === ei) return [start, end];

  let ei2 = ei;
  let si2 = si;
  let step = dir;
  if (step >= 0) {
    step = 1;
    while (ei2 <= si2) ei2 += poly.length;
    si2 += 1;
    ei2 += 1;
  } else {
    step = -1;
    while (ei2 >= si2) ei2 -= poly.length;
  }
  const res = /** @type {Polygon} */ ([start]);
  for (let j = si2; step > 0 ? j < ei2 : j > ei2; j += step) {
    res.push(poly[(j + poly.length) % poly.length]);
  }
  res.push(end);
  return res;
}

/** @param {Polygon} polygon */
export function calcArea(polygon) {
  let a = 0;
  const n = polygon.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += polygon[i][0] * polygon[j][1] - polygon[i][1] * polygon[j][0];
  }
  return a / 2;
}

/** @param {Polygon} polygon @returns {Polygon} */
export function removeDoubleVertex(polygon) {
  for (let i = polygon.length - 1; i > 0; i--) {
    if (
      polygon[i][0] === polygon[i - 1][0] &&
      polygon[i][1] === polygon[i - 1][1]
    ) {
      polygon.splice(i, 1);
    }
  }
  return polygon;
}

/**
 * @param {Polygon} poly
 * @param {Polygon} path
 * @returns {[Polygon, Polygon]}
 */
export function splitPolygon(poly, path) {
  let si = findIntersectIndex(poly, path[0])[0];
  let ei = findIntersectIndex(poly, path[path.length - 1])[0];
  let pathCopy = path.slice();
  if (si > ei) {
    const t = si;
    si = ei;
    ei = t;
    pathCopy.reverse();
  }
  if (si === ei) {
    const dxP = pathCopy[pathCopy.length - 1][0] - pathCopy[0][0];
    const dyP = pathCopy[pathCopy.length - 1][1] - pathCopy[0][1];
    const dxQ = poly[(si + 1) % poly.length][0] - poly[si][0];
    const dyQ = poly[(si + 1) % poly.length][1] - poly[si][1];
    if (dxP * dxQ + dyP * dyQ < 0) {
      const t2 = si;
      si = ei;
      ei = t2;
      pathCopy.reverse();
    }
  }
  const seg1 = poly.slice(0, si + 1);
  const seg2 = poly.slice(si + 1, ei + 1);
  const seg3 = poly.slice(ei + 1);
  return [
    removeDoubleVertex(seg1.concat(pathCopy).concat(seg3)),
    removeDoubleVertex(pathCopy.slice().reverse().concat(seg2)),
  ];
}

/** @param {number} argMax @param {number} [argMin] @returns {Point} */
export function getRandomVector(argMax, argMin = 0) {
  const x = Math.random() - 0.5;
  const y = Math.random() - 0.5;
  const len = Math.sqrt(x * x + y * y);
  const factor = Math.random() * (argMax - argMin) + argMin;
  return [(x / len) * factor, (y / len) * factor];
}

/**
 * @param {Point} start
 * @param {Point} goal
 * @returns {Point}
 */
export function calcVelocities(start, goal) {
  const dx = goal[0] - start[0];
  const dy = goal[1] - start[1];
  const len = Math.sqrt(dx * dx + dy * dy);
  const sf = Math.random() * (15 - 1) + 1;
  return [(sf * dx) / len, (sf * dy) / len];
}

/**
 * @template T
 * @param {T[]} arr
 * @returns {T[]}
 */
export function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}

/** @param {Point} p @returns {Point} */
export const clonePoint = (p) => [p[0], p[1]];

/** @param {Polygon} poly @returns {Polygon} */
export const clonePoly = (poly) => {
  const out = new Array(poly.length);
  for (let i = 0; i < poly.length; i++) out[i] = [poly[i][0], poly[i][1]];
  return out;
};
