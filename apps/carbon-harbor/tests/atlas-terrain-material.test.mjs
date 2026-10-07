import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  ATLAS_TERRAIN_MATERIAL_VERSION,
  atlasTerrainMaterial,
  transformAtlasTerrainShader
} from '../src/atlas-terrain-material.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const worldSource = readFileSync(new URL('../src/world.mjs', import.meta.url), 'utf8');
const noiseGLSL = worldSource.match(/const SURFACE_NOISE = `([\s\S]*?)`;/)?.[1];
assert.ok(noiseGLSL, 'Tests use the existing shared noise, not a copied implementation.');

function standardShader() {
  return {
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    uniforms: { sentinel: { value: 7 } },
    name: 'source-preservation-sentinel'
  };
}

function additions(before, after, chunks) {
  let remainder = after;
  const inserted = [];
  for (let index = chunks.length - 1; index >= 0; index--) {
    const marker = `#include <${chunks[index]}>`;
    const originalTail = before.slice(before.indexOf(marker) + marker.length);
    assert.ok(remainder.endsWith(originalTail), `Unmodified source after ${marker}`);
    const start = remainder.indexOf(marker) + marker.length;
    const end = remainder.length - originalTail.length;
    inserted.unshift(remainder.slice(start, end));
    remainder = remainder.slice(0, start) + originalTail;
  }
  assert.equal(remainder, before, 'Only declared insertion points change.');
  return inserted;
}

function smoothstep(low, high, value) {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

function scalarExpression(expression, inputs = {}) {
  const functions = {
    smoothstep,
    min: Math.min,
    max: Math.max,
    abs: Math.abs,
    length: value => Array.isArray(value) ? Math.hypot(...value) : Math.abs(value),
    clamp: (value, low, high) => Math.min(high, Math.max(low, value)),
    mix: (a, b, weight) => a + (b - a) * weight
  };
  const scope = { ...functions, ...inputs };
  return Function(...Object.keys(scope), `return (${expression});`)(...Object.values(scope));
}

function scalarFormula(source, name, inputs = {}) {
  const expression = source.match(new RegExp(`(?:float|vec2) ${name} = ([^;]+);`))?.[1];
  assert.ok(expression, `Shader declares ${name}`);
  // Evaluate the module's scalar expressions, rather than duplicate shader constants.
  return scalarExpression(expression, inputs);
}

test('each material owns its state and disposal without allocating surface resources', () => {
  const a = atlasTerrainMaterial(THREE, noiseGLSL);
  const b = atlasTerrainMaterial(THREE, noiseGLSL);
  assert.ok(a.isMeshStandardMaterial);
  assert.notEqual(a, b);
  assert.notEqual(a.uuid, b.uuid);
  assert.notEqual(a.color, b.color);
  assert.notEqual(a.onBeforeCompile, b.onBeforeCompile);
  assert.notEqual(a.userData, b.userData);
  assert.notEqual(a.defines, b.defines);
  assert.equal(a.color.getHex(), 0xffffff);
  assert.equal(a.roughness, .92);
  assert.equal(a.envMapIntensity, .18);
  assert.equal(a.metalness, 0);
  assert.equal(a.displacementMap, null);
  assert.equal(a.normalMap, null);
  assert.equal(a.bumpMap, null);
  assert.equal(a.map, null);
  const baseline = new THREE.MeshStandardMaterial();
  assert.deepEqual(a.defines, baseline.defines);
  baseline.dispose();
  assert.equal(Object.values(a).some(value => value?.isTexture), false);
  const disposed = [];
  a.addEventListener('dispose', () => disposed.push('a'));
  b.addEventListener('dispose', () => disposed.push('b'));
  a.color.set(0x000000);
  a.roughness = .4;
  a.dispose();
  assert.deepEqual(disposed, ['a']);
  assert.equal(b.color.getHex(), 0xffffff);
  assert.equal(b.roughness, .92);
  const shader = standardShader();
  b.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /atlasRockExposure/);
  b.dispose();
  assert.deepEqual(disposed, ['a', 'b']);
});

test('cache identity is stable, versioned, and distinguishes supplied noise source', () => {
  const a = atlasTerrainMaterial(THREE, noiseGLSL);
  const b = atlasTerrainMaterial(THREE, noiseGLSL);
  const changed = atlasTerrainMaterial(THREE, `${noiseGLSL}\n// Different shared source.`);
  assert.equal(a.customProgramCacheKey(), a.customProgramCacheKey());
  assert.equal(a.customProgramCacheKey(), b.customProgramCacheKey());
  assert.ok(a.customProgramCacheKey().includes(ATLAS_TERRAIN_MATERIAL_VERSION));
  assert.notEqual(a.customProgramCacheKey(), changed.customProgramCacheKey());
  a.onBeforeCompile(standardShader());
  assert.equal(a.customProgramCacheKey(), b.customProgramCacheKey());
  for (const material of [a, b, changed]) material.dispose();
});

