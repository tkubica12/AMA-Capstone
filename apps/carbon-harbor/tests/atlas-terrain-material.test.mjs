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

test('optional measured relief owns one mipmapped texture and releases it exactly once', () => {
  const grid = { schemaVersion: 1, bounds: [10, 20, 11, 21], width: 2, height: 2,
    stepDegrees: 1, rowOrder: 'south-to-north', units: 'metres', values: [0, 100, 200, 300] };
  const a = atlasTerrainMaterial(THREE, noiseGLSL, grid);
  const b = atlasTerrainMaterial(THREE, noiseGLSL, grid);
  const legacy = atlasTerrainMaterial(THREE, noiseGLSL);
  const first = standardShader(), second = standardShader();
  a.onBeforeCompile(first); b.onBeforeCompile(second);
  const ta = first.uniforms.atlasReliefMap.value, tb = second.uniforms.atlasReliefMap.value;
  assert.notEqual(ta, tb); assert.notEqual(ta.image.data, tb.image.data);
  assert.deepEqual(ta.image.data, tb.image.data);
  assert.equal(ta.generateMipmaps, true); assert.equal(ta.minFilter, THREE.LinearMipmapLinearFilter);
  assert.equal(ta.magFilter, THREE.LinearFilter); assert.equal(ta.flipY, false);
  assert.deepEqual(first.uniforms.atlasReliefBounds.value.toArray(), grid.bounds);
  assert.deepEqual(first.uniforms.atlasReliefSize.value.toArray(), [2, 2]);
  assert.notEqual(a.customProgramCacheKey(), legacy.customProgramCacheKey());
  assert.equal(a.customProgramCacheKey(), b.customProgramCacheKey());
  assert.equal((first.fragmentShader.match(/texture2D\(atlasReliefMap/g) ?? []).length, 1);
  assert.match(first.fragmentShader, /normal = normalize\(mat3\(viewMatrix\) \* atlasSurfaceNormal\)/);
  assert.match(first.fragmentShader, /atlasReliefUv \* \(atlasReliefSize - 1\.\) \+ \.5/);
  assert.doesNotMatch(first.vertexShader, /atlasReliefMap|displacementMap/);
  const events = [];
  ta.addEventListener('dispose', () => events.push('a'));
  tb.addEventListener('dispose', () => events.push('b'));
  a.dispose(); a.dispose(); assert.deepEqual(events, ['a']);
  assert.throws(() => a.onBeforeCompile(standardShader()), /disposed/);
  b.onBeforeCompile(standardShader()); b.dispose(); legacy.dispose();
  assert.deepEqual(events, ['a', 'b']);
  assert.throws(() => atlasTerrainMaterial(THREE, noiseGLSL, { ...grid, width: 0 }), /grid/);
  assert.throws(() => transformAtlasTerrainShader(standardShader(), noiseGLSL, 'true'), /boolean/);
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
  assert.match(transformed.vertexShader, /modelMatrix \* vec4\(transformed, 1\.\)/);
  assert.match(transformed.vertexShader, /transformNormalByInverseViewMatrix\(transformedNormal, viewMatrix\)/);
  assert.match(transformed.fragmentShader, /normalize\(atlasWorldNormal\)\.y/);
  assert.match(transformed.fragmentShader, /-atlasP\.y \* \.5 \+ 36\./);
  assert.doesNotMatch(transformed.vertexShader, /(?:transformed|gl_Position)\s*[+*-/]?=/);
});

test('landform-first finish halves noise work and leaves real geometric normals unchanged', () => {
  const shader = standardShader();
  const transformed = transformAtlasTerrainShader(shader, noiseGLSL);
  const [common, color, normal] = additions(shader.fragmentShader, transformed.fragmentShader,
    ['common', 'color_fragment', 'normal_fragment_maps']);
  const owned = (common.replace(noiseGLSL, '') + color + normal)
    .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n\r]*/g, '');
  assert.equal((owned.match(/\bsurfaceFbm\s*\(/g) ?? []).length, 2);
  assert.doesNotMatch(owned,
    /\b(?:for|while|do|texture|texture2D|textureLod|sampler2D|samplerCube|uniform|discard)\b|#define/);
  assert.equal((owned.match(/\bif\s*\(/g) ?? []).length, 0);
  assert.equal(normal, '', 'Terrain geometry, not invented shader relief, owns all normals.');
  assert.doesNotMatch(owned, /\bdFd[xy]\b|(?:^|\n)\s*normal\s*=/);
  assert.match(common, /length\(fwidth\(p\)\) \* 2\.03/);
  assert.ok(color.indexOf('atlasTerrainFilter') < color.indexOf('surfaceFbm'));
  for (const layer of ['Region', 'Soil']) {
    assert.match(color, new RegExp(`float atlas${layer}Filter = atlasTerrainFilter`));
  }
  assert.match(color, /mix\(\.5, atlasRegionNoise, atlasRegionFilter\)/);
  assert.match(color, /mix\(\.5, atlasSoilNoise, atlasSoilFilter\)/);
  assert.match(color, /atlasAlbedo \* atlasFinishGain/);
  assert.doesNotMatch(color, /cameraPosition|vViewPosition|directionalLights|gl_FragCoord/);
  assert.match(color, /vec3 atlasAlbedo = mix\(atlasSoil, atlasStone, atlasRockExposure\)/);
});

test('filter and real-slope exposure remain continuous and bounded across extreme inputs', () => {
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
  for (const height of [-5, 0, .025, .1, .42, .48, 1, 1.55, 2, 20]) {
    for (const slope of [0, .008, .02, .15, .5, 1]) {
      for (const region of [0, .25, .5, .75, 1]) {
        const inputs = {
          atlasWorldPosition: { y: height }, atlasSlope: slope, fwidth: () => region
        };
        inputs.atlasContactWidth = scalarFormula(transformed.fragmentShader, 'atlasContactWidth', inputs);
        inputs.atlasUpland = scalarFormula(transformed.fragmentShader, 'atlasUpland', inputs);
        inputs.atlasSlopeExposure = scalarFormula(transformed.fragmentShader, 'atlasSlopeExposure', inputs);
        const exposure = scalarFormula(transformed.fragmentShader, 'atlasRockExposure', inputs);
        assert.ok(Number.isFinite(exposure) && exposure >= 0 && exposure <= .82);
        if (height <= .035 || slope === 0 && region === 0) assert.equal(exposure, 0);
      }
    }
  }
});

test('both finish bands filter their actual world coordinates and vanish to a stable mean', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  for (const [layer, scale, field] of [['Region', .08, 'atlasRegion'], ['Soil', .5, 'atlasSoilPatch']]) {
    assert.ok(source.includes(`atlas${layer}Filter = atlasTerrainFilter(atlasP * ${String(scale).slice(1)})`));
    assert.ok(source.includes(`surfaceFbm(atlasP * ${String(scale).slice(1)}`));
    for (const noise of [0, .2, .5, .8, 1]) {
      const inputs = { [`atlas${layer}Noise`]: noise, [`atlas${layer}Filter`]: 0 };
      assert.equal(scalarFormula(source, field, inputs), .5);
      inputs[`atlas${layer}Filter`] = 1;
      assert.equal(scalarFormula(source, field, inputs), noise);
    }
  }
});

test('regional rock stays muted and finish has less than 3.3 percent contrast', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  const rock = source.match(/vec3 atlasStone = mix\(vec3\(([^)]+)\), vec3\(([^)]+)\), atlasOlive\)/);
  assert.ok(rock);
  for (const endpoint of rock.slice(1)) {
    const channels = endpoint.split(',').map(Number);
    assert.ok(channels.every(value => value >= .265 && value <= .325), 'Controlled grey separation, below the old .365 pale endpoint.');
    assert.ok(Math.max(...channels) - Math.min(...channels) < .1);
  }
  for (const atlasRegion of [0, .25, .5, 1]) {
    for (const atlasSoilPatch of [0, .25, .5, 1]) {
      const gain = scalarFormula(source, 'atlasFinishGain', { atlasRegion, atlasSoilPatch });
      assert.ok(gain >= .9674 && gain <= 1.0326);
      if (atlasRegion === .5 && atlasSoilPatch === .5) assert.equal(gain, 1);
    }
  }
});

