import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { TERMINAL_LANDFORM_VERSION, terminalLandform } from '../src/terminal-landform.mjs';
import { createTerminalGroundSampler } from '../src/terminal-ground-sampler.mjs';
import { terminalLandscapeBands } from '../src/terminal-landscape-bands.mjs';
import { noise } from '../src/motion.mjs';
import { previewCameraMotion } from '../src/motion.mjs';
import { portPreviewEnvelope } from '../src/preview-envelope.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const districtSource = readFileSync(new URL('../src/coastal-district.mjs', import.meta.url), 'utf8');
const districtBlock = districtSource.slice(districtSource.indexOf('const lots = ['),
  districtSource.indexOf('export function coastalDistrict()')).replaceAll('export function', 'function');
assert.ok(districtBlock.includes('function districtLandscapeExclusions()'));
const district = Function('THREE', 'noise',
  `${districtBlock}\nreturn {districtShore,districtGrade,districtLandscapeExclusions,lots};`)(THREE, noise);
const options = dry => ({ dry, noise, districtShore: district.districtShore, districtGrade: district.districtGrade });

function actualExclusions(dry) {
  const source = readFileSync(new URL('../src/terminal-ground.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('const excludedRects = ['), end = source.indexOf('];', start) + 2;
  assert.ok(start > 0 && end > start);
  return Function('dry', 'districtLandscapeExclusions',
    `${source.slice(start, end)}\nreturn excludedRects;`)(dry, district.districtLandscapeExclusions);
}

function originalGeometry(dry) {
  const geometry = new THREE.PlaneGeometry(40, 30, 120, 90);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position, colors = [];
  for (let index = 0; index < position.count; index++) {
    const x = position.getX(index), originalZ = position.getZ(index) - 15.6;
    const z = originalZ + (dry ? (district.districtShore(x) + .6) * THREE.MathUtils.smoothstep(originalZ, -3.1, -.6) : 0);
    const inland = THREE.MathUtils.smoothstep(-z, 4.3, 11);
    const ridge = Math.pow(Math.abs(noise(x * .29, z * .26)), 1.25);
    const elevation = .11 + inland * (.24 + ridge * 1.5);
    position.setXYZ(index, x, dry ? district.districtGrade(x, z, elevation) : elevation, z);
    const tone = .88 + .19 * noise(x * .3, z * .3);
    colors.push(tone, tone, tone);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

test('exact original Float32 domain, topology, shoreline, seaward elevation and vertex colors survive', context => {
  for (const dry of [false, true]) {
    const geometry = terminalLandform(THREE, options(dry)), original = originalGeometry(dry);
    try {
      const position = geometry.attributes.position, previous = original.attributes.position;
      assert.ok(geometry.isBufferGeometry);
      assert.equal(position.count, 121 * 91);
      assert.equal(geometry.index.count / 3, 21600);
      assert.deepEqual(geometry.index.array, original.index.array);
      assert.deepEqual(geometry.attributes.uv.array, original.attributes.uv.array);
      assert.deepEqual(geometry.attributes.color.array, original.attributes.color.array);
      assert.equal(geometry.drawRange.start, 0);
      assert.equal(geometry.drawRange.count, Infinity);
      assert.deepEqual(geometry.groups, []);
      assert.deepEqual(Object.keys(geometry.attributes).sort(), ['color', 'normal', 'position', 'uv']);
      assert.equal(geometry.userData.illustrative, true);
      assert.equal(geometry.userData.version, TERMINAL_LANDFORM_VERSION);
      let unchanged = 0, changed = 0, squareDifference = 0, inclined = 0;
      for (let index = 0; index < position.count; index++) {
        const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
        assert.equal(x, previous.getX(index), 'No X warp or region/world changes');
        assert.equal(z, previous.getZ(index), 'Same shoreline warp at every grid vertex');
        if (z >= -4.3) {
          assert.equal(y, previous.getY(index), 'Bit-exact retained seaward heights');
          unchanged++;
        } else {
          const delta = y - previous.getY(index);
          if (Math.abs(delta) > .05) changed++;
          squareDifference += delta * delta;
        }
        assert.ok(y >= Math.fround(.11) && y <= Math.fround(1.85));
        const normal = new THREE.Vector3().fromBufferAttribute(geometry.attributes.normal, index);
        assert.ok(Math.abs(normal.length() - 1) < 2e-6);
        assert.ok(normal.y > 0);
        if (normal.y < .985) inclined++;
      }
      assert.ok(unchanged > 1100);
      assert.ok(changed > 7000, 'Substantial actual landform change, not tiny surface noise');
      assert.ok(Math.sqrt(squareDifference / position.count) > .35);
      assert.ok(inclined > 3000, 'Thousands of actual slope vertices, not a shader-only change');
      for (const attribute of Object.values(geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
      const heightAt = createTerminalGroundSampler(geometry);
      assert.equal(heightAt(-20, -30.600000381469727), position.getY(0));
      for (const [x, z] of [[-20.00001, -20], [20.00001, -20], [0, -30.61], [0, -.59]])
        assert.throws(() => heightAt(x, z), /No terminal-ground triangle/);
      const heights = Array.from({ length: position.count }, (_, index) => position.getY(index));
      context.diagnostic(JSON.stringify({ dry, vertices: position.count, triangles: geometry.index.count / 3,
        typedArrayBytes: geometry.index.array.byteLength +
          Object.values(geometry.attributes).reduce((total, attribute) => total + attribute.array.byteLength, 0),
        heightRange: [Math.min(...heights), Math.max(...heights)], unchangedSeawardVertices: unchanged }));
    } finally { geometry.dispose(); original.dispose(); }
  }
});

test('authored connected spines, descending noses and open valleys persist without noise', context => {
  const geometry = terminalLandform(THREE, { ...options(false), noise: () => 0 });
  const other = terminalLandform(THREE, { ...options(false), noise: () => 1 });
  try {
    assert.deepEqual(geometry.attributes.position.array, other.attributes.position.array,
      'Noise supplies retained color grain, never the large landform shape');
    const heightAt = createTerminalGroundSampler(geometry), crests = [];
    const peak = (x, from, to) => {
      let highest = -Infinity, at;
      for (let z = from; z <= to; z += .1) {
        const height = heightAt(x, z);
        if (height > highest) { highest = height; at = z; }
      }
      return { highest, at };
    };
    for (let x = -19; x <= 19; x += .5) {
      const main = peak(x, -19, -9), rear = peak(x, -30.5, -23);
      assert.ok(main.highest > .9, 'Saddles remain connected to the primary chain');
      assert.ok(rear.highest > .9, 'Rear summits retain connecting saddles');
      assert.ok(main.highest - heightAt(x, -6.5) > .7);
      assert.ok(rear.highest - heightAt(x, -22) > .28);
      crests.push(main);
    }
    const heights = crests.map(crest => crest.highest), depths = crests.map(crest => crest.at);
    assert.ok(Math.max(...heights) > 1.78);
    assert.ok(Math.max(...heights) - Math.min(...heights) > .75, 'True summits and saddles, not a level wall');
    assert.ok(Math.max(...depths) - Math.min(...depths) > 5,
      'Primary spine changes depth as well as height');
    for (let index = 1; index < crests.length; index++)
      assert.ok(Math.abs(crests[index].highest - crests[index - 1].highest) < .15,
        'Adjacent ridge sections remain connected rather than isolated lumps');
    for (const [x, crestZ, reach, skew] of [[-15, -12.4, 3.2, -.3], [-5, -11.4, 3.3, .4],
      [5, -11.8, 3.5, -.65], [15, -14.2, 3.1, .3]]) {
      const footX = x + reach * skew, footZ = crestZ + reach;
      const summit = heightAt(x, crestZ), shoulder = heightAt(footX, footZ);
      assert.ok(shoulder > .7 && summit - shoulder > .65, 'Lower foothill attached to its summit');
      assert.ok(shoulder - heightAt(footX + 4, footZ) > .35, 'Broad drainage valley beside the nose');
      for (let t = 0; t <= 1; t += .1)
        assert.ok(heightAt(x + reach * skew * t, crestZ + reach * t) > .68, 'No detached foothill gap');
    }
    context.diagnostic(JSON.stringify({ primarySummitRange: [Math.min(...heights), Math.max(...heights)],
      primaryCrestDepthRange: [Math.min(...depths), Math.max(...depths)] }));
  } finally { geometry.dispose(); other.dispose(); }
});

function storyCamera() {
  const actual = new THREE.Box3(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 1, 1));
  const box = portPreviewEnvelope(THREE, 'port-ain-sokhna', actual);
  const sphere = box.getBoundingSphere(new THREE.Sphere()), width = 1920, height = 988;
  const camera = new THREE.PerspectiveCamera(34, width / height, .05, 500);
  const distance = sphere.radius / Math.sin(THREE.MathUtils.degToRad(17)) * 1.04;
  const { theta, zoomFactor } = previewCameraMotion(0, true), elevation = .32;
  camera.position.copy(sphere.center).add(new THREE.Vector3(
    Math.sin(theta) * distance * Math.sqrt(1 - elevation ** 2), distance * elevation,
    Math.cos(theta) * distance * Math.sqrt(1 - elevation ** 2)));
  camera.lookAt(sphere.center); camera.updateMatrixWorld();
  const corners = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y])
    for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z).project(camera));
  camera.zoom = Math.min(2.4, .55 / Math.max(...corners.map(v => Math.abs(v.x))),
    .82 / Math.max(...corners.map(v => Math.abs(v.y)))) * zoomFactor;
  camera.setViewOffset(width, height, -width * .19, -height * .05, width, height);
  assert.ok(camera.position.distanceTo(new THREE.Vector3(
    -4.731188311653366, 4.0087918627581605, 8.433024706028348)) < 1e-12,
  'Match the retained03/04 Story harbor camera, not the separate atlas camera');
  assert.ok(Math.abs(camera.zoom - 1.0600504729927689) < 1e-12);
  return camera;
}

function indexedSkyline(geometry, camera) {
  const vertices = Array.from({ length: geometry.attributes.position.count }, (_, i) => {
    const position = new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, i);
    const projected = position.clone().project(camera);
    assert.ok(projected.z > -1 && projected.z < 1, 'All land is in front of the near plane');
    return { x: (projected.x + 1) * 960, y: (1 - projected.y) * 494, position };
  });
  const top = new Float64Array(1920).fill(Infinity), index = geometry.index.array;
  // The top envelope of every projected indexed triangle is its actual skyline.
  // No analytic height approximation, shader bump, rasterizer or lighting input.
  for (let face = 0; face < index.length; face += 3) for (let edge = 0; edge < 3; edge++) {
    const a = vertices[index[face + edge]], b = vertices[index[face + (edge + 1) % 3]];
    if (a.x === b.x) continue;
    for (let x = Math.max(0, Math.ceil(Math.min(a.x, b.x)));
      x <= Math.min(1919, Math.floor(Math.max(a.x, b.x))); x++) {
      const t = (x - a.x) / (b.x - a.x);
      top[x] = Math.min(top[x], a.y + (b.y - a.y) * t);
    }
  }
  return top;
}

