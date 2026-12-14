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
  return orbitPose(from, to, settleProgress(seconds, duration));
}

// A cut to the berth, then one unbroken pullback. Camera, framing and text share the
// presentation clock so that a pause, scene switch or reduced motion cannot leave a CSS timer running.
export const PORT_ARRIVAL_SECONDS = 3.8;
export function portArrival(from, to, seconds) {
  const t = Math.min(1, Math.max(0, seconds / PORT_ARRIVAL_SECONDS));
  const reveal = eased(Math.min(1, Math.max(0, (t - .22) / .43)));
  return { pose: orbitPose(from, to, eased(t)), reveal, settled: t === 1 };
}

function orbitPose(from, to, s) {
  if (s <= 0) return structuredClone(from);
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
// Port previews circle the harbour endlessly: one slow revolution, plus a gentle breathing zoom-out on an
// incommensurate period, both infinitely smooth. Zoom factor 1 is the safe whole-model fit.
export const PORT_PREVIEW_ORBIT = Object.freeze({ revolution: 96, breath: 37, depth: .14 });
export function portPreviewMotion(time, baseTheta = -.9) {
  if (!Number.isFinite(time) || time < 0) throw new RangeError('Preview camera time must be finite and nonnegative');
  if (!Number.isFinite(baseTheta) || Math.abs(baseTheta) > Math.PI) throw new RangeError('Preview camera base angle must be finite and within one turn');
  const { revolution, breath, depth } = PORT_PREVIEW_ORBIT;
  return {
    theta: baseTheta + Math.PI * 2 * (time % revolution) / revolution,
    zoomFactor: 1 - depth / 2 * (1 - Math.cos(Math.PI * 2 * (time % breath) / breath)),
  };
}
/**
 * A smooth zoom limit for an orbiting camera: `fit(theta)` sampled around the turn, low-passed to a few
 * harmonics and lowered until it never exceeds the sampled fit, so the framing breathes without kinks.
 */
export function smoothOrbitFit(fit, { samples = 144, harmonics = 3, margin = .985 } = {}) {
  const values = Array.from({ length: samples }, (_, index) => fit(index / samples * Math.PI * 2));
  if (!values.every(value => Number.isFinite(value) && value > 0)) throw new RangeError('Orbit fit must be finite and positive');
  const coefficients = Array.from({ length: harmonics + 1 }, (_, k) => {
    let a = 0, b = 0;
    values.forEach((value, index) => { const angle = k * index / samples * Math.PI * 2; a += value * Math.cos(angle); b += value * Math.sin(angle); });
    return [a * (k ? 2 : 1) / samples, b * (k ? 2 : 1) / samples];
  });
  const series = theta => coefficients.reduce((sum, [a, b], k) => sum + a * Math.cos(k * theta) + b * Math.sin(k * theta), 0);
  let shift = 0;
  values.forEach((value, index) => { shift = Math.max(shift, series(index / samples * Math.PI * 2) - value); });
  return theta => (series(theta) - shift) * margin;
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
