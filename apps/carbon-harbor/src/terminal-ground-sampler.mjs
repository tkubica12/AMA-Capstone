const EDGE_EPSILON = 64 * Number.EPSILON;
const LEAF_SIZE = 8;

function boundsOverlap(a, b) {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minZ <= b.maxZ && b.minZ <= a.maxZ;
}

function edgeContains(a, b, x, z, winding) {
  const p = (b.x - a.x) * (z - a.z), q = (b.z - a.z) * (x - a.x);
  return winding * (p - q) >= -EDGE_EPSILON * (Math.abs(p) + Math.abs(q));
}

function area(a, b, x, z) {
  return (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
}

function contains(triangle, x, z) {
  if (x < triangle.minX || x > triangle.maxX || z < triangle.minZ || z > triangle.maxZ) return false;
  return edgeContains(triangle.a, triangle.b, x, z, triangle.winding) &&
    edgeContains(triangle.b, triangle.c, x, z, triangle.winding) &&
    edgeContains(triangle.c, triangle.a, x, z, triangle.winding);
}

function interpolate(triangle, x, z) {
  // Evaluate all three opposite edges directly: 1 - b - c loses shared edges on thin triangles.
  const wa = Math.max(0, area(triangle.b, triangle.c, x, z) / triangle.determinant);
  const wb = Math.max(0, area(triangle.c, triangle.a, x, z) / triangle.determinant);
  const wc = Math.max(0, area(triangle.a, triangle.b, x, z) / triangle.determinant);
  const sum = wa + wb + wc;
  return (wa / sum) * triangle.a.y + (wb / sum) * triangle.b.y + (wc / sum) * triangle.c.y;
}

function buildTree(triangles) {
  const node = {
    minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity,
    first: Infinity, last: -Infinity,
  };
  for (const triangle of triangles) {
    node.minX = Math.min(node.minX, triangle.minX); node.maxX = Math.max(node.maxX, triangle.maxX);
    node.minZ = Math.min(node.minZ, triangle.minZ); node.maxZ = Math.max(node.maxZ, triangle.maxZ);
    node.first = Math.min(node.first, triangle.id); node.last = Math.max(node.last, triangle.id);
  }
  if (triangles.length <= LEAF_SIZE) {
    node.triangles = triangles.sort((a, b) => a.id - b.id);
  } else {
    const axis = node.maxX - node.minX >= node.maxZ - node.minZ ? 'centerX' : 'centerZ';
    triangles.sort((a, b) => a[axis] - b[axis] || a.id - b.id);
    const middle = Math.floor(triangles.length / 2);
    node.left = buildTree(triangles.slice(0, middle));
    node.right = buildTree(triangles.slice(middle));
  }
  return node;
}

function separatedByEdge(a, b) {
  for (const [start, end] of [[a.a, a.b], [a.b, a.c], [a.c, a.a]]) {
    const dx = end.x - start.x, dz = end.z - start.z;
    let outside = true;
    for (const point of [b.a, b.b, b.c]) {
      const p = dx * (point.z - start.z), q = dz * (point.x - start.x);
      if (Math.sign(a.determinant) * (p - q) > EDGE_EPSILON * (Math.abs(p) + Math.abs(q))) {
        outside = false;
        break;
      }
    }
    if (outside) return true;
  }
  return false;
}

function validatePair(a, b) {
  if (!boundsOverlap(a, b)) return;
  if (!separatedByEdge(a, b) && !separatedByEdge(b, a)) {
    throw new RangeError(`XZ triangles ${a.id} and ${b.id} overlap; geometry must be a heightfield`);
  }
  for (const [source, target] of [[a, b], [b, a]]) {
    for (const point of [source.a, source.b, source.c]) {
      if (!contains(target, point.x, point.z)) continue;
      const y = interpolate(target, point.x, point.z);
      if (Math.abs(y - point.y) > EDGE_EPSILON * Math.max(1, Math.abs(y), Math.abs(point.y))) {
        throw new RangeError(`XZ triangles ${a.id} and ${b.id} disagree in height at a shared boundary`);
      }
    }
  }
}

function validateHeightfield(node, triangle) {
  if (node.last <= triangle.id || !boundsOverlap(node, triangle)) return;
  if (node.triangles) {
    for (const other of node.triangles) if (other.id > triangle.id) validatePair(triangle, other);
  } else {
    validateHeightfield(node.left, triangle);
    validateHeightfield(node.right, triangle);
  }
}

function findTriangle(node, x, z, best = null) {
  if ((best && node.first >= best.id) ||
      x < node.minX || x > node.maxX || z < node.minZ || z > node.maxZ) return best;
  if (node.triangles) {
    for (const triangle of node.triangles) {
      if (best && triangle.id >= best.id) break;
      if (contains(triangle, x, z)) return triangle;
    }
    return best;
  }
  const first = node.left.first < node.right.first ? node.left : node.right;
  const second = first === node.left ? node.right : node.left;
  return findTriangle(second, x, z, findTriangle(first, x, z, best));
}

/**
 * Snapshot a finalized indexed BufferGeometry into heightAt(x, z), in geometry-local coordinates.
 * Reads position/index accessors (including interleaved/normalized positions), never writes geometry,
 * and allocates no THREE objects. Rebuild after editing vertices, indices or drawRange.
 *
 * Only triangle-aligned, nonempty draw ranges are supported. All source positions, indices and
 * triangles are validated; the active range must be a nonoverlapping, continuous X/Z heightfield.
 * Material visibility, groups, object transforms and GPU displacement are not applied.
 *
 * Closed AABBs are exact. Inside them, each signed edge test allows 64 machine epsilons times
 * the sum of absolute cross-product terms. These roundoff-sized negative barycentric weights
 * are clamped and renormalized, never extrapolated.
 * Lowest index-buffer triangle ordinal wins shared edges. Singular or numerically unresolved
 * projected triangles fail construction. Outside/hole and nonfinite queries throw RangeError.
 *
 * With V vertices and T triangles: O(V + T log² T + K) preprocessing, where K is the BVH
 * validation candidate work (O(T²) worst case); O(V + T) retained storage. A query visits only
 * intersecting BVH nodes/candidates: typically O(log T + k), O(T) for pathological overlapping
 * bounding boxes. There are no per-query allocations or subsequent reads of the geometry.
 */
export function createTerminalGroundSampler(geometry) {
  const position = geometry?.attributes?.position, index = geometry?.index;
  if (!position || position.itemSize !== 3 ||
      !['getX', 'getY', 'getZ'].every(key => typeof position[key] === 'function')) {
    throw new TypeError('geometry.position must be a three-component readable BufferAttribute');
  }
  if (!index || index.itemSize !== 1 || index.normalized ||
      typeof index.getX !== 'function') {
    throw new TypeError('geometry must have a non-normalized, readable triangle index BufferAttribute');
  }
  if (!Number.isSafeInteger(position.count) || position.count < 3) {
    throw new RangeError('position.count must be an integer of at least three');
  }
  if (!Number.isSafeInteger(index.count) || index.count < 3 || index.count % 3 !== 0) {
    throw new RangeError('index.count must be a positive multiple of three');
  }
  const start = geometry.drawRange?.start ?? 0, count = geometry.drawRange?.count ?? Infinity;
  if (!Number.isSafeInteger(start) || start < 0 || start >= index.count || start % 3 !== 0 ||
      (count !== Infinity && (!Number.isSafeInteger(count) || count < 3 || count % 3 !== 0))) {
    throw new RangeError('drawRange must be nonempty and triangle-aligned');
  }
  const end = count === Infinity ? index.count : Math.min(index.count, start + count);
  const vertices = new Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (![x, y, z].every(Number.isFinite)) throw new RangeError(`Position ${i} must be finite`);
    vertices[i] = { x, y, z };
  }
  const triangles = [];
  for (let offset = 0; offset < index.count; offset += 3) {
    const indices = [index.getX(offset), index.getX(offset + 1), index.getX(offset + 2)];
    if (indices.some(value => !Number.isSafeInteger(value) || value < 0 || value >= vertices.length)) {
      throw new RangeError(`Triangle ${offset / 3} has an invalid vertex index`);
    }
    const [a, b, c] = indices.map(value => vertices[value]);
    const abX = b.x - a.x, abZ = b.z - a.z, acX = c.x - a.x, acZ = c.z - a.z;
    const p = abX * acZ, q = abZ * acX, determinant = p - q;
    if (!Number.isFinite(determinant) || !Number.isFinite(1 / determinant) ||
        Math.abs(determinant) <= EDGE_EPSILON * (Math.abs(p) + Math.abs(q))) {
      throw new RangeError(`Triangle ${offset / 3} has a degenerate, vertical or numerically singular XZ projection`);
    }
    if (offset < start || offset >= end) continue;
    const minX = Math.min(a.x, b.x, c.x), maxX = Math.max(a.x, b.x, c.x);
    const minZ = Math.min(a.z, b.z, c.z), maxZ = Math.max(a.z, b.z, c.z);
    if (!Number.isFinite(maxX - minX) || !Number.isFinite(maxZ - minZ)) {
      throw new RangeError(`Triangle ${offset / 3} has an unrepresentable XZ extent`);
    }
    triangles.push({
      id: offset / 3, a, b, c, determinant, winding: Math.sign(determinant), minX, maxX, minZ, maxZ,
      centerX: minX + (maxX - minX) / 2, centerZ: minZ + (maxZ - minZ) / 2,
    });
  }
  const tree = buildTree([...triangles]);
  if (!Number.isFinite(tree.maxX - tree.minX) || !Number.isFinite(tree.maxZ - tree.minZ)) {
    throw new RangeError('Geometry has an unrepresentable XZ extent');
  }
  for (const triangle of triangles) validateHeightfield(tree, triangle);
  return function heightAt(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) throw new RangeError('heightAt requires finite x and z');
    const triangle = findTriangle(tree, x, z);
    if (!triangle) throw new RangeError(`No terminal-ground triangle covers (${x}, ${z})`);
    const height = interpolate(triangle, x, z);
    if (!Number.isFinite(height)) throw new RangeError('Interpolated terminal-ground height is not finite');
    return height;
  };
}
