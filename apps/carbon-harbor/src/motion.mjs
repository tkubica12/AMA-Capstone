export const eased = t => t * t * (3 - 2 * t);
export function presentationCameraPose(base, time) {
  if (!Number.isFinite(time) || time < 0) throw new RangeError('Presentation camera time must be finite and nonnegative');
  const [x, y, z] = base.position.map((value, index) => value - base.target[index]);
  const phase = time * Math.PI * 2 / 96, angle = Math.sin(phase) * .55;
  return {
    position: [
      base.target[0] + x * Math.cos(angle) + z * Math.sin(angle),
      base.target[1] + y * (1 + Math.sin(phase) * .14),
      base.target[2] + z * Math.cos(angle) - x * Math.sin(angle),
    ],
    target: [...base.target],
    zoom: base.zoom * (1 - .08 * (1 - Math.cos(phase))),
  };
}
export function previewCameraMotion(time, harbor = false, baseTheta = harbor ? -.55 : -.9) {
  if (!Number.isFinite(time) || time < 0) throw new RangeError('Preview camera time must be finite and nonnegative');
  if (!Number.isFinite(baseTheta) || Math.abs(baseTheta) > Math.PI) throw new RangeError('Preview camera base angle must be finite and within one turn');
  const phase = time * .36;
  return {
    theta: baseTheta + Math.sin(phase) * (harbor ? .12 : .28),
    zoomFactor: 1 - .0125 * (1 - Math.cos(phase)),
  };
}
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
  let height = elevationAt(lon, lat);
  const [west, south, east, north] = regionalElevation.bounds;
  if (lon > west && lon < east && lat > south && lat < north) {
    const blend = eased(Math.min(1, lon - west, east - lon, lat - south, north - lat));
    height += (regionalElevationAt(lon, lat) - height) * blend;
  }
  return elevationHeight(height);
}
import elevation from './elevation-grid.json' with { type: 'json' };
import regionalElevation from './elevation-regional-grid.json' with { type: 'json' };
import { createElevationSampler, createGeneralizedElevationSampler, elevationHeight } from './elevation.mjs';

const elevationAt = createElevationSampler(elevation);
const regionalElevationAt = createGeneralizedElevationSampler(regionalElevation);
