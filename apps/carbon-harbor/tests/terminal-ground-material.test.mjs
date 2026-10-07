import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import {
  TERMINAL_GROUND_MATERIAL_VERSION, terminalGroundMaterial, transformTerminalGroundShader
} from '../src/terminal-ground-material.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const worldSource = readFileSync(new URL('../src/world.mjs', import.meta.url), 'utf8');
const noiseGLSL = worldSource.match(/const SURFACE_NOISE = `([\s\S]*?)`;/)?.[1];
assert.ok(noiseGLSL, 'Use the real shared noise implementation, not a replacement fixture.');

const required = {
  vertexShader: ['common', 'defaultnormal_vertex', 'begin_vertex', 'project_vertex', 'worldpos_vertex', 'shadowmap_vertex'],
  fragmentShader: ['common', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_begin',
    'normal_fragment_maps', 'lights_physical_fragment', 'lights_fragment_begin']
};

function standardShader() {
  return {
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    uniforms: { sentinel: { value: 7 } }, name: 'preserved'
  };
}

function additions(before, after, chunks) {
  const inserted = [];
  for (const chunk of chunks.toReversed()) {
    const marker = `#include <${chunk}>`;
    const tail = before.slice(before.indexOf(marker) + marker.length);
    assert.ok(after.endsWith(tail), `Preserve source after ${chunk}`);
    const start = after.indexOf(marker) + marker.length;
    inserted.unshift(after.slice(start, after.length - tail.length));
    after = after.slice(0, start) + tail;
  }
  assert.equal(after, before, 'Only declared insertion points change.');
  return inserted;
}

