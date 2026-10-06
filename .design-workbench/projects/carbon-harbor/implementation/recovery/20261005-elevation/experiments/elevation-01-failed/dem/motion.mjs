import elevation from './data/elevation-grid.json' with { type: 'json' };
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
  const [west, south, east, north] = elevation.bounds;
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < west - 1e-7 || lon > east + 1e-7 || lat < south - 1e-7 || lat > north + 1e-7) throw new Error('Relief coordinate outside retained elevation coverage');
  const x = Math.max(0, Math.min(elevation.width - 1, (lon - west) / elevation.stepDegrees));
  const y = Math.max(0, Math.min(elevation.height - 1, (lat - south) / elevation.stepDegrees));
  const ix = Math.min(elevation.width - 2, Math.floor(x)), iy = Math.min(elevation.height - 2, Math.floor(y));
  const fx = x - ix, fy = y - iy, i = iy * elevation.width + ix, v = elevation.values;
  const lower = v[i] * (1 - fx) + v[i + 1] * fx;
  const upper = v[i + elevation.width] * (1 - fx) + v[i + elevation.width + 1] * fx;
  return Math.min(2, .035 + Math.max(0, lower * (1 - fy) + upper * fy) * 0.00042);
}
