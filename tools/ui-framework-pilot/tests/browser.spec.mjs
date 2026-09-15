import { test, expect } from '@playwright/test';
import * as fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { fixtureRoot } from '../scripts/build.mjs';
import { normalizeScene, normalizeScenarios } from '../src/scene-schema.mjs';
import { harborlightRouteClearances } from '../src/routes.mjs';
import { scenarioCapturePlan } from '../../../.agents/skills/ui-framework-loop/scripts/capture-plan.mjs';
import { closeFrameworkContext, disposeFrameworkPage } from '../scripts/browser-lifecycle.mjs';

const contract = JSON.parse(fs.readFileSync(process.env.PILOT_ACCEPTANCE ?? path.resolve(fixtureRoot, '..', '..', '.agents', 'skills', 'ui-framework-loop', 'references', 'acceptance.example.json'), 'utf8'));
const scenarioInput = JSON.parse(fs.readFileSync(process.env.PILOT_SCENARIOS ?? path.join(fixtureRoot, 'data', 'scenarios.json'), 'utf8'));
const scenarios = normalizeScenarios(scenarioInput);
const sceneInput = JSON.parse(fs.readFileSync(path.join(process.env.PILOT_BUILD_ROOT ?? path.join(fixtureRoot, 'output', 'build'), 'data', 'scene.json'), 'utf8'));
const scene = normalizeScene(sceneInput);
const output = process.env.PILOT_EVIDENCE_ROOT ?? path.join(fixtureRoot, 'output', 'captures');
const relativeEvidence = filename => process.env.PILOT_EVIDENCE_PREFIX ? `${process.env.PILOT_EVIDENCE_PREFIX}/${filename}` : filename;
const binding = process.env.PILOT_BINDING ? JSON.parse(process.env.PILOT_BINDING) : { fixtureOnly: true };
const distance = (a, b) => Math.hypot(...a.map((value, index) => value - b[index]));
const state = page => page.evaluate(() => window.cityFramework.getState());
const camera = page => page.evaluate(() => window.cityFramework.getState().camera);
const preset = (page, id) => page.locator(`.view-controls button[data-preset="${id}"]`).click();
async function drag(page, dx, dy, button = 'left') {
  await page.mouse.move(990, 650);
  await page.mouse.down({ button });
  await page.mouse.move(990 + dx, 650 + dy, { steps: 12 });
  await page.mouse.up({ button });
}
async function pick(page, id) {
  const point = await page.evaluate(entityId => window.cityFramework.projectEntity(entityId), id);
  expect(point.visible, `${id} must be visible at this camera`).toBe(true);
  const hitElement = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, point);
  expect(hitElement, `${id} not covered by DOM overlay`).toBe('CANVAS');
  await page.mouse.click(point.x, point.y);
  const current = await state(page);
  expect(current.selectedId).toBe(id);
  expect(current.events.at(-1).type).toBe('pick-result');
  expect(current.events.at(-1).detail.triangle).not.toBeNull();
  expect(current.events.at(-2).detail).toMatchObject({ entityId: id, origin: 'pointer-raycast', sceneId: scene.id });
  const pose = current.camera, halfHeight = scene.presentation === 'midnight-model' ? 14 : 40;
  const probe = new THREE.OrthographicCamera(-halfHeight * 1920 / 1080, halfHeight * 1920 / 1080, halfHeight, -halfHeight, .1, 400);
  probe.position.fromArray(pose.position); probe.lookAt(new THREE.Vector3(...pose.target)); probe.zoom = pose.zoom;
  probe.updateProjectionMatrix(); probe.updateMatrixWorld(true);
  const hit = current.events.at(-1).detail, ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(hit.pointer[0] / 1920 * 2 - 1, -(hit.pointer[1] / 1080 * 2 - 1)), probe);
  expect(distance(hit.ray.origin, ray.ray.origin.toArray()), 'Label layout must not replace the actual pointer ray in the event contract').toBeLessThan(1e-6);
  return current.events.at(-2);
}

