import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { terminalLandscapeBands } from '../src/terminal-landscape-bands.mjs';
import { noise } from '../src/motion.mjs';
import { createTerminalGroundSampler } from '../src/terminal-ground-sampler.mjs';
import { terminalLandform } from '../src/terminal-landform.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const EPSILON = .000021;
const flat = () => .125;
const worldVertices = (group, mesh) => {
  group.updateMatrixWorld(true);
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, index) =>
    new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, index).applyMatrix4(mesh.matrixWorld));
};
const resources = group => group.children.flatMap(mesh => [mesh.geometry, mesh.material]);
const fingerprint = group => group.children.map(mesh => ({
  name: mesh.name, position: [...mesh.geometry.attributes.position.array],
  normal: [...mesh.geometry.attributes.normal.array], color: [...mesh.geometry.attributes.color.array],
}));
const terminalHeight = (x, z) => .11 + THREE.MathUtils.smoothstep(-z, 4.3, 11) *
  (.24 + Math.pow(Math.abs(noise(x * .29, z * .26)), 1.25) * 1.5);

function actualTerminalSurface(dry) {
  // Execute the current consumer's exact CPU mesh block, not a second analytic
  // approximation or a hand-reconstructed grid diagonal.
  const districtSource = readFileSync(new URL('../src/coastal-district.mjs', import.meta.url), 'utf8');
  const districtBlock = districtSource.slice(districtSource.indexOf('const lots = ['),
    districtSource.indexOf('export function coastalDistrict()')).replaceAll('export function', 'function');
  assert.ok(districtBlock.includes('function districtLandscapeExclusions()'));
  const { districtShore, districtGrade, districtLandscapeExclusions } = Function('THREE', 'noise',
    `${districtBlock}\nreturn {districtShore,districtGrade,districtLandscapeExclusions};`)(THREE, noise);
  const source = readFileSync(new URL('../src/terminal-ground.mjs', import.meta.url), 'utf8');
  assert.ok(source.includes("import { terminalLandform } from './terminal-landform.mjs';"));
  const meshStart = source.indexOf('const geometry = terminalLandform(');
  const meshEnd = source.indexOf('const land = new THREE.Mesh(geometry, ground)', meshStart);
  const exclusionsStart = source.indexOf('const excludedRects = [', meshEnd);
  const exclusionsEnd = source.indexOf('];', exclusionsStart) + 2;
  assert.ok(meshStart > 0 && meshEnd > meshStart && exclusionsStart > meshEnd && exclusionsEnd > exclusionsStart);
  const result = Function('THREE', 'noise', 'districtShore', 'districtGrade', 'districtLandscapeExclusions', 'dry', 'terminalLandform', 'portId',
    `${source.slice(meshStart, meshEnd)}\n${source.slice(exclusionsStart, exclusionsEnd)}\nreturn {geometry,excludedRects};`)(
    THREE, noise, districtShore, districtGrade, districtLandscapeExclusions, dry, terminalLandform,
    dry ? 'port-ain-sokhna' : 'port-tangier');
  return { ...result, heightAt: createTerminalGroundSampler(result.geometry) };
}

function triangulatedTerminalHeight(x, z) {
  const gridX = (x + 20) * 3, gridZ = (z + 30.6) * 3;
  const ix = Math.floor(gridX), iz = Math.floor(gridZ), u = gridX - ix, v = gridZ - iz;
  const a = terminalHeight(ix / 3 - 20, iz / 3 - 30.6);
  const b = terminalHeight((ix + 1) / 3 - 20, iz / 3 - 30.6);
  const c = terminalHeight(ix / 3 - 20, (iz + 1) / 3 - 30.6);
  const d = terminalHeight((ix + 1) / 3 - 20, (iz + 1) / 3 - 30.6);
  return u + v <= 1 ? a * (1 - u - v) + b * u + c * v :
    b * (1 - v) + c * (1 - u) + d * (u + v - 1);
}

