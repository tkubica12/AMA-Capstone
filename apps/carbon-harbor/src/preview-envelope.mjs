export const PORT_PREVIEW_ENVELOPE_VERSION = 'port-preview-envelope-v1';

// Retained detailed-port framing from the pre-expansion build, including its
// Float32 extrema. Asset batching must not move the production camera.
const width = 1.7999999523162842, front = 2.3575211840868;
const profiles = Object.freeze({
  'port-sines': [-2.0100000463426113, 2.0829999813064934],
  'port-barcelona': [-2.0100000463426113, 1.7725000477582216],
  'port-tangier': [-1.135000005364418, 1.7725000477582216],
  'port-odesa': [-1.1300000071525573, 2.0829999813064934],
  'port-ain-sokhna': [-.925000011920929, 2.0829999813064934],
});

export function portPreviewEnvelope(THREE, portId, actual) {
  if (!THREE || typeof THREE.Box3 !== 'function' || typeof THREE.Vector3 !== 'function')
    throw new TypeError('Port preview envelope requires THREE bounds constructors');
  if (!Object.hasOwn(profiles, portId)) throw new RangeError(`Unknown port preview envelope: ${portId}`);
  const [rear, top] = profiles[portId];
  const min = [-width, -.18, rear], max = [width, top, front];
  const actualMin = actual?.min?.toArray(), actualMax = actual?.max?.toArray();
  if (!actualMin || !actualMax || actualMin.length !== 3 || actualMax.length !== 3 ||
      ![...actualMin, ...actualMax].every(Number.isFinite) || actualMin.some((value, axis) => value >= actualMax[axis]))
    throw new TypeError('Port preview requires nonempty finite actual bounds');
  // This is a construction-precision containment guard, not a camera/image
  // comparison tolerance. Returned camera inputs remain the exact frozen values.
  const precision = 1e-6;
  if (actualMin.some((value, axis) => value < min[axis] - precision) ||
      actualMax.some((value, axis) => value > max[axis] + precision))
    throw new RangeError(`Port model exceeds its authored preview envelope: ${portId}`);
  return new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));
}