test('major range faces regain rock separation without painting flat summit caps or broad plains', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  const exposure = (height, slope) => {
    const inputs = { atlasWorldPosition: { y: height }, atlasSlope: slope, fwidth: () => 0 };
    for (const name of ['atlasUpland', 'atlasContactWidth', 'atlasSlopeExposure', 'atlasRockExposure']) {
      inputs[name] = scalarFormula(source, name, inputs);
    }
    return inputs.atlasRockExposure;
  };
  assert.equal(exposure(1.8, 0), 0, 'High flat plateaus do not get snow-like caps.');
  assert.equal(exposure(.035, .7), 0, 'Flat low shore is not a grey contour stripe.');
  assert.ok(exposure(.65, .35) > .55, 'Intermediate range faces remain materially legible.');
  assert.ok(exposure(1.2, .4) > .75, 'High measured range faces do not disappear into soil.');
  assert.ok(exposure(1.2, .1) < .11, 'Shoulders still transition through soil rather than a binary band.');
  const stone = source.match(/vec3 atlasStone = mix\(vec3\(([^)]+)\), vec3\(([^)]+)\), atlasOlive\)/)
    .slice(1).map(value => value.split(',').map(Number));
  const soil = ['atlasDrySoil', 'atlasOliveSoil'].map(name =>
    source.match(new RegExp(`vec3 ${name} = vec3\\(([^)]+)\\)`))[1].split(',').map(Number));
  for (let region = 0; region < 2; region++) {
    const difference = Math.hypot(...stone[region].map((value, index) => value - soil[region][index]));
    assert.ok(difference > .16 && difference < .28, 'Rock/soil distinction has a controlled nonzero palette separation.');
  }
});