function validateBoundaries(group, heightAt) {
  const edges = new Map();
  let exposedEdges = 0, maximumBoundaryError = 0;
  for (const mesh of group.children) {
    const points = worldVertices(group, mesh);
    for (let index = 0; index < points.length; index += 3) {
      for (let side = 0; side < 3; side++) {
        const a = points[index + side], b = points[index + (side + 1) % 3];
        const key = [a.toArray().join(','), b.toArray().join(',')].sort().join(':');
        const edge = edges.get(key) ?? { count: 0, a, b };
        edge.count++; edges.set(key, edge);
      }
    }
  }
  for (const { count, a, b } of edges.values()) {
    assert.ok(count === 1 || count === 2, 'no overlapping faces');
    if (count === 1) {
      exposedEdges++;
      for (const point of [a, b]) {
        const error = Math.abs(point.y - heightAt(point.x, point.z));
        maximumBoundaryError = Math.max(maximumBoundaryError, error);
        assert.ok(error <= .00002,
          'every exposed boundary is grounded; no hanging material seams or refinement cracks');
      }
    }
  }
  assert.ok(exposedEdges > 0, 'actual exposed-boundary grounding must not pass vacuously');
  return maximumBoundaryError;
}

function connectedOutcrops(group, bandIndex) {
  const vertices = new Map(), adjacent = new Map(), faces = [];
  const keyOf = point => `${point.x},${point.z}`;
  for (const mesh of group.children) {
    const points = worldVertices(group, mesh);
    for (let index = 0; index < points.length; index += 3) {
      if (mesh.geometry.attributes.bandIndex.getX(index) !== bandIndex) continue;
      const face = points.slice(index, index + 3), keys = face.map(keyOf);
      faces.push(face);
      keys.forEach((key, vertex) => {
        vertices.set(key, face[vertex]);
        if (!adjacent.has(key)) adjacent.set(key, new Set());
        keys.forEach(other => adjacent.get(key).add(other));
      });
    }
  }
  const membership = new Map(), outcrops = [];
  for (const start of vertices.keys()) {
    if (membership.has(start)) continue;
    const points = [], pending = [start], component = outcrops.length;
    while (pending.length) {
      const key = pending.pop();
      if (membership.has(key)) continue;
      membership.set(key, component); points.push(vertices.get(key));
      for (const neighbor of adjacent.get(key)) if (!membership.has(neighbor)) pending.push(neighbor);
    }
    outcrops.push({ points, area: 0 });
  }
  for (const [a, b, c] of faces)
    outcrops[membership.get(keyOf(a))].area +=
      ((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)) / 2;
  return outcrops;
}

function projectedArea(group) {
  let total = 0;
  for (const mesh of group.children) {
    const points = worldVertices(group, mesh);
    for (let index = 0; index < points.length; index += 3) {
      const [a, b, c] = points.slice(index, index + 3);
      total += ((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)) / 2;
    }
  }
  return total;
}

