/**
 * Pure vector / polygon math — no shared mutable state.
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

/** @param {Polygon} arr @returns {[Point, Point][]} */
export const pairwise = (arr) =>
  arr.map((p, i) => [p, arr[(i + 1) % arr.length]]);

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
  const inRange = strict
    ? (v) => v >= 0 && v < 1
    : (v) => v >= 0 && v <= 1;
  if (inRange(s) && inRange(t)) {
    return [[p3[0] + t * d2x, p3[1] + t * d2y]];
  }
  return [];
}

/**
 * @param {Polygon} polygon
 * @param {Point} candidate
 * @param {boolean} [strict]
 */
export function isInside(polygon, candidate, strict = true) {
  let onLine = false;
  for (let i = 0; i < polygon.length; i++) {
    if (
      intersectLine(
        polygon[i],
        polygon[(i + 1) % polygon.length],
        candidate,
        candidate,
        true,
      ).length
    ) {
      onLine = true;
    }
  }
  if (onLine) return !strict;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const v of polygon) {
    maxX = Math.max(maxX, v[0]);
    minX = Math.min(minX, v[0]);
    maxY = Math.max(maxY, v[1]);
    minY = Math.min(minY, v[1]);
  }
  const outside = /** @type {Point} */ ([
    maxX + (maxX - minX),
    maxY + (maxY - minY),
  ]);
  let count = 0;
  for (let k = 0; k < polygon.length; k++) {
    if (
      intersectLine(
        polygon[k],
        polygon[(k + 1) % polygon.length],
        outside,
        candidate,
        true,
      ).length
    ) {
      count++;
    }
  }
  return count % 2 === 1;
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
  for (let i = 0; i < lim; i++) {
    const j = (i + 1) % poly.length;
    if (
      Math.min(poly[i][0], poly[j][0]) <= pt[0] &&
      pt[0] <= Math.max(poly[i][0], poly[j][0]) &&
      Math.min(poly[i][1], poly[j][1]) <= pt[1] &&
      pt[1] <= Math.max(poly[i][1], poly[j][1])
    ) {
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
  for (const c of collisions) {
    if (Array.isArray(c[0]) && typeof c[0][0] === 'number') {
      for (const vi of /** @type {Point[]} */ (c)) {
        if (!vecEq(vi, ignorePt)) return vi;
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
 * @param {boolean} [close]
 */
export function checkLineVsPoly(p1, p2, poly, close = true) {
  const res = [];
  const pairs = pairwise(poly);
  for (const [a, b] of pairs) {
    const r = intersectLine(p1, p2, a, b);
    if (r.length > 0) {
      res.push(Array.isArray(r[0]) && r[0].length > 2 ? r : r[0]);
    }
  }
  if (close) {
    const r = intersectLine(p1, p2, poly[poly.length - 1], poly[0]);
    if (r.length > 0) {
      res.push(Array.isArray(r[0]) && r[0].length > 2 ? r : r[0]);
    }
  }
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

/** @param {Polygon} poly @param {boolean} [close] */
export function calc1dPath(poly, close = true) {
  let total = 0;
  for (const [a, b] of pairwise(poly)) {
    total += Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  }
  if (close) {
    total +=
      Math.abs(poly[poly.length - 1][0] - poly[0][0]) +
      Math.abs(poly[poly.length - 1][1] - poly[0][1]);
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
  for (let i = 0; i < polygon.length; i++) {
    a +=
      polygon[i][0] * polygon[(i + 1) % polygon.length][1] -
      polygon[i][1] * polygon[(i + 1) % polygon.length][0];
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
    [si, ei] = [ei, si];
    pathCopy.reverse();
  }
  if (si === ei) {
    const dxP = pathCopy[pathCopy.length - 1][0] - pathCopy[0][0];
    const dyP = pathCopy[pathCopy.length - 1][1] - pathCopy[0][1];
    const dxQ = poly[(si + 1) % poly.length][0] - poly[si][0];
    const dyQ = poly[(si + 1) % poly.length][1] - poly[si][1];
    if (dxP * dxQ + dyP * dyQ < 0) {
      [si, ei] = [ei, si];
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
  return [x / len * factor, y / len * factor];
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
  return [sf * dx / len, sf * dy / len];
}

/**
 * Shuffle array in place (Fisher–Yates).
 * @template T
 * @param {T[]} arr
 * @returns {T[]}
 */
export function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** @param {Point} p @returns {Point} */
export const clonePoint = (p) => [p[0], p[1]];

/** @param {Polygon} poly @returns {Polygon} */
export const clonePoly = (poly) => poly.map(clonePoint);