test('invalid shared-noise input fails before material allocation or shader changes', () => {
  let allocations = 0;
  const fakeThree = { MeshStandardMaterial: class { constructor() { allocations++; } } };
  for (const invalid of [undefined, null, 1, '', ' ', 'float unrelated(vec2 p) { return 0.; }',
    '// float surfaceFbm(vec2 p) { return 0.; }',
    '/* float surfaceFbm(vec2 p) { return 0.; } */',
    'float surfaceFbm(vec2 p);']) {
    const shader = standardShader();
    const before = structuredClone(shader);
    assert.throws(() => atlasTerrainMaterial(fakeThree, invalid), /noiseGLSL/);
    assert.throws(() => transformAtlasTerrainShader(shader, invalid), /noiseGLSL/);
    assert.deepEqual(shader, before);
  }
  assert.equal(allocations, 0);
  assert.throws(() => atlasTerrainMaterial(null, noiseGLSL), /THREE.MeshStandardMaterial/);
  assert.throws(() => atlasTerrainMaterial({}, noiseGLSL), /THREE.MeshStandardMaterial/);
});

test('missing, duplicate or reordered required chunks fail atomically', () => {
  const material = atlasTerrainMaterial(THREE, noiseGLSL);
  const markers = {
    vertexShader: ['common', 'defaultnormal_vertex', 'begin_vertex', 'worldpos_vertex'],
    fragmentShader: ['common', 'color_fragment', 'normal_fragment_begin', 'normal_fragment_maps']
  };
  for (const [stage, chunks] of Object.entries(markers)) {
    for (const chunk of chunks) {
      const marker = `#include <${chunk}>`;
      for (const replacement of ['', `${marker}\n${marker}`]) {
        const shader = standardShader();
        shader[stage] = shader[stage].replace(marker, replacement);
        const before = structuredClone(shader);
        const uniforms = shader.uniforms;
        assert.throws(() => material.onBeforeCompile(shader), error =>
          error.message.includes(stage) && error.message.includes(marker));
        assert.deepEqual(shader, before);
        assert.equal(shader.uniforms, uniforms);
      }
    }
    const shader = standardShader();
    const lastMarker = `#include <${chunks.at(-1)}>`;
    shader[stage] = lastMarker + '\n' + shader[stage].replace(lastMarker, '');
    const before = structuredClone(shader);
    assert.throws(() => material.onBeforeCompile(shader), /chunk order/);
    assert.deepEqual(shader, before);
  }
  for (const stage of Object.keys(markers)) {
    const shader = standardShader();
    shader[stage] = null;
    const before = structuredClone(shader);
    assert.throws(() => material.onBeforeCompile(shader), new RegExp(stage));
    assert.deepEqual(shader, before);
  }
  const shader = standardShader();
  shader.fragmentShader = shader.fragmentShader.replace('varying vec3 vViewPosition;', '');
  const before = structuredClone(shader);
  assert.throws(() => material.onBeforeCompile(shader), /vViewPosition/);
  assert.deepEqual(shader, before);
  assert.throws(() => transformAtlasTerrainShader(null, noiseGLSL), /shader object/);
  material.dispose();
});

test('pure transformation preserves uniforms and source outside five insertion chunks', () => {
  const shader = standardShader();
  const before = structuredClone(shader);
  Object.freeze(shader.uniforms.sentinel);
  Object.freeze(shader.uniforms);
  Object.freeze(shader);
  const transformed = transformAtlasTerrainShader(shader, noiseGLSL);
  assert.notEqual(transformed, shader);
  assert.deepEqual(shader, before);
  assert.equal(transformed.uniforms, shader.uniforms);
  assert.equal(transformed.uniforms.sentinel, shader.uniforms.sentinel);
  assert.equal(transformed.name, shader.name);
  assert.deepEqual(Object.keys(transformed), Object.keys(shader));
  additions(shader.vertexShader, transformed.vertexShader, ['common', 'worldpos_vertex']);
  const fragment = additions(shader.fragmentShader, transformed.fragmentShader,
    ['common', 'color_fragment', 'normal_fragment_maps']);
  assert.ok(fragment[0].includes(noiseGLSL));
  assert.equal(transformed.fragmentShader.split(noiseGLSL).length, 2);
  const mutable = standardShader();
  const originalUniforms = mutable.uniforms;
  const material = atlasTerrainMaterial(THREE, noiseGLSL);
  material.onBeforeCompile(mutable);
  assert.equal(mutable.vertexShader, transformed.vertexShader);
  assert.equal(mutable.fragmentShader, transformed.fragmentShader);
  assert.equal(mutable.uniforms, originalUniforms);
  material.dispose();
});