test('actual indexed silhouette articulates the retained native Story camera, not only height formulas', context => {
  const camera = storyCamera();
  for (const dry of [false, true]) {
    const geometry = terminalLandform(THREE, options(dry)), original = originalGeometry(dry);
    try {
      const skyline = indexedSkyline(geometry, camera), control = indexedSkyline(original, camera);
      const band = skyline.slice(960, 1520), controlBand = control.slice(960, 1520);
      const range = values => Math.max(...values) - Math.min(...values);
      assert.ok(band.every(Number.isFinite));
      assert.ok(range(band) > 45, 'Exposed rear silhouette has native-scale peaks and saddles');
      assert.ok(skyline[1230] - skyline[1040] > 20, 'First visible summit descends into a broad valley');
      assert.ok(skyline[1230] - skyline[1360] > 25, 'A second summit emerges beyond that valley');
      const heightAt = createTerminalGroundSampler(geometry);
      const projectedRise = (x, z) => {
        const crest = new THREE.Vector3(x, heightAt(x, z), z).project(camera);
        const floor = new THREE.Vector3(x, .11, z).project(camera);
        return (crest.y - floor.y) * 494;
      };
      assert.ok(projectedRise(5, -11.8) > 110, 'Main crest relief is large enough before any finish');
      assert.ok(projectedRise(2.725, -8.3) > 60, 'Foothill remains in the gap between immutable graded pads');
      context.diagnostic(JSON.stringify({ dry, storyCssViewport: [1920, 988],
        visibleSkylineRange: range(band), retained03SkylineRange: range(controlBand),
        archived04SkylineRange: 18.66327205799203, mainReliefPixels: projectedRise(5, -11.8),
        foothillReliefPixels: projectedRise(2.725, -8.3), qualification: 'CPU geometry only; UI, materials and occlusion by objects unjudged' }));
    } finally { geometry.dispose(); original.dispose(); }
  }
});

