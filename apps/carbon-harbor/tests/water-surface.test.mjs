import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import {
  WATER_SURFACE_MATERIAL_VERSION, waterSurfaceMaterial, transformWaterSurfaceShader
} from '../src/water-surface.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const threeUrl = new URL('./three.module.js', pathToFileURL(require.resolve('three'))).href;
const THREE = await import(threeUrl);
const reflectorUrl = pathToFileURL(require.resolve('three/addons/objects/Reflector.js')).href;
const reflectionSource = readFileSync(new URL('../src/water-reflection.mjs', import.meta.url), 'utf8');
// The deploy adapter supplies vendor/Reflector.js; exercise the same installed vendor without a browser or copied files.
const reflectionModule = reflectionSource.replace("from 'three'", `from '${threeUrl}'`)
  .replace("from './vendor/Reflector.js'", `from '${reflectorUrl}'`);
const { waterReflection, transformWaterReflectionShader, WATER_REFLECTION_VERSION } =
  await import(`data:text/javascript;base64,${Buffer.from(reflectionModule).toString('base64')}`);
const worldSource = readFileSync(new URL('../src/world.mjs', import.meta.url), 'utf8');
const noiseGLSL = worldSource.match(/const SURFACE_NOISE = `([\s\S]*?)`;/)?.[1];
assert.ok(noiseGLSL, 'Use the actual shared noise, not a copied field implementation.');

const required = {
  vertexShader: ['common', 'defaultnormal_vertex', 'normal_vertex', 'begin_vertex', 'project_vertex', 'worldpos_vertex'],
  fragmentShader: ['common', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_begin',
    'normal_fragment_maps', 'lights_physical_fragment', 'opaque_fragment']
};
const time = () => ({ value: 0 });
const shader = () => ({
  vertexShader: THREE.ShaderLib.physical.vertexShader,
  fragmentShader: THREE.ShaderLib.physical.fragmentShader,
  uniforms: { sentinel: { value: 7 } }, name: 'preserved'
});
const reflectedUniforms = () => ({
  texture: { value: new THREE.Texture() }, matrix: { value: new THREE.Matrix4() }, enabled: { value: 0 }
});

function additions(before, after, chunks) {
  const inserted = [];
  for (const chunk of chunks.toReversed()) {
    const marker = `#include <${chunk}>`, tail = before.slice(before.indexOf(marker) + marker.length);
    assert.ok(after.endsWith(tail), `Unmodified source after ${chunk}`);
    const start = after.indexOf(marker) + marker.length;
    inserted.unshift(after.slice(start, after.length - tail.length));
    after = after.slice(0, start) + tail;
  }
  assert.equal(after, before, 'Only declared insertion points change.');
  return inserted;
}

