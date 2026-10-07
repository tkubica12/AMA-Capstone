export const PORT_DETAIL_ENTER_PIXELS = 256;
export const PORT_DETAIL_EXIT_PIXELS = 192;

export function screenDetailTier(pixels, current = 'coarse') {
  if (!Number.isFinite(pixels) || pixels < 0) throw new Error('Projected size must be finite and nonnegative');
  if (!['coarse', 'detail'].includes(current)) throw new Error('Unknown screen detail tier');
  return pixels >= (current === 'detail' ? PORT_DETAIL_EXIT_PIXELS : PORT_DETAIL_ENTER_PIXELS) ? 'detail' : 'coarse';
}

export function projectedBoundsPixels(THREE, bounds, camera, width, height) {
  if (![width, height].every(value => Number.isFinite(value) && value > 0)) throw new Error('Positive drawing-buffer dimensions required');
  if (bounds.isEmpty() || ![...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite)) throw new Error('Finite nonempty world bounds required');
  const points = [];
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z])
    points.push(new THREE.Vector3(x, y, z).project(camera));
  if (points.every(point => point.z < -1) || points.every(point => point.z > 1)) return 0;
  // Near-plane straddling must not project a behind-camera corner to infinity.
  if (points.some(point => ![point.x, point.y, point.z].every(Number.isFinite) || point.z < -1 || point.z > 1)) return 0;
  const minX = Math.min(...points.map(point => point.x)), maxX = Math.max(...points.map(point => point.x));
  const minY = Math.min(...points.map(point => point.y)), maxY = Math.max(...points.map(point => point.y));
  if (maxX < -1 || minX > 1 || maxY < -1 || minY > 1) return 0;
  return Math.max((maxX - minX) * width / 2, (maxY - minY) * height / 2);
}
