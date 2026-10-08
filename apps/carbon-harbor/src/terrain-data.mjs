import { refineTriangulation } from './mesh-topology.mjs';
import { portRelief } from './spatial-geometry.mjs';
import { WATER_LEVEL } from './vessel-contract.mjs';
import { eased } from './motion.mjs';

export function coastDistanceField(polygons, band = 1.3) {
  const cells = new Map(), key = (x, y) => `${x}:${y}`;
  for (const polygon of polygons) for (const ring of polygon) for (let index = 0; index < ring.length; index++) {
    const a = ring[index], b = ring[(index + 1) % ring.length];
    const segment = [2 * (a[0] - 15), 2 * (a[1] - 36), 2 * (b[0] - 15), 2 * (b[1] - 36)];
    const [ax, ay, bx, by] = segment;
    for (let x = Math.floor((Math.min(ax, bx) - band) / band); x <= Math.floor((Math.max(ax, bx) + band) / band); x++) {
      for (let y = Math.floor((Math.min(ay, by) - band) / band); y <= Math.floor((Math.max(ay, by) + band) / band); y++) {
        const id = key(x, y); if (!cells.has(id)) cells.set(id, []); cells.get(id).push(segment);
      }
    }
  }
  return ([x, y]) => {
    let squared = band * band;
    for (const [ax, ay, bx, by] of cells.get(key(Math.floor(x / band), Math.floor(y / band))) ?? []) {
      const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
      const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
      squared = Math.min(squared, (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2);
    }
    return Math.sqrt(squared);
  };
}

export function buildTerrainData(polygons, placements, triangulate, shorelineFactor = () => 1) {
  const positions = [], indices = [], coast = [];
  const distanceToCoast = coastDistanceField(polygons);
  for (const polygon of polygons) {
    const base = triangulate(polygon);
    const refined = refineTriangulation(base.points, base.indices, ([x, north]) => {
      const height = portRelief(x / 2 + 15, north / 2 + 36, placements);
      // A fixed 42km ramp erased coastal ranges and rounded every headland alike.
      // Low plains keep a broad beach; actual high relief can reach a steep coast.
      const coastalWidth = .4 + .35 * Math.exp(-height * 4);
      return height * eased(Math.min(1, distanceToCoast([x, north]) / coastalWidth)) * shorelineFactor(x, -north);
    });
    const offset = positions.length / 3;
    refined.vertices.forEach(([x, north], index) => positions.push(x, refined.heights[index], -north));
    for (const index of refined.indices) indices.push(index + offset);
    for (const [a, b] of refined.boundaries) {
      const [ax, an] = refined.vertices[a], [bx, bn] = refined.vertices[b], ay = refined.heights[a], by = refined.heights[b];
      // The coast ramp already meets the sea. Do not allocate zero-area skirts
      // (or sub-precision slivers) whose normals cannot represent a real face.
      if (ay > WATER_LEVEL + 1e-8) coast.push(ax, ay, -an, bx, by, -bn, ax, WATER_LEVEL, -an);
      if (by > WATER_LEVEL + 1e-8) coast.push(bx, by, -bn, bx, WATER_LEVEL, -bn, ax, WATER_LEVEL, -an);
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), coast: new Float32Array(coast) };
}

const MAGIC = 0x54485243, HEADER_BYTES = 32;
export function encodeTerrain(data) {
  const { positions, indices, coast } = data, buffer = new ArrayBuffer(HEADER_BYTES + (positions.length + indices.length + coast.length) * 4);
  new Uint32Array(buffer, 0, 8).set([MAGIC, 1, positions.length, indices.length, coast.length, 0, 0, 0]);
  let offset = HEADER_BYTES;
  new Float32Array(buffer, offset, positions.length).set(positions); offset += positions.byteLength;
  new Uint32Array(buffer, offset, indices.length).set(indices); offset += indices.byteLength;
  new Float32Array(buffer, offset, coast.length).set(coast);
  decodeTerrain(buffer);
  return buffer;
}

export function decodeTerrain(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < HEADER_BYTES || buffer.byteLength % 4) throw new Error('Invalid terrain binary length');
  const [magic, version, positionsCount, indicesCount, coastCount, ...reserved] = new Uint32Array(buffer, 0, 8);
  if (magic !== MAGIC || version !== 1 || reserved.some(value => value !== 0)) throw new Error('Unsupported terrain binary schema');
  if (!positionsCount || !indicesCount || positionsCount % 3 || indicesCount % 3 || coastCount % 9 ||
    positionsCount > 6000000 || indicesCount > 6000000 || coastCount > 6000000 ||
    buffer.byteLength !== HEADER_BYTES + (positionsCount + indicesCount + coastCount) * 4) throw new Error('Invalid terrain binary counts');
  let offset = HEADER_BYTES;
  const positions = new Float32Array(buffer, offset, positionsCount); offset += positions.byteLength;
  const indices = new Uint32Array(buffer, offset, indicesCount); offset += indices.byteLength;
  const coast = new Float32Array(buffer, offset, coastCount);
  for (let index = 0; index < positions.length; index++) {
    if (!Number.isFinite(positions[index]) || index % 3 === 1 && (positions[index] < WATER_LEVEL || positions[index] > 2)) throw new Error('Invalid terrain vertex');
  }
  if (indices.some(index => index >= positionsCount / 3) ||
    coast.some((value, index) => !Number.isFinite(value) || index % 3 === 1 && (value < WATER_LEVEL || value > 2))) throw new Error('Invalid terrain topology');
  return { positions, indices, coast };
}