test('exact actual district grading is applied last, preserving every graded pad and access corridor', () => {
  const ungraded = terminalLandform(THREE, options(false)), calls = [];
  const geometry = terminalLandform(THREE, {
    ...options(true),
    districtGrade(x, z, elevation) {
      assert.ok(elevation >= .11 && elevation <= 1.85, 'Pre-grade elevation cap is not relaxed');
      const height = district.districtGrade(x, z, elevation);
      calls.push({ x, z, elevation, height });
      return height;
    },
  });
  try {
    assert.equal(calls.length, geometry.attributes.position.count);
    let pads = 0, corridors = 0;
    for (const [index, sample] of calls.entries()) {
      assert.equal(geometry.attributes.position.getY(index), Math.fround(sample.height), 'No post-grade sculpting');
      if (sample.z < -4.3) assert.equal(Math.fround(sample.elevation), ungraded.attributes.position.getY(index));
      for (const lot of district.lots) {
        const yard = Math.max(Math.abs(sample.x - lot.x) - lot.width / 2, Math.abs(sample.z - lot.z) - lot.depth / 2);
        const road = Math.max(Math.abs(sample.x - lot.x) - .22, sample.z + 3.5, lot.z - sample.z);
        if (yard <= .4 || road <= .4)
          assert.equal(geometry.attributes.position.getY(index), Math.fround(.11));
        if (yard <= .4) pads++;
        if (road <= .4) corridors++;
      }
    }
    assert.ok(pads > 500 && corridors > 60);
  } finally { ungraded.dispose(); geometry.dispose(); }
});