function validate(group, heightAt) {
  let triangles = 0, contacts = 0, raised = 0, reliefVolume = 0, maximumFaceError = 0;
  assert.equal(group.visible, true, 'relief is not hidden at group level');
  for (const mesh of group.children) {
    assert.equal(mesh.isMesh, true);
    assert.equal(mesh.isInstancedMesh, undefined);
    assert.equal(mesh.visible, true, 'relief is not hidden at mesh level');
    const geometry = mesh.geometry, points = worldVertices(group, mesh);
    assert.equal(geometry.index, null);
    assert.equal(points.length % 3, 0);
    assert.ok(points.length > 0, 'no empty placeholder meshes');
    assert.equal(geometry.drawRange.start, 0);
    assert.equal(geometry.drawRange.count, Infinity, 'all emitted faces remain enabled');
    triangles += points.length / 3;
    for (const attribute of Object.values(geometry.attributes))
      assert.ok(attribute.array.every(Number.isFinite));
    assert.ok(Number.isFinite(geometry.boundingSphere.radius));
    for (let index = 0; index < points.length; index++) {
      const point = points[index], normal = new THREE.Vector3().fromBufferAttribute(geometry.attributes.normal, index);
      assert.ok(point.x >= -19 && point.x <= 19 && point.z >= -24 && point.z <= -4.4);
      assert.ok(Math.abs(normal.length() - 1) < 2e-6, 'unit actual normal');
      assert.ok(normal.y > 0, 'outward upward winding, including steep terrain');
      const gap = point.y - heightAt(point.x, point.z);
      assert.ok(gap >= -EPSILON && gap <= .22, `grounded vertex, gap=${gap}`);
      assert.ok(Math.abs(gap - geometry.attributes.terrainRise.getX(index)) <= EPSILON,
        'terrainRise describes the actual world-space vertex');
      const bandIndex = geometry.attributes.bandIndex.getX(index);
      assert.ok(Number.isInteger(bandIndex) && bandIndex >= 0 && bandIndex < group.userData.bands.length);
      if (Math.abs(gap) < EPSILON) contacts++;
      if (gap > .025) raised++;
    }
    for (let index = 0; index < points.length; index += 3) {
      const [a, b, c] = points.slice(index, index + 3);
      assert.ok(b.clone().sub(a).cross(c.clone().sub(a)).length() > 0, 'nondegenerate actual triangle');
      const terrain = [a, b, c].map(point => heightAt(point.x, point.z));
      const faceArea = ((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)) / 2;
      reliefVolume += faceArea * (a.y + b.y + c.y - terrain.reduce((sum, value) => sum + value, 0)) / 3;
      for (const weights of [[.5, .5, 0], [0, .5, .5], [.5, 0, .5], [1 / 3, 1 / 3, 1 / 3]]) {
        const point = new THREE.Vector3().addScaledVector(a, weights[0]).addScaledVector(b, weights[1])
          .addScaledVector(c, weights[2]);
        const gap = point.y - heightAt(point.x, point.z);
        assert.ok(gap >= -.004 - EPSILON && gap <= .22 + EPSILON, `actual face probe ${gap}`);
        const faceError = Math.abs(terrain.reduce((sum, height, vertex) => sum + height * weights[vertex], 0) -
          heightAt(point.x, point.z));
        assert.ok(faceError <= .004, `actual sampled terrain-fit error ${faceError}`);
        maximumFaceError = Math.max(maximumFaceError, faceError);
      }
    }
  }
  assert.equal(triangles, group.userData.stats.triangles);
  assert.equal(group.children.length, group.userData.stats.drawObjects);
  assert.ok(triangles <= 12000);
  assert.ok(group.children.length <= 8);
  if (triangles) {
    assert.ok(contacts > 100, 'actual peripheral contact, not merely contact metadata');
    assert.ok(raised > 100, 'three-dimensional relief, not only painted planes');
  }
  return { triangles, contacts, reliefVolume, maximumFaceError };
}

function instrument(extra = {}) {
  const allocated = [], released = new Map();
  const tracked = Base => class extends Base {
    constructor(...args) {
      super(...args); allocated.push(this);
      this.addEventListener('dispose', () => released.set(this, (released.get(this) ?? 0) + 1));
    }
  };
  return {
    api: {
      ...THREE, Group: tracked(THREE.Group), BufferGeometry: tracked(THREE.BufferGeometry),
      MeshStandardMaterial: tracked(THREE.MeshStandardMaterial), ...extra,
    },
    allocated, released,
  };
}

// SAT checks triangle interiors/edges, not just whether a vertex is inside a rectangle.
function overlapsRectangle(points, rect) {
  const corners = [
    [rect.min[0], rect.min[1]], [rect.max[0], rect.min[1]],
    [rect.max[0], rect.max[1]], [rect.min[0], rect.max[1]],
  ];
  const axes = [[1, 0], [0, 1]];
  points.forEach((a, index) => {
    const b = points[(index + 1) % 3];
    axes.push([-(b.z - a.z), b.x - a.x]);
  });
  for (const [x, z] of axes) {
    const triangle = points.map(point => point.x * x + point.z * z);
    const rectangle = corners.map(point => point[0] * x + point[1] * z);
    if (Math.max(...triangle) <= Math.min(...rectangle) ||
        Math.max(...rectangle) <= Math.min(...triangle)) return false;
  }
  return true;
}