test('commented markers and declarations cannot satisfy the shader contract', () => {
  for (const [stage, chunks] of Object.entries({
    vertexShader: ['common', 'defaultnormal_vertex', 'begin_vertex', 'worldpos_vertex'],
    fragmentShader: ['common', 'color_fragment', 'normal_fragment_begin', 'normal_fragment_maps']
  })) {
    for (const chunk of chunks) {
      for (const comment of [marker => `/* ${marker} */`, marker => `// ${marker}\n`]) {
        const shader = standardShader(), marker = `#include <${chunk}>`;
        shader[stage] = shader[stage].replace(marker, comment(marker));
        const before = structuredClone(shader);
        assert.throws(() => transformAtlasTerrainShader(shader, noiseGLSL),
          /expected exactly one/);
        assert.deepEqual(shader, before);
      }
    }
  }
  const shader = standardShader();
  shader.fragmentShader = shader.fragmentShader.replace('varying vec3 vViewPosition;',
    '/* varying vec3 vViewPosition; */');
  const before = structuredClone(shader);
  assert.throws(() => transformAtlasTerrainShader(shader, noiseGLSL), /vViewPosition/);
  assert.deepEqual(shader, before);
});

test('insertion uses active chunks and preserves comments containing markers or reserved names', () => {
  const shader = standardShader(), expected = transformAtlasTerrainShader(shader, noiseGLSL);
  const comment = '// #include <common> atlasWorldPosition\n'
    + '/* #include <worldpos_vertex>\n#include <color_fragment>\n'
    + '#include <normal_fragment_maps> atlasTerrainFilter */\n';
  shader.vertexShader = comment + shader.vertexShader;
  shader.fragmentShader = comment + shader.fragmentShader;
  const before = structuredClone(shader);
  const transformed = transformAtlasTerrainShader(shader, noiseGLSL);
  assert.deepEqual(shader, before);
  for (const stage of ['vertexShader', 'fragmentShader']) {
    assert.equal(transformed[stage], comment + expected[stage]);
  }
});

test('repeat transformation or reserved terrain declarations fail without a partial injection', () => {
  const material = atlasTerrainMaterial(THREE, noiseGLSL);
  const transformed = transformAtlasTerrainShader(standardShader(), noiseGLSL);
  const candidates = [transformed];
  for (const stage of ['vertexShader', 'fragmentShader']) {
    const shader = standardShader();
    shader[stage] += '\nvarying vec3 atlasWorldPosition;';
    candidates.push(shader);
  }
  for (const shader of candidates) {
    const before = structuredClone(shader), uniforms = shader.uniforms;
    assert.throws(() => transformAtlasTerrainShader(shader, noiseGLSL), /reserved terrain symbols/);
    assert.throws(() => material.onBeforeCompile(shader), /reserved terrain symbols/);
    assert.deepEqual(shader, before);
    assert.equal(shader.uniforms, uniforms);
  }
  material.dispose();
});

test('installed MeshStandard chunks provide all normal variables used by the injection', () => {
  const shader = standardShader();
  const transformed = transformAtlasTerrainShader(shader, noiseGLSL);
  assert.match(THREE.ShaderChunk.defaultnormal_vertex, /vec3 transformedNormal/);
  assert.match(THREE.ShaderChunk.begin_vertex, /vec3 transformed/);
  assert.match(THREE.ShaderChunk.common, /vec3 transformNormalByInverseViewMatrix/);
  assert.match(THREE.ShaderChunk.normal_fragment_begin, /vec3 normal/);
  assert.match(shader.fragmentShader, /varying vec3 vViewPosition;/);
  assert.ok(transformed.fragmentShader.indexOf('vec2 atlasHeightDifferential')
    < transformed.fragmentShader.indexOf('#include <normal_fragment_maps>'));
  assert.match(transformed.vertexShader, /modelMatrix \* vec4\(transformed, 1\.\)/);
  assert.match(transformed.vertexShader, /transformNormalByInverseViewMatrix\(transformedNormal, viewMatrix\)/);
  assert.match(transformed.fragmentShader, /normalize\(atlasWorldNormal\)\.y/);
  assert.match(transformed.fragmentShader, /-atlasP\.y \* \.5 \+ 36\./);
  assert.doesNotMatch(transformed.vertexShader, /(?:transformed|gl_Position)\s*[+*-/]?=/);
});