test('geographic context is smooth, bounded and not moved by random field values', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  for (const atlasLongitude of [-30, -8, 0, 15, 45]) {
    let previous = 0;
    for (let atlasLatitude = 0; atlasLatitude <= 72; atlasLatitude += .05) {
      const inputs = { atlasLongitude, atlasLatitude };
      inputs.atlasAtlantic = scalarFormula(source, 'atlasAtlantic', inputs);
      const olive = scalarFormula(source, 'atlasOlive', inputs);
      assert.ok(olive >= previous && olive <= 1 && olive - previous < .01);
      previous = olive;
    }
  }
  assert.doesNotMatch(source.match(/float atlasOlive = [^;]+;/)[0], /Noise|Region|Patch/);
});

test('slope contacts antialias raw normals and never create a height-only pale cap', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  const footprints = [...source.replace(noiseGLSL, '').matchAll(/\bfwidth\(([^()]*)\)/g)]
    .map(match => match[1]);
  assert.deepEqual(footprints, ['p', 'atlasSlope'],
    'No derivative of a footprint, mask, filtered field, or blend weight is introduced.');
  for (const height of [-5, 0, .04, .055, .3, .5, 1.55, 20]) {
        for (const footprint of [0, .005, .05, .5, 2]) {
          let previous = 0;
          for (const slope of [0, .008, .025, .05, .075, .1, .125, .16, .22, .28, .32, 1]) {
            const inputs = {
              atlasWorldPosition: { y: height }, atlasSlope: slope,
              fwidth: () => footprint
            };
            for (const name of ['atlasContactWidth', 'atlasUpland', 'atlasSlopeExposure', 'atlasRockExposure']) {
              inputs[name] = scalarFormula(source, name, inputs);
              assert.ok(Number.isFinite(inputs[name]), `${name} is finite`);
            }
            assert.equal(inputs.atlasContactWidth, footprint);
            assert.ok(inputs.atlasRockExposure >= 0 && inputs.atlasRockExposure <= .82);
            assert.ok(inputs.atlasRockExposure >= previous - 1e-12,
              'Existing slope, not elevation or random mottling, orders material exposure.');
            if (height <= .035 || slope === 0 && footprint === 0) assert.equal(inputs.atlasRockExposure, 0);
            previous = inputs.atlasRockExposure;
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
  const exposureAt = (slope, height) => {
    const inputs = {
      atlasWorldPosition: { y: height }, atlasSlope: slope, fwidth: () => 0
    };
    for (const name of ['atlasContactWidth', 'atlasUpland', 'atlasSlopeExposure', 'atlasRockExposure']) {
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
          if (slope <= .035) assert.equal(exposure, 0,
            'Elevation alone cannot tint flat or gently rolling uplands as rock.');
          if (slope <= .1) assert.ok(exposure <= .11,
            'Shoulders remain soil-dominant across the entire retained noise range.');
          if (slope >= .32 && height >= 1.5) assert.equal(exposure, .82,
            'Even steep faces retain some soil-family color, without a pale cliff coat.');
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
  for (const name of ['atlasDrySoil', 'atlasOliveSoil']) {
    const palette = source.match(new RegExp(`vec3 ${name} = vec3\\(([^)]+)\\);`));
    assert.ok(palette, `${name} is a stable geographic palette, not a cloud field.`);
    const mean = palette[1].split(',').map(Number);
    const colors = [];
    for (const noise of [0, .25, .5, .75, 1]) {
      for (const fade of [0, .5, 1]) {
        const patch = scalarFormula(source, 'atlasSoilPatch', { atlasSoilNoise: noise, atlasSoilFilter: fade });
        const gain = scalarFormula(source, 'atlasFinishGain', { atlasSoilPatch: patch, atlasRegion: .5 });
        const color = mean.map(value => value * gain);
        assert.ok(color.every(value => Number.isFinite(value) && value >= .052 && value <= .42));
        if (fade === 0) assert.deepEqual(color, mean);
        colors.push(color);
      }
    }
    for (let channel = 0; channel < 3; channel++) {
      const values = colors.map(color => color[channel]);
      assert.ok(Math.max(...values) - Math.min(...values) <= mean[channel] * .025000001,
        'Broad-field amplitude is restrained to 2.5 percent of the mean.');
    }
  }
});

test('grazing-angle shader code cannot perturb normals or create synthetic cliff geometry', () => {
  const source = transformAtlasTerrainShader(standardShader(), noiseGLSL).fragmentShader;
  const original = standardShader(), transformed = transformAtlasTerrainShader(original, noiseGLSL);
  const [, , normal] = additions(original.fragmentShader, transformed.fragmentShader,
    ['common', 'color_fragment', 'normal_fragment_maps']);
  assert.equal(normal, '');
  assert.doesNotMatch(source.replace(noiseGLSL, ''), /\bdFdx\b|\bdFdy\b|atlasGradient|atlasHeight/);
});

test('illustrative detail texture binds caller-owned map, bounds and strength without a relief grid', () => {
  const texture = new THREE.Texture(), bounds = [-30, 0, 60, 72];
  let disposed = 0; texture.addEventListener('dispose', () => disposed++);
  const material = atlasTerrainMaterial(THREE, noiseGLSL, undefined, { texture, bounds });
  assert.match(material.customProgramCacheKey(), /:false:true:/);
  const shader = standardShader();
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.atlasDetailMap.value, texture);
  assert.deepEqual(shader.uniforms.atlasDetailBounds.value.toArray(), bounds);
  assert.equal(shader.uniforms.atlasDetailStrength, material.userData.detailStrength);
  assert.match(shader.fragmentShader, /uniform sampler2D atlasDetailMap;/);
  assert.match(shader.fragmentShader, /normal = normalize\(mat3\(viewMatrix\) \* atlasSurfaceNormal\);/);
  assert.match(shader.fragmentShader, /atlasWetShore/, 'Detail terrain adds natural coastal wet-shoreline transition.');
  assert.match(shader.fragmentShader, /atlasScree[\s\S]*smoothstep\(\.04, \.22, atlasSlope\)/, 'Close-range scree is slope-gated rather than flat desert blotches.');
  assert.match(shader.fragmentShader, /roughnessFactor = clamp\(mix\(\.95, \.82, atlasRockExposure\)/, 'Detail terrain modulates surface roughness across sand, rock, shore and snow.');
  assert.doesNotMatch(shader.fragmentShader, /atlasReliefMap/);
  material.dispose();
  assert.equal(disposed, 0, 'The caller disposes the shared detail texture.');
  assert.throws(() => atlasTerrainMaterial(THREE, noiseGLSL, undefined, { texture, bounds: [0, 0, 1] }), /Terrain detail/);
  assert.throws(() => atlasTerrainMaterial(THREE, noiseGLSL, {}, { texture, bounds }), /Terrain detail/);
  assert.throws(() => transformAtlasTerrainShader(standardShader(), noiseGLSL, true, true), /either/);
  assert.throws(() => transformAtlasTerrainShader(standardShader(), noiseGLSL, false, 1), /boolean/);
  const withoutGradient = noiseGLSL.replace(/vec2 surfaceGradient\(vec2 p\) \{/, 'vec2 otherGradient(vec2 p) {');
  assert.throws(() => transformAtlasTerrainShader(standardShader(), withoutGradient, false, true), /surfaceGradient/);
});
