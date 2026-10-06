export const eased = t => t * t * (3 - 2 * t);
export function interpolatePose(from, to, progress) {
  const t = eased(Math.max(0, Math.min(1, progress)));
  if (t === 0) return structuredClone(from);
  if (t === 1) return structuredClone(to);
  const spherical = pose => {
    const [x, y, z] = pose.position.map((value, index) => value - pose.target[index]), radius = Math.hypot(x, y, z);
    if (radius === 0) throw new Error('Camera position must differ from its target');
    return { radius, phi: Math.acos(Math.max(-1, Math.min(1, y / radius))), theta: Math.atan2(x, z) };
  };
  const a = spherical(from), b = spherical(to), mix = (x, y) => x + (y - x) * t;
  const target = from.target.map((value, index) => mix(value, to.target[index]));
  const theta = a.theta + Math.atan2(Math.sin(b.theta - a.theta), Math.cos(b.theta - a.theta)) * t;
  const phi = mix(a.phi, b.phi), radius = mix(a.radius, b.radius), horizontal = radius * Math.sin(phi);
  return {
    position: [target[0] + horizontal * Math.sin(theta), target[1] + radius * Math.cos(phi), target[2] + horizontal * Math.cos(theta)],
    target,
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
    ridge(29, 38, 5, 2, 1.2) + ridge(34, 28, 1.1, 4, 1) + ridge(31.3, 29.9, 1.2, 1.5, .7);
  const warp = noise(lon * .42 + 17, lat * .42 - 9);
  const folded = noise(lon * 1.25 + warp * 1.8, lat * 1.25 + warp);
  const ridges = 4 * folded * (1 - folded);
  const detail = .22 + .92 * ridges * ridges;
  const lowland = .035 + noise(lon * .34, lat * .34) * .13 + noise(lon * .9, lat * .9) * .065 + noise(lon * 2.4, lat * 2.4) * .025;
  const regionalWindow = eased(Math.max(0, Math.min(1, (lon + 15) / 4))) *
    eased(Math.max(0, Math.min(1, (47 - lon) / 4))) *
    eased(Math.max(0, Math.min(1, (lat - 22) / 3))) *
    eased(Math.max(0, Math.min(1, (52 - lat) / 3)));
  const foothills = regionalWindow * (.12 + .2 * noise(lon * .25, lat * .25)) * ridges * ridges;
  return Math.min(2, lowland + regional * detail + foothills);
}