test('twelve separated compact outcrops retain substantive relief in both palettes and LODs', () => {
  for (const detail of [false, true]) for (const dry of [false, true]) {
    const group = terminalLandscapeBands(THREE, { heightAt: flat, detail, dry });
    const { triangles, reliefVolume } = validate(group, flat);
    validateBoundaries(group, flat);
    assert.equal(triangles, detail ? 2880 : 720);
    assert.ok(projectedArea(group) > 60 && projectedArea(group) < 64, 'substantial but subordinate terrain coverage');
    assert.ok(reliefVolume > 3.2 && reliefVolume < 3.4, 'measured raised volume, not a recolored flat decal');
    assert.equal(group.name, 'terminal-landscape-bands');
    assert.equal(group.userData.illustrative, true);
    assert.equal(group.children.length, 3);
    assert.equal(group.userData.bands.length, 3);
    assert.deepEqual(group.userData.bands.map(band => band.id),
      ['western-weathered-bench', 'inland-mineral-seam', 'terminal-groundcover-shelf']);
    assert.deepEqual(group.userData.bands.map(band => band.patches.length), [3, 4, 5]);
    assert.ok(group.userData.stats.maximumVertexRise > .18 && group.userData.stats.maximumVertexRise <= .191);
    assert.ok(group.userData.stats.terrainSamples > group.userData.stats.vertices / 2);
    for (const [bandIndex, band] of group.userData.bands.entries()) {
      assert.equal(band.triangles, band.patches.length * (detail ? 240 : 60));
      const outcrops = connectedOutcrops(group, bandIndex);
      assert.equal(outcrops.length, band.patches.length, `${band.id} leaves genuine breaks, not one winding ribbon`);
      for (const outcrop of outcrops) {
        const xs = outcrop.points.map(point => point.x), zs = outcrop.points.map(point => point.z);
        const width = Math.max(...xs) - Math.min(...xs), depth = Math.max(...zs) - Math.min(...zs);
        assert.ok(width < 5 && depth < 4 && width / depth < 2.5 && depth / width < 2.5, 'compact non-road footprint');
        assert.ok(outcrop.area > 3 && outcrop.area < 8, 'each connected patch carries real area');
        assert.ok(Math.max(...outcrop.points.map(point => point.y - flat())) > .13, 'every outcrop has a raised core');
      }
    }
    for (const mesh of group.children) {
      assert.equal(mesh.material.isMeshStandardMaterial, true);
      assert.equal(mesh.material.transparent, false);
      assert.equal(mesh.material.opacity, 1);
      assert.equal(mesh.material.depthWrite, true);
      assert.equal(mesh.material.side, THREE.FrontSide);
      assert.equal(mesh.material.metalness, 0);
      assert.equal(Object.values(mesh.material).some(value => value?.isTexture), false);
    }
    group.dispose();
  }
});

test('outcrop edges are broken, irregular and tapered with exposed terrain between patches', () => {
  for (const detail of [false, true]) {
    const group = terminalLandscapeBands(THREE, { heightAt: flat, detail });
    const bounds = [];
    try {
      for (const [bandIndex, band] of group.userData.bands.entries()) {
        const outcrops = connectedOutcrops(group, bandIndex);
        const emitted = new Map(outcrops.flatMap(outcrop => outcrop.points.map(point =>
          [`${point.x},${point.z}`, point])));
        for (const patch of band.patches) {
          const turns = new Set();
          for (let index = 0; index < patch.footprint.length; index++) {
            const [a, b, c] = [0, 1, 2].map(offset => patch.footprint[(index + offset) % patch.footprint.length]);
            turns.add(Math.sign((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])));
            const actual = emitted.get(a.join(','));
            assert.ok(actual, 'authored outline is present in actual emitted geometry');
            assert.ok(Math.abs(actual.y - flat()) <= .00002, 'broken outline tapers to terrain');
          }
          assert.ok(turns.has(-1) && turns.has(1), 'real concave notches, not an ellipse or smooth strip');
        }
        for (const { points } of outcrops) {
          const xs = points.map(point => point.x), zs = points.map(point => point.z);
          bounds.push({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) });
        }
      }
      for (let index = 0; index < bounds.length; index++) for (const b of bounds.slice(index + 1)) {
        const a = bounds[index];
        const dx = Math.max(a.minX - b.maxX, b.minX - a.maxX, 0);
        const dz = Math.max(a.minZ - b.maxZ, b.minZ - a.maxZ, 0);
        assert.ok(Math.hypot(dx, dz) > .3, 'uncovered land separates outcrops instead of tiny artificial seams');
      }
    } finally { group.dispose(); }
  }
});