function instrument() {
  const allocated = [], disposed = [];
  return {
    allocated, disposed,
    api: {
      PlaneGeometry: class extends THREE.PlaneGeometry {
        constructor(...args) {
          super(...args); allocated.push(this);
          this.addEventListener('dispose', () => disposed.push(this));
        }
      },
      Float32BufferAttribute: class extends THREE.Float32BufferAttribute {
        constructor(...args) { super(...args); allocated.push(this); }
      },
    },
  };
}

test('one independently owned geometry and one color attribute, no retained callbacks or shared buffers', () => {
  const spy = instrument(), input = options(true);
  const a = terminalLandform(spy.api, input), b = terminalLandform(spy.api, input);
  assert.equal(spy.allocated.length, 4);
  assert.equal(spy.allocated.filter(value => value.isBufferGeometry).length, 2);
  assert.notEqual(a.uuid, b.uuid);
  assert.deepEqual(a.attributes.position.array, b.attributes.position.array);
  assert.deepEqual(a.attributes.normal.array, b.attributes.normal.array);
  assert.deepEqual(a.index.array, b.index.array);
  for (const key of Object.keys(a.attributes)) assert.notEqual(a.attributes[key].array, b.attributes[key].array);
  assert.notEqual(a.index.array, b.index.array);
  input.districtGrade = () => NaN; input.noise = () => NaN;
  assert.deepEqual(a.userData, b.userData);
  a.attributes.position.setY(0, 99); a.userData.changed = true; a.dispose();
  assert.notEqual(b.attributes.position.getY(0), 99);
  assert.equal(b.userData.changed, undefined);
  assert.deepEqual(spy.disposed, [a]);
  b.dispose(); assert.deepEqual(spy.disposed, [a, b]);
});

