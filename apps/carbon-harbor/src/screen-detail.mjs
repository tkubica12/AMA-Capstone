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
  const corners = [];
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z])
    corners.push(new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse));
  const front = -camera.near, back = -camera.far;
  if (corners.every(p => p.z >= front) || corners.every(p => p.z <= back)) return 0;
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  const include = point => {
    const p = point.clone().applyMatrix4(camera.projectionMatrix);
    left = Math.min(left, p.x); right = Math.max(right, p.x);
    bottom = Math.min(bottom, p.y); top = Math.max(top, p.y);
  };
  for (const p of corners) if (p.z >= back && p.z <= front) include(p);
  // Clip the twelve box edges before the perspective divide, even when the camera is inside the box.
  for (const plane of [front, back]) {
    if (!corners.some(p => p.z < plane) || !corners.some(p => p.z > plane)) continue;
    for (const [i, a] of corners.entries()) for (const bit of [1, 2, 4]) {
      if (i & bit) continue;
      const b = corners[i | bit];
      if ((a.z < plane && b.z > plane) || (a.z > plane && b.z < plane))
        include(a.clone().lerp(b, (plane - a.z) / (b.z - a.z)));
    }
  }
  const w = Math.min(1, right) - Math.max(-1, left), h = Math.min(1, top) - Math.max(-1, bottom);
  return w < 0 || h < 0 ? 0 : Math.max(w * width / 2, h * height / 2);
}