test('fixed four-sample hierarchy filters contributions and introduces no textures or loops', () => {
  const shader = standardShader();
  const transformed = transformAtlasTerrainShader(shader, noiseGLSL);
  const [common, color, normal] = additions(shader.fragmentShader, transformed.fragmentShader,
    ['common', 'color_fragment', 'normal_fragment_maps']);
  const owned = (common.replace(noiseGLSL, '') + color + normal)
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n\r]*/g, '');
  assert.equal((owned.match(/\bsurfaceFbm\s*\(/g) ?? []).length, 4);
  assert.doesNotMatch(owned,
    /\b(?:for|while|do|texture|texture2D|textureLod|sampler2D|samplerCube|uniform|discard)\b|#define/);
  assert.equal((owned.match(/\bif\s*\(/g) ?? []).length, 1);
  assert.match(common, /length\(fwidth\(p\)\) \* 2\.03/);
  assert.ok(color.indexOf('atlasTerrainFilter') < color.indexOf('surfaceFbm'));
  for (const layer of ['Region', 'Soil', 'Stone', 'Finish']) {
    assert.match(color, new RegExp(`float atlas${layer}Filter = atlasTerrainFilter`));
  }
  assert.match(color, /mix\(\.5, atlasRegionNoise, atlasRegionFilter\)/);
  assert.match(color, /mix\(\.5, atlasSoilNoise, atlasSoilFilter\)/);
  assert.match(color, /mix\(\.5, atlasStoneNoise, atlasStoneFilter\)/);
  assert.match(color, /mix\(\.5, atlasFinishNoise, atlasFinishFilter\)/);
  assert.match(color, /\(atlasStonePatch - \.5\) \* atlasFinishContrast/);
  assert.doesNotMatch(color, /cameraPosition|vViewPosition|directionalLights|gl_FragCoord/);
  assert.match(color, /vec3 atlasAlbedo = mix\(atlasSoil, atlasStone, atlasRockExposure\)/);
});

test('bump differentiates raw fields, never exposure or footprint fades', () => {
  const shader = standardShader();
  const transformed = transformAtlasTerrainShader(shader, noiseGLSL);
  const [, color, normal] = additions(shader.fragmentShader, transformed.fragmentShader,
    ['common', 'color_fragment', 'normal_fragment_maps']);
  assert.match(color, /float atlasStoneHeight = atlasStoneNoise \* \.009;/);
  assert.match(color, /float atlasFinishHeight = atlasFinishNoise \* \.009;/);
  const differentiated = [...(color + normal).matchAll(/\bdFd[xy]\(([^()]*)\)/g)].map(match => match[1]);
  assert.deepEqual(differentiated, [
    'atlasStoneHeight', 'atlasStoneHeight', 'atlasFinishHeight', 'atlasFinishHeight',
    '-vViewPosition', '-vViewPosition'
  ]);
  assert.match(color, /atlasStoneDifferential \* atlasStoneFilter \* atlasStoneWeight/);
  assert.match(color, /atlasFinishDifferential \* atlasFinishFilter \* \(1\. - atlasStoneWeight\)/);
  assert.match(normal, /min\(1\., abs\(atlasDet\) \* \.16 \/ max\(length\(atlasGradient\), 1e-10\)\)/);
  assert.match(normal, /if \(abs\(atlasDet\) > 1e-10\)/);
  assert.ok(normal.indexOf('dFdy(-vViewPosition)') < normal.indexOf('if ('));
});

test('filter, exposure, and perturbation formulas remain bounded across extreme inputs', () => {
  const transformed = transformAtlasTerrainShader(standardShader(), noiseGLSL);
  const filterMatch = transformed.fragmentShader.match(/1\. - smoothstep\((\.35), (1\.1), length\(fwidth\(p\)\) \* (2\.03)\)/);
  assert.ok(filterMatch);
  const [, low, high, octave] = filterMatch.map(Number);
  let previous = 1;
  for (let footprint = 0; footprint < 4; footprint += .01) {
    const fade = 1 - smoothstep(low, high, footprint * octave);
    assert.ok(fade >= 0 && fade <= 1 && fade <= previous);
    if (footprint >= high / octave) assert.equal(fade, 0);
    previous = fade;
  }
  assert.match(transformed.fragmentShader,
    /clamp\(1\. - \(1\. - atlasSlopeExposure\) \* \(1\. - atlasUplandExposure\), 0\., \.86\)/);
  for (const height of [-5, 0, .025, .1, .42, .48, 1, 1.55, 2, 20]) {
    for (const slope of [0, .008, .02, .15, .5, 1]) {
      for (const region of [0, .25, .5, .75, 1]) {
        const inputs = {
          atlasWorldPosition: { y: height }, atlasSlope: slope, atlasRegion: region,
          atlasSoilPatch: region, atlasSoilNoise: region, atlasSoilFilter: 1, fwidth: () => 0
        };
        inputs.atlasContactOffset = scalarFormula(transformed.fragmentShader, 'atlasContactOffset', inputs);
        inputs.atlasContactWidth = scalarFormula(transformed.fragmentShader, 'atlasContactWidth', inputs);
        inputs.atlasUpland = scalarFormula(transformed.fragmentShader, 'atlasUpland', inputs);
        inputs.atlasSlopeExposure = scalarFormula(transformed.fragmentShader, 'atlasSlopeExposure', inputs);
        inputs.atlasUplandExposure = scalarFormula(transformed.fragmentShader, 'atlasUplandExposure', inputs);
        const exposure = scalarFormula(transformed.fragmentShader, 'atlasRockExposure', inputs);
        assert.ok(Number.isFinite(exposure) && exposure >= 0 && exposure <= .86);
        if (height <= 0 || slope === 0) assert.equal(exposure, 0);
      }
    }
  }
  const limiter = transformed.fragmentShader.match(/atlasGradient \*= ([^;]+);/)?.[1];
  assert.ok(limiter);
  for (const det of [-1e8, -1, -1e-9, 0, 1e-12, 1e-9, 1, 1e8]) {
    for (const magnitude of [0, 1e-15, .001, 1, 1e8]) {
      const limited = magnitude * scalarExpression(limiter, {
        atlasDet: det, atlasGradient: [magnitude, 0, 0]
      });
      assert.ok(Number.isFinite(limited));
      assert.ok(limited <= Math.abs(det) * .16 + 1e-15);
    }
  }
});

test('complementary projections bound cliff conditioning and filter the actual coordinates', t => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  const projections = [];
  for (const layer of ['Stone', 'Finish']) {
    const projection = source.match(new RegExp(
      `vec2 atlas${layer}P = mat2\\(([^)]+)\\) \\* atlasWorldPosition\\.([xyz]{2});`
    ));
    assert.ok(projection);
    const matrix = projection[1].split(',').map(Number);
    const axes = [...projection[2]].map(axis => 'xyz'.indexOf(axis));
    const project = position => {
      const [a, b] = axes.map(axis => position[axis]);
      return [matrix[0] * a + matrix[2] * b, matrix[1] * a + matrix[3] * b];
    };
    projections.push(project);
    assert.equal(Math.hypot(...project([0, 1, 0])), 1);
    const sampleScale = source.match(new RegExp(`surfaceFbm\\(atlas${layer}P \\* ([\\d.]+)`))?.[1];
    assert.equal(Number(sampleScale), 3,
      'Both face projections use the same resolvable mid-scale band, without directional scale bias.');
    assert.ok(source.includes(`atlas${layer}Filter = atlasTerrainFilter(atlas${layer}P * ${sampleScale})`));
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  let worstVertical = 0, worstSteep = 0;
  for (let inclination = 60; inclination <= 90; inclination += 5) {
    const tilt = inclination * Math.PI / 180;
    for (let angle = 0; angle < 360; angle++) {
      const heading = angle * Math.PI / 180;
      const nx = Math.sin(tilt) * Math.cos(heading), nz = Math.sin(tilt) * Math.sin(heading);
      const weight = scalarFormula(source, 'atlasStoneWeight',
        { atlasProjectionWeights: { x: nx * nx, y: nz * nz } });
      const horizontal = [-Math.sin(heading), 0, Math.cos(heading)];
      const vertical = [Math.cos(tilt) * Math.cos(heading), -Math.sin(tilt),
        Math.cos(tilt) * Math.sin(heading)];
      const gram = projections.map(project => {
        const h = project(horizontal), v = project(vertical);
        return [dot(h, h), dot(h, v), dot(v, v)];
      });
      const [a, b, c] = gram[0].map((value, index) => value * weight + gram[1][index] * (1 - weight));
      const spread = Math.hypot(a - c, 2 * b);
      const condition = Math.sqrt((a + c + spread) / (a + c - spread));
      assert.ok(Number.isFinite(condition) && condition <= 2);
      worstSteep = Math.max(worstSteep, condition);
      if (inclination === 90) worstVertical = Math.max(worstVertical, condition);
    }
  }
  assert.ok(worstVertical <= Math.SQRT2 + 1e-12);
  const edgeOnWeight = scalarFormula(source, 'atlasStoneWeight', { atlasProjectionWeights: { x: 0, y: 1 } });
  assert.ok(edgeOnWeight < .02);
  t.diagnostic(`2520 cliff orientations: worst weighted coordinate condition ${worstSteep.toFixed(4)}; vertical ${worstVertical.toFixed(4)}; edge-on weight ${(edgeOnWeight * 100).toFixed(3)}%. Not a rendered-noise or visual-quality metric.`);
});

test('restrained rock palette and graded finish contrast stay within material bounds', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  const rock = source.match(/vec3 atlasStone = mix\(vec3\(([^)]+)\), vec3\(([^)]+)\), atlasStonePatch\)/);
  assert.ok(rock);
  for (const endpoint of rock.slice(1)) {
    const channels = endpoint.split(',').map(Number);
    assert.ok(channels.every(value => value >= .26 && value <= .37), 'Lift dark rock without pale cream endpoints.');
    assert.ok(channels[1] >= channels[0] && channels[0] >= channels[2]);
  }
  const soilContrast = scalarFormula(source, 'atlasFinishContrast', { atlasRockExposure: 0 });
  const rockContrast = scalarFormula(source, 'atlasFinishContrast', { atlasRockExposure: .86 });
  assert.ok(soilContrast < rockContrast && soilContrast >= 0 && rockContrast <= .10);
  for (const exposure of [0, .25, .5, .86]) {
    const contrast = scalarFormula(source, 'atlasFinishContrast', { atlasRockExposure: exposure });
    for (const noise of [0, .5, 1]) {
      for (const fade of [0, .25, 1]) {
        const gain = 1 + (noise - .5) * contrast * fade;
        assert.ok(gain >= .95 && gain <= 1.05, 'Finish is bounded modulation, not dark freckles.');
        if (fade === 0) assert.equal(gain, 1);
      }
    }
  }
});

