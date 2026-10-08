import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { buildTerrainData, encodeTerrain, decodeTerrain, coastDistanceField } from '../src/terrain-data.mjs';
import { waterwayMasks, waterwayShoreFactor, subtractWaterways } from '../src/waterway-geometry.mjs';
import { portPlacement, containsLand } from '../src/spatial-geometry.mjs';
import { boundaryEdges } from '../src/mesh-topology.mjs';
import { WATER_LEVEL } from '../src/vessel-contract.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const worldSource = readFileSync(new URL('../src/world.mjs', import.meta.url), 'utf8');
const json = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const triangulate = polygon => {
  const shape = new THREE.Shape(polygon[0].map(([lon, lat]) => new THREE.Vector2(2 * (lon - 15), 2 * (lat - 36))));
  for (const hole of polygon.slice(1)) {
    shape.holes.push(new THREE.Path(hole.map(([lon, lat]) => new THREE.Vector2(2 * (lon - 15), 2 * (lat - 36)))));
  }
  const geometry = new THREE.ShapeGeometry(shape), positions = geometry.attributes.position;
  const result = { points: Array.from({ length: positions.count }, (_, index) =>
    [positions.getX(index), positions.getY(index)]), indices: geometry.index.array.slice() };
  geometry.dispose();
  return result;
};

test('regional terrain receives port shadows but does not submit a continental self-shadow caster', () => {
  const body = worldSource.match(/function terrain\(data, detail\) \{([\s\S]*?)\n\}/)?.[1];
  assert.ok(body);
  assert.match(body, /mesh\.receiveShadow = true; mesh\.castShadow = false;/);
  assert.doesNotMatch(body, /mesh\.castShadow = true/);
  assert.match(worldSource, /this\.sea = ocean\(3, \{ regional: true, detail \}\)/,
    'Keep the already useful regional water finish; optional detail only adds depth colour.');
});

test('regional candidate retains all geographic boundaries, marine openings and existing geometry budget', t => {
  const land = json('../data/land.json'), waterways = json('../data/waterways.json');
  const scene = json('../../../.design-workbench/projects/carbon-harbor/scene/scene.json');
  const placements = scene.ports.map(port => portPlacement(port, land.polygons));
  const masks = waterwayMasks(waterways, triangulate), started = performance.now();
  const pre = buildTerrainData(land.polygons, placements, triangulate, waterwayShoreFactor(masks));
  const data = subtractWaterways(pre, masks), binary = encodeTerrain(data);
  t.diagnostic(`Measured ${data.positions.length / 3} vertices, ${data.indices.length / 3} triangles, ${binary.byteLength} binary bytes.`);
  assert.deepEqual(decodeTerrain(binary).positions, data.positions);
  assert.ok(data.positions.length / 3 <= 258546, 'Do not grow the reviewed baseline vertex allocation.');
  assert.ok(data.indices.length / 3 <= 504365, 'Do not grow the reviewed baseline triangle allocation.');
  assert.ok(binary.byteLength <= 9949268, 'No binary budget inflation.');
  assert.equal(pre.coast.length, 0,
    'The sea-level coastal ramp needs no zero-area wall faces or undefined skirt normals.');
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal, used = new Set(data.indices);
  for (const id of used) {
    const normal = [normals.getX(id), normals.getY(id), normals.getZ(id)];
    assert.ok(normal.every(Number.isFinite));
    assert.ok(Math.abs(Math.hypot(...normal) - 1) < 1e-6);
    assert.ok(normal[1] > 0, 'Heightfield normals stay in the upper hemisphere.');
  }
  const coast = coastDistanceField(land.polygons);
  for (const [a, b] of boundaryEdges(pre.indices)) {
    for (const id of [a, b]) {
      assert.ok(coast([pre.positions[id * 3], -pre.positions[id * 3 + 2]]) < 2e-5);
      assert.ok(Math.abs(pre.positions[id * 3 + 1] - WATER_LEVEL) < 1e-8,
        'Retained source coast meets the unchanged water plane.');
    }
  }
  for (const placement of placements) {
    assert.deepEqual(placement.anchor, scene.ports.find(port => port.id === placement.portId).longitudeLatitude);
    assert.ok(placement.waterPoints.every(point => !containsLand(land.polygons, point)));
  }
  let disposed = 0; geometry.addEventListener('dispose', () => disposed++); geometry.dispose();
  assert.equal(disposed, 1);
  t.diagnostic(JSON.stringify({
    vertices: data.positions.length / 3, triangles: data.indices.length / 3,
    coastTriangles: data.coast.length / 9, binaryBytes: binary.byteLength,
    geometryBytesWithNormals: data.positions.byteLength * 2 + data.indices.byteLength + data.coast.byteLength * 2,
    cpuBuildMilliseconds: Math.round(performance.now() - started),
    baseline: { vertices: 258546, triangles: 504365, coastTriangles: 22064, binaryBytes: 9949268 },
    visualAcceptance: 'NOT_RUN'
  }));
});
