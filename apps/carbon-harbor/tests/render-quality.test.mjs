import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { fxRequest, fxProfile, FX_LEVELS, FX_AO_FULL_RESOLUTION_LIMIT, nextLowerLevel, aoRadius, aoWeight, aoFadeDepth, closeUpFocus, createFrameGovernor } from '../src/render-quality.mjs';

// Same vendored addons as the browser build (three/examples/jsm), without an artifact or WebGL.
const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const threeUrl = pathToFileURL(require.resolve('three')).href.replace('three.cjs', 'three.module.js');
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: threeUrl, shortCircuit: true };
    if (specifier === './vendor/Reflector.js') return { url: new URL('../examples/jsm/objects/Reflector.js', threeUrl).href, shortCircuit: true };
    if (specifier === './vendor/BufferGeometryUtils.js') return { url: new URL('../examples/jsm/utils/BufferGeometryUtils.js', threeUrl).href, shortCircuit: true };
    if (specifier.startsWith('./vendor/')) return { url: new URL(`../examples/jsm/${specifier.slice(9)}`, threeUrl).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const { CinematicPipeline, GpuFrameTimer } = await import('../src/render-pipeline.mjs');
const { SpatialViewport } = await import('../src/world.mjs');
const { maritimeSky } = await import('../src/maritime-light.mjs');
const THREE = await import(threeUrl);
const source = name => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');

test('fx query pins off, low or high; anything else is auto starting at high', () => {
  assert.deepEqual(fxRequest(''), { requested: 'auto', level: 'high', pinned: false });
  assert.deepEqual(fxRequest('?view=world-approved-overview'), { requested: 'auto', level: 'high', pinned: false });
  for (const level of FX_LEVELS) assert.deepEqual(fxRequest(`?fx=${level}`), { requested: level, level, pinned: true });
  assert.deepEqual(fxRequest('?fx=ultra'), { requested: 'auto', level: 'high', pinned: false });
  assert.deepEqual(fxRequest('?fx=HIGH'), { requested: 'auto', level: 'high', pinned: false });
});

test('profiles: off is the direct path, low is AO and grade, high adds denser AO and close-up DOF', () => {
  assert.equal(fxProfile('off', { width: 1920, height: 1080 }), null);
  const low = fxProfile('low', { width: 1920, height: 1080 }), high = fxProfile('high', { width: 1920, height: 1080 });
  assert.equal(low.msaa, 4); assert.equal(high.msaa, 4);
  assert.equal(low.ao.scale, .5); assert.equal(low.dof, false);
  assert.equal(high.ao.scale, .5); assert.equal(high.dof, true);
  assert.equal('smaa' in high, false, 'SMAA over MSAA softened texture detail and was dropped');
  assert.equal('bloom' in high, false, 'bloom changed no pixel of the daylight scene and was dropped');
  assert.ok(high.ao.samples >= low.ao.samples && high.ao.denoise >= low.ao.denoise);
  assert.equal(fxProfile('high', { width: 3840, height: 2160 }).ao.scale, .25, '4K occlusion runs at quarter resolution');
  assert.equal(fxProfile('high', { width: 2560, height: 1440 }).ao.scale, 2560 * 1440 > FX_AO_FULL_RESOLUTION_LIMIT ? .25 : .5);
  assert.throws(() => fxProfile('ultra'), RangeError);
});

test('automatic steps go high, low, off and stop there', () => {
  assert.equal(nextLowerLevel('high'), 'low');
  assert.equal(nextLowerLevel('low'), 'off');
  assert.equal(nextLowerLevel('off'), 'off');
});

test('AO targets follow the drawing buffer through a 4K resize and back without downsampling the scene', () => {
  const pipeline = new CinematicPipeline({ toneMappingExposure: 1 }, new THREE.Scene(), new THREE.PerspectiveCamera());
  try {
    for (const [width, height, aoWidth, aoHeight] of [[1600, 900, 800, 450], [3840, 2160, 960, 540], [1601, 901, 801, 451]]) {
      pipeline.setSize(width, height);
      assert.deepEqual([pipeline.sceneTarget.width, pipeline.sceneTarget.height], [width, height]);
      for (const target of [pipeline.normalTarget, pipeline.gtao.gtaoRenderTarget, pipeline.gtao.pdRenderTarget])
        assert.deepEqual([target.width, target.height], [aoWidth, aoHeight]);
    }
  } finally { pipeline.dispose(); }
});

test('switching high/auto while high is active changes how real frame samples are handled', () => {
  const viewport = Object.assign(Object.create(SpatialViewport.prototype), {
    fx: { requested: 'auto', level: 'high', pinned: false, downgrades: [] },
    metrics: { fx: { gpu: [] } }, gpuTimer: { supported: false, poll: () => [] },
    setFxLevel(level) { this.fx.level = level; this.governor.reset(); },
  });
  const slow = () => { for (let i = 0; i < 80; i++) viewport.measureFrame(75); };
  viewport.requestFx('high'); slow();
  assert.equal(viewport.fx.level, 'high'); assert.deepEqual(viewport.fx.downgrades, []);
  viewport.requestFx('auto'); slow();
  assert.equal(viewport.fx.level, 'low'); assert.equal(viewport.fx.downgrades.length, 1);
  viewport.requestFx('low'); slow();
  assert.equal(viewport.fx.level, 'low');
});

test('both lighting rigs put reflected sunlight above the horizon toward their direct light', () => {
  for (const sun of [new THREE.Vector3(-50, 38, -35), new THREE.Vector3(-5, 7, -3)]) {
    const texture = maritimeSky(sun, new THREE.Vector3(5, 4, 4)), { data, width, height } = texture.image;
    const sample = dir => {
      const u = Math.atan2(dir.z, dir.x) / (2 * Math.PI) + .5;
      const v = Math.asin(dir.y / dir.length()) / Math.PI + .5;
      const y = Math.min(height - 1, Math.floor((texture.flipY ? 1 - v : v) * height));
      return data[4 * (y * width + Math.floor(u * width))];
    };
    try { assert.ok(sample(sun) > 5 * sample(new THREE.Vector3(sun.x, -sun.y, sun.z))); }
    finally { texture.dispose(); }
  }
});

test('occlusion radius grows with viewing distance inside fixed bounds; its weight halves on the atlas', () => {
  assert.ok(aoRadius(5) < aoRadius(20) && aoRadius(20) < aoRadius(50));
  assert.equal(aoRadius(1), .06); assert.equal(aoRadius(500), 1.1); assert.equal(aoRadius(NaN), .12);
  assert.equal(aoWeight(8), 1); assert.equal(aoWeight(95), .5); assert.equal(aoWeight(NaN), 1);
  assert.ok(aoWeight(40) < 1 && aoWeight(40) > .5);
  assert.equal(aoFadeDepth(8), 20, 'occlusion fades out beyond the subject depth range');
  assert.ok(aoFadeDepth(95) > 200, 'the atlas keeps occlusion across the visible relief');
  assert.equal(aoFadeDepth(NaN), 1e4);
});

test('depth of field: port close-ups only, never the atlas or behind slides, fading in continuously', () => {
  const port = { targetToPort: .2, portRadius: 2 };
  assert.equal(closeUpFocus({ distance: 95, ...port }), null, 'regional atlas distance');
  assert.equal(closeUpFocus({ distance: 8, slide: true, ...port }), null, 'behind a slide');
  assert.equal(closeUpFocus({ distance: 8, targetToPort: 3, portRadius: 2 }), null, 'target away from every port');
  const near = closeUpFocus({ distance: 8, ...port });
  assert.deepEqual(near, { distance: 8, range: 2.2, strength: 1 });
  const strengths = [8, 10, 12, 14, 16, 18].map(distance => closeUpFocus({ distance, ...port })?.strength ?? 0);
  for (let i = 1; i < strengths.length; i++) assert.ok(strengths[i] <= strengths[i - 1], 'weaker as the camera backs off');
  assert.ok(strengths[2] > 0 && strengths[2] < 1, 'continuous ramp, no pop');
  assert.ok(closeUpFocus({ distance: 16, zoom: 2, ...port }).strength > closeUpFocus({ distance: 16, ...port }).strength, 'zoom counts as closer');
});

test('governor: pinned never moves; auto steps down only on a full slow window, never on spikes', () => {
  const pinned = createFrameGovernor({ pinned: true, window: 5 });
  for (let i = 0; i < 20; i++) assert.equal(pinned.sample({ gpuMs: 99 }), false);
  const auto = createFrameGovernor({ window: 5, gpuBudgetMs: 20, cooldown: 2 });
  for (let i = 0; i < 4; i++) assert.equal(auto.sample({ gpuMs: 40 }), false, 'needs a full window');
  assert.equal(auto.sample({ gpuMs: 40 }), true);
  auto.reset();
  assert.equal(auto.sample({ gpuMs: 40 }), false); assert.equal(auto.sample({ gpuMs: 40 }), false); assert.equal(auto.samples, 0, 'cooldown after a step');
  const spiky = createFrameGovernor({ window: 5, gpuBudgetMs: 20 });
  const results = [8, 60, 9, 70, 10, 8, 9].map(gpuMs => spiky.sample({ gpuMs }));
  assert.ok(results.every(value => value === false), 'median ignores isolated spikes');
  const interval = createFrameGovernor({ window: 3, intervalBudgetMs: 50 });
  assert.equal(interval.sample({}), false, 'no measurement, no sample');
  assert.deepEqual([60, 61, 62].map(intervalMs => interval.sample({ intervalMs })), [false, false, true]);
});

test('GPU frame timer reports milliseconds, drops disjoint results and is inert without the extension', () => {
  const none = new GpuFrameTimer({ getExtension: () => null });
  assert.equal(none.supported, false); none.begin(); none.end(); assert.deepEqual(none.poll(), []);
  let disjoint = false, id = 0;
  const ext = { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 }, calls = [];
  const gl = { QUERY_RESULT_AVAILABLE: 3, QUERY_RESULT: 4, getExtension: () => ext, createQuery: () => ({ id: ++id, ns: id * 1e6 }),
    beginQuery: (_, query) => calls.push(['begin', query.id]), endQuery: () => calls.push(['end']), deleteQuery: query => calls.push(['delete', query.id]),
    getQueryParameter: (query, name) => name === 3 ? true : query.ns, getParameter: () => disjoint };
  const timer = new GpuFrameTimer(gl);
  timer.begin(); timer.end(); timer.begin(); timer.end();
  assert.deepEqual(timer.poll(), [1, 2]);
  timer.begin(); timer.end(); disjoint = true;
  assert.deepEqual(timer.poll(), [], 'disjoint frame dropped');
  assert.deepEqual(calls.filter(call => call[0] === 'delete').map(call => call[1]), [1, 2, 3]);
});

test('fx=off keeps the original direct render and renderer settings; the pipeline uses only shipped three addons', () => {
  const world = source('world.mjs'), pipeline = source('render-pipeline.mjs');
  assert.match(world, /new THREE\.WebGLRenderer\(\{ canvas, antialias: true, powerPreference: 'high-performance' \}\)/);
  assert.match(world, /THREE\.ACESFilmicToneMapping; this\.renderer\.toneMappingExposure = 1;/);
  assert.match(world, /\} else \{ this\.renderer\.render\(this\.scene, this\.camera\);/);
  assert.match(world, /if \(level !== 'off'\) \{ this\.pipeline = new CinematicPipeline/);
  const vendored = [...pipeline.matchAll(/from '\.\/vendor\/([^']+)'/g)].map(match => match[1]);
  assert.deepEqual(vendored.sort(), ['math/SimplexNoise.js', 'postprocessing/GTAOPass.js', 'postprocessing/Pass.js']);
  const build = readFileSync(new URL('../scripts/build.mjs', import.meta.url), 'utf8');
  for (const file of [...vendored, 'shaders/GTAOShader.js', 'shaders/PoissonDenoiseShader.js', 'shaders/CopyShader.js'])
    assert.ok(build.includes(`'${file}'`), `build vendors ${file}`);
  assert.doesNotMatch(pipeline, /Math\.random|performance\.now|Date\.now/, 'no per-load or per-frame randomness in the image path');
  assert.match(pipeline, /new SimplexNoise\(\{ random \}\)/, 'seeded denoise noise replaces GTAO\'s Math.random texture');
  assert.match(world, /Number\(WATER_LEVEL\)\.toFixed\(4\)/, 'waterline shader emits GLSL float literal, never an integer');
});