test('actual differential formula vanishes when filtered and cannot create mask-border normals', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  for (const exposure of [0, .2, .5, .86]) {
    const inputs = {
      atlasRockExposure: exposure,
      atlasStoneWeight: .5,
      atlasStoneDifferential: 0,
      atlasFinishDifferential: 0,
      atlasStoneFilter: 1,
      atlasFinishFilter: 1
    };
    assert.equal(scalarFormula(source, 'atlasHeightDifferential', inputs), 0,
      'Changing exposure with a constant height field produces no bump.');
    inputs.atlasStoneDifferential = .2;
    inputs.atlasFinishDifferential = .1;
    inputs.atlasStoneFilter = 0;
    inputs.atlasFinishFilter = 0;
    assert.equal(scalarFormula(source, 'atlasHeightDifferential', inputs), 0);
    inputs.atlasStoneFilter = 1;
    inputs.atlasFinishFilter = 1;
    const near = scalarFormula(source, 'atlasHeightDifferential', inputs);
    assert.ok(Number.isFinite(near) && near >= 0 && near <= .3);
    inputs.atlasStoneFilter = .5;
    inputs.atlasFinishFilter = .5;
    assert.equal(scalarFormula(source, 'atlasHeightDifferential', inputs), near * .5);
  }
});

test('projection blending cannot differentiate mask boundaries or restore filtered fields', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  for (const weight of [0, .02, .25, .5, .75, .98, 1]) {
    const inputs = {
      atlasStoneWeight: weight,
      atlasStoneNoise: 1,
      atlasFinishNoise: 0,
      atlasStoneFilter: 0,
      atlasFinishFilter: 0,
      atlasRockExposure: .86,
      atlasStoneDifferential: 0,
      atlasFinishDifferential: 0
    };
    assert.equal(scalarFormula(source, 'atlasStonePatch', inputs), .5);
    assert.equal(scalarFormula(source, 'atlasHeightDifferential', inputs), 0);
    inputs.atlasStoneFilter = 1;
    inputs.atlasFinishFilter = 1;
    assert.equal(scalarFormula(source, 'atlasStonePatch', inputs), weight);
    assert.equal(scalarFormula(source, 'atlasHeightDifferential', inputs), 0,
      'Weight changes cannot generate normals when raw heights are constant.');
  }
});

