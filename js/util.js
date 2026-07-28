/** Small pure helpers shared across modules. */

/**
 * @param {[number, number]} delta
 * @returns {string}
 */
export function getDirection(delta) {
  if (delta[0] > 0) return 'right';
  if (delta[0] < 0) return 'left';
  if (delta[1] > 0) return 'down';
  if (delta[1] < 0) return 'up';
  return '';
}

/**
 * @template T
 * @param {T[]} arr
 * @returns {T[]}
 */
export function clone2d(arr) {
  return arr.map((row) => (Array.isArray(row) ? [...row] : row));
}