function parts(surfaceScale = 1) {
  const original = shader(), transformed = transformWaterSurfaceShader(original, noiseGLSL, { surfaceScale, time: time() });
  const vertex = additions(original.vertexShader, transformed.vertexShader, ['common', 'worldpos_vertex']);
  const [common, fields, roughness, normal] = additions(original.fragmentShader, transformed.fragmentShader,
    ['common', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_maps']);
  return { original, transformed, vertex, common, fields, roughness, normal };
}

function smoothstep(low, high, value) {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

function expression(source, name, inputs = {}) {
  const formula = source.match(new RegExp(`(?:float\\s+)?\\b${name}\\s*=\\s*([^;]+);`))?.[1];
  assert.ok(formula, `Shader expression ${name}`);
  const scope = {
    clamp: (x, low, high) => Math.max(low, Math.min(high, x)),
    mix: (a, b, t) => a * (1 - t) + b * t,
    min: Math.min, max: Math.max, pow: Math.pow, smoothstep, ...inputs
  };
  return Function(...Object.keys(scope), `"use strict"; return (${formula});`)(...Object.values(scope));
}

function projectedFilter(common = parts().common) {
  const formula = common.match(/harborWaterFootprint\(vec2 p\)[\s\S]*?return ([^;]+);/)?.[1];
  const filterFormula = common.match(/harborWaterFieldFilter\(vec2 p\)\s*\{\s*return ([^;]+);/)?.[1];
  assert.ok(formula); assert.ok(filterFormula);
  const magnitude = Function('xx', 'yy', 'xy', 'sqrt', 'max', `return ${formula};`);
  const visibility = Function('smoothstep', 'harborWaterFootprint', 'p', `return ${filterFormula};`);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const footprint = (dx, dy) => magnitude(dot(dx, dx), dot(dy, dy), dot(dx, dy), Math.sqrt, Math.max);
  return { footprint, visibility: value => visibility(smoothstep, () => value, [0, 0]) };
}

function projectedWaterCell(camera, point, width, height, surfaceScale, band = 'Body') {
  const { fields } = parts(surfaceScale), projected = point.clone().project(camera);
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ray = new THREE.Raycaster();
  const hit = (x, y) => {
    ray.setFromCamera(new THREE.Vector2(x, y), camera);
    const target = ray.ray.intersectPlane(plane, new THREE.Vector3());
    assert.ok(target, 'The projected sample must hit horizontal water.');
    return target;
  };
  const center = hit(projected.x, projected.y);
  const dx = hit(projected.x + 2 / width, projected.y).sub(center);
  const dy = hit(projected.x, projected.y + 2 / height).sub(center);
  const matrix = fields.match(new RegExp(`mat2 water${band}Turn = mat2\\(([^)]+)\\)`))[1].split(',').map(Number);
  const stretch = fields.match(new RegExp(`vec2 water${band}Uv = [^;]+?vec2\\(([^)]+)\\)`))[1].split(',').map(Number);
  const transform = v => [
    (matrix[0] * v.x + matrix[2] * v.z) * stretch[0] * surfaceScale,
    (matrix[1] * v.x + matrix[3] * v.z) * stretch[1] * surfaceScale
  ];
  return projectedFilter().footprint(transform(dx), transform(dy));
}

function rig(options = {}) {
  const clock = options.time ?? time();
  const material = waterSurfaceMaterial(THREE, noiseGLSL, { ...options, time: clock });
  const geometry = new THREE.PlaneGeometry(420, 300); geometry.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(geometry, material); water.position.y = -.025; water.userData.time = clock;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#385266'); scene.add(water);
  const camera = new THREE.PerspectiveCamera(34, 1.7, .05, 500);
  camera.position.set(6, 8, 12); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  scene.updateMatrixWorld(true);
  const reflection = waterReflection(water);
  const compiled = shader(); material.onBeforeCompile(compiled);
  return { water, scene, camera, reflection, compiled, material, geometry, clock,
    dispose() { reflection.dispose(); material.dispose(); geometry.dispose(); } };
}

function rendererFor(rig, fail = false) {
  const state = {
    target: { name: 'caller-target' }, viewport: new THREE.Vector4(7, 11, 900, 480),
    scissor: new THREE.Vector4(13, 17, 444, 222), scissorTest: true,
    color: new THREE.Color('#182939'), alpha: .7
  };
  const renders = [];
  const renderer = {
    xr: { enabled: true }, shadowMap: { autoUpdate: true, needsUpdate: false }, autoClear: false,
    state: { buffers: { depth: { setMask() {} } }, viewport(value) { state.viewport.copy(value); } },
    getRenderTarget: () => state.target,
    setRenderTarget: value => { state.target = value; },
    getViewport: value => value.copy(state.viewport),
    setViewport: value => state.viewport.copy(value),
    getScissor: value => value.copy(state.scissor),
    setScissor: value => state.scissor.copy(value),
    getScissorTest: () => state.scissorTest,
    setScissorTest: value => { state.scissorTest = value; },
    getClearColor: value => value.copy(state.color),
    getClearAlpha: () => state.alpha,
    setClearColor(value, alpha) { state.color.set(value); state.alpha = alpha; },
    clear() {},
    render(scene, camera) {
      assert.equal(scene, rig.scene);
      assert.equal(scene.background, null);
      assert.equal(rig.water.visible, false);
      assert.equal(state.alpha, 0);
      assert.equal(state.scissorTest, false);
      assert.equal(renderer.xr.enabled, false);
      assert.equal(renderer.shadowMap.autoUpdate, false);
      renders.push({ target: state.target, camera: camera.clone() });
      state.viewport.set(0, 0, 768, 768); state.scissor.set(0, 0, 768, 768);
      if (fail) throw new Error('injected reflection render failure');
    }
  };
  return { renderer, state, renders };
}

test('factory owns one physical material, not geometry/textures/the caller clock', () => {
  const allocations = [];
  const injectedThree = { MeshPhysicalMaterial: class extends THREE.MeshPhysicalMaterial {
    constructor(properties) { super(properties); allocations.push(this); }
  } };
  const clock = time(), a = waterSurfaceMaterial(injectedThree, noiseGLSL, { time: clock });
  const b = waterSurfaceMaterial(injectedThree, noiseGLSL, { surfaceScale: 3, time: clock });
  assert.deepEqual(allocations, [a, b]);
  assert.ok(a.isMeshPhysicalMaterial);
  for (const key of ['uuid', 'color', 'emissive', 'defines', 'userData', 'onBeforeCompile', 'customProgramCacheKey']) {
    assert.notEqual(a[key], b[key], `Independent ${key}`);
  }
  for (const material of [a, b]) {
    assert.equal(material.color.getHex(), 0x063d5c);
    assert.equal(material.metalness, 0);
    assert.equal(material.ior, 1.333);
    assert.equal(material.specularIntensity, .88);
    assert.equal(material.envMapIntensity, .82);
    assert.equal(material.transparent, false);
    assert.equal(material.opacity, 1);
    assert.equal(material.depthWrite, true);
    assert.equal(material.transmission, 0);
    for (const key of ['map', 'normalMap', 'bumpMap', 'displacementMap', 'roughnessMap']) assert.equal(material[key], null);
    assert.equal(Object.values(material).some(value => value?.isTexture), false);
    const input = shader(), uniforms = input.uniforms;
    material.onBeforeCompile(input);
    assert.equal(input.uniforms, uniforms);
    assert.equal(input.uniforms.waterTime, clock);
  }
  assert.equal(a.roughness, .15); assert.equal(b.roughness, .15);
  let disposedA = 0, disposedB = 0;
  a.addEventListener('dispose', () => disposedA++); b.addEventListener('dispose', () => disposedB++);
  a.color.set(0); a.dispose();
  assert.equal(disposedA, 1); assert.equal(disposedB, 0);
  assert.equal(b.color.getHex(), 0x063d5c); assert.deepEqual(clock, { value: 0 });
  b.dispose();
});

test('source identity is exact, versioned, and independent of clock identity/value', () => {
  const clock = time(), a = waterSurfaceMaterial(THREE, noiseGLSL, { time: clock });
  const b = waterSurfaceMaterial(THREE, noiseGLSL, { surfaceScale: 1, time: { value: 19 } });
  const c = waterSurfaceMaterial(THREE, `${noiseGLSL}\n// alternate`, { time: clock });
  const d = waterSurfaceMaterial(THREE, noiseGLSL, { surfaceScale: 1.04, time: clock });
  const e = waterSurfaceMaterial(THREE, noiseGLSL, { surfaceScale: 1.049, time: clock });
  const key = a.customProgramCacheKey();
  assert.equal(key, b.customProgramCacheKey());
  assert.ok(key.includes(WATER_SURFACE_MATERIAL_VERSION));
  assert.ok(JSON.parse(key).includes(noiseGLSL));
  assert.notEqual(key, c.customProgramCacheKey());
  assert.notEqual(d.customProgramCacheKey(), e.customProgramCacheKey());
  assert.notEqual(parts(1.04).fields, parts(1.049).fields);
  clock.value = 31.25; a.onBeforeCompile(shader()); a.onBeforeRender();
  assert.equal(key, a.customProgramCacheKey());
  for (const material of [a, b, c, d, e]) material.dispose();
});

test('regional water is an explicit restrained finish without changing preview defaults or resources', () => {
  const clock = time(), local = waterSurfaceMaterial(THREE, noiseGLSL, { time: clock, surfaceScale: 3 });
  const regional = waterSurfaceMaterial(THREE, noiseGLSL, { time: clock, surfaceScale: 3, regional: true });
  assert.equal(local.roughness, .15);
  assert.equal(local.specularIntensity, .88);
  assert.equal(regional.roughness, .26);
  assert.equal(regional.specularIntensity, .56);
  assert.equal(regional.envMapIntensity, .48);
  assert.equal(regional.color.getHex(), 0x083f5e);
  assert.notEqual(local.customProgramCacheKey(), regional.customProgramCacheKey());
  const localShader = shader(), regionalShader = shader();
  local.onBeforeCompile(localShader); regional.onBeforeCompile(regionalShader);
  assert.equal(regionalShader.vertexShader, localShader.vertexShader);
  assert.equal(regionalShader.uniforms.waterTime, clock);
  assert.match(regionalShader.fragmentShader, /waterBodySlope \* \.05/);
  assert.match(regionalShader.fragmentShader, /waterFineSlope \* \.012/);
  assert.match(localShader.fragmentShader, /waterBodySlope \* \.12/);
  for (const material of [local, regional]) {
    assert.equal(Object.values(material).some(value => value?.isTexture), false);
    material.dispose();
  }
  for (const regional of [0, 'true', null, {}]) {
    assert.throws(() => waterSurfaceMaterial(THREE, noiseGLSL, { time: clock, regional }), /regional must be boolean/);
  }
  assert.match(worldSource, /this\.sea = ocean\(3, \{ regional: true, detail \}\)/);
});

test('invalid options, GPU-overflow time, and missing helpers fail before material allocation', () => {
  let allocations = 0;
  const fake = { MeshPhysicalMaterial: class { constructor() { allocations++; } } };
  const invalidOptions = [null, 1, [], {}, { time: null }, { time: 0 }, { time: {} },
    ...[NaN, Infinity, -Infinity, '0', 1e100, 3e38].map(value => ({ time: { value } })),
    ...[NaN, Infinity, -Infinity, 0, -1, '1', 65, 1e-30].map(surfaceScale => ({ surfaceScale, time: time() }))];
  for (const options of invalidOptions) {
    const input = shader(), before = structuredClone(input);
    assert.throws(() => waterSurfaceMaterial(fake, noiseGLSL, options), /waterSurfaceMaterial/);
    assert.throws(() => transformWaterSurfaceShader(input, noiseGLSL, options), /waterSurfaceMaterial/);
    assert.deepEqual(input, before);
  }
  for (const invalid of [null, 1, '', ' ', '// float surfaceFbm(vec2 p) { }',
    'float surfaceFbm(vec2 p); vec2 surfaceGradient(vec2 p);',
    noiseGLSL.replace('vec2 surfaceGradient(', 'vec2 missingGradient('), noiseGLSL + noiseGLSL]) {
    assert.throws(() => waterSurfaceMaterial(fake, invalid, { time: time() }), /noiseGLSL/);
  }
  assert.equal(allocations, 0);
  assert.throws(() => waterSurfaceMaterial(null, noiseGLSL, { time: time() }), /THREE.MeshPhysicalMaterial/);
  for (const surfaceScale of [1 / 64, 64]) waterSurfaceMaterial(THREE, noiseGLSL, { surfaceScale, time: time() }).dispose();
});

test('caller time identity survives updates; invalid later writes fail at compile and render', () => {
  const clock = { value: -5 }, material = waterSurfaceMaterial(THREE, noiseGLSL, { time: clock });
  const input = shader(); material.onBeforeCompile(input);
  clock.value = 10.25; material.onBeforeRender();
  assert.equal(input.uniforms.waterTime, clock);
  assert.equal(input.uniforms.waterTime.value, 10.25);
  for (const value of [NaN, Infinity, 1e100]) {
    clock.value = value;
    const original = shader(), before = structuredClone(original);
    assert.throws(() => material.onBeforeCompile(original), /time/);
    assert.deepEqual(original, before);
    assert.throws(() => material.onBeforeRender(), /time/);
  }
  material.dispose();
});

test('missing, duplicate, reordered and commented required chunks reject atomically', () => {
  const material = waterSurfaceMaterial(THREE, noiseGLSL, { time: time() });
  for (const [stage, chunks] of Object.entries(required)) {
    for (const chunk of chunks) {
      const marker = `#include <${chunk}>`;
      for (const replacement of ['', `${marker}\n${marker}`, `// ${marker}`, `/* ${marker} */`]) {
        const input = shader(); input[stage] = input[stage].replace(marker, replacement);
        const before = structuredClone(input), uniforms = input.uniforms;
        assert.throws(() => material.onBeforeCompile(input), error => error.message.includes(stage) && error.message.includes(marker));
        assert.deepEqual(input, before); assert.equal(input.uniforms, uniforms);
      }
    }
    const input = shader(), marker = `#include <${chunks.at(-1)}>`;
    input[stage] = `${marker}\n${input[stage].replace(marker, '')}`;
    const before = structuredClone(input);
    assert.throws(() => material.onBeforeCompile(input), /chunk order/);
    assert.deepEqual(input, before);
  }
  for (const bad of [null, {}, { ...shader(), uniforms: null }, { ...shader(), vertexShader: null },
    { ...shader(), fragmentShader: 1 }]) assert.throws(() => material.onBeforeCompile(bad), /shader|Shader/);
  const input = shader(); input.fragmentShader = input.fragmentShader.replace('varying vec3 vViewPosition;', '');
  assert.throws(() => material.onBeforeCompile(input), /vViewPosition/);
  material.dispose();
});

test('pure transform accepts frozen inputs and ignores comment lookalikes without touching source', () => {
  const clock = Object.freeze(time()), input = shader();
  input.vertexShader = '// #include <common>\n' + input.vertexShader;
  input.fragmentShader = '/* #include <color_fragment> */\n' + input.fragmentShader;
  const before = structuredClone(input);
  Object.freeze(input.uniforms.sentinel); Object.freeze(input.uniforms); Object.freeze(input);
  const transformed = transformWaterSurfaceShader(input, noiseGLSL, { time: clock });
  assert.deepEqual(input, before);
  assert.notEqual(transformed, input); assert.notEqual(transformed.uniforms, input.uniforms);
  assert.equal(transformed.uniforms.waterTime, clock);
  assert.equal(transformed.uniforms.sentinel, input.uniforms.sentinel);
  assert.equal(transformed.name, 'preserved');
  assert.ok(transformed.vertexShader.startsWith('// #include <common>\n'));
  assert.ok(transformed.fragmentShader.startsWith('/* #include <color_fragment> */\n'));
  assert.throws(() => transformWaterSurfaceShader(transformed, noiseGLSL, { time: clock }), /already transformed/);
});

test('compile callback rejects readonly targets before changing either shader stage', () => {
  const material = waterSurfaceMaterial(THREE, noiseGLSL, { time: time() });
  for (const freeze of [input => Object.freeze(input), input => Object.freeze(input.uniforms),
    input => Object.defineProperty(input, 'fragmentShader', { writable: false })]) {
    const input = shader(); freeze(input);
    const before = structuredClone(input);
    assert.throws(() => material.onBeforeCompile(input), /mutable/);
    assert.deepEqual(input, before);
  }
  const collision = shader(); collision.uniforms.waterTime = time();
  assert.throws(() => material.onBeforeCompile(collision), /existing waterTime/);
  material.dispose();
});

test('world anchoring, nonperiodic gradients, physical chunk order and three-field ceiling are explicit', () => {
  const { transformed, vertex, common, fields, roughness, normal } = parts(3);
  assert.match(vertex[1], /modelMatrix \* vec4\(transformed, 1\.\)/);
  assert.doesNotMatch(vertex.join(''), /position\s*[+*/-]=|transformed\s*=/);
  assert.match(THREE.ShaderChunk.begin_vertex, /vec3 transformed/);
  assert.match(THREE.ShaderChunk.roughnessmap_fragment, /float roughnessFactor/);
  assert.match(THREE.ShaderChunk.normal_fragment_begin, /vec3 normal/);
  assert.equal(common.split(noiseGLSL).length, 2);
  const additions = fields + roughness + normal;
  assert.equal((additions.match(/\bsurfaceFbm\s*\(/g) ?? []).length, 1);
  assert.equal((additions.match(/\bsurfaceGradient\s*\(/g) ?? []).length, 2);
  assert.doesNotMatch(additions, /\b(?:for|while|texture2D|texture|discard|sin|cos)\s*\(/);
  assert.doesNotMatch(additions, /\b(?:foam|shore|cameraPosition|gl_FragCoord)\b/);
  assert.match(fields, /waterPosition\.xz \* 3\.0/);
  for (const name of ['waterBodyUv', 'waterFineUv', 'waterCurrentUv']) {
    const coordinates = fields.match(new RegExp(`vec2 ${name} = ([^;]+);`))?.[1];
    assert.ok(coordinates);
    assert.doesNotMatch(coordinates, /surfaceGradient|waterPatch|waterCurrent\b|Filter|Visibility/);
  }
  assert.match(normal, /transpose\(waterBodyTurn\) \* \(surfaceGradient\(waterBodyUv\) \* vec2\(\.64, 1\.\)\)/);
  assert.match(normal, /transpose\(waterFineTurn\) \* \(surfaceGradient\(waterFineUv\) \* vec2\(\.75, 1\.\)\)/);
  assert.doesNotMatch(normal, /\b(?:dFdx|dFdy|fwidth|harborWaterFieldFilter)\s*\(/);
  assert.match(normal, /vec2 combined = \(waterBodySlope \* \.12 \* waterBodyVisibility/);
  assert.match(normal, /combined \*= min\(1\., \.24 \/ max\(length\(combined\), 1e-6\)\)/);
  assert.match(normal, /mat3\(viewMatrix\) \* vec3\(-combined\.x, 0\., -combined\.y\)/);
  assert.deepEqual(Object.keys(transformed.uniforms).sort(), ['sentinel', 'waterTime']);
  assert.ok(transformed.fragmentShader.indexOf('float waterFineVisibility') < transformed.fragmentShader.indexOf('#include <roughnessmap_fragment>'));
});

test('projected filtering measures the full largest footprint, including shear and grazing angles', () => {
  const { footprint, visibility } = projectedFilter();
  for (const [dx, dy, expected] of [
    [[0, 0], [0, 0], 0],
    [[.3, 0], [0, .01], .3],
    [[.01, 0], [0, .3], .3],
    [[.3, 0], [.3, 0], .3 * Math.SQRT2],
    [[0, 0], [.8, .6], 1],
    [[.3, .4], [-.4, .3], .5]
  ]) assert.ok(Math.abs(footprint(dx, dy) - expected) < 1e-12);
  const rotate = ([x, y], angle) => [
    x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)
  ];
  const dx = [.2, .03], dy = [.12, .25], expected = footprint(dx, dy);
  for (let angle = 0; angle < 2 * Math.PI; angle += .17) {
    assert.ok(Math.abs(footprint(rotate(dx, angle), rotate(dy, angle)) - expected) < 1e-12);
    const c = Math.cos(angle), s = Math.sin(angle);
    assert.ok(Math.abs(footprint(dx.map((v, i) => v * c + dy[i] * s),
      dy.map((v, i) => v * c - dx[i] * s)) - expected) < 1e-12);
  }
  assert.equal(visibility(footprint([0, 0], [.8, .6])), 0, 'One unresolved axis must not leak detail.');
  assert.ok(visibility(footprint([.3, 0], [.3, 0])) < visibility(.3), 'Sheared pixels need the full Jacobian, not max axis length.');
});

test('field filtering, mean color, slope and unresolved roughness are bounded and smooth (CPU, not visual proof)', () => {
  const { common, roughness, normal } = parts();
  const { visibility } = projectedFilter(common);
  let lastField = 1, lastRoughness = .15;
  for (let footprint = 0; footprint <= 4; footprint += .001) {
    const f = visibility(footprint);
    assert.ok(f >= 0 && f <= lastField + 1e-12);
    assert.ok(lastField - f < .005);
    const value = expression(roughness, 'roughnessFactor', {
      roughnessFactor: .15, waterBodyVisibility: f, waterFineVisibility: visibility(footprint * 2.4)
    });
    assert.ok(value >= lastRoughness - 1e-12 && value <= .300001);
    assert.ok(value - lastRoughness < .001);
    lastField = f; lastRoughness = value;
  }
  assert.equal(lastField, 0);
  assert.ok(Math.abs(lastRoughness - .30) < 1e-12);
  for (const boundary of [.08, .45]) {
    assert.ok(Math.abs(visibility(boundary - 1e-6) - visibility(boundary + 1e-6)) < 1e-9);
  }
  for (const waterCurrent of [0, .3, .7, 1]) {
    const waterPatch = expression(parts().fields, 'waterPatch', { waterCurrent, waterCurrentFilter: 1, waterBodyVisibility: 0 });
    assert.equal(waterPatch, .5, 'Unresolved broad color retains its constant mean, not regional cloud patterns.');
    for (const waterBodySlope of [-1, 0, 1]) {
      assert.equal(expression(normal, 'combined', { waterBodySlope, waterFineSlope: .8,
        waterBodyVisibility: 0, waterFineVisibility: 0, waterPatch }), 0);
    }
  }
  const limit = normal.match(/combined \*= ([^;]+);/)?.[1];
  assert.ok(limit);
  const scale = Function('min', 'max', 'length', 'combined', `return ${limit};`);
  for (const magnitude of [0, 1e-20, .1, .24, 1, 1e6]) {
    const result = scale(Math.min, Math.max, value => value, magnitude) * magnitude;
    assert.ok(Number.isFinite(result) && result <= .24 + 1e-12);
  }
});

test('actual perspective projection separates close and regional detail continuously without a surfaceScale switch', () => {
  const { visibility } = projectedFilter(), point = new THREE.Vector3();
  const camera = new THREE.PerspectiveCamera(34, 16 / 9, .05, 500);
  const at = (position, scale, dpr = 1, band = 'Body') => {
    camera.position.copy(position); camera.lookAt(point); camera.updateMatrixWorld();
    return projectedWaterCell(camera, point, 1920 * dpr, 1080 * dpr, scale, band);
  };
  const near = new THREE.Vector3(6, 8, 12), regional = new THREE.Vector3(30, 75, 65);
  const closeBody = at(near, 1), farBody = at(regional, 3);
  assert.ok(visibility(closeBody) > .8);
  assert.equal(visibility(farBody), 0);
  assert.ok(at(near, 1, 1, 'Fine') > closeBody);
  assert.ok(Math.abs(at(near, 1, 2) / closeBody - .5) < .002, 'Native DPR changes the actual projected footprint.');
  let last = 1;
  for (let fraction = 0; fraction <= 1; fraction += .005) {
    const position = near.clone().lerp(regional, fraction);
    const current = visibility(at(position, 1));
    assert.ok(current <= last + 1e-6);
    assert.ok(last - current < .015, 'Camera travel must not pop at an arbitrary distance.');
    last = current;
  }
  const below = waterSurfaceMaterial(THREE, noiseGLSL, { surfaceScale: 1 - 1e-6, time: time() });
  const above = waterSurfaceMaterial(THREE, noiseGLSL, { surfaceScale: 1 + 1e-6, time: time() });
  assert.equal(below.roughness, above.roughness);
  assert.ok(Math.abs(visibility(at(near, 1 - 1e-6)) - visibility(at(near, 1 + 1e-6))) < 1e-5);
  for (const scale of [1 / 64, .5, 1, 1.001, 3, 64]) {
    const relative = at(near, scale) / closeBody;
    assert.ok(Math.abs(relative - scale) < 1e-9);
  }
  camera.position.copy(near); camera.lookAt(point); camera.updateMatrixWorld();
  let lastSameDraw = visibility(closeBody);
  for (let z = 0; z >= -100; z -= .5) {
    const footprint = projectedWaterCell(camera, new THREE.Vector3(0, 0, z), 1920, 1080, 1);
    const current = visibility(footprint);
    assert.ok(current <= lastSameDraw + 1e-6);
    assert.ok(lastSameDraw - current < .06);
    lastSameDraw = current;
  }
  assert.equal(lastSameDraw, 0, 'Story foreground and far water must separate within one material and one camera.');
  below.dispose(); above.dispose();
});

test('new projected symbols cannot collide with caller shaders or noise definitions', () => {
  for (const symbol of ['waterBodyUv', 'waterFineTurn', 'harborWaterFootprint', 'harborWaterFieldFilter', 'combined']) {
    const input = shader(); input.fragmentShader += `\nfloat ${symbol};`;
    const before = structuredClone(input);
    assert.throws(() => transformWaterSurfaceShader(input, noiseGLSL, { time: time() }), /reserved water symbol/);
    assert.deepEqual(input, before);
    assert.throws(() => waterSurfaceMaterial(THREE, `${noiseGLSL}\nfloat ${symbol};`, { time: time() }), /reserved water symbol/);
  }
  const material = waterSurfaceMaterial(THREE, `${noiseGLSL}\n// harborWaterFootprint is reserved`, { time: time() });
  material.onBeforeCompile(shader()); material.dispose();
});

test('reflection pure transform preserves linked symbols, uniform identities and exact shader source', () => {
  const input = parts().transformed, uniforms = reflectedUniforms(), before = structuredClone(input);
  Object.freeze(input.uniforms); Object.freeze(input);
  const result = transformWaterReflectionShader(input, uniforms);
  assert.deepEqual(input, before);
  assert.equal(result.vertexShader, input.vertexShader);
  assert.equal(result.uniforms.waterTime, input.uniforms.waterTime);
  assert.equal(result.uniforms.harborReflection, uniforms.texture);
  assert.equal(result.uniforms.harborReflectionMatrix, uniforms.matrix);
  assert.equal(result.uniforms.harborReflectionEnabled, uniforms.enabled);
  assert.equal(result.uniforms.sentinel, input.uniforms.sentinel);
  assert.equal((result.fragmentShader.match(/\btexture2D\(harborReflection,/g) ?? []).length, 1);
  assert.equal((result.fragmentShader.match(/\bsurfaceGradient\s*\(/g) ?? []).length,
    (input.fragmentShader.match(/\bsurfaceGradient\s*\(/g) ?? []).length);
  assert.match(result.fragmentShader, /mirrorTangentX \* combined\.x \+ mirrorTangentZ \* combined\.y/);
  assert.match(result.fragmentShader, /mirrorOffset \*= min\(1\., \.0024 \/ max\(length\(mirrorOffset\), 1e-6\)\)/);
  assert.match(result.fragmentShader, /mirrorPosition\.w > 1e-5/);
  assert.match(result.fragmentShader, /mirrorEdge > 0\./);
  assert.throws(() => transformWaterReflectionShader(result, uniforms), /already reflected/);
  uniforms.texture.value.dispose();
});

test('reflection compositing stays finite/bounded at zero alpha and grazing views', () => {
  const uniforms = reflectedUniforms(), source = transformWaterReflectionShader(parts().transformed, uniforms).fragmentShader;
  for (const facing of [0, .1, .32, .5, 1]) {
    const fresnel = expression(source, 'fresnel', { facing });
    assert.ok(fresnel >= .0204 && fresnel <= 1);
    for (const alpha of [0, .01, .3, 1]) for (const mirrorEdge of [0, .001, .01]) {
      const weight = expression(source, 'reflectionWeight', { reflected: { a: alpha }, fresnel, mirrorEdge });
      assert.ok(Number.isFinite(weight) && weight >= 0 && weight <= .900001);
      if (alpha === 0 || mirrorEdge === 0) assert.equal(weight, 0);
    }
  }
  assert.match(source, /reflected\.rgb \/ max\(reflected\.a, \.001\)/);
  uniforms.texture.value.dispose();
});

test('reflection rejects reordered chunks, broken links, invalid uniforms and symbol collisions atomically', () => {
  const uniforms = reflectedUniforms();
  const failures = [
    input => { input.fragmentShader = '#include <opaque_fragment>\n' + input.fragmentShader.replace('#include <opaque_fragment>', ''); },
    input => { input.vertexShader = input.vertexShader.replace('varying vec3 waterPosition;', ''); },
    input => { input.vertexShader = input.vertexShader.replace('waterPosition =', 'absentPosition ='); },
    input => { input.fragmentShader = input.fragmentShader.replace('uniform float waterTime;', ''); },
    input => { input.fragmentShader = input.fragmentShader.replace('vec2 combined =', 'vec2 absentCombined ='); },
    input => { input.fragmentShader = input.fragmentShader.replace('vec2 combined =', 'vec2 unused =') + '\nvec2 combined = vec2(0.);'; },
    input => { input.uniforms.waterTime = { value: Infinity }; },
    input => { input.uniforms.harborReflection = { value: null }; }
  ];
  for (const corrupt of failures) {
    const input = parts().transformed; corrupt(input);
    const before = structuredClone(input), identity = input.uniforms;
    assert.throws(() => transformWaterReflectionShader(input, uniforms), /waterReflection/);
    assert.deepEqual(input, before); assert.equal(input.uniforms, identity);
  }
  for (const name of ['texture', 'matrix', 'enabled']) {
    const input = parts().transformed, before = structuredClone(input);
    assert.throws(() => transformWaterReflectionShader(input, { ...uniforms, [name]: null }), /uniform/);
    assert.deepEqual(input, before);
  }
  uniforms.enabled.value = NaN;
  assert.throws(() => transformWaterReflectionShader(parts().transformed, uniforms), /finite/);
  uniforms.texture.value.dispose();
});

test('reflection rejects malformed texture/matrix values and array uniforms before mutating a shader', () => {
  const uniforms = reflectedUniforms();
  for (const [name, values] of [
    ['texture', [null, {}, 42, { isTexture: false }]],
    ['matrix', [null, {}, new THREE.Matrix3(), { isMatrix4: true, elements: [] },
      ...[NaN, Infinity, 1e100, '1'].map(value => {
        const matrix = new THREE.Matrix4(); matrix.elements[7] = value; return matrix;
      })]]
  ]) for (const value of values) {
    const input = parts().transformed, before = structuredClone(input), identity = input.uniforms;
    assert.throws(() => transformWaterReflectionShader(input, { ...uniforms, [name]: { value } }),
      name === 'texture' ? /THREE.Texture/ : /THREE.Matrix4/);
    assert.deepEqual(input, before); assert.equal(input.uniforms, identity);
  }
  for (const name of ['texture', 'matrix', 'enabled']) {
    const array = []; array.value = uniforms[name].value;
    assert.throws(() => transformWaterReflectionShader(parts().transformed, { ...uniforms, [name]: array }), /caller-owned/);
  }
  const input = parts().transformed, result = transformWaterReflectionShader(input, uniforms);
  assert.deepEqual(Object.keys(result.uniforms).sort(),
    ['harborReflection', 'harborReflectionEnabled', 'harborReflectionMatrix', 'sentinel', 'waterTime']);
  uniforms.texture.value.dispose();
});

test('reflection chain validates malformed chunks and late missing contracts before mutation', () => {
  const r = rig();
  for (const chunk of ['common', 'normal_fragment_maps', 'opaque_fragment']) {
    const marker = `#include <${chunk}>`;
    for (const replacement of ['', marker + marker, `/* ${marker} */`]) {
      const input = shader(); input.fragmentShader = input.fragmentShader.replace(marker, replacement);
      const before = structuredClone(input), uniforms = input.uniforms;
      assert.throws(() => r.material.onBeforeCompile(input), /marker/);
      assert.deepEqual(input, before); assert.equal(input.uniforms, uniforms);
    }
  }
  const frozen = shader(); Object.freeze(frozen.uniforms);
  const beforeFrozen = structuredClone(frozen);
  assert.throws(() => r.material.onBeforeCompile(frozen), /mutable/);
  assert.deepEqual(frozen, beforeFrozen);
  r.dispose();
  const broken = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshPhysicalMaterial());
  let forwardedRenderer;
  broken.material.onBeforeCompile = function (input, renderer) {
    assert.equal(this, broken.material); forwardedRenderer = renderer;
    input.vertexShader += '\n// staged only'; input.uniforms.staged = { value: 99 };
  };
  const reflection = waterReflection(broken), input = shader(), before = structuredClone(input), renderer = {};
  assert.throws(() => broken.material.onBeforeCompile(input, renderer), /shader contract/);
  assert.equal(forwardedRenderer, renderer); assert.deepEqual(input, before);
  reflection.dispose(); broken.material.dispose(); broken.geometry.dispose();
});

test('reflection still accepts the legacy ocean waterPosition/waterTime/combined link', () => {
  const input = shader(), clock = time();
  input.vertexShader = input.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 waterPosition;')
    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nwaterPosition = (modelMatrix * vec4(position, 1.)).xyz;');
  input.fragmentShader = input.fragmentShader.replace('#include <common>',
    `#include <common>\nuniform float waterTime; varying vec3 waterPosition;\n${noiseGLSL}`)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec2 combined = vec2(0.);');
  input.uniforms.waterTime = clock;
  const uniforms = reflectedUniforms(), result = transformWaterReflectionShader(input, uniforms);
  assert.equal(result.uniforms.waterTime, clock);
  assert.match(result.fragmentShader, /harborReflectionMatrix/);
  uniforms.texture.value.dispose();
});

test('real vendor reflection keeps 768 target, 192 activation, one pass and caller time', () => {
  const r = rig(), { renderer, renders } = rendererFor(r);
  assert.equal(r.reflection.update(renderer, r.scene, r.camera, 191, 1200), false);
  assert.equal(r.reflection.update(renderer, r.scene, r.camera, 1200, 191), false);
  assert.equal(renders.length, 0);
  assert.equal(r.reflection.update(renderer, r.scene, r.camera, 192, 192), true);
  assert.equal(renders.length, 1);
  assert.equal(renders[0].target.width, 768); assert.equal(renders[0].target.height, 768);
  assert.equal(renders[0].target.samples, 0);
  assert.equal(r.compiled.uniforms.harborReflection.value, renders[0].target.texture);
  assert.equal(r.compiled.uniforms.waterTime, r.clock); assert.equal(r.clock.value, 0);
  r.camera.position.y = r.water.position.y; r.camera.updateMatrixWorld();
  assert.equal(r.reflection.update(renderer, r.scene, r.camera, 768, 768), false);
  assert.equal(r.compiled.uniforms.harborReflectionEnabled.value, 0);
  for (const [width, height] of [[NaN, 400], [400, Infinity], [-1, 400]]) {
    assert.throws(() => r.reflection.update(renderer, r.scene, r.camera, width, height), /finite/);
  }
  r.dispose();
});

test('the atlas fades berth reflections and skips the mirror pass entirely at regional scale', () => {
  const r = rig(), { renderer, renders } = rendererFor(r);
  try {
    assert.equal(r.reflection.update(renderer, r.scene, r.camera, 900, 600, .35), true);
    assert.equal(r.compiled.uniforms.harborReflectionEnabled.value, .35);
    assert.equal(r.reflection.update(renderer, r.scene, r.camera, 900, 600, 0), false);
    assert.equal(r.compiled.uniforms.harborReflectionEnabled.value, 0);
    assert.equal(renders.length, 1);
    assert.throws(() => r.reflection.update(renderer, r.scene, r.camera, 900, 600, NaN), /strength/);
  } finally { r.dispose(); }
});

test('real vendor render restores caller state on success and thrown errors', () => {
  for (const fail of [false, true]) {
    const r = rig(), { renderer, state } = rendererFor(r, fail);
    r.camera.viewport = new THREE.Vector4(21, 25, 444, 222);
    r.water.visible = false;
    const background = r.scene.background, target = state.target;
    const before = { viewport: state.viewport.clone(), scissor: state.scissor.clone(), color: state.color.clone(), alpha: state.alpha };
    const run = () => r.reflection.update(renderer, r.scene, r.camera, 900, 600);
    if (fail) assert.throws(run, /injected reflection render failure/); else assert.equal(run(), true);
    assert.equal(state.target, target);
    assert.deepEqual(state.viewport, before.viewport); assert.deepEqual(state.scissor, before.scissor);
    assert.deepEqual(state.color, before.color); assert.equal(state.alpha, before.alpha);
    assert.equal(state.scissorTest, true); assert.equal(r.scene.background, background);
    assert.equal(r.water.visible, false); assert.equal(renderer.xr.enabled, true);
    assert.equal(renderer.shadowMap.autoUpdate, true);
    if (fail) assert.equal(r.compiled.uniforms.harborReflectionEnabled.value, 0);
    r.dispose();
  }
});

test('world-plane reflection projection and unchanged clock repeat deterministically on CPU', () => {
  const r = rig(), { renderer, renders } = rendererFor(r);
  const cameraWorld = r.camera.matrixWorld.clone(), cameraProjection = r.camera.projectionMatrix.clone();
  r.clock.value = 8.125;
  r.reflection.update(renderer, r.scene, r.camera, 1100, 600);
  const first = r.compiled.uniforms.harborReflectionMatrix.value.clone();
  r.reflection.update(renderer, r.scene, r.camera, 1100, 600);
  assert.deepEqual(r.compiled.uniforms.harborReflectionMatrix.value.elements, first.elements);
  assert.equal(r.clock.value, 8.125);
  assert.deepEqual(r.camera.matrixWorld.elements, cameraWorld.elements);
  assert.deepEqual(r.camera.projectionMatrix.elements, cameraProjection.elements);
  const point = new THREE.Vector3(2.5, r.water.position.y, -3);
  const uv = point.clone().applyMatrix4(first);
  const reflectionCamera = renders[0].camera;
  // x/y projection is unchanged by the vendor's oblique near-plane clipping.
  const projected = point.clone().applyMatrix4(reflectionCamera.matrixWorldInverse).applyMatrix4(reflectionCamera.projectionMatrix);
  assert.ok(Math.abs(uv.x - (projected.x + 1) * .5) < 1e-12);
  assert.ok(Math.abs(uv.y - (projected.y + 1) * .5) < 1e-12);
  r.dispose();
});

test('independent reflectors own distinct targets/matrices and may share only the caller clock', () => {
  const clock = { value: 9 }, a = rig({ time: clock }), b = rig({ time: clock });
  const rendererA = rendererFor(a), rendererB = rendererFor(b);
  const keys = ['harborReflection', 'harborReflectionMatrix', 'harborReflectionEnabled'];
  for (const key of keys) {
    assert.notEqual(a.compiled.uniforms[key], b.compiled.uniforms[key]);
    if (key !== 'harborReflectionEnabled') assert.notEqual(a.compiled.uniforms[key].value, b.compiled.uniforms[key].value);
  }
  assert.equal(a.material.customProgramCacheKey(), b.material.customProgramCacheKey());
  a.reflection.update(rendererA.renderer, a.scene, a.camera, 400, 400);
  b.reflection.update(rendererB.renderer, b.scene, b.camera, 400, 400);
  assert.notEqual(rendererA.renders[0].target, rendererB.renders[0].target);
  a.dispose();
  assert.equal(b.compiled.uniforms.harborReflectionEnabled.value, 1);
  assert.equal(b.compiled.uniforms.waterTime, clock);
  clock.value = 10; b.material.onBeforeRender();
  assert.equal(b.compiled.uniforms.waterTime.value, 10);
  assert.equal(b.reflection.update(rendererB.renderer, b.scene, b.camera, 400, 400), true);
  b.dispose();
});

test('reflection disposal is idempotent, releases owned resources, restores hooks and never disposes caller resources', () => {
  const r = rig(), { renderer, renders } = rendererFor(r);
  const key = r.material.customProgramCacheKey();
  assert.ok(key.includes(WATER_REFLECTION_VERSION)); assert.ok(key.includes(WATER_SURFACE_MATERIAL_VERSION));
  assert.equal(r.material.customProgramCacheKey(), key);
  assert.throws(() => waterReflection(r.water), /already attached/);
  r.reflection.update(renderer, r.scene, r.camera, 400, 400);
  const released = [];
  const geometryDispose = THREE.BufferGeometry.prototype.dispose, materialDispose = THREE.Material.prototype.dispose;
  let targetDisposals = 0, callerDisposals = 0;
  renders[0].target.addEventListener('dispose', () => targetDisposals++);
  r.geometry.addEventListener('dispose', () => callerDisposals++);
  r.material.addEventListener('dispose', () => callerDisposals++);
  THREE.BufferGeometry.prototype.dispose = function () { released.push(this.type); geometryDispose.call(this); };
  THREE.Material.prototype.dispose = function () { released.push(this.type); materialDispose.call(this); };
  try { r.reflection.dispose(); r.reflection.dispose(); }
  finally { THREE.BufferGeometry.prototype.dispose = geometryDispose; THREE.Material.prototype.dispose = materialDispose; }
  assert.deepEqual(released.sort(), ['PlaneGeometry', 'ShaderMaterial']);
  assert.equal(targetDisposals, 1); assert.equal(callerDisposals, 0);
  assert.equal(r.reflection.update(null, null, null, 500, 500), false);
  assert.equal(r.compiled.uniforms.harborReflectionEnabled.value, 0);
  assert.equal(r.material.customProgramCacheKey().includes(WATER_REFLECTION_VERSION), false);
  const input = shader(); r.material.onBeforeCompile(input);
  assert.equal(input.uniforms.waterTime, r.clock); assert.equal(input.uniforms.harborReflection, undefined);
  const replacement = waterReflection(r.water);
  const externalCompile = () => {}, externalKey = () => 'external-owner';
  r.material.onBeforeCompile = externalCompile; r.material.customProgramCacheKey = externalKey;
  replacement.dispose();
  assert.equal(r.material.onBeforeCompile, externalCompile); assert.equal(r.material.customProgramCacheKey, externalKey);
  r.material.dispose(); r.geometry.dispose();
});

test('regional water may add caller-owned bathymetric tint; local water cannot', () => {
  const clock = time(), texture = new THREE.Texture(), bounds = [-30, 0, 60, 72];
  let disposed = 0; texture.addEventListener('dispose', () => disposed++);
  const material = waterSurfaceMaterial(THREE, noiseGLSL, { time: clock, surfaceScale: 3, regional: true, detail: { texture, bounds } });
  const plain = waterSurfaceMaterial(THREE, noiseGLSL, { time: clock, surfaceScale: 3, regional: true });
  assert.notEqual(material.customProgramCacheKey(), plain.customProgramCacheKey());
  const compiled = shader();
  material.onBeforeCompile(compiled);
  assert.equal(compiled.uniforms.waterDetailMap.value, texture);
  assert.deepEqual(Object.values(compiled.uniforms.waterDetailBounds.value), bounds);
  assert.match(compiled.fragmentShader, /uniform sampler2D waterDetailMap;/);
  assert.match(compiled.fragmentShader, /diffuseColor\.rgb = mix\(diffuseColor\.rgb, waterTint, waterDetailWeight\);/);
  assert.throws(() => waterSurfaceMaterial(THREE, noiseGLSL, { time: clock, detail: { texture, bounds } }), /detail requires regional/);
  assert.throws(() => waterSurfaceMaterial(THREE, noiseGLSL, { time: clock, regional: true, detail: { bounds } }), /detail requires regional/);
  for (const item of [material, plain]) item.dispose();
  assert.equal(disposed, 0, 'The caller owns the shared detail texture.');
});