test('slope contacts use filtered soil retention with raw-input antialiasing, never cap height alone', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  const footprints = [...source.replace(noiseGLSL, '').matchAll(/\bfwidth\(([^()]*)\)/g)]
    .map(match => match[1]);
  assert.deepEqual(footprints, ['p', 'atlasSlope', 'atlasSoilNoise'],
    'No derivative of a footprint, mask, filtered field, or blend weight is introduced.');
  for (const height of [-5, 0, .04, .055, .3, .5, 1.55, 20]) {
    for (const noise of [0, .25, .5, .75, 1]) {
      for (const fade of [0, .25, 1]) {
        for (const footprint of [0, .005, .05, .5, 2]) {
          let previous = 0;
          for (const slope of [0, .008, .025, .05, .075, .1, .125, .16, .22, .28, .32, 1]) {
            const inputs = {
              atlasWorldPosition: { y: height }, atlasSlope: slope,
              atlasSoilNoise: noise, atlasSoilFilter: fade, fwidth: () => footprint
            };
            for (const name of ['atlasSoilPatch', 'atlasContactOffset', 'atlasContactWidth',
              'atlasUpland', 'atlasSlopeExposure', 'atlasUplandExposure', 'atlasRockExposure']) {
              inputs[name] = scalarFormula(source, name, inputs);
              assert.ok(Number.isFinite(inputs[name]), `${name} is finite`);
            }
            assert.ok(inputs.atlasContactWidth >= .10);
            assert.ok(Math.abs(inputs.atlasContactOffset) <= .014);
            assert.ok(inputs.atlasRockExposure >= 0 && inputs.atlasRockExposure <= .86);
            assert.ok(inputs.atlasRockExposure >= previous - 1e-12,
              'Existing slope, not elevation or random mottling, orders material exposure.');
            if (height <= .055 || slope === 0) assert.equal(inputs.atlasRockExposure, 0);
            if (fade === 0) {
              assert.equal(inputs.atlasContactOffset, 0, 'A filtered-away field cannot move a contact.');
              assert.equal(inputs.atlasContactWidth, .10 + footprint,
                'Filtered-away soil cannot broaden a contact through its raw noise derivative.');
            }
            if (height >= .5 && footprint === 0) {
              if (slope <= .05) assert.equal(inputs.atlasSlopeExposure, 0);
              if (slope >= .32) assert.equal(inputs.atlasSlopeExposure, 1);
            }
            previous = inputs.atlasRockExposure;
          }
        }
      }
    }
  }
});

