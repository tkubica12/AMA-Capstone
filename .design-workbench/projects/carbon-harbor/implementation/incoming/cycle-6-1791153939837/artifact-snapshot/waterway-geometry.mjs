import { coastDistanceField } from './terrain-data.mjs';
import { eased } from './motion.mjs';

const cross = (a, b, p) => (b[0] - a[0]) * (p[2] - a[2]) - (b[2] - a[2]) * (p[0] - a[0]);
const bounds = points => [
  Math.min(...points.map(point => point[0])), Math.max(...points.map(point => point[0])),
  Math.min(...points.map(point => point[2])), Math.max(...points.map(point => point[2])),
];
const overlaps = (a, b) => a[0] <= b[1] && a[1] >= b[0] && a[2] <= b[3] && a[3] >= b[2];
function split(polygon, a, b) {
  const inside = [], outside = [];
  for (let i = 0; i < polygon.length; i++) {
    const p = polygon[i], q = polygon[(i + 1) % polygon.length], dp = cross(a, b, p), dq = cross(a, b, q);
    (dp >= 0 ? inside : outside).push(p);
    if ((dp >= 0) !== (dq >= 0)) {
      const t = dp / (dp - dq), intersection = p.map((value, index) => value + t * (q[index] - value));
      inside.push(intersection); outside.push(intersection);
    }
  }
  return { inside, outside };
}
function subtract(polygon, mask) {
  const result = [];
  let remainder = polygon;
  for (let i = 0; i < mask.length && remainder.length >= 3; i++) {
    const parts = split(remainder, mask[i], mask[(i + 1) % mask.length]);
    if (parts.outside.length >= 3) result.push(parts.outside);
    remainder = parts.inside;
  }
  return result;
}
export const waterwayPoint = ([lon, lat]) => [2 * (lon - 15), 0, -2 * (lat - 36)];
export function waterwayShoreFactor(masks) {
  const distance = coastDistanceField(masks.map(mask => [mask.points.map(([x, , z]) => [x / 2 + 15, -z / 2 + 36])]), .12);
  return (x, z) => eased(Math.min(1, distance([x, -z]) / .09));
}

export function waterwayMasks(waterways, triangulate) {
  const masks = [];
  for (const polygon of waterways.lakes) {
    const geometry = triangulate(polygon);
    for (let i = 0; i < geometry.indices.length; i += 3) {
      const triangle = Array.from(geometry.indices.slice(i, i + 3), index => {
        const [x, north] = geometry.points[index]; return [x, 0, -north];
      });
      if (cross(triangle[0], triangle[1], triangle[2]) < 0) triangle.reverse();
      masks.push(triangle);
    }
  }
  for (const passage of waterways.passages) {
    if (!(passage.displayHalfWidth > 0) || passage.displayHalfWidth > .05) throw new Error('Invalid schematic waterway width');
    const points = passage.path.map(waterwayPoint);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i], b = points[i + 1], length = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (length < 1e-10) continue;
      const dx = -(b[2] - a[2]) / length * passage.displayHalfWidth;
      const dz = (b[0] - a[0]) / length * passage.displayHalfWidth;
      masks.push([[a[0] + dx, 0, a[2] + dz], [a[0] - dx, 0, a[2] - dz],
        [b[0] - dx, 0, b[2] - dz], [b[0] + dx, 0, b[2] + dz]]);
    }
  }
  return masks.map(points => ({ points, bounds: bounds(points) }));
}