test('rock soil and groundcover retain restrained terrain-compatible contrast without hiding relief', () => {
  const luminance = color => .2126 * color.r + .7152 * color.g + .0722 * color.b;
  for (const dry of [false, true]) {
    const group = terminalLandscapeBands(THREE, { heightAt: flat, dry });
    try {
      const terrain = new THREE.Color(dry ? '#8d795d' : '#747565'), levels = [];
      for (const mesh of group.children) {
        const level = luminance(mesh.material.color), ground = luminance(terrain);
        levels.push(level);
        assert.ok(level / ground > .9 && level / ground < 1.16, 'no pale contrasting stripe material');
        assert.ok(mesh.material.roughness >= .9);
        const colors = mesh.geometry.attributes.color;
        for (let index = 0; index < colors.count; index++) {
          const color = new THREE.Color().fromBufferAttribute(colors, index).multiply(mesh.material.color);
          assert.ok(luminance(color) / ground > .78 && luminance(color) / ground < 1.15);
        }
      }
      assert.ok(Math.max(...levels) / Math.min(...levels) < 1.2, 'material seams remain subordinate');
    } finally { group.dispose(); }
  }
});

test('actual geometry tracks inclined, curved and large signed-elevation terrain', () => {
  const samplers = [
    (x, z) => .25 + x * .17 - z * .11,
    (x, z) => -4 + x * -1.8 + z * 2.3,
    (x, z) => 1e6 + x * .035 + z * .011,
    (x, z) => -1e6 - x * .04 + z * .016,
    (x, z) => 1e9 + x * .08 + z * .027,
    (x, z) => -1e9 - x * .05 - z * .024,
    (x, z) => .17 + .003 * x * x + .002 * z * z,
    (x, z) => .25 + Math.sin(x * .2) * .09 + Math.cos(z * .2) * .11,
  ];
  for (const heightAt of samplers) for (const detail of [false, true]) {
    const calls = new Map();
    const group = terminalLandscapeBands(THREE, {
      detail, heightAt(x, z) {
        assert.ok(x >= -19 && x <= 19 && z >= -24 && z <= -4.4);
        const key = `${x},${z}`;
        calls.set(key, (calls.get(key) ?? 0) + 1);
        return heightAt(x, z);
      },
    });
    validate(group, heightAt);
    assert.equal(calls.size, group.userData.stats.terrainSamples);
    assert.ok([...calls.values()].every(value => value === 1), 'cache only within this invocation');
    for (const mesh of group.children) for (const point of worldVertices(group, mesh))
      assert.ok(calls.has(`${point.x},${point.z}`), 'sample exact stored X/Z, not unsnapped design coordinates');
    group.dispose();
  }
});

test('actual terminal noise and sampled mesh terrain fit through bounded, connected refinement', () => {
  const excludedRects = [
    { min: [-14.3, -12.4], max: [-10.3, -9.8] },
    { min: [6, -22], max: [6.025, -18] },
    { min: [-11.1, -18.9], max: [-10.7, -18.7] },
  ];
  for (const heightAt of [terminalHeight, triangulatedTerminalHeight]) {
    const areas = [];
    for (const detail of [false, true]) {
      const group = terminalLandscapeBands(THREE, { heightAt, detail, excludedRects });
      validate(group, heightAt);
      validateBoundaries(group, heightAt);
      assert.ok(group.userData.stats.refinementPasses > 0);
      assert.ok(group.userData.stats.maximumSampledFaceError <= .004);
      areas.push(projectedArea(group));
      group.dispose();
    }
    assert.ok(Math.abs(areas[0] - areas[1]) < .00002, 'actual LOD coverage, not just footprint metadata');
  }
});

