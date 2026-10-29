export const eased = t => t * t * (3 - 2 * t);
export const PRESENTATION_SETTLE_SECONDS = 5.5;
// Beta(2,6) CDF: brisk launch (peak speed at 1/6), long glide, zero speed and acceleration at rest.
export function settleProgress(seconds, duration = PRESENTATION_SETTLE_SECONDS) {
  if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Presentation settle time must be finite and nonnegative');
  if (!Number.isFinite(duration) || duration <= 0) throw new RangeError('Presentation settle duration must be positive');
  const u = Math.min(1, seconds / duration), v = 1 - u;
  return u >= 1 ? 1 : 1 - v ** 7 - 7 * u * v ** 6;
}
const orbit = pose => {
  const [x, y, z] = pose.position.map((value, index) => value - pose.target[index]), radius = Math.hypot(x, y, z);
  if (radius === 0) throw new Error('Camera position must differ from its target');
  return { radius, phi: Math.acos(Math.max(-1, Math.min(1, y / radius))), theta: Math.atan2(x, z) };
};
// One continuous move from wherever the camera is into the scene's resting shot.
export function presentationSettlePose(from, to, seconds, duration = PRESENTATION_SETTLE_SECONDS) {
  const s = settleProgress(seconds, duration);
  if (s >= 1) return structuredClone(to);
  const a = orbit(from), b = orbit(to), mix = (x, y) => x + (y - x) * s;
  const target = from.target.map((value, index) => mix(value, to.target[index]));
  const hop = Math.hypot(...to.target.map((value, index) => value - from.target[index]));
  const theta = a.theta + Math.atan2(Math.sin(b.theta - a.theta), Math.cos(b.theta - a.theta)) * s;
  const radius = a.radius * (b.radius / a.radius) ** s + hop * .45 * 4 * s * (1 - s);
  const phi = mix(a.phi, b.phi), horizontal = radius * Math.sin(phi);
  return {
    position: [target[0] + horizontal * Math.sin(theta), target[1] + radius * Math.cos(phi), target[2] + horizontal * Math.cos(theta)],
    target,
    zoom: mix(from.zoom, to.zoom),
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