test('invalid options and late callback errors fail before THREE allocation; constructor errors release geometry', () => {
  const spy = instrument(), valid = options(true);
  for (const invalid of [undefined, null, [], false, 5, {}, { ...valid, dry: undefined },
    { ...valid, dry: 1 }, { ...valid, dry: 'false' }, { ...valid, detail: true }, { ...valid, [Symbol('bad')]: 1 }])
    assert.throws(() => terminalLandform(spy.api, invalid), /terminalLandform/);
  for (const name of ['noise', 'districtShore', 'districtGrade']) {
    for (const value of [undefined, null, 1]) assert.throws(() => terminalLandform(spy.api, { ...valid, [name]: value }), new RegExp(name));
    for (const value of [NaN, Infinity, -Infinity, undefined, {}, Promise.resolve(0)]) {
      let calls = 0;
      assert.throws(() => terminalLandform(spy.api, {
        ...valid, [name](...args) { return ++calls === 400 ? value : valid[name](...args); },
      }), new RegExp(name));
      assert.equal(calls, 400, 'Validate even a late bad callback before allocating');
    }
    assert.throws(() => terminalLandform(spy.api, {
      ...valid, [name]() { throw new Error('callback failure'); },
    }), /callback failure/);
  }
  for (const value of [-.01, 1.01]) assert.throws(() => terminalLandform(spy.api, { ...valid, noise: () => value }), /noise/);
  for (const value of [-1, 2]) assert.throws(() => terminalLandform(spy.api, { ...valid, districtGrade: () => value }), /districtGrade/);
  for (const value of [-20, 1e100])
    assert.throws(() => terminalLandform(spy.api, { ...valid, districtShore: () => value }), /districtShore/);
  assert.equal(spy.allocated.length, 0);
  for (const missing of [undefined, null, {}, { ...spy.api, PlaneGeometry: 1 }, { ...spy.api, Float32BufferAttribute: null }])
    assert.throws(() => terminalLandform(missing, valid), /THREE/);
  assert.throws(() => terminalLandform({
    ...spy.api, Float32BufferAttribute: class { constructor() { throw new Error('attribute failure'); } },
  }, valid), /attribute failure/);
  assert.equal(spy.allocated.length, 1);
  assert.deepEqual(spy.disposed, spy.allocated);
});

function overlapsRectangle(points, rect) {
  const corners = [[rect.min[0], rect.min[1]], [rect.max[0], rect.min[1]],
    [rect.max[0], rect.max[1]], [rect.min[0], rect.max[1]]];
  const axes = [[1, 0], [0, 1]];
  points.forEach((a, index) => {
    const b = points[(index + 1) % 3]; axes.push([a.z - b.z, b.x - a.x]);
  });
  for (const [x, z] of axes) {
    const triangle = points.map(point => point.x * x + point.z * z);
    const rectangle = corners.map(point => point[0] * x + point[1] * z);
    if (Math.max(...triangle) <= Math.min(...rectangle) || Math.max(...rectangle) <= Math.min(...triangle)) return false;
  }
  return true;
}