test('contact antialiasing broadens unresolved material boundaries instead of adding contrast', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  const inputs = {
    atlasWorldPosition: { y: 1 }, atlasSlope: .17,
    atlasSoilNoise: .5, atlasSoilFilter: 1, atlasSoilPatch: .5
  };
  inputs.atlasContactOffset = scalarFormula(source, 'atlasContactOffset', inputs);
  let previousDistance = 1;
  for (const footprint of [0, .001, .005, .02, .1, .5, 2]) {
    inputs.fwidth = () => footprint;
    inputs.atlasContactWidth = scalarFormula(source, 'atlasContactWidth', inputs);
    const exposure = scalarFormula(source, 'atlasSlopeExposure', inputs);
    const distance = Math.abs(exposure - .5);
    assert.ok(distance <= previousDistance, 'A wider pixel footprint softens the contact consistently.');
    previousDistance = distance;
  }
});

test('resolved rock exposure grades across hillsides without a narrow shoulder band', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  const exposureAt = (slope, height, noise, fade) => {
    const inputs = {
      atlasWorldPosition: { y: height }, atlasSlope: slope,
      atlasSoilNoise: noise, atlasSoilFilter: fade, fwidth: () => 0
    };
    for (const name of ['atlasSoilPatch', 'atlasContactOffset', 'atlasContactWidth',
      'atlasUpland', 'atlasSlopeExposure', 'atlasUplandExposure', 'atlasRockExposure']) {
      inputs[name] = scalarFormula(source, name, inputs);
    }
    return inputs;
  };
  for (const height of [.055, .3, .5, 1.55, 20]) {
    for (const noise of [0, .25, .5, .75, 1]) {
      for (const fade of [0, .25, 1]) {
        let previous = 0;
        for (let step = 0; step <= 200; step++) {
          const slope = step / 200;
          const result = exposureAt(slope, height, noise, fade);
          const exposure = result.atlasRockExposure;
          assert.ok(exposure >= previous - 1e-12 && exposure - previous <= .0421,
            'A .005 slope step cannot create a narrow high-contrast rock collar.');
          if (slope <= .05) assert.equal(exposure, 0,
            'Elevation alone cannot tint flat or gently rolling uplands as rock.');
          if (slope <= .1) assert.ok(exposure <= .09,
            'Shoulders remain soil-dominant across the entire retained noise range.');
          if (slope >= .32 && height >= .5) assert.equal(exposure, .86,
            'Steep existing faces retain the original maximum rock exposure.');
          if (result.atlasSlopeExposure === 0) assert.equal(result.atlasUplandExposure, 0);
          previous = exposure;
        }
      }
    }
  }
  for (const slope of [.1, .14, .18, .22, .26]) {
    const dry = exposureAt(slope, 1.55, 0, 1).atlasRockExposure;
    const retained = exposureAt(slope, 1.55, 1, 1).atlasRockExposure;
    assert.ok(retained - dry <= .235,
      'Soil retention breaks up contacts without reinstating a noise-driven binary mask.');
  }
});

