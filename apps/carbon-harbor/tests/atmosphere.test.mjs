import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { ATMOSPHERE_CLOUDS_VERSION, atmosphereClouds } from '../src/atmosphere.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const worldSource = readFileSync(new URL('../src/world.mjs', import.meta.url), 'utf8');
const noiseGLSL = worldSource.match(/const SURFACE_NOISE = `([\s\S]*?)`;/)?.[1];
assert.ok(noiseGLSL);

test('edge clouds are a non-interactive, non-shadowing overlay sharing the caller clock', () => {
  const time = { value: 3 }, clouds = atmosphereClouds(THREE, noiseGLSL, { time });
  assert.equal(clouds.userData.atmosphere, ATMOSPHERE_CLOUDS_VERSION);
  assert.equal(clouds.material.uniforms.cloudTime, time);
  assert.equal(clouds.material.transparent, true);
  assert.equal(clouds.material.depthWrite, false);
  assert.equal(clouds.castShadow, false);
  assert.equal(clouds.receiveShadow, false);
  const hits = [];
  clouds.raycast(new THREE.Raycaster(), hits);
  assert.equal(hits.length, 0, 'Clouds never intercept picking.');
  assert.match(clouds.material.fragmentShader, /cloudMask = 1\. - smoothstep\(/, 'Clouds are restricted to the frame edges.');
  assert.match(clouds.material.fragmentShader, /cloudSun = cloudDensity\(/, 'Clouds sample directional sun self-shadowing.');
  assert.match(worldSource, /atmosphereClouds\(THREE, SURFACE_NOISE, \{ time: this\.sea\.userData\.time \}\)/);
  clouds.geometry.dispose(); clouds.material.dispose();
});

test('edge clouds reject missing noise, clocks and invalid opacity before allocation', () => {
  assert.throws(() => atmosphereClouds(THREE, 'float other(vec2 p) { return 0.; }', { time: { value: 0 } }), /surfaceNoise/);
  assert.throws(() => atmosphereClouds(THREE, noiseGLSL, {}), /time/);
  assert.throws(() => atmosphereClouds(THREE, noiseGLSL, { time: { value: 0 }, opacity: 2 }), /opacity/);
  assert.throws(() => atmosphereClouds({}, noiseGLSL, { time: { value: 0 } }), /ShaderMaterial/);
});