test('the full standalone outcrop plan fits real indexed terminal surfaces and actual exclusions in both climates', context => {
  for (const dry of [false, true]) {
    const { geometry, heightAt, excludedRects } = actualTerminalSurface(dry);
    const originalPositions = geometry.attributes.position.array.slice(), originalIndices = geometry.index.array.slice();
    const areas = [];
    try {
      for (const detail of [false, true]) {
        const group = terminalLandscapeBands(THREE, { dry, detail, heightAt, excludedRects });
        try {
          const measured = validate(group, heightAt);
          const maximumBoundaryError = validateBoundaries(group, heightAt);
          assert.equal(group.children.length, 3, 'no empty fallback or dropped material family');
          assert.ok(group.userData.bands.every(band => band.triangles > 100), 'all authored bands survive');
          assert.ok(group.userData.stats.maximumSampledFaceError <= .004);
          assert.ok(measured.reliefVolume > 3.2, 'real terrain retains substantial raised relief');
          for (const [bandIndex, band] of group.userData.bands.entries())
            assert.equal(connectedOutcrops(group, bandIndex).length, band.patches.length,
              'real indexed terrain and caller exclusions retain every disconnected outcrop');
          assert.ok(projectedArea(group) > 60 && projectedArea(group) < 64);
          context.diagnostic(JSON.stringify({ dry, detail, ...group.userData.stats,
            projectedArea: projectedArea(group), reliefVolume: measured.reliefVolume,
            measuredFaceError: measured.maximumFaceError, maximumBoundaryError }));
          for (const mesh of group.children) {
            const points = worldVertices(group, mesh);
            for (const rect of excludedRects) {
              const expanded = { min: rect.min.map(value => value - .2), max: rect.max.map(value => value + .2) };
              for (let index = 0; index < points.length; index += 3)
                assert.equal(overlapsRectangle(points.slice(index, index + 3), expanded), false);
            }
          }
          areas.push(projectedArea(group));
        } finally { group.dispose(); }
      }
      assert.ok(Math.abs(areas[0] - areas[1]) < .00002, 'real indexed-surface LOD footprints remain stable');
      assert.deepEqual(geometry.attributes.position.array, originalPositions, 'never mutate authoritative terrain vertices');
      assert.deepEqual(geometry.index.array, originalIndices, 'never replace authoritative terrain triangulation');
    } finally { geometry.dispose(); }
  }
});

test('all triangle interiors avoid every rectangle plus .2 clearance, and cut edges touch terrain', () => {
  const excludedRects = [
    { min: [-14.3, -12.4], max: [-10.3, -9.8] },
    { min: [6, -22], max: [6.025, -18] },
    { min: [-1, -16.2], max: [.4, -15.5] },
    { min: [-11.1, -18.9], max: [-10.7, -18.7] },
    { min: [8, -20.5], max: [11, -18.5] },
    { min: [9.5, -20.9], max: [12, -18.3] },
    { min: [50, 50], max: [60, 60] },
  ];
  const heightAt = (x, z) => .2 + x * .075 + z * .08;
  for (const detail of [false, true]) {
    const group = terminalLandscapeBands(THREE, { heightAt, excludedRects, detail });
    validate(group, heightAt);
    validateBoundaries(group, heightAt);
    let cutContacts = 0;
    for (const mesh of group.children) {
      const points = worldVertices(group, mesh);
      for (const rect of excludedRects) {
        const expanded = { min: rect.min.map(value => value - .2), max: rect.max.map(value => value + .2) };
        for (let index = 0; index < points.length; index += 3)
          assert.equal(overlapsRectangle(points.slice(index, index + 3), expanded), false, 'no crossing triangle');
        for (const point of points) {
          const distance = Math.hypot(Math.max(expanded.min[0] - point.x, 0, point.x - expanded.max[0]),
            Math.max(expanded.min[1] - point.z, 0, point.z - expanded.max[1]));
          if (distance < .00003) {
            assert.ok(Math.abs(point.y - heightAt(point.x, point.z)) <= EPSILON, 'cut edge is grounded');
            cutContacts++;
          }
        }
      }
    }
    assert.ok(cutContacts > 50);
    group.dispose();
  }
});