function representableTriangles(positions, indices) {
  const point = id => positions.subarray(id * 3, id * 3 + 3);
  let triangles = [];
  for (let i = 0; i < indices.length; i += 3) triangles.push(indices.slice(i, i + 3));
  for (;;) {
    const collapsed = triangles.find(triangle => cross(...triangle.map(point)) === 0);
    if (!collapsed) break;
    const duplicate = collapsed.find((a, i) => collapsed.some((b, j) => j > i && positions[a * 3] === positions[b * 3] && positions[a * 3 + 2] === positions[b * 3 + 2]));
    if (duplicate !== undefined) {
      const coincident = collapsed.filter(id => positions[id * 3] === positions[duplicate * 3] && positions[id * 3 + 2] === positions[duplicate * 3 + 2]);
      const keep = Math.min(...coincident), remove = new Set(coincident.filter(id => id !== keep));
      // Contract only a rendered edge that has collapsed at the output precision;
      // unrelated nearby vertices and all source coordinates remain untouched.
      triangles = triangles.map(triangle => triangle.map(id => remove.has(id) ? keep : id)).filter(triangle => new Set(triangle).size === 3);
      continue;
    }
    const sides = collapsed.map((a, i) => {
      const b = collapsed[(i + 1) % 3];
      return { a, b, length: (positions[a * 3] - positions[b * 3]) ** 2 + (positions[a * 3 + 2] - positions[b * 3 + 2]) ** 2 };
    }).sort((a, b) => b.length - a.length);
    const { a, b } = sides[0], middle = collapsed.find(id => id !== a && id !== b);
    // A sub-ULP sliver can become a line in Float32. Preserve its middle
    // intersection on the opposite incident face before removing zero area.
    triangles = triangles.flatMap(triangle => {
      if (triangle === collapsed) return [];
      const side = triangle.findIndex((id, i) => id === a && triangle[(i + 1) % 3] === b || id === b && triangle[(i + 1) % 3] === a);
      if (side < 0) return [triangle];
      const start = triangle[side], end = triangle[(side + 1) % 3], opposite = triangle[(side + 2) % 3];
      return [[start, middle, opposite], [middle, end, opposite]];
    });
  }
  return new Uint32Array(triangles.flat());
}

