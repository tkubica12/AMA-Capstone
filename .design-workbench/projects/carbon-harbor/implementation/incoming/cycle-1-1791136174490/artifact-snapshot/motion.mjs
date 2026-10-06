export const eased = t => t * t * (3 - 2 * t);
export function interpolatePose(from, to, progress) {
  const t = eased(Math.max(0, Math.min(1, progress)));
  return {
    position: from.position.map((value, index) => value + (to.position[index] - value) * t),
    target: from.target.map((value, index) => value + (to.target[index] - value) * t),
    zoom: from.zoom + (to.zoom - from.zoom) * t,
  };
}
export function noise(x, y) {
  const hash = (a, b) => {
    const value = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
    return value - Math.floor(value);
  };
  const ix = Math.floor(x), iy = Math.floor(y), fx = eased(x - ix), fy = eased(y - iy);
  const a = hash(ix, iy) * (1 - fx) + hash(ix + 1, iy) * fx;
  const b = hash(ix, iy + 1) * (1 - fx) + hash(ix + 1, iy + 1) * fx;
  return a * (1 - fy) + b * fy;
}
export function relief(lon, lat) {
  const ridge = (x, z, sx, sz, amplitude) => amplitude * Math.exp(-(((lon - x) / sx) ** 2 + ((lat - z) / sz) ** 2));
  const regional = ridge(-4, 31.5, 5, 1.1, 1.65) + ridge(7.5, 45, 5, .8, 1.9) +
    ridge(-1.3, 42.5, 3, .65, 1.4) + ridge(13, 42, 1, 3, .85) +
    ridge(29, 38, 5, 2, 1.2) + ridge(34, 28, 1.1, 4, 1);
  const detail = Math.abs(noise(lon * 1.8, lat * 1.8) - .5) * 1.1 +
    Math.abs(noise(lon * 4.5 + 27, lat * 4.5 + 11) - .5) * .5;
  return Math.min(2, .07 + regional * (.3 + detail));
}