test('stable authored footprints, deterministic geometry, palette-only dryness and caller independence', () => {
  const rect = { min: [-8, -19], max: [-7, -18] }, other = { min: [4, -14], max: [6, -12] };
  const options = { detail: false, heightAt: flat, excludedRects: [rect, other] };
  const coarse = terminalLandscapeBands(THREE, options);
  const same = terminalLandscapeBands(THREE, { ...options, excludedRects: [other, rect] });
  const detailed = terminalLandscapeBands(THREE, { ...options, detail: true });
  const wet = terminalLandscapeBands(THREE, { ...options, dry: false });
  assert.deepEqual(fingerprint(coarse), fingerprint(same));
  assert.deepEqual(fingerprint(coarse), fingerprint(wet));
  assert.notEqual(coarse.children[0].material.color.getHex(), wet.children[0].material.color.getHex());
  assert.deepEqual(coarse.userData.bands.map(({ triangles, ...band }) => band),
    detailed.userData.bands.map(({ triangles, ...band }) => band));
  assert.ok(Math.abs(projectedArea(coarse) - projectedArea(detailed)) < .00002);
  validateBoundaries(coarse, flat); validateBoundaries(detailed, flat);
  assert.ok(detailed.userData.stats.triangles > coarse.userData.stats.triangles);
  const saved = structuredClone(coarse.userData);
  rect.min[0] = -99; other.max[1] = 99; options.detail = true; options.excludedRects.length = 0;
  assert.deepEqual(coarse.userData, saved);
  coarse.userData.bands[0].nodes[0][0] = 99;
  assert.notEqual(same.userData.bands[0].nodes[0][0], 99);
  coarse.userData.bands[0].patches[0].footprint[0][0] = 99;
  assert.notEqual(same.userData.bands[0].patches[0].footprint[0][0], 99);
  for (const group of [coarse, same, detailed, wet]) group.dispose();
});

test('a fully excluded area is an empty owned Group without materials, geometry or sampling', () => {
  const spy = instrument();
  const group = terminalLandscapeBands(spy.api, {
    heightAt() { assert.fail('No terrain samples are needed when nothing is emitted'); },
    excludedRects: [{ min: [-1e300, -1e300], max: [1e300, 1e300] }],
  });
  assert.equal(group.children.length, 0);
  assert.equal(group.userData.stats.triangles, 0);
  assert.equal(group.userData.stats.terrainHeightRange, null);
  assert.equal(spy.allocated.length, 1);
  group.dispose(); group.dispose();
  assert.equal(group.userData.disposed, true);
});

test('invalid options, rectangles and terrain fail before any Three allocations', () => {
  const spy = instrument();
  for (const options of [
    undefined, null, false, [], 4, {}, { heightAt: 4 }, { heightAt: flat, detail: null },
    { heightAt: flat, dry: 0 }, { heightAt: flat, excludedRects: null }, { heightAt: flat, seed: 2 },
    { heightAt: flat, excludedRects: new Array(1) },
    { heightAt: flat, [Symbol('hidden')]: true },
  ]) assert.throws(() => terminalLandscapeBands(spy.api, options), /options|heightAt|boolean|excludedRects/);
  for (const rect of [
    null, false, {}, { min: [0], max: [1, 1] }, { min: [0, 0], max: [0, 1] },
    { min: [2, 0], max: [1, 1] }, { min: [NaN, 0], max: [1, 1] },
    { min: [0, 0], max: [Infinity, 1] }, { min: [0, 0], max: [1, 1], clearance: -1 },
    { min: [, 0], max: [1, 1] },
  ]) assert.throws(() => terminalLandscapeBands(spy.api, { heightAt: flat, excludedRects: [rect] }), /excludedRects/);
  for (const value of [NaN, Infinity, -Infinity, undefined, null, '2', Promise.resolve(1), 1e30])
    assert.throws(() => terminalLandscapeBands(spy.api, { heightAt: () => value }), /heightAt/);
  assert.throws(() => terminalLandscapeBands(spy.api, { heightAt: x => x * 1e12 }), /precision/);
  assert.throws(() => terminalLandscapeBands(spy.api, { heightAt: (x, z) => Math.sin(x * 90 + z * 37) }),
    /curvature|triangle budget/);
  const failure = new Error('sampler failure');
  assert.throws(() => terminalLandscapeBands(spy.api, { heightAt() { throw failure; } }), error => error === failure);
  assert.equal(spy.allocated.length, 0);
  for (const api of [null, {}, { ...THREE, Mesh: 1 }, { ...THREE, BufferGeometry: null }])
    assert.throws(() => terminalLandscapeBands(api, { heightAt: flat }), /THREE\./);
});