test.afterEach(async ({ page }, testInfo) => {
  if (page.isClosed()) return;
  if (testInfo.status !== testInfo.expectedStatus) {
    await testInfo.attach('before-renderer-disposal', { body: await page.screenshot(), contentType: 'image/png' });
  }
  if (await page.evaluate(() => typeof window.cityFramework?.dispose === 'function')) await disposeFrameworkPage(page);
});

test('render original scene, exercise actual input and capture deterministic evidence', async ({ page: interactionPage, browser }, testInfo) => {
  let page = interactionPage;
  fs.mkdirSync(output, { recursive: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/?capture=1');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => document.fonts.ready);
  const observations = { sceneId: scene.id, renderer: 'Three.js / Microsoft Edge / SwiftShader', browserVersion: page.context().browser().version(), binding, interactions: [], heldOut: [], limitations: 'Still captures do not establish fluid motion, continuity or comfort. Real-time marker-region pixel changes and video prove visible movement, not aesthetic motion quality or production GPU performance.' };
  const measurements = new Map();
  await page.evaluate(() => window.cityFramework.pause());
  const initial = await state(page);
  expect(initial.seed).toBe(contract.captures.seed);
  expect(initial.render.triangles).toBeGreaterThan(10000);
  measurements.set('real-geometry', initial.render.triangles);
  for (const id of ['overview', 'angle', 'detail']) {
    await preset(page, id);
    const observed = await camera(page), intended = scene.cameraPresets[id];
    expect(distance(observed.position, intended.position)).toBeLessThan(.001);
    expect(distance(observed.target, intended.target)).toBeLessThan(.001);
    expect(Math.abs(observed.zoom - intended.zoom)).toBeLessThan(.001);
    observations.interactions.push({ type: 'preset', id, camera: observed });
  }
  measurements.set('camera-presets', 3);
  await preset(page, 'overview');
  let before = await camera(page);
  await drag(page, 180, -60);
  let after = await camera(page);
  measurements.set('orbit', distance(before.position, after.position));
  expect(measurements.get('orbit')).toBeGreaterThan(1);
  observations.interactions.push({ type: 'orbit', before, after });
  before = after;
  await drag(page, 90, 35, 'right');
  after = await camera(page);
  measurements.set('pan', distance(before.target, after.target));
  expect(measurements.get('pan')).toBeGreaterThan(.5);
  observations.interactions.push({ type: 'pan', before, after });
  before = after;
  await page.mouse.wheel(0, -250);
  await expect.poll(async () => (await camera(page)).zoom).not.toBe(before.zoom);
  after = await camera(page);
  measurements.set('zoom', Math.abs(after.zoom - before.zoom));
  observations.interactions.push({ type: 'zoom', before, after });
  await preset(page, 'overview');
  const selected = [];
  expect(scenarios.pickEntityIds?.length, 'An explicit approved pointer-picking entity sequence is required').toBeGreaterThanOrEqual(3);
  for (const id of scenarios.pickEntityIds) selected.push(await pick(page, id));
  measurements.set('picking', new Set(selected.map(event => event.detail.entityId)).size);
  measurements.set('event-contract', selected.filter(event => event.detail.entityType && event.detail.entityId && event.detail.sceneId === scene.id && event.detail.origin === 'pointer-raycast').length);
  observations.interactions.push({ type: 'picking', events: selected });
  const keyboardIds = [scene.cities[0].id, scene.landmarks[0].id];
  for (const id of keyboardIds) {
    const button = page.locator(`[data-entity-id="${id}"]`);
    await button.focus(); await page.keyboard.press('Enter');
    expect((await state(page)).selectedId).toBe(id);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  }
  measurements.set('keyboard-selection', keyboardIds.length);
  const layerEvidence = [];
  for (const id of ['routes', 'markers', 'labels']) {
    const checkbox = page.locator(`[data-layer="${id}"]`);
    const before = (await state(page)).render.calls;
    await checkbox.uncheck();
    const hidden = await state(page);
    expect(hidden.layers[id]).toBe(false);
    if (id !== 'labels') expect(hidden.render.calls).toBeLessThan(before);
    else await expect(page.locator('[data-world-label]:visible')).toHaveCount(0);
    await checkbox.check();
    expect((await state(page)).layers[id]).toBe(true);
    layerEvidence.push({ layer: id, beforeCalls: before, hiddenCalls: hidden.render.calls });
  }
  measurements.set('layer-controls', layerEvidence.length);
  observations.layers = layerEvidence;
  observations.keyboard = keyboardIds;
  if (scene.presentation === 'midnight-model') {
    expect(initial.sceneStats).toMatchObject({ buildings: 30, beacons: 1, archedBridges: 1, domes: 1 });
    observations.geometry = initial.sceneStats;
    observations.routeClearances = harborlightRouteClearances(scene);
    measurements.set('route-dome-clearance', observations.routeClearances.roadClearance);
    measurements.set('water-channel-clearance', observations.routeClearances.channelClearance);
    expect(initial.sceneStats.treeBuildingClearance).toBeGreaterThanOrEqual(.18);
    expect(initial.sceneStats.windowInstances).toBeGreaterThan(100);
    expect(initial.render.calls, 'Static window details must be batched, not one draw per pane').toBeLessThan(350);
  }
  await page.evaluate(input => window.cityFramework.loadScene(input), sceneInput);
  const invalidRejected = await page.evaluate(() => {
    try { window.cityFramework.loadScene({ schemaVersion: 300 }); return false; } catch { return true; }
  });
  expect(invalidRejected).toBe(true);
  expect((await state(page)).sceneId).toBe(scene.id);
  measurements.set('scene-loading', 2);
  for (const id of contract.captures.heldOutScenarioIds) {
    const scenario = scenarios.heldOut.find(item => item.id === id);
    expect(scenario, `held-out scenario ${id} exists`).toBeTruthy();
    const log = [];
    for (const step of scenario.steps) {
      if (step.action === 'camera') {
        if (step.preset) await preset(page, step.preset);
        else await page.evaluate(input => window.cityFramework.setCamera(input), { position: step.position, target: step.target, zoom: step.zoom });
      } else if (step.action === 'orbit' || step.action === 'pan') await drag(page, step.dx, step.dy, step.action === 'pan' ? 'right' : 'left');
      else if (step.action === 'zoom') { await page.mouse.move(990, 650); await page.mouse.wheel(0, step.delta); await page.waitForTimeout(100); }
      else if (step.action === 'pick') await pick(page, step.entityId);
      else throw new Error(`Unknown declarative held-out action: ${step.action}`);
      log.push({ step, camera: await camera(page), selectedId: (await state(page)).selectedId });
    }
    observations.heldOut.push({ id, log });
  }
  await preset(page, 'overview');
  await page.evaluate(() => {
    window.cityFramework.select(null);
    window.cityFramework.setTime(0);
    const source = document.querySelector('#world canvas');
    const canvas = document.createElement('canvas');
    canvas.width = source.width; canvas.height = source.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(source, 0, 0);
    window.__motionProof = { canvas, context, before: context.getImageData(0, 0, source.width, source.height).data, markers: window.cityFramework.markerPositions(), start: performance.now(), frame: window.cityFramework.getState().frameCount };
  });
  await page.getByRole('button', { name: 'Play animation', exact: true }).click();
  await page.waitForTimeout(1100);
  await page.getByRole('button', { name: 'Pause animation', exact: true }).click();
  const motion = await page.evaluate(() => {
    window.cityFramework.pause();
    const proof = window.__motionProof, source = document.querySelector('#world canvas');
    proof.context.drawImage(source, 0, 0);
    const after = proof.context.getImageData(0, 0, source.width, source.height).data;
    const markers = window.cityFramework.markerPositions();
    const left = source.getBoundingClientRect().left, top = source.getBoundingClientRect().top;
    let changedMarkerPixels = 0, visibleDisplacement = 0;
    proof.markers.forEach((marker, index) => {
      const later = markers[index];
      if (!marker.visible || !later.visible) return;
      visibleDisplacement = Math.max(visibleDisplacement, Math.hypot(marker.x - later.x, marker.y - later.y));
      for (let y = Math.max(0, Math.floor(marker.y - top - 12)); y < Math.min(source.height, marker.y - top + 12); y++) {
        for (let x = Math.max(0, Math.floor(marker.x - left - 12)); x < Math.min(source.width, marker.x - left + 12); x++) {
          const i = (y * source.width + x) * 4;
          if (Math.abs(after[i] - proof.before[i]) + Math.abs(after[i + 1] - proof.before[i + 1]) + Math.abs(after[i + 2] - proof.before[i + 2]) > 30) changedMarkerPixels++;
        }
      }
    });
    return { changedMarkerPixels, visibleDisplacement, before: proof.markers, after: markers, elapsedMs: performance.now() - proof.start, renderedFrames: window.cityFramework.getState().frameCount - proof.frame };
  });
  expect(errors).toEqual([]);
  expect(motion.renderedFrames).toBeGreaterThan(1);
  expect(motion.changedMarkerPixels).toBeGreaterThan(10);
  expect(motion.visibleDisplacement).toBeGreaterThan(3);
  const pausedTime = (await state(page)).time;
  await page.waitForTimeout(150);
  expect((await state(page)).time).toBe(pausedTime);
  measurements.set('animation', motion.changedMarkerPixels);
  measurements.set('motion-displacement', motion.visibleDisplacement);
  observations.motion = motion;
  observations.motion.animationSamples = (await state(page)).render.animationSamples;
  const intervals = observations.motion.animationSamples.map(sample => sample.intervalMs);
  observations.motion.actualAnimationFps = intervals.length * 1000 / intervals.reduce((sum, interval) => sum + interval, 0);
  observations.motion.p95FrameIntervalMs = [...intervals].sort((a, b) => a - b)[Math.ceil(intervals.length * .95) - 1];
  observations.motion.pauseControlVerified = true;
  observations.closedWaterWraps = [];
  for (const [index, route] of scene.routes.entries()) {
    if (route.kind !== 'water' || !route.points3 || distance(route.points3[0], route.points3.at(-1)) > 1e-6) continue;
    const wrapTime = route.duration * (1 - (index * .09) % 1);
    const samples = [];
    for (const seconds of [wrapTime - .001, wrapTime + .001]) {
      samples.push(await page.evaluate(({ seconds, markerId }) => {
        window.cityFramework.setTime(seconds);
        return window.cityFramework.markerPositions().find(marker => marker.id === markerId);
      }, { seconds, markerId: `${route.id}-0` }));
    }
    const displacement = distance(samples[0].world, samples[1].world);
    expect(displacement, `${route.id} must not teleport at its closed-loop boundary`).toBeLessThan(.01);
    observations.closedWaterWraps.push({ id: route.id, wrapTime, samples, displacement });
  }
  observations.interactionEvents = (await state(page)).events;
  const sourceUrl = page.url();
  observations.lifecycle = [await closeFrameworkContext(page.context(), 'interaction-video-complete')];
  const stillContext = await browser.newContext({
    viewport: { width: contract.captures.width, height: contract.captures.height }, deviceScaleFactor: 1,
    locale: 'en-US', timezoneId: 'UTC', colorScheme: 'dark', reducedMotion: 'no-preference',
  });
  page = await stillContext.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const frames = [], scenarioFrames = [];
  observations.visualRepairs = [];
  try {
  await page.goto(sourceUrl);
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  await page.evaluate(() => document.fonts.ready);
  for (const frame of contract.captures.frames) {
    await page.evaluate(input => {
      window.cityFramework.setCamera(input.camera);
      window.cityFramework.setTime(input.time);
      window.cityFramework.select(input.selectedId ?? null);
    }, frame);
    if (scene.presentation === 'midnight-model') {
      const repair = await page.evaluate(() => {
        const source = document.querySelector('#world canvas'), canvas = document.createElement('canvas');
        canvas.width = source.width; canvas.height = source.height;
        const context = canvas.getContext('2d', { willReadFrequently: true }); context.drawImage(source, 0, 0);
        const pixels = context.getImageData(0, 0, source.width, source.height).data;
        let paleCyanPixels = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i] > 120 && pixels[i + 1] > 175 && pixels[i + 2] > 185 && pixels[i + 2] - pixels[i] > 15) paleCyanPixels++;
        canvas.width = 0; canvas.height = 0;
        const labels = [...document.querySelectorAll('[data-world-label]:not([hidden])')].map(item => ({ id: item.dataset.worldLabel, ...item.getBoundingClientRect().toJSON() }));
        const leaders = [...document.querySelectorAll('[data-world-leader]')].filter(item => item.style.display !== 'none')
          .map(item => ({ id: item.dataset.worldLeader, start: [item.x1.baseVal.value, item.y1.baseVal.value], end: [item.x2.baseVal.value, item.y2.baseVal.value] }));
        const secondaryText = ['.landmark-button', '.hints', '.selection p'].map(selector => ({ selector, fontSize: parseFloat(getComputedStyle(document.querySelector(selector)).fontSize) }));
        return { paleCyanFraction: paleCyanPixels / (source.width * source.height), labels, leaders, secondaryText, geometryBounds: window.cityFramework.projectSceneBounds() };
      });
      expect(repair.paleCyanFraction, `${frame.id} must not turn water into a pale cyan sheet`).toBeLessThan(.015);
      for (const label of repair.labels) for (const bounds of repair.geometryBounds) {
        expect(label.left < bounds.right && label.right > bounds.left && label.top < bounds.bottom && label.bottom > bounds.top,
          `${frame.id}: ${label.id} label overlaps ${bounds.id} projected geometry`).toBe(false);
      }
      if (frame.id === 'world-overview') expect(repair.labels.length, 'At least one world label must remain usable at overview').toBeGreaterThan(0);
      expect(repair.leaders.map(item => item.id)).toEqual(repair.labels.map(item => item.id));
      for (const leader of repair.leaders) expect(distance(leader.start, leader.end), 'World badges must have a short neighborhood association').toBeLessThanOrEqual(96.001);
      for (const text of repair.secondaryText) expect(text.fontSize, text.selector).toBeGreaterThanOrEqual(11);
      observations.visualRepairs.push({ id: frame.id, ...repair });
    }
    const filename = `${frame.id}.png`;
    await page.screenshot({ path: path.join(output, filename), animations: 'disabled' });
    frames.push({ ...frame, file: relativeEvidence(filename) });
  }
  // Same scene/camera/time/seed must render identical pixels in this fixed browser environment.
  const first = contract.captures.frames[0];
  await page.evaluate(frame => { window.cityFramework.setCamera(frame.camera); window.cityFramework.setTime(frame.time); window.cityFramework.select(frame.selectedId ?? null); }, first);
  const repeated = await page.screenshot({ animations: 'disabled' });
  const original = fs.readFileSync(path.join(output, `${first.id}.png`));
  expect(createHash('sha256').update(repeated).digest('hex')).toBe(createHash('sha256').update(original).digest('hex'));
  for (const frame of scenarioCapturePlan(scenarioInput, { width: contract.captures.width, height: contract.captures.height })) {
    const reusePage = frame.viewport.width === page.viewportSize().width && frame.viewport.height === page.viewportSize().height &&
      frame.captureViewport.width === frame.viewport.width;
    const context = reusePage ? null : await page.context().browser().newContext({
      viewport: frame.viewport, deviceScaleFactor: frame.captureViewport.width / frame.viewport.width,
      locale: 'en-US', timezoneId: 'UTC', colorScheme: 'dark', reducedMotion: 'no-preference',
    });
    try {
      const capturePage = context ? await context.newPage() : page;
      if (context) {
        capturePage.on('pageerror', error => errors.push(error.message));
        await capturePage.goto(new URL('/?capture=1', page.url()).href);
      }
      await expect(capturePage.locator('html')).toHaveAttribute('data-ready', 'true');
      await capturePage.evaluate(async input => {
        await document.fonts.ready;
        window.cityFramework.pause(); window.cityFramework.setCamera(input.camera);
        window.cityFramework.setTime(input.time); window.cityFramework.select(input.selectedId);
      }, frame);
      const filename = `canonical-${frame.id}.png`;
      const bytes = await capturePage.screenshot({ path: path.join(output, filename), animations: 'disabled', scale: 'device' });
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([frame.captureViewport.width, frame.captureViewport.height]);
      expect(await capturePage.evaluate(() => [document.querySelector('#world canvas').width, document.querySelector('#world canvas').height]))
        .toEqual([frame.captureViewport.width, frame.captureViewport.height]);
      expect(capturePage.viewportSize()).toEqual(frame.viewport);
      const actual = await state(capturePage);
      expect(distance(actual.camera.position, frame.camera.position)).toBeLessThan(1e-8);
      expect(distance(actual.camera.target, frame.camera.target)).toBeLessThan(1e-8);
      expect(Math.abs(actual.camera.zoom - frame.camera.zoom)).toBeLessThan(1e-8);
      expect(actual.time).toBe(frame.time); expect(actual.selectedId).toBe(frame.selectedId);
      scenarioFrames.push({ ...frame, file: relativeEvidence(filename) });
    } finally { if (context) observations.lifecycle.push(await closeFrameworkContext(context, `canonical-${frame.id}`)); }
  }
  expect(errors).toEqual([]);
  observations.deterministicRecapture = true;
  observations.events = [...observations.interactionEvents, ...(await state(page)).events];
  } catch (error) {
    try { await testInfo.attach('capture-failure-before-disposal', { body: await page.screenshot(), contentType: 'image/png' }); }
    catch (captureError) { throw new AggregateError([error, captureError], 'Capture verification failed and its diagnostic screenshot could not be saved'); }
    throw error;
  } finally {
    observations.lifecycle.push(await closeFrameworkContext(stillContext, 'still-captures-complete'));
  }
  fs.writeFileSync(path.join(output, 'observations.json'), JSON.stringify(observations, null, 2));
  const checks = contract.checks.map(guard => {
    const measured = measurements.get(guard.id);
    if (!Number.isFinite(measured)) return { id: guard.id, status: 'NOT_RUN', measured: 0 };
    const pass = guard.operator === 'eq' ? measured === guard.value : guard.operator === 'gte' ? measured >= guard.value : measured <= guard.value;
    return { id: guard.id, status: pass ? 'PASS' : 'FAIL', measured };
  });
  fs.writeFileSync(path.join(output, 'functional.json'), JSON.stringify({ binding, checks, heldOutScenarioIds: contract.captures.heldOutScenarioIds, evidenceFiles: [relativeEvidence('observations.json')] }, null, 2));
  fs.writeFileSync(path.join(output, 'captures.json'), JSON.stringify({ binding, seed: contract.captures.seed, viewport: { width: contract.captures.width, height: contract.captures.height }, frames, scenarioFrames }, null, 2));
  await testInfo.attach('interaction-observations', { path: path.join(output, 'observations.json'), contentType: 'application/json' });
  expect(checks.every(check => check.status === 'PASS'), JSON.stringify(checks)).toBe(true);
});
