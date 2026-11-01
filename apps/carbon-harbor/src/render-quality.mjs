// Cinematic render quality: pure settings, focus and frame-budget logic (no WebGL here).
export const FX_LEVELS = Object.freeze(['off', 'low', 'high']);

/** `?fx=off|low|high` pins a level; anything else (or nothing) is `auto`: start high, step down when slow. */
export function fxRequest(search = '') {
  const value = new URLSearchParams(search).get('fx');
  return FX_LEVELS.includes(value) ? { requested: value, level: value, pinned: true } : { requested: 'auto', level: 'high', pinned: false };
}

// Above this many drawing-buffer pixels (between 1440p and 4K) ambient occlusion runs at quarter resolution.
export const FX_AO_FULL_RESOLUTION_LIMIT = 4.2e6;

// Occlusion always runs below full resolution and is upsampled with depth-aware weights: on integrated GPUs a
// full-resolution GTAO costs more than the whole scene.
const PROFILES = Object.freeze({
  low: Object.freeze({ msaa: 4, ao: Object.freeze({ samples: 8, denoise: 8, intensity: .85, scale: .5 }), dof: false, grade: true }),
  high: Object.freeze({ msaa: 4, ao: Object.freeze({ samples: 16, denoise: 16, intensity: .9, scale: .5 }), dof: true, grade: true }),
});

/** Effect settings for one level and drawing-buffer size; `off` means the direct renderer path (null). */
export function fxProfile(level, { width = 0, height = 0 } = {}) {
  if (!FX_LEVELS.includes(level)) throw new RangeError(`Unknown fx level ${level}`);
  if (level === 'off') return null;
  const profile = PROFILES[level], pixels = width * height;
  return { level, ...profile, ao: { ...profile.ao, scale: pixels > FX_AO_FULL_RESOLUTION_LIMIT ? profile.ao.scale / 2 : profile.ao.scale } };
}

export const nextLowerLevel = level => FX_LEVELS[Math.max(0, FX_LEVELS.indexOf(level) - 1)];

/**
 * Ambient occlusion radius in world units: port furniture at close range, broader relief on the atlas.
 * `distance` is the camera-to-target distance divided by zoom.
 */
export function aoRadius(distance) {
  if (!(distance > 0)) return .12;
  return Math.min(1.1, Math.max(.06, distance * .032));
}

/** Occlusion weight: full contact shading at port range, half on the regional atlas (no smudges around tiny ports). */
export function aoWeight(distance) {
  if (!(distance > 0)) return 1;
  return 1 - .5 * smoothstep(20, 80, distance);
}

/**
 * View depth beyond which occlusion fades out (to none at this depth, from half of it): the radius is sized for
 * the subject, and on far relief it would only leave isolated specks on sub-pixel ridges.
 */
export function aoFadeDepth(distance) {
  return distance > 0 ? distance * 2.5 : 1e4;
}

const smoothstep = (edge0, edge1, x) => { const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0))); return t * t * (3 - 2 * t); };

/**
 * Miniature depth of field for port close-ups only. Returns null (no blur) for the regional atlas,
 * behind slides and when no port is near the camera target; otherwise the focus distance, the sharp
 * half-depth around it and a strength that fades in continuously as the camera closes in.
 */
export function closeUpFocus({ distance, zoom = 1, targetToPort, portRadius, slide = false }) {
  if (slide || !(distance > 0) || !(portRadius > 0) || !Number.isFinite(targetToPort)) return null;
  if (targetToPort > portRadius * 1.25) return null;
  const effective = distance / Math.max(.1, zoom), ratio = effective / portRadius;
  const strength = smoothstep(9, 5.5, ratio);
  if (strength <= .001) return null;
  return { distance, range: portRadius * 1.1, strength: +strength.toFixed(4) };
}

/**
 * Frame-budget governor for `auto`: collects GPU frame times (or, without a timer, the intervals of
 * continuously rendered frames) and asks for one step down when the median of a full window exceeds
 * the budget. It never steps up, so quality cannot oscillate; a pinned level never changes.
 */
export function createFrameGovernor({ pinned = false, window = 45, gpuBudgetMs = 24, intervalBudgetMs = 52, cooldown = 30 } = {}) {
  let samples = [], kind = null, wait = 0;
  const median = values => { const sorted = [...values].sort((a, b) => a - b), middle = sorted.length >> 1; return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2; };
  return {
    get samples() { return samples.length; },
    reset() { samples = []; kind = null; wait = cooldown; },
    /** One measurement; returns true when the caller should step down a level. */
    sample({ gpuMs = null, intervalMs = null } = {}) {
      if (pinned) return false;
      if (wait > 0) { wait--; return false; }
      const measured = Number.isFinite(gpuMs) ? ['gpu', gpuMs] : Number.isFinite(intervalMs) ? ['interval', intervalMs] : null;
      if (!measured) return false;
      if (kind && kind !== measured[0]) samples = [];
      kind = measured[0]; samples.push(measured[1]);
      if (samples.length > window) samples.shift();
      if (samples.length < window) return false;
      return median(samples) > (kind === 'gpu' ? gpuBudgetMs : intervalBudgetMs);
    },
  };
}