test('broad soil colors keep their mean and climate palette without high-amplitude cloudy variation', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  assert.equal(scalarFormula(source, 'atlasSoilTone', { atlasSoilPatch: .5 }), .5);
  for (const name of ['atlasDrySoil', 'atlasOliveSoil']) {
    const palette = source.match(new RegExp(
      `vec3 ${name} = mix\\(vec3\\(([^)]+)\\), vec3\\(([^)]+)\\), atlasSoilTone\\);`
    ));
    assert.ok(palette, `${name} uses the restrained soil field, not raw noise.`);
    const [low, high] = palette.slice(1).map(text => text.split(',').map(Number));
    const colors = [];
    for (const noise of [0, .25, .5, .75, 1]) {
      for (const fade of [0, .5, 1]) {
        const patch = scalarFormula(source, 'atlasSoilPatch', { atlasSoilNoise: noise, atlasSoilFilter: fade });
        const tone = scalarFormula(source, 'atlasSoilTone', { atlasSoilPatch: patch });
        assert.ok(tone >= .42 && tone <= .58);
        const color = low.map((value, channel) => value + (high[channel] - value) * tone);
        assert.ok(color.every(value => Number.isFinite(value) && value >= .052 && value <= .42));
        if (fade === 0) assert.deepEqual(color, low.map((value, channel) => (value + high[channel]) / 2));
        colors.push(color);
      }
    }
    for (let channel = 0; channel < 3; channel++) {
      const values = colors.map(color => color[channel]);
      assert.ok(Math.max(...values) - Math.min(...values) <= (high[channel] - low[channel]) * .160000001,
        'Broad-field amplitude shrinks; palette endpoints and mean are not brightened.');
    }
  }
});

test('the actual grazing-angle limiter keeps perturbed normals finite and in the original hemisphere', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  const limiter = source.match(/atlasGradient \*= ([^;]+);/)?.[1];
  assert.ok(limiter);
  for (const scale of [1e-8, 1e-4, .1, 1, 1e4]) {
    for (const tilt of [0, .01, .8, Math.PI / 2 - .000001]) {
      for (const handedness of [-1, 1]) {
        for (const differential of [[0, 0], [.001, -.002], [-1e4, 1e4]]) {
          const normal = new THREE.Vector3(0, 0, 1);
          const dx = new THREE.Vector3(scale, 0, 0);
          const dy = new THREE.Vector3(0, scale * Math.cos(tilt) * handedness, scale * Math.sin(tilt));
          const r1 = dy.clone().cross(normal), r2 = normal.clone().cross(dx);
          const det = dx.dot(r1);
          const gradient = r1.multiplyScalar(differential[0]).add(r2.multiplyScalar(differential[1]))
            .multiplyScalar(Math.sign(det));
          gradient.multiplyScalar(scalarExpression(limiter, { atlasDet: det, atlasGradient: gradient.toArray() }));
          const perturbed = Math.abs(det) > 1e-10
            ? normal.clone().multiplyScalar(Math.abs(det)).sub(gradient).normalize()
            : normal.clone();
          assert.ok(perturbed.toArray().every(Number.isFinite));
          assert.ok(Math.abs(perturbed.length() - 1) < 1e-12);
          assert.ok(perturbed.dot(normal) >= 1 / Math.sqrt(1 + .16 ** 2) - 1e-12);
          if (Math.abs(det) <= 1e-10) assert.deepEqual(perturbed.toArray(), normal.toArray());
        }
      }
    }
  }
});