test('mid-face callback failures are validated, not only errors at authored anchors', () => {
  const first = terminalLandscapeBands(THREE, { heightAt: flat, detail: false });
  const points = worldVertices(first, first.children[0]);
  const probe = points[0].clone().add(points[1]).multiplyScalar(.5);
  first.dispose();
  const spy = instrument();
  assert.throws(() => terminalLandscapeBands(spy.api, {
    detail: false, heightAt: (x, z) => x === probe.x && z === probe.z ? NaN : flat(),
  }), /heightAt/);
  assert.equal(spy.allocated.length, 0);
});

test('exclusion complexity is rejected before sampling or Three allocation, never silently over budget', () => {
  const spy = instrument();
  const excludedRects = Array.from({ length: 160 }, (_, index) => ({
    min: [-18 + index * .225, -22.8], max: [-18 + index * .225 + .005, -22.79],
  }));
  assert.throws(() => terminalLandscapeBands(spy.api, {
    excludedRects, heightAt() { assert.fail('plan must validate before sampling'); },
  }), /12000 triangle budget/);
  assert.equal(spy.allocated.length, 0);
});

test('scoped resources dispose once, survive other calls and ignore caller-attached objects', () => {
  for (let repeat = 0; repeat < 3; repeat++) {
    const a = terminalLandscapeBands(THREE, { heightAt: flat, detail: false });
    const b = terminalLandscapeBands(THREE, { heightAt: flat, detail: false });
    const aResources = resources(a), bResources = resources(b), counts = new Map();
    const foreign = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    const foreignResources = [foreign.geometry, foreign.material];
    for (const resource of [...aResources, ...bResources, ...foreignResources]) {
      counts.set(resource, 0);
      resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1));
    }
    assert.ok(aResources.every(resource => !bResources.includes(resource)));
    const original = fingerprint(b);
    a.add(foreign); a.remove(a.children[0]);
    a.userData.disposed = true;
    a.dispose(); a.dispose();
    assert.ok(aResources.every(resource => counts.get(resource) === 1));
    assert.ok([...bResources, ...foreignResources].every(resource => counts.get(resource) === 0));
    assert.deepEqual(fingerprint(b), original);
    validate(b, flat); b.dispose(); b.dispose();
    assert.ok(bResources.every(resource => counts.get(resource) === 1));
    foreignResources.forEach(resource => resource.dispose());
  }
});

test('construction failures release already-owned resources and preserve the error', () => {
  const failure = new Error('injected mesh failure');
  const spy = instrument({ Mesh: class { constructor() { throw failure; } } });
  assert.throws(() => terminalLandscapeBands(spy.api, { heightAt: flat, detail: false }), error => error === failure);
  const owned = spy.allocated.filter(resource => resource.isBufferGeometry || resource.isMaterial);
  assert.equal(owned.length, 2);
  assert.ok(owned.every(resource => spy.released.get(resource) === 1));
});

test('one throwing dispose listener does not strand other owned resources or cause repeat releases', () => {
  const group = terminalLandscapeBands(THREE, { heightAt: flat, detail: false });
  const owned = resources(group), released = [];
  owned.forEach(resource => resource.addEventListener('dispose', () => released.push(resource)));
  const failure = new Error('consumer dispose listener');
  owned[0].addEventListener('dispose', () => { throw failure; });
  assert.throws(() => group.dispose(), error => error instanceof AggregateError && error.errors[0] === failure);
  assert.deepEqual(released, owned);
  group.dispose();
  assert.deepEqual(released, owned);
});