test('actual new indexed terrain fits every outcrop, exclusion, boundary and budget in both climates and tiers', context => {
  for (const dry of [false, true]) {
    const geometry = terminalLandform(THREE, options(dry));
    const position = geometry.attributes.position.array.slice(), indices = geometry.index.array.slice();
    const heightAt = createTerminalGroundSampler(geometry), excludedRects = actualExclusions(dry), areas = [];
    try {
      for (const detail of [false, true]) {
        const group = terminalLandscapeBands(THREE, { dry, detail, heightAt, excludedRects });
        try {
          group.updateMatrixWorld(true);
          let triangles = 0, area = 0, volume = 0, raised = 0, contacts = 0, exposed = 0;
          let maximumFaceError = 0, maximumBoundaryError = 0, maximumRise = 0;
          const edges = new Map(), adjacency = new Map(), membership = new Set(), components = [];
          assert.equal(group.visible, true);
          assert.equal(group.children.length, 3, 'No hidden/empty/fallback material family');
          for (const mesh of group.children) {
            assert.equal(mesh.visible, true);
            assert.equal(mesh.geometry.index, null);
            assert.equal(mesh.geometry.drawRange.start, 0);
            assert.equal(mesh.geometry.drawRange.count, Infinity);
            const points = Array.from({ length: mesh.geometry.attributes.position.count }, (_, index) =>
              new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, index).applyMatrix4(mesh.matrixWorld));
            assert.ok(points.length > 0);
            triangles += points.length / 3;
            for (let index = 0; index < points.length; index += 3) {
              const face = points.slice(index, index + 3), terrain = face.map(point => heightAt(point.x, point.z));
              const band = mesh.geometry.attributes.bandIndex.getX(index), keys = face.map(point => `${band}:${point.x},${point.z}`);
              for (let vertex = 0; vertex < 3; vertex++) {
                const point = face[vertex], gap = point.y - terrain[vertex];
                assert.ok(gap >= -.00002 && gap <= .22);
                maximumRise = Math.max(maximumRise, gap);
                assert.ok(Math.abs(gap - mesh.geometry.attributes.terrainRise.getX(index + vertex)) <= .00002);
                if (gap > .025) raised++;
                if (Math.abs(gap) < .00002) contacts++;
                const normal = new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.normal, index + vertex);
                assert.ok(Math.abs(normal.length() - 1) < 2e-6 && normal.y > 0);
                const neighbor = face[(vertex + 1) % 3];
                const key = [point.toArray().join(','), neighbor.toArray().join(',')].sort().join(':');
                const edge = edges.get(key) ?? { count: 0, a: point, b: neighbor };
                edge.count++; edges.set(key, edge);
                if (!adjacency.has(keys[vertex])) adjacency.set(keys[vertex], new Set());
                for (const neighborKey of keys) adjacency.get(keys[vertex]).add(neighborKey);
              }
              const [a, b, c] = face;
              const faceArea = ((b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z)) / 2;
              assert.ok(faceArea > 0); area += faceArea;
              volume += faceArea * (a.y + b.y + c.y - terrain.reduce((sum, value) => sum + value, 0)) / 3;
              for (const weights of [[.5, .5, 0], [0, .5, .5], [.5, 0, .5], [1 / 3, 1 / 3, 1 / 3]]) {
                const point = face.reduce((sum, vertex, i) => sum.addScaledVector(vertex, weights[i]), new THREE.Vector3());
                const sampled = heightAt(point.x, point.z), gap = point.y - sampled;
                const error = Math.abs(terrain.reduce((sum, value, i) => sum + value * weights[i], 0) - sampled);
                assert.ok(error <= .004, `Actual indexed-face fit ${error}`);
                assert.ok(gap >= -.004 && gap <= .22);
                maximumFaceError = Math.max(maximumFaceError, error);
              }
              for (const rect of excludedRects)
                assert.equal(overlapsRectangle(face, {
                  min: rect.min.map(value => value - .2), max: rect.max.map(value => value + .2),
                }), false, 'Every triangle interior respects actual district exclusions plus .2 clearance');
            }
          }
          for (const { count, a, b } of edges.values()) {
            assert.ok(count === 1 || count === 2);
            if (count !== 1) continue;
            exposed++;
            for (const point of [a, b]) {
              const error = Math.abs(point.y - heightAt(point.x, point.z));
              assert.ok(error <= .00002, `Actual open-edge contact ${error}`);
              maximumBoundaryError = Math.max(maximumBoundaryError, error);
            }
          }
          for (const start of adjacency.keys()) {
            if (membership.has(start)) continue;
            const pending = [start]; components.push(Number(start.split(':')[0]));
            while (pending.length) {
              const key = pending.pop();
              if (membership.has(key)) continue;
              membership.add(key);
              for (const neighbor of adjacency.get(key)) if (!membership.has(neighbor)) pending.push(neighbor);
            }
          }
          assert.deepEqual([0, 1, 2].map(band => components.filter(value => value === band).length), [3, 4, 5]);
          assert.ok(triangles <= 12000 && group.children.length <= 8);
          assert.equal(triangles, group.userData.stats.triangles);
          assert.ok(group.userData.bands.every(band => band.triangles > 100));
          assert.ok(raised > 100 && contacts > 100 && exposed > 100);
          assert.ok(area > 60 && area < 64 && volume > 3.2, 'No footprint/relief reduction to fit the budget');
          areas.push(area);
          context.diagnostic(JSON.stringify({ dry, detail, triangles, area, volume, maximumRise, maximumFaceError, maximumBoundaryError }));
        } finally { group.dispose(); }
      }
      assert.ok(Math.abs(areas[0] - areas[1]) < .00002, 'Unchanged coarse/detail coverage');
      assert.deepEqual(geometry.attributes.position.array, position);
      assert.deepEqual(geometry.index.array, indices);
    } finally { geometry.dispose(); }
  }
});