function shaderParts(dry = true) {
  const shader = standardShader();
  const result = transformTerminalGroundShader(shader, noiseGLSL, { dry });
  const vertex = additions(shader.vertexShader, result.vertexShader, ['common', 'worldpos_vertex']);
  const [common, color, roughness, normal] = additions(shader.fragmentShader, result.fragmentShader,
    ['common', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_maps']);
  return { vertex, common, color, roughness, normal, result };
}

function smoothstep(low, high, value) {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

// Execute the actual scalar shader expressions, rather than duplicating tuning constants.
function scalarExpression(source, name, inputs) {
  const expression = source.match(new RegExp(`(?:float\\s+)?\\b${name}\\s*=\\s*([^;]+);`))?.[1];
  assert.ok(expression, `Shader expression for ${name}`);
  const context = {
    clamp: (x, low, high) => Math.max(low, Math.min(high, x)),
    mix: (a, b, t) => a * (1 - t) + b * t,
    smoothstep, abs: Math.abs, ...inputs
  };
  return Function(...Object.keys(context), `"use strict"; return (${expression});`)(...Object.values(context));
}

test('factory owns a fresh standard material and disposal, with no extra resource allocations', () => {
  const allocations = [];
  const injectedThree = {
    MeshStandardMaterial: class extends THREE.MeshStandardMaterial {
      constructor(properties) { super(properties); allocations.push(this); }
    }
  };
  const a = terminalGroundMaterial(injectedThree, noiseGLSL);
  const b = terminalGroundMaterial(injectedThree, noiseGLSL, { dry: false });
  assert.deepEqual(allocations, [a, b]);
  assert.ok(a.isMeshStandardMaterial);
  assert.notEqual(a.uuid, b.uuid);
  for (const key of ['color', 'defines', 'userData', 'onBeforeCompile', 'customProgramCacheKey']) {
    assert.notEqual(a[key], b[key], `Independent ${key}`);
  }
  for (const material of [a, b]) {
    assert.equal(material.color.getHex(), material === a ? 0x8d795d : 0x747565);
    assert.equal(material.vertexColors, true);
    assert.equal(material.roughness, .94);
    assert.equal(material.metalness, 0);
    assert.equal(material.envMapIntensity, .18);
    assert.equal(material.transparent, false);
    assert.equal(material.opacity, 1);
    assert.equal(material.depthWrite, true);
    assert.equal(material.side, THREE.FrontSide);
    assert.equal(material.fog, true);
    for (const key of ['map', 'normalMap', 'bumpMap', 'displacementMap', 'roughnessMap']) {
      assert.equal(material[key], null);
    }
    assert.equal(Object.values(material).some(value => value?.isTexture), false);
  }
  const defaults = new THREE.MeshStandardMaterial();
  assert.deepEqual(a.defines, defaults.defines);
  defaults.dispose();
  const disposed = [];
  a.addEventListener('dispose', () => disposed.push('a'));
  b.addEventListener('dispose', () => disposed.push('b'));
  a.color.set(0x000000); a.roughness = .4; a.userData.changed = true; a.dispose();
  assert.deepEqual(disposed, ['a']);
  assert.equal(b.color.getHex(), 0x747565);
  assert.equal(b.roughness, .94);
  assert.equal(b.userData.changed, undefined);
  const shader = standardShader();
  b.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /terminalGroundRockExposure/);
  b.dispose();
  assert.deepEqual(disposed, ['a', 'b']);
});

test('dry defaults true, palettes differ, and options are captured rather than retained', () => {
  const defaults = terminalGroundMaterial(THREE, noiseGLSL);
  const explicit = terminalGroundMaterial(THREE, noiseGLSL, { dry: true });
  const options = { dry: false };
  const temperate = terminalGroundMaterial(THREE, noiseGLSL, options);
  const key = temperate.customProgramCacheKey();
  options.dry = true;
  assert.equal(defaults.customProgramCacheKey(), explicit.customProgramCacheKey());
  assert.equal(key, temperate.customProgramCacheKey());
  const dryShader = standardShader(), temperateShader = standardShader();
  defaults.onBeforeCompile(dryShader); temperate.onBeforeCompile(temperateShader);
  assert.equal(dryShader.vertexShader, temperateShader.vertexShader);
  assert.notEqual(dryShader.fragmentShader, temperateShader.fragmentShader);
  assert.equal(defaults.color.getHex(), 0x8d795d);
  assert.equal(temperate.color.getHex(), 0x747565);
  assert.match(dryShader.fragmentShader, /vec3\(\.83, \.94, 1\.12\)/);
  assert.match(temperateShader.fragmentShader, /vec3\(\.91, \.98, 1\.07\)/);
  assert.equal(transformTerminalGroundShader(standardShader(), noiseGLSL, { dry: undefined }).fragmentShader,
    dryShader.fragmentShader);
  for (const material of [defaults, explicit, temperate]) material.dispose();
});

test('cache identity contains version, exact noise and dry flag, and is construction-order independent', () => {
  const a = terminalGroundMaterial(THREE, noiseGLSL);
  const changed = terminalGroundMaterial(THREE, `${noiseGLSL}\n// distinct source`);
  const wet = terminalGroundMaterial(THREE, noiseGLSL, { dry: false });
  const b = terminalGroundMaterial(THREE, noiseGLSL);
  assert.equal(a.customProgramCacheKey(), b.customProgramCacheKey());
  assert.ok(a.customProgramCacheKey().includes(TERMINAL_GROUND_MATERIAL_VERSION));
  assert.ok(a.customProgramCacheKey().endsWith(noiseGLSL));
  assert.notEqual(a.customProgramCacheKey(), changed.customProgramCacheKey());
  assert.notEqual(a.customProgramCacheKey(), wet.customProgramCacheKey());
  a.onBeforeCompile(standardShader());
  assert.equal(a.customProgramCacheKey(), b.customProgramCacheKey());
  for (const material of [a, b, changed, wet]) material.dispose();
});

test('invalid inputs fail before allocation and transformations do not mutate source', () => {
  let allocations = 0;
  const fakeThree = { MeshStandardMaterial: class { constructor() { allocations++; } } };
  for (const invalid of [null, undefined, 1, '', ' ', 'float surfaceFbm(vec2 p);',
    '// float surfaceFbm(vec2 p) { return 0.; }', '/* float surfaceFbm(vec2 p) { return 0.; } */',
    `${noiseGLSL}\nuniform float hidden;`, `${noiseGLSL}\nfloat terminalGroundCollision;`]) {
    const shader = standardShader(), before = structuredClone(shader);
    assert.throws(() => terminalGroundMaterial(fakeThree, invalid), /noiseGLSL/);
    assert.throws(() => transformTerminalGroundShader(shader, invalid), /noiseGLSL/);
    assert.deepEqual(shader, before);
  }
  for (const options of [null, [], false, 1, 'dry', { dry: null }, { dry: 1 }, { dry: 'false' },
    { strength: .5 }, { [Symbol('option')]: true }]) {
    const shader = standardShader(), before = structuredClone(shader);
    assert.throws(() => terminalGroundMaterial(fakeThree, noiseGLSL, options), /dry|options/);
    assert.throws(() => transformTerminalGroundShader(shader, noiseGLSL, options), /dry|options/);
    assert.deepEqual(shader, before);
  }
  assert.equal(allocations, 0);
  for (const value of [undefined, null, {}, { MeshStandardMaterial: 7 }]) {
    assert.throws(() => terminalGroundMaterial(value, noiseGLSL), /THREE.MeshStandardMaterial/);
  }
  assert.throws(() => transformTerminalGroundShader(null, noiseGLSL), /shader object/);
});

test('all missing, duplicated, commented and pairwise-reordered required chunks fail atomically', () => {
  const material = terminalGroundMaterial(THREE, noiseGLSL);
  function fails(shader, expression) {
    const before = structuredClone(shader), uniforms = shader.uniforms;
    assert.throws(() => material.onBeforeCompile(shader), expression);
    assert.deepEqual(shader, before);
    assert.equal(shader.uniforms, uniforms);
  }
  for (const [stage, chunks] of Object.entries(required)) {
    for (const chunk of chunks) {
      const marker = `#include <${chunk}>`;
      for (const replacement of ['', `${marker}\n${marker}`, `// ${marker}`, `/* ${marker} */`]) {
        const shader = standardShader();
        shader[stage] = shader[stage].replace(marker, replacement);
        fails(shader, error => error.message.includes(stage) && error.message.includes(marker));
      }
    }
    for (let index = 1; index < chunks.length; index++) {
      const shader = standardShader();
      const a = `#include <${chunks[index - 1]}>`, b = `#include <${chunks[index]}>`;
      shader[stage] = shader[stage].replace(a, 'SWAP').replace(b, a).replace('SWAP', b);
      fails(shader, /chunk order/);
    }
    for (const invalid of [null, undefined, 5]) {
      const shader = standardShader(); shader[stage] = invalid;
      fails(shader, new RegExp(stage));
    }
  }
  for (const replacement of ['', '// varying vec3 vViewPosition;',
    'varying vec3 vViewPosition;\nvarying vec3 vViewPosition;']) {
    const shader = standardShader();
    shader.fragmentShader = shader.fragmentShader.replace('varying vec3 vViewPosition;', replacement);
    fails(shader, /vViewPosition/);
  }
  const shader = standardShader();
  material.onBeforeCompile(shader);
  fails(shader, /reserved terminalGround/);
  material.dispose();
});

test('comment decoys do not capture insertion points; CRLF shader source is accepted', () => {
  for (const lineEnding of ['\n', '\r\n']) {
    const shader = standardShader();
    for (const stage of Object.keys(required)) {
      shader[stage] = `/* #include <common> */\n// #include <worldpos_vertex>\n${shader[stage]}`
        .replaceAll('\n', lineEnding);
    }
    const result = transformTerminalGroundShader(shader, noiseGLSL);
    for (const stage of Object.keys(required)) {
      assert.ok(result[stage].startsWith(`/* #include <common> */${lineEnding}// #include <worldpos_vertex>`));
      assert.ok(result[stage].indexOf('varying vec3 terminalGroundPosition;') > result[stage].indexOf('#define STANDARD'));
    }
  }
});

test('pure transform changes only six insertion points and preserves colors, lighting, shadows and uniforms', () => {
  const shader = standardShader(), before = structuredClone(shader);
  Object.freeze(shader.uniforms.sentinel); Object.freeze(shader.uniforms); Object.freeze(shader);
  const result = transformTerminalGroundShader(shader, noiseGLSL, Object.freeze({ dry: false }));
  assert.notEqual(result, shader);
  assert.deepEqual(shader, before);
  assert.equal(result.uniforms, shader.uniforms);
  assert.equal(result.name, shader.name);
  assert.deepEqual(Object.keys(result), Object.keys(shader));
  additions(shader.vertexShader, result.vertexShader, ['common', 'worldpos_vertex']);
  additions(shader.fragmentShader, result.fragmentShader,
    ['common', 'color_fragment', 'roughnessmap_fragment', 'normal_fragment_maps']);
  assert.equal(result.fragmentShader.split(noiseGLSL).length, 2);
  const mutable = standardShader(), uniforms = mutable.uniforms;
  const material = terminalGroundMaterial(THREE, noiseGLSL, { dry: false });
  material.onBeforeCompile(mutable);
  assert.equal(mutable.vertexShader, result.vertexShader);
  assert.equal(mutable.fragmentShader, result.fragmentShader);
  assert.equal(mutable.uniforms, uniforms);
  material.dispose();
});

test('installed CPU shader chunks expose every injected variable and preserve geometry projection', () => {
  assert.match(THREE.ShaderChunk.defaultnormal_vertex, /vec3 transformedNormal/);
  assert.match(THREE.ShaderChunk.begin_vertex, /vec3 transformed/);
  assert.match(THREE.ShaderChunk.common, /vec3 transformNormalByInverseViewMatrix/);
  assert.match(THREE.ShaderChunk.normal_fragment_begin, /vec3 normal/);
  assert.match(THREE.ShaderChunk.roughnessmap_fragment, /float roughnessFactor/);
  const { vertex, color, roughness, result } = shaderParts();
  assert.match(vertex[1], /terminalGroundPosition = transformed;/);
  assert.match(vertex[1], /transformNormalByInverseViewMatrix\(transformedNormal, viewMatrix\)/);
  assert.doesNotMatch(vertex.join(''), /\b(?:transformed|position|gl_Position)\s*[+*/-]?=/);
  assert.match(color, /diffuseColor\.rgb \*= terminalGroundAlbedo;/);
  assert.match(roughness, /roughnessFactor = clamp/);
  assert.ok(result.fragmentShader.indexOf('terminalGroundHeightDifferential =')
    < result.fragmentShader.indexOf('#include <normal_fragment_maps>'));
  assert.ok(result.fragmentShader.indexOf('terminalGroundGradient *=') < result.fragmentShader.indexOf('#include <lights_physical_fragment>'));
});

test('four fixed FBM evaluations form filtered broad-to-near layers without new loops or uniforms', () => {
  for (const dry of [true, false]) {
    const { vertex, common, color, roughness, normal } = shaderParts(dry);
    const owned = vertex.join('') + common.replace(noiseGLSL, '') + color + roughness + normal;
    assert.equal((owned.match(/\bsurfaceFbm\s*\(/g) ?? []).length, 4);
    assert.doesNotMatch(owned, /\b(?:for|while|do|texture|texture2D|sampler2D|uniform|discard)\b|#define/);
    assert.equal((owned.match(/\bif\s*\(/g) ?? []).length, 1);
    assert.doesNotMatch(color, /cameraPosition|vViewPosition|gl_FragCoord|latitude|longitude/);
    assert.match(color, /terminalGroundP \* \.82 \+ terminalGroundPosition\.y \* vec2\(\.9, -1\.2\)/);
    assert.match(color, /terminalGroundP \* 9\.4 \+ terminalGroundPosition\.y \* vec2\(4\.7, 11\.3\)/);
    assert.match(color, /vec2\(terminalGroundPosition\.z, -terminalGroundPosition\.x\) \* 9\.4/);
    assert.match(color, /terminalGroundPosition\.y \* vec2\(-8\.1, 5\.9\)/);
    for (const layer of ['Soil', 'GrainA', 'GrainB']) {
      assert.match(color, new RegExp(`terminalGround${layer}Filter = terminalGroundFilter\\(terminalGround${layer}P\\)`));
    }
    assert.match(color, /mix\(\.5, clamp\(terminalGroundRegionNoise, 0\., 1\.\), terminalGroundRegionFilter\)/);
    assert.match(color, /terminalGroundSoilNoise\), terminalGroundSoilFilter\)/);
    assert.match(color, /mix\(vec3\(1\.\), terminalGroundRockTint, terminalGroundRockExposure\)/);
    assert.match(color, /\* terminalGroundWear \* terminalGroundMiddleGain \* terminalGroundRegionGain/);
  }
});

test('bump differentiates only unmasked field heights before exposure and footprint masks', () => {
  const { color, normal } = shaderParts();
  assert.match(color, /float terminalGroundSoilHeight = abs\(terminalGroundSoilNoise - \.5\) \* \.008;/);
  for (const [layer, amplitude] of [['GrainA', '.0012'], ['GrainB', '.0012']]) {
    assert.ok(color.includes(`float terminalGround${layer}Height = terminalGround${layer}Noise * ${amplitude};`));
  }
  for (const layer of ['Soil', 'GrainA', 'GrainB'])
    assert.match(color, new RegExp(`float terminalGround${layer}Noise = surfaceFbm\\([^\\n]+\\) / \\.8288;`));
  const differentiated = [...(color + normal).matchAll(/\bdFd[xy]\(([^()]*)\)/g)].map(match => match[1]);
  assert.deepEqual(differentiated, [
    'terminalGroundSoilHeight', 'terminalGroundSoilHeight', 'terminalGroundGrainAHeight',
    'terminalGroundGrainAHeight', 'terminalGroundGrainBHeight', 'terminalGroundGrainBHeight',
    '-vViewPosition', '-vViewPosition'
  ]);
  assert.match(color, /terminalGroundSoilDifferential \* terminalGroundRockExposure \* terminalGroundSoilFilter/);
  assert.match(color, /\.8 \* terminalGroundGrainADifferential \* terminalGroundGrainAFilter/);
  assert.match(color, /\.2 \* terminalGroundGrainBDifferential \* terminalGroundGrainBFilter/);
  assert.match(color, /\* mix\(\.2, \.4, terminalGroundRockExposure\)/);
  assert.match(normal, /min\(1\., abs\(terminalGroundDet\) \* \.16 \/ max\(length\(terminalGroundGradient\), 1e-10\)\)/);
  assert.match(normal, /if \(abs\(terminalGroundDet\) > 1e-10\)/);
  assert.ok(normal.indexOf('dFdy(-vViewPosition)') < normal.indexOf('if ('));
});

test('CPU formula probes keep filter monotone, roughness bounded and degenerate perturbations finite', () => {
  const { common, color, roughness, normal } = shaderParts();
  assert.match(common, /smoothstep\(\.35, 1\.1, length\(fwidth\(p\)\) \* 2\.03\)/);
  assert.match(color, /max\(length\(terminalGroundWorldNormal\), 1e-8\)/);
  assert.match(color, /smoothstep\(\.025, \.16, terminalGroundSlope\)/);
  assert.match(color, /terminalGroundSlopeExposure \* mix\(\.38, \.62, terminalGroundSoilPatch\), 0\., \.62/);
  assert.match(roughness, /mix\(1\., \.9, terminalGroundRockExposure\)[\s\S]*\* \.025, \.82, 1\./);
  assert.match(normal, /abs\(terminalGroundDet\) > 1e-10/);
  let previous = 1;
  for (let footprint = 0; footprint <= 4; footprint += .01) {
    const fade = 1 - smoothstep(.35, 1.1, footprint * 2.03);
    assert.ok(fade >= 0 && fade <= previous);
    if (footprint >= 1.1 / 2.03) assert.equal(fade, 0);
    previous = fade;
  }
  for (const det of [-1e8, -1, -1e-9, -1e-12, 0, 1e-12, 1e-9, 1, 1e8]) {
    for (const magnitude of [0, 1e-15, .001, 1, 1e8]) {
      const limited = magnitude * Math.min(1, Math.abs(det) * .16 / Math.max(magnitude, 1e-10));
      const perturbed = Math.abs(det) > 1e-10 ? new THREE.Vector3(limited, Math.abs(det), 0).normalize() : new THREE.Vector3(0, 1, 0);
      assert.ok(Number.isFinite(limited));
      assert.ok(limited <= Math.abs(det) * .16 + 1e-15);
      assert.ok(perturbed.toArray().every(Number.isFinite));
      assert.ok(Math.abs(perturbed.length() - 1) < 1e-12);
      if (Math.abs(det) <= 1e-10) assert.deepEqual(perturbed.toArray(), [0, 1, 0]);
    }
  }
});

test('actual grain formula retains baseline mean and useful resolved foreground contrast', () => {
  const { color } = shaderParts();
  const gain = (a, b, filterA = 1, filterB = 1) => {
    const grain = scalarExpression(color, 'terminalGroundGrain', {
      terminalGroundGrainANoise: a, terminalGroundGrainBNoise: b,
      terminalGroundGrainAFilter: filterA, terminalGroundGrainBFilter: filterB
    });
    return scalarExpression(color, 'terminalGroundWear', { terminalGroundGrain: grain });
  };
  const baseline = normalizedNoise => .88 + .192 * .8288 * normalizedNoise;
  for (const noise of [0, .1, .3, .5, .8, 1]) {
    assert.ok(Math.abs(gain(noise, noise) - baseline(noise)) < 1e-14);
    assert.ok(Math.abs(gain(noise, 1 - noise, 0, 0) - baseline(.5)) < 1e-14);
  }
  // The dominant retained projection alone keeps 80% of the original grain range.
  assert.ok(Math.abs((gain(1, .5) - gain(0, .5)) / (baseline(1) - baseline(0)) - .8) < 1e-12);
  assert.ok(gain(1, .5) - gain(0, .5) > .12);
  for (const a of [0, .5, 1]) for (const b of [0, .5, 1]) {
    for (const filter of [0, .1, .5, 1]) {
      const value = gain(a, b, filter, filter);
      assert.ok(value >= baseline(0) - 1e-14 && value <= baseline(1) + 1e-14);
      assert.ok(Math.abs(value - baseline(.5)) <= Math.abs(gain(a, b) - baseline(.5)) + 1e-14);
    }
  }
});

test('actual middle, broad, slope and roughness formulas stay restrained and fade without bias', () => {
  for (const dry of [true, false]) {
    const { color, roughness } = shaderParts(dry);
    for (const noise of [0, .1, .5, .9, 1]) {
      for (const filter of [0, .2, 1]) {
        const patch = scalarExpression(color, 'terminalGroundSoilPatch', {
          terminalGroundSoilNoise: noise, terminalGroundSoilFilter: filter
        });
        const region = scalarExpression(color, 'terminalGroundRegion', {
          terminalGroundRegionNoise: noise, terminalGroundRegionFilter: filter
        });
        const middleGain = scalarExpression(color, 'terminalGroundMiddleGain', { terminalGroundSoilPatch: patch });
        const regionGain = scalarExpression(color, 'terminalGroundRegionGain', { terminalGroundRegion: region });
        assert.ok(middleGain >= .935 && middleGain <= 1.065);
        assert.ok(regionGain >= .985 && regionGain <= 1.015);
        if (filter === 0) {
          assert.equal(middleGain, 1);
          assert.equal(regionGain, 1);
        }
        for (const slope of [0, .018, .055, .1, .14, .28, 1]) {
          const exposure = scalarExpression(color, 'terminalGroundSlopeExposure', { terminalGroundSlope: slope });
          const rock = scalarExpression(color, 'terminalGroundRockExposure', {
            terminalGroundSlopeExposure: exposure, terminalGroundSoilPatch: patch
          });
          assert.ok(rock >= 0 && rock <= .62);
          if (slope === 0) assert.equal(rock, 0, 'Flat foreground is not a rock tint mask.');
          const result = scalarExpression(roughness, 'roughnessFactor', {
            roughnessFactor: .94, terminalGroundRockExposure: rock, terminalGroundSoilPatch: patch
          });
          assert.ok(Number.isFinite(result) && result >= .82 && result <= 1);
        }
      }
    }
  }
});

test('folded stone shoulders retain the .004 height cap and are slope-driven rather than height bands', () => {
  const { color } = shaderParts();
  let minimum = Infinity, maximum = -Infinity;
  for (let index = 0; index <= 100; index++) {
    const value = scalarExpression(color, 'terminalGroundSoilHeight', { terminalGroundSoilNoise: index / 100 });
    assert.ok(Number.isFinite(value) && value >= 0 && value <= .004);
    minimum = Math.min(minimum, value); maximum = Math.max(maximum, value);
  }
  assert.equal(minimum, 0); assert.equal(maximum, .004);
  assert.doesNotMatch(color.match(/float terminalGroundRockExposure =[^;]+;/)[0], /Position|height|Region/);
  const exposure = slope => scalarExpression(color, 'terminalGroundRockExposure', {
    terminalGroundSlopeExposure: scalarExpression(color, 'terminalGroundSlopeExposure', { terminalGroundSlope: slope }),
    terminalGroundSoilPatch: .5,
  });
  assert.equal(exposure(0), 0);
  assert.ok(exposure(.08) > .15 && exposure(.14) > .4, 'Actual miniature-scale flanks expose stone');
  for (const dry of [true, false]) {
    const { color: source } = shaderParts(dry);
    const tint = source.match(/vec3 terminalGroundRockTint = vec3\(([^)]+)\)/)[1].split(',').map(Number);
    assert.ok(tint[0] < 1 && tint[1] < 1 && tint[2] > 1, 'Cooler mineral fields, not pale mountain caps');
    for (const rock of [0, .1, .3, .65]) {
      const channels = tint.map(value => 1 + (value - 1) * rock);
      assert.ok(channels.every(value => value > .88 && value < 1.08), 'Restrained albedo remains bounded');
    }
  }
});

test('geometric stone shoulders survive soil-field variation while flats remain soil', () => {
  const { color } = shaderParts();
  for (const slope of [0, .01, .025, .08, .16, .3]) {
    const exposure = scalarExpression(color, 'terminalGroundSlopeExposure', { terminalGroundSlope: slope });
    const amounts = [0, .25, .5, .75, 1].map(patch =>
      scalarExpression(color, 'terminalGroundRockExposure', {
        terminalGroundSlopeExposure: exposure, terminalGroundSoilPatch: patch
      }));
    if (slope <= .025) assert.ok(amounts.every(value => value === 0));
    if (slope >= .16) {
      assert.ok(amounts.every(value => value >= .38 && value <= .62),
        'Noise cannot erase exposed stone on an authored steep shoulder');
      assert.ok(Math.max(...amounts) - Math.min(...amounts) <= .24 + 1e-12);
    }
  }
});

test('actual oblique projection coefficients retain height detail without coincident null directions', () => {
  const { color } = shaderParts();
  const scale = Number(color.match(/terminalGroundGrainAP = terminalGroundP \* ([\d.]+)/)[1]);
  const coefficients = [...color.matchAll(/terminalGroundPosition\.y \* vec2\(([-.\d]+), ([-.\d]+)\)/g)]
    .map(match => [Number(match[1]), Number(match[2])]);
  const [, a, b] = coefficients;
  assert.equal(scale, 9.4);
  assert.deepEqual(a, [4.7, 11.3]);
  const rowA = [new THREE.Vector3(scale, a[0], 0), new THREE.Vector3(0, a[1], scale)];
  const rowB = [new THREE.Vector3(0, b[0], scale), new THREE.Vector3(-scale, b[1], 0)];
  const nullA = rowA[0].clone().cross(rowA[1]).normalize();
  const nullB = rowB[0].clone().cross(rowB[1]).normalize();
  assert.ok(Math.abs(nullA.dot(nullB)) < .5, 'Two projections do not share a stretched direction.');
  for (const direction of [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0, 0, 1), nullA, nullB]) {
    const energy = [...rowA, ...rowB].reduce((sum, row) => sum + row.dot(direction) ** 2, 0);
    assert.ok(energy > scale ** 2 * .5, 'No common direction loses coordinate variation.');
  }
});
