import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { refineTriangulation, boundaryEdges } from '../src/mesh-topology.mjs';
import { encodeTerrain, decodeTerrain, coastDistanceField, buildTerrainData } from '../src/terrain-data.mjs';
import { vesselOutline, VESSEL_BEVEL, VESSEL_BOUNDS, VESSEL_DRAFT, VESSEL_MODEL_SCALE, VESSEL_MODEL_LIFT, VESSEL_BOOTSTRIPE_Y, VESSEL_DETAIL_DECK_RISE, VESSEL_RECEIVING_HATCH, vesselWorkingFrame, WATER_LEVEL, clearsQuays } from '../src/vessel-contract.mjs';
import { portPlacement, portPoint, portRelief, containsLand } from '../src/spatial-geometry.mjs';
import { subtractWaterways, waterwayMasks, waterwayShoreFactor } from '../src/waterway-geometry.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url)), THREE = require('three');
const triangulate = polygon => {
  const shape = new THREE.Shape(polygon[0].map(([lon, lat]) => new THREE.Vector2(2 * (lon - 15), 2 * (lat - 36))));
  for (const hole of polygon.slice(1)) shape.holes.push(new THREE.Path(hole.map(([lon, lat]) => new THREE.Vector2(2 * (lon - 15), 2 * (lat - 36)))));
  const geometry = new THREE.ShapeGeometry(shape), positions = geometry.attributes.position;
  const result = { points: Array.from({ length: positions.count }, (_, index) => [positions.getX(index), positions.getY(index)]), indices: geometry.index.array.slice() };
  geometry.dispose(); return result;
};
const normalGeometry = data => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1)); geometry.computeVertexNormals();
  return geometry;
};
test('interior legalization repairs a curved skinny strip without relaxing refinement or moving its boundary', () => {
  const points = [], rows = [
    [-1, [-2, -1, 0, 1, 2]], [-.0001, [-2, -1, 0, 1, 2]],
    [.0001, [-2, -1.5, -.5, .5, 1.5, 2]], [1, [-2, -1, 0, 1, 2]],
  ].map(([y, xs]) => xs.map(x => { const id = points.length; points.push([x, y]); return id; }));
  const indices = [], height = ([x]) => .3 + .025 * x * x;
  for (let row = 0; row < rows.length - 1; row++) {
    const lower = rows[row], upper = rows[row + 1]; let a = 0, b = 0;
    while (a < lower.length - 1 || b < upper.length - 1) {
      if (b === upper.length - 1 || a < lower.length - 1 && points[lower[a + 1]][0] <= points[upper[b + 1]][0]) {
        indices.push(lower[a], lower[++a], upper[b]);
      } else indices.push(lower[a], upper[b + 1], upper[b++]);
    }
  }
  for (let i = indices.length - 3; i >= 0; i -= 3) {
    const [a, b, c] = indices.slice(i, i + 3);
    if ([a, b, c].every(id => Math.abs(points[id][1]) < .001)) {
      const midpoint = points.length;
      points.push([0, 1].map(axis => (points[a][axis] + points[b][axis] + points[c][axis]) / 3));
      indices.splice(i, 3, a, b, midpoint, b, c, midpoint, c, a, midpoint);
    }
  }
  const original = normalGeometry({ positions: new Float32Array(points.flatMap(([x, y]) => [x, height([x, y]), -y])), indices: new Uint32Array(indices) });
  assert.ok(original.attributes.normal.array.some((value, index) => index % 3 === 1 && value < .2), 'Fixture must expose the ill-conditioned normals');
  original.dispose();
  const refined = refineTriangulation(points, indices, height, 1.2, .018);
  assert.deepEqual(refined.vertices.slice(0, points.length), points);
  const geometry = normalGeometry({
    positions: new Float32Array(refined.vertices.flatMap(([x, y], index) => [x, refined.heights[index], -y])),
    indices: new Uint32Array(refined.indices),
  });
  let area = 0;
  for (let i = 0; i < refined.indices.length; i += 3) {
    const [a, b, c] = refined.indices.slice(i, i + 3).map(index => refined.vertices[index]);
    const signed = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    assert.ok(signed > 0); area += signed / 2;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1.2);
      assert.ok(Math.abs(height([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]) - (height(p) + height(q)) / 2) <= .018);
    }
  }
  assert.ok(Math.abs(area - 8) < 1e-10);
  for (const [a, b] of refined.boundaries) {
    const p = refined.vertices[a], q = refined.vertices[b];
    assert.ok([-2, 2].some(x => p[0] === x && q[0] === x) || [-1, 1].some(y => p[1] === y && q[1] === y));
  }
  refined.vertices.forEach(([x, y], index) => {
    if (Math.abs(x) < 1.9 && Math.abs(y) < .5) assert.ok(geometry.attributes.normal.getY(index) > .98, `Skinny strip normal at ${x},${y}`);
  });
  geometry.dispose();
});
test('clipping propagates shared-edge and sibling-fragment cuts before triangulation', () => {
  const data = { positions: new Float32Array([0, .2, 0, 4, .6, 0, 4, 1, 4, 0, .6, 4]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]), coast: new Float32Array() };
  const rectangle = (x, z, right, bottom) => ({
    points: [[x, 0, z], [right, 0, z], [right, 0, bottom], [x, 0, bottom]], bounds: [x, right, z, bottom],
  });
  const masks = [rectangle(1, .3, 2, 1.3), rectangle(1.5, .8, 2.5, 1.8)], clipped = subtractWaterways(data, masks);
  const vertices = Array.from({ length: clipped.positions.length / 3 }, (_, i) => Array.from(clipped.positions.slice(i * 3, i * 3 + 3)));
  const signed = (a, b, c) => (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
  const onSegment = (p, a, b) => Math.abs(signed(a, b, p)) < 1e-6 &&
    (p[0] - a[0]) * (p[0] - b[0]) + (p[2] - a[2]) * (p[2] - b[2]) <= 1e-10;
  const faces = []; let area = 0;
  for (let i = 0; i < clipped.indices.length; i += 3) {
    const ids = Array.from(clipped.indices.slice(i, i + 3)), triangle = ids.map(id => vertices[id]);
    assert.ok(signed(...triangle) > 0, 'Float32 output must preserve positive winding'); area += signed(...triangle) / 2; faces.push(triangle);
    for (let side = 0; side < 3; side++) {
      const a = ids[side], b = ids[(side + 1) % 3];
      for (const id of new Set(clipped.indices)) {
        if (id !== a && id !== b) assert.ok(!onSegment(vertices[id], vertices[a], vertices[b]), `Unpropagated vertex ${id} on ${a}:${b}`);
      }
    }
  }
  assert.ok(Math.abs(area - 14.25) < 1e-6);
  for (const [a, b] of boundaryEdges(clipped.indices)) {
    const mid = vertices[a].map((value, axis) => (value + vertices[b][axis]) / 2);
    assert.ok([0, 4].some(value => Math.abs(mid[0] - value) < 1e-6 || Math.abs(mid[2] - value) < 1e-6) ||
      masks.some(mask => mask.points.some((p, i) => onSegment(mid, p, mask.points[(i + 1) % mask.points.length]))), 'Interior edge chain is open');
  }
  for (let x = .137; x < 4; x += .173) for (let z = .193; z < 4; z += .181) {
    const point = [x, 0, z], count = faces.filter(([a, b, c]) => signed(a, b, point) > 0 && signed(b, c, point) > 0 && signed(c, a, point) > 0).length;
    const water = masks.some(({ bounds: [left, right, top, bottom] }) => x > left && x < right && z > top && z < bottom);
    assert.equal(count, water ? 0 : 1, `Coverage multiplicity at ${x},${z}`);
  }
});
test('legalization rejects non-convex flips and diagonals that violate the existing height error', () => {
  const points = [[0, 0], [2, 0], [1.9, .2], [0, 2]], indices = [0, 1, 3, 1, 2, 3];
  assert.notDeepEqual(refineTriangulation(points, indices, () => 0, 3).indices, indices, 'The flat quadrilateral should benefit from a flip');
  const height = ([x, y]) => Math.hypot(x - .95, y - .1) < .01 ? .1 : 0;
  assert.deepEqual(refineTriangulation(points, indices, height, 3, .018).indices, indices, 'The replacement midpoint exceeds the unchanged error bound');
  const concave = [[0, 0], [1, 0], [.2, .2], [0, 1]], concaveIndices = [0, 1, 2, 0, 2, 3];
  assert.deepEqual(refineTriangulation(concave, concaveIndices, () => 0, 2).indices, concaveIndices);
  assert.deepEqual(boundaryEdges(refineTriangulation(points, indices, () => 0, 3).indices).map(edge => edge.slice().sort().join(':')).sort(),
    boundaryEdges(indices).map(edge => edge.slice().sort().join(':')).sort());
});
test('pinned height field fixes the diagnosed normals and clips without interior edge breaks or Float32 slivers', async () => {
  const scene = JSON.parse(await readFile(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url)));
  const land = JSON.parse(await readFile(new URL('../data/land.json', import.meta.url)));
  const waterways = JSON.parse(await readFile(new URL('../data/waterways.json', import.meta.url)));
  const placements = scene.ports.map(port => portPlacement(port, land.polygons)), masks = waterwayMasks(waterways, triangulate);
  const pre = buildTerrainData(land.polygons, placements, triangulate, waterwayShoreFactor(masks)), clipped = subtractWaterways(pre, masks);
  const geometry = normalGeometry(clipped);
  for (const [x, z] of [[34.11446762084961, 12.846662521362305], [25.764965057373047, 10.471779823303223]]) {
    const index = Array.from({ length: clipped.positions.length / 3 }, (_, index) => index).find(index =>
      Math.abs(clipped.positions[index * 3] - x) < 1e-6 && Math.abs(clipped.positions[index * 3 + 2] - z) < 1e-6);
    assert.notEqual(index, undefined, 'Diagnosed vertex must be retained');
    assert.ok(geometry.attributes.normal.getY(index) > .98, `Diagnosed normal at ${x},${z}`);
  }
  geometry.dispose();
  const positions = clipped.positions, point = id => Array.from(positions.slice(id * 3, id * 3 + 3));
  for (let i = 0; i < clipped.indices.length; i += 3) {
    const [a, b, c] = Array.from(clipped.indices.slice(i, i + 3), point);
    assert.ok((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0, 'No inverted or zero-area rendered triangles');
  }
  const distanceToCoast = coastDistanceField(land.polygons);
  const segments = masks.flatMap(mask => mask.points.map((a, index) => [a, mask.points[(index + 1) % mask.points.length]]));
  const segmentDistance = (p, a, b) => {
    const dx = b[0] - a[0], dz = b[2] - a[2], length = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / length));
    return Math.hypot(p[0] - a[0] - t * dx, p[2] - a[2] - t * dz);
  };
  for (const [a, b] of boundaryEdges(clipped.indices)) {
    const p = point(a), q = point(b), middle = p.map((value, axis) => (value + q[axis]) / 2);
    assert.ok(distanceToCoast([middle[0], -middle[2]]) < 2e-5 || segments.some(([a, b]) => segmentDistance(middle, a, b) < 2e-5),
      `Interior boundary away from source coast/masks: ${middle}`);
  }
  decodeTerrain(encodeTerrain(clipped));
});
test('waterway subtraction removes actual mesh coverage, preserves surrounding land and opens a continuous channel', () => {
  const data = { positions: new Float32Array([-2, .5, -2, 2, .5, -2, 2, .5, 2, -2, .5, 2]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]), coast: new Float32Array() };
  const masks = waterwayMasks({ lakes: [], passages: [{ path: [[15, 35], [15, 37]], displayHalfWidth: .05 }] }, () => { throw new Error('No lake triangulation needed'); });
  const clipped = subtractWaterways(data, masks);
  let area = 0;
  for (let i = 0; i < clipped.indices.length; i += 3) {
    const [a, b, c] = Array.from(clipped.indices.slice(i, i + 3), index => Array.from(clipped.positions.slice(index * 3, index * 3 + 3)));
    const signed = ((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2;
    assert.ok(signed > 0); area += signed;
    const centroidX = (a[0] + b[0] + c[0]) / 3;
    assert.ok(Math.abs(centroidX) >= .05 - 1e-6);
  }
  assert.ok(Math.abs(area - 15.6) < 1e-6);
  assert.ok(clipped.positions.every(Number.isFinite));
  decodeTerrain(encodeTerrain(clipped));
  const lakeMasks = waterwayMasks({ lakes: [[[[15, 36], [15.5, 36], [15, 36.5]]]], passages: [] },
    () => ({ points: [[0, 0], [1, 0], [0, 1]], indices: new Uint16Array([0, 1, 2]) }));
  assert.deepEqual(lakeMasks[0].bounds.map(value => value || 0), [0, 1, -1, 0]);
  assert.ok(subtractWaterways(data, lakeMasks).indices.length > 0);
  assert.throws(() => waterwayMasks({ lakes: [], passages: [{ path: [], displayHalfWidth: 1 }] }, () => {}), /width/);
});
test('illustrative relief meets water continuously without moving polygon coastlines', () => {
  const polygon = [[[15, 36], [17, 36], [17, 38], [15, 38]]], distance = coastDistanceField([polygon]);
  assert.equal(distance([0, 1]), 0); assert.equal(distance([2, 2]), 1.3); assert.equal(distance([.25, 1]), .25);
  const data = buildTerrainData([polygon], [], () => ({ points: [[0, 0], [4, 0], [4, 4], [0, 4]], indices: [0, 1, 2, 0, 2, 3] }));
  assert.ok(data.positions.some((value, index) => index % 3 === 1 && value > 0));
  for (let index = 0; index < data.positions.length; index += 3) {
    const x = data.positions[index], z = data.positions[index + 2], y = data.positions[index + 1];
    if (x === 0 || x === 4 || z === 0 || z === -4) assert.equal(y, WATER_LEVEL);
  }
});
test('precomputed terrain round-trips without copying and rejects corrupt geometry', () => {
  const data = { positions: new Float32Array([0, .2, 0, 1, .2, 0, 0, .2, 1]), indices: new Uint32Array([0, 1, 2]), coast: new Float32Array() };
  const buffer = encodeTerrain(data), decoded = decodeTerrain(buffer);
  assert.deepEqual(decoded.positions, data.positions); assert.deepEqual(decoded.indices, data.indices); assert.equal(decoded.positions.buffer, buffer);
  assert.throws(() => decodeTerrain(buffer.slice(0, -4)), /counts/);
  const version = buffer.slice(0); new Uint32Array(version)[1] = 2;
  assert.throws(() => decodeTerrain(version), /schema/);
  const invalidVertex = buffer.slice(0); new Float32Array(invalidVertex, 32)[1] = NaN;
  assert.throws(() => decodeTerrain(invalidVertex), /vertex/);
  const invalidIndex = buffer.slice(0); new Uint32Array(invalidIndex, 32 + data.positions.byteLength)[0] = 10;
  assert.throws(() => decodeTerrain(invalidIndex), /topology/);
});
test('detailed working frame moves deck, receiving and mooring together without changing coarse compatibility', () => {
  const coarse = vesselWorkingFrame(false), detailed = vesselWorkingFrame(true);
  assert.equal(VESSEL_DETAIL_DECK_RISE, .13);
  assert.deepEqual(coarse, { rise: 0, deckY: .298, receivingHatch: [0, .364, -.03], mooringY: .35 });
  assert.equal(detailed.rise, .13);
  assert.ok(Math.abs(detailed.deckY - .428) < 1e-12);
  assert.ok(Math.abs(detailed.mooringY - .48) < 1e-12);
  assert.ok(Math.abs(detailed.receivingHatch[1] - .494) < 1e-12);
  assert.equal(detailed.receivingHatch[0], 0); assert.equal(detailed.receivingHatch[2], -.03);
  for (const detail of [false, true]) {
    const frame = vesselWorkingFrame(detail);
    assert.equal(vesselWorkingFrame(detail), frame);
    assert.ok(Object.isFrozen(frame)); assert.ok(Object.isFrozen(frame.receivingHatch));
    assert.throws(() => { frame.deckY = 1; }, TypeError);
    assert.throws(() => { frame.receivingHatch[1] = 1; }, TypeError);
  }
  assert.deepEqual(VESSEL_RECEIVING_HATCH, coarse.receivingHatch);
  assert.notEqual(VESSEL_RECEIVING_HATCH, coarse.receivingHatch);
});
test('actual beveled hull is forward-facing, immersed and inside the shared clearance bounds', async () => {
  const shape = new THREE.Shape(vesselOutline().map(point => new THREE.Vector2(...point)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .22, bevelEnabled: true, bevelSize: VESSEL_BEVEL, bevelThickness: .045, bevelSegments: 2, steps: 1 });
  geometry.rotateX(-Math.PI / 2); geometry.rotateY(Math.PI);
  const stripe = geometry.clone();
  stripe.scale(1.008, .22, 1.008); stripe.translate(0, VESSEL_BOOTSTRIPE_Y, 0);
  stripe.scale(...VESSEL_MODEL_SCALE); stripe.translate(0, VESSEL_MODEL_LIFT, 0);
  const stripePositions = stripe.getAttribute('position'), stripeVertices = Array.from({ length: stripePositions.count }, (_, index) =>
    [stripePositions.getX(index), stripePositions.getY(index), stripePositions.getZ(index)]);
  assert.ok(Math.min(...stripeVertices.map(point => point[1])) - VESSEL_DRAFT < WATER_LEVEL);
  assert.ok(Math.max(...stripeVertices.map(point => point[1])) - VESSEL_DRAFT > WATER_LEVEL);
  geometry.scale(...VESSEL_MODEL_SCALE); geometry.translate(0, VESSEL_MODEL_LIFT, 0);
  const positions = geometry.getAttribute('position'), vertices = Array.from({ length: positions.count }, (_, index) =>
    [positions.getX(index), positions.getY(index), positions.getZ(index)]);
  assert.ok(Math.max(...vertices.map(point => point[2])) > 1.2);
  assert.ok(Math.min(...vertices.map(point => point[1])) - VESSEL_DRAFT < WATER_LEVEL);
  assert.ok(Math.max(...vertices.map(point => point[1])) - VESSEL_DRAFT > WATER_LEVEL);
  for (const [x, , z] of [...vertices, ...stripeVertices]) {
    assert.ok(x >= VESSEL_BOUNDS.left && x <= VESSEL_BOUNDS.right);
    assert.ok(z >= VESSEL_BOUNDS.stern && z <= VESSEL_BOUNDS.bow);
  }
  const scene = JSON.parse(await readFile(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url)));
  const land = JSON.parse(await readFile(new URL('../data/land.json', import.meta.url)));
  for (const port of scene.ports) {
    const placement = portPlacement(port, land.polygons);
    assert.ok(clearsQuays(placement.boatRotation, placement.berth));
    for (const [x, , z] of [...vertices, ...stripeVertices]) {
      const local = [placement.berth[0] + Math.cos(placement.boatRotation) * x + Math.sin(placement.boatRotation) * z,
        placement.berth[1] - Math.sin(placement.boatRotation) * x + Math.cos(placement.boatRotation) * z];
      assert.ok(!containsLand(land.polygons, portPoint(port, placement, local)), `${port.id} actual hull intersects land`);
    }
  }
  assert.equal(clearsQuays(0, [0, 1.88]), false);
  geometry.dispose(); stripe.dispose();
});
test('adaptive terrain shares edge chains, preserves winding and area, and closes only the original boundary', () => {
  const refined = refineTriangulation([[0, 0], [4, 0], [4, 3], [0, 3]], [0, 1, 2, 0, 2, 3],
    ([x, y]) => .5 + .2 * Math.sin(x * 2) * Math.cos(y), .8, .015);
  let area = 0;
  for (let index = 0; index < refined.indices.length; index += 3) {
    const [a, b, c] = refined.indices.slice(index, index + 3).map(id => refined.vertices[id]);
    const signed = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    assert.ok(signed > 0); area += signed;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) <= .800001);
  }
  assert.ok(Math.abs(area - 12) < 1e-10);
  for (const [a, b] of refined.boundaries) {
    const p = refined.vertices[a], q = refined.vertices[b];
    assert.ok([0, 4].some(x => p[0] === x && q[0] === x) || [0, 3].some(y => p[1] === y && q[1] === y), 'Interior crack becomes a coastline');
  }
  assert.equal(new Set(refined.vertices.map(point => point.join(','))).size, refined.vertices.length);
  assert.ok(refined.heights.every(height => height >= 0 && height <= 2));
});
test('all pinned polygons including coastline slivers refine with shared topology and bounded relief', async () => {
  const scene = JSON.parse(await readFile(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url)));
  const land = JSON.parse(await readFile(new URL('../data/land.json', import.meta.url)));
  const placements = scene.ports.map(port => portPlacement(port, land.polygons));
  let triangles = 0;
  for (const polygon of land.polygons) {
    const shape = new THREE.Shape(polygon[0].map(([lon, lat]) => new THREE.Vector2(2 * (lon - 15), 2 * (lat - 36))));
    for (const hole of polygon.slice(1)) shape.holes.push(new THREE.Path(hole.map(([lon, lat]) => new THREE.Vector2(2 * (lon - 15), 2 * (lat - 36)))));
    const base = new THREE.ShapeGeometry(shape), positions = base.attributes.position;
    const refined = refineTriangulation(Array.from({ length: positions.count }, (_, index) => [positions.getX(index), positions.getY(index)]),
      base.index.array, ([x, north]) => portRelief(x / 2 + 15, north / 2 + 36, placements));
    assert.ok(refined.heights.every(value => value >= 0 && value <= 2));
    assert.ok(refined.boundaries.length > 0); triangles += refined.indices.length / 3;
    const signed = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let baseArea = 0, refinedArea = 0;
    for (let i = 0; i < base.index.count; i += 3) {
      baseArea += signed(...Array.from(base.index.array.slice(i, i + 3), id => [positions.getX(id), positions.getY(id)])) / 2;
    }
    const checked = new Set();
    for (let i = 0; i < refined.indices.length; i += 3) {
      const ids = refined.indices.slice(i, i + 3), area = signed(...ids.map(id => refined.vertices[id])) / 2;
      assert.ok(area > 0); refinedArea += area;
      for (let side = 0; side < 3; side++) {
        const a = ids[side], b = ids[(side + 1) % 3], key = a < b ? `${a}:${b}` : `${b}:${a}`;
        if (checked.has(key)) continue;
        checked.add(key);
        const p = refined.vertices[a], q = refined.vertices[b];
        assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) <= 1.2);
        const height = portRelief((p[0] + q[0]) / 4 + 15, (p[1] + q[1]) / 4 + 36, placements);
        assert.ok(Math.abs(height - (refined.heights[a] + refined.heights[b]) / 2) <= .018);
      }
    }
    assert.ok(Math.abs(baseArea - refinedArea) <= Math.max(1, Math.abs(baseArea)) * 1e-10);
    base.dispose();
  }
  assert.ok(triangles >= 20000 && triangles < 1000000);
});