export function subtractWaterways(data, masks) {
  const positions = Array.from(data.positions), indices = [], coast = [];
  const vertices = Array.from({ length: positions.length / 3 }, (_, id) => ({
    id, point: positions.slice(id * 3, id * 3 + 3), supports: new Set(),
  }));
  const addVertex = point => {
    const vertex = { id: positions.length / 3, point, supports: new Set() };
    positions.push(...point); return vertex;
  };
  const attach = (vertex, support) => { vertex.supports.add(support); support.points.add(vertex); };
  const commonSupport = (a, b) => [...a.supports].find(support => b.supports.has(support));
  const samePosition = (a, b) => Math.fround(a[0]) === Math.fround(b[0]) && Math.fround(a[2]) === Math.fround(b[2]);
  const originalEdges = new Map(), fragments = [];
  const lines = masks.map((mask, index) => ({
    ...mask, lines: mask.points.map((a, side) => ({ key: `${index}:${side}`, a, b: mask.points[(side + 1) % mask.points.length] })),
  }));
  const intersection = (p, q, line, clippingSupport) => {
    const support = commonSupport(p, q);
    if (!support) throw new Error('Clipping edge has no topological support');
    let vertex = support.cuts.get(line.key);
    if (!vertex) {
      // Intersections on a shared source edge use its original endpoints, not
      // independently shortened fragment edges from its two incident triangles.
      const a = support.original ? support.a.point : p.point, b = support.original ? support.b.point : q.point;
      const da = cross(line.a, line.b, a), db = cross(line.a, line.b, b), t = da / (da - db);
      const point = a.map((value, axis) => value + t * (b[axis] - value));
      vertex = [...support.points].find(candidate => samePosition(candidate.point, point)) ??
        [...clippingSupport.points].find(candidate => candidate.supports.has(support) && samePosition(candidate.point, point)) ?? addVertex(point);
      support.cuts.set(line.key, vertex);
    }
    attach(vertex, support); attach(vertex, clippingSupport);
    return vertex;
  };
  const splitFragment = (polygon, line, support) => {
    const inside = [], outside = [];
    const push = (array, vertex) => { if (array.at(-1) !== vertex) array.push(vertex); };
    for (let i = 0; i < polygon.length; i++) {
      const p = polygon[i], q = polygon[(i + 1) % polygon.length], dp = cross(line.a, line.b, p.point), dq = cross(line.a, line.b, q.point);
      if (dp === 0) attach(p, support);
      push(dp >= 0 ? inside : outside, p);
      if ((dp >= 0) !== (dq >= 0)) {
        const vertex = dp === 0 ? p : dq === 0 ? q : intersection(p, q, line, support);
        attach(vertex, support); push(inside, vertex); push(outside, vertex);
      }
    }
    for (const array of [inside, outside]) if (array.length > 1 && array[0] === array.at(-1)) array.pop();
    return { inside, outside };
  };
  const cut = triangle => {
    let pieces = [triangle];
    const triangleBounds = bounds(triangle), relevant = masks.filter(mask => overlaps(triangleBounds, mask.bounds));
    for (const mask of relevant) pieces = pieces.flatMap(piece => overlaps(bounds(piece), mask.bounds) ? subtract(piece, mask.points) : [piece]);
    return pieces;
  };
  for (let i = 0; i < data.indices.length; i += 3) {
    const triangle = Array.from(data.indices.slice(i, i + 3), index => vertices[index]);
    for (let side = 0; side < 3; side++) {
      const a = triangle[side], b = triangle[(side + 1) % 3], key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
      let support = originalEdges.get(key);
      if (!support) { support = { original: true, a, b, points: new Set(), cuts: new Map() }; originalEdges.set(key, support); }
      attach(a, support); attach(b, support);
    }
    let pieces = [triangle];
    const triangleBounds = bounds(triangle.map(vertex => vertex.point)), supports = new Map();
    for (const mask of lines.filter(mask => overlaps(triangleBounds, mask.bounds))) {
      pieces = pieces.flatMap(piece => {
        if (!overlaps(bounds(piece.map(vertex => vertex.point)), mask.bounds)) return [piece];
        const result = []; let remainder = piece;
        for (const line of mask.lines) {
          if (remainder.length < 3) break;
          if (!supports.has(line.key)) supports.set(line.key, { points: new Set(), cuts: new Map() });
          const parts = splitFragment(remainder, line, supports.get(line.key));
          if (parts.outside.length >= 3) result.push(parts.outside);
          remainder = parts.inside;
        }
        return result;
      });
    }
    fragments.push(...pieces);
  }
  // Delay triangulation until both sides of every source edge and every local
  // fragment support have contributed their cuts. Coordinate welding cannot
  // replace these missing edge-chain subdivisions.
  for (const polygon of fragments) {
    const boundary = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length], support = commonSupport(a, b);
      if (!support) throw new Error('Clipped boundary has no topological support');
      const dx = b.point[0] - a.point[0], dz = b.point[2] - a.point[2], squared = dx * dx + dz * dz;
      if (!squared) continue;
      const cuts = [...support.points].map(vertex => ({
        vertex, t: ((vertex.point[0] - a.point[0]) * dx + (vertex.point[2] - a.point[2]) * dz) / squared,
      })).filter(({ vertex, t }) => vertex !== a && vertex !== b && t > 0 && t < 1).sort((a, b) => a.t - b.t);
      boundary.push(a, ...cuts.map(cut => cut.vertex));
    }
    if (boundary.length < 3) continue;
    if (boundary.length === 3) indices.push(...boundary.map(vertex => vertex.id));
    else {
      // An interior fan preserves collinear boundary cuts, unlike a fan whose
      // anchor lies on that subdivided boundary.
      const center = addVertex([0, 1, 2].map(axis => boundary.reduce((sum, vertex) => sum + vertex.point[axis], 0) / boundary.length));
      for (let i = 0; i < boundary.length; i++) indices.push(center.id, boundary[i].id, boundary[(i + 1) % boundary.length].id);
    }
  }
  for (let i = 0; i < data.coast.length; i += 9) {
    const triangle = [0, 3, 6].map(offset => Array.from(data.coast.slice(i + offset, i + offset + 3)));
    for (const polygon of cut(triangle)) for (let j = 1; j < polygon.length - 1; j++) coast.push(...polygon[0], ...polygon[j], ...polygon[j + 1]);
  }
  const renderedPositions = new Float32Array(positions);
  return { positions: renderedPositions, indices: representableTriangles(renderedPositions, indices), coast: new Float32Array(coast) };
}
