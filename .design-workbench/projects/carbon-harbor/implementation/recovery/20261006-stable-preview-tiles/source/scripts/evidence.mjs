import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { startServer } from '../../../tools/ui-framework-tools/scripts/server.mjs';
import { intervalSummary, classifyGraphics } from '../../../tools/ui-framework-tools/scripts/graphics-metrics.mjs';
import { scenarioCapturePlan } from '../../../.agents/skills/ui-framework-loop/scripts/capture-plan.mjs';
import { getArtifactIdentity, recordEvidence } from '../../../.agents/skills/ui-framework-loop/scripts/run.mjs';
import { decodePng, changedPixels } from './png.mjs';

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const projectId = 'carbon-harbor', options = { workspaceRoot, projectId };
const project = path.join(workspaceRoot, '.design-workbench', 'projects', projectId);
const run = JSON.parse(await readFile(path.join(project, 'implementation', 'run.json'), 'utf8'));
const cycle = run.cycles.at(-1);
if (!cycle || cycle.status !== 'OPEN') throw new Error('Begin one real frozen cycle before running evidence');
const binding = cycle.binding, contract = run.contract;
const frozen = JSON.parse(await readFile(path.join(project, 'implementation', 'frozen-scenarios.json'), 'utf8'));
const scenarios = Array.isArray(frozen) ? frozen : frozen.scenarios;
const source = JSON.parse(await readFile(path.join(project, 'scene', 'scene.json'), 'utf8'));
const incoming = `implementation/incoming/cycle-${binding.cycle}-${Date.now()}`;
const directory = path.join(project, incoming);
await mkdir(path.dirname(directory), { recursive: true });
await mkdir(directory, { recursive: false });
const snapshotIdentity = getArtifactIdentity(options);
assert.equal(snapshotIdentity.artifactHash, binding.artifactHash, 'The cycle artifact changed before capture');
await cp(path.join(project, 'implementation', 'artifact'), path.join(directory, 'artifact-snapshot'), { recursive: true, errorOnExist: true });
for (const file of snapshotIdentity.artifactFiles) {
  const bytes = await readFile(path.join(directory, 'artifact-snapshot', file.path));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256, `Snapshot changed while copying ${file.path}`);
}
await writeFile(path.join(directory, 'artifact-identity.json'), JSON.stringify(snapshotIdentity, null, 2) + '\n', { flag: 'wx' });
const require = createRequire(path.join(workspaceRoot, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const server = await startServer({ root: path.join(directory, 'artifact-snapshot'), port: 0 });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const url = `http://127.0.0.1:${server.address().port}`;
const measured = new Map(), observations = { binding, browser: 'Installed Edge', headless: true, launchFlags: [], forcedSoftware: false, videoDuringPerformance: false, tests: [], errors: [], nativeCaptures: [], heldOut: [] };
let page, context;
const state = () => page.evaluate(() => window.cityFramework.getState());
async function exercise(id, operation) {
  try {
    const result = await operation();
    measured.set(id, result.measured);
    observations.tests.push({ id, status: 'OBSERVED', ...result });
  } catch (error) {
    observations.tests.push({ id, status: 'FAIL', error: error.message });
    measured.set(id, 0);
    console.error(`${id}: ${error.message}`);
  }
}
const distance = (a, b) => Math.hypot(...a.map((value, index) => value - b[index]));
async function view(id) {
  if ((await state()).mode === 'story') await page.locator('#context [data-action=exit-story]').click();
  await page.locator('#view-select').selectOption(id);
  await page.waitForTimeout(1100);
  assert.equal((await state()).viewId, id);
}
async function screenshot(name) {
  const file = `${incoming}/${name}.png`;
  const bytes = await page.screenshot({ path: path.join(project, file) });
  return { file, bytes };
}
async function ready(target) {
  target.on('pageerror', error => observations.errors.push(error.message));
  target.on('response', response => { if (response.status() >= 400) observations.errors.push(`HTTP ${response.status()} ${response.url()}`); });
  await target.goto(url);
  await target.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
  await target.waitForTimeout(400);
}
try {
  context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page = await context.newPage(); await ready(page);
  observations.graphics = { renderer: (await state()).renderer };
  observations.graphics.classification = classifyGraphics({ unmaskedRenderer: observations.graphics.renderer, unmaskedVendor: observations.graphics.renderer });
  await exercise('empty-selection', async () => {
    const results = [];
    for (const frame of contract.captures.frames.filter(frame => frame.selectedId === null && !frame.scenarioId)) {
      await page.evaluate(frame => window.cityFramework.capture(frame), frame);
      assert.equal((await state()).selectedId, null);
      assert.equal(await page.locator('#inspector [data-empty-selection]').count(), 1);
      assert.equal(await page.locator('#register [aria-pressed=true]').count(), 0);
      assert.equal(await page.locator('#inspector [data-action=source],#inspector [data-action=evidence-request]').count(), 0);
      assert.ok((await page.locator('#context').innerText()).includes('0 linked shipments'));
      results.push({ id: frame.id, selectedId: null, inspector: await page.locator('#inspector').innerText(), context: await page.locator('#context').innerText() });
    }
    await view('world-approved-overview');
    assert.equal(await page.locator('#map-labels button:visible').count(), 5);
    await page.locator('#map-labels [data-select=port-sines]').click();
    assert.equal(await page.locator('#app').getAttribute('data-selected'), 'port-sines');
    assert.equal(await page.locator('#inspector').getAttribute('data-entity-id'), 'port-sines');
    assert.equal(await page.locator('#inspector h2').innerText(), 'Sines');
    await page.locator('#register [data-select=port-tangier]').focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('#inspector h2').innerText(), 'Tangier');
    assert.equal(await page.locator('#register [data-select=port-tangier]').getAttribute('aria-pressed'), 'true');
    assert.ok((await page.locator('#context').innerText()).includes('Linked SHP-031'));
    await view('world-approved-overview');
    return { measured: results.length, results, selectionInputs: ['pointer/port-sines', 'keyboard/port-tangier'] };
  });
  assert.ok(!observations.tests.some(test => test.id === 'empty-selection' && test.status === 'FAIL'), 'Empty-selection consistency is required supplemental invariant evidence');
  await exercise('orbit', async () => {
    await page.locator('[data-action=focus]').click();
    const box = await page.locator('#world').boundingBox(), before = await state();
    await page.mouse.move(box.x + box.width * .55, box.y + box.height * .22);
    await page.mouse.down(); await page.mouse.move(box.x + box.width * .55 + 130, box.y + box.height * .22 + 30, { steps: 12 }); await page.mouse.up();
    const after = await state(); return { measured: distance(before.camera.position, after.camera.position), before: before.camera, after: after.camera };
  });
  await exercise('pan', async () => {
    const before = await state();
    await page.mouse.down({ button: 'right' }); await page.mouse.move(980, 350, { steps: 10 }); await page.mouse.up({ button: 'right' });
    const after = await state(); return { measured: distance(before.camera.target, after.camera.target), before: before.camera, after: after.camera };
  });
  await exercise('zoom', async () => {
    const before = await state(); await page.mouse.wheel(0, -180); await page.waitForTimeout(100);
    const after = await state(); return { measured: Math.abs(before.camera.zoom - after.camera.zoom), before: before.camera, after: after.camera };
  });
  await exercise('camera-presets', async () => {
    const results = [];
    for (const [id, expected] of Object.entries(source.cameraConventions.presets)) {
      await page.locator('#camera-select').selectOption(id); await page.waitForTimeout(1200);
      const actual = (await state()).camera;
      const delta = Math.max(distance(actual.position, expected.position), distance(actual.target, expected.target), Math.abs(actual.zoom - expected.zoom));
      results.push({ id, expected, actual, delta }); assert.ok(delta <= .02, `${id} misses its pose by ${delta}`);
    }
    return { measured: results.length, results };
  });
  await exercise('picking', async () => {
    await page.locator('#camera-select').selectOption('overview'); await page.waitForTimeout(1200);
    const results = [];
    for (const id of ['port-sines', 'port-barcelona', 'port-ain-sokhna']) {
      const position = await page.evaluate(id => window.cityFramework.projectEntity(id), id);
      assert.ok(position.visible && position.x > 84 && position.x < 1920 && position.y > 68 && position.y < 1004, `${id} is outside the atlas`);
      await page.mouse.click(position.x, position.y); await page.waitForTimeout(100);
      const actual = await state(), hit = actual.worldMetrics.raycasts.at(-1);
      assert.equal(actual.selectedId, id); assert.equal(hit.entityId, id); assert.ok(Number.isInteger(hit.triangle));
      results.push(hit);
    }
    return { measured: new Set(results.map(item => item.entityId)).size, raycasts: results };
  });
  await exercise('keyboard-selection', async () => {
    if ((await state()).focus) await page.locator('[data-action=focus]').click();
    const results = [];
    for (const id of ['port-sines', 'port-barcelona', 'port-ain-sokhna']) {
      await page.locator(`#register [data-select="${id}"]`).focus(); await page.keyboard.press('Enter');
      assert.equal((await state()).selectedId, id); results.push({ id, source: (await state()).intents.at(-1) });
    }
    return { measured: results.length, results };
  });
  await exercise('layer-controls', async () => {
    const selected = (await state()).selectedId, results = [];
    for (const id of ['trade', 'evidence', 'finance']) {
      await page.locator(`#layers button[data-layer="${id}"]`).click();
      const actual = await state(); assert.equal(actual.layer, id); assert.equal(actual.selectedId, selected);
      assert.equal(await page.locator(`#layers button[data-layer="${id}"]`).getAttribute('aria-pressed'), 'true'); results.push(id);
    }
    return { measured: results.length, layers: results, preservedSelection: selected };
  });
  await exercise('scene-loading', async () => {
    const valid = await page.evaluate(source => window.cityFramework.loadScene(source), source);
    const invalid = await page.evaluate(() => { try { window.cityFramework.loadScene({ schemaVersion: 1 }); return false; } catch (error) { return error.message.includes('schema'); } });
    assert.ok(valid.loaded && invalid); return { measured: 2, valid, invalidSchemaRejected: invalid };
  });
  await exercise('fixture-truth', async () => {
    const results = [];
    const truth = async (id, text) => { assert.ok((await page.locator('body').innerText()).includes(text), `Missing visible qualification: ${text}`); results.push({ id, text }); };
    await view('shipment-tracking-declaration');
    await truth('mass', '18,000 t'); await truth('unknown-AIS', 'Unknown / no AIS connected');
    await truth('departed', 'Departed 02 Apr 2026'); await truth('ETA', '12 Apr 2026');
    await truth('calculation-pending', 'pending; actual route blocked');
    await view('accessible-table-reduced-motion'); await truth('planned', 'Planned / not departed');
    await truth('SHP031', '6,000 t'); await truth('SHP034', '5,200 t');
    await view('document-provenance-review'); await truth('source-version', 'V1 / P.2');
    await truth('verification', 'not accredited verification');
    await page.locator('[data-source-field=product]').click();
    assert.equal(await page.locator('#detail .source-highlight').innerText(), 'Clinker');
    results.push({ id: 'field-provenance', source: 'v1 / p.2 / product', visibleHighlight: 'Clinker' });
    await page.locator('[data-action=close-dialog]').click();
    await view('finance-same-portfolio'); await truth('hypothesis', 'EUR 6m / 15% potential');
    await truth('rule-version', 'Same rule version'); await truth('price', 'No purchase-day repricing; unit price not supplied.');
    await view('declaration-audit-gate'); await truth('draft', 'Annual declaration 2026, draft v3.');
    await truth('receipt', 'Receipt'); await truth('signoff', 'Declarant sign-off not granted');
    await page.locator('#workspace [data-action=filing-gate]').click();
    await truth('exact-revision', 'Annual declaration 2026, exact draft revision 3.');
    await truth('submission-denied', 'No submission executed. Receipt absent.');
    await page.locator('[data-action=close-dialog]').click();
    await view('world-approved-overview'); await page.locator('#register [data-select="shipment-031"]').click();
    await page.locator('#inspector [data-action=source]').last().click();
    await truth('no-cross-shipment-source', 'The SHP-026 exhibit is not proof for another shipment.');
    await page.locator('[data-action=close-dialog]').click();
    await page.locator('#inspector [data-action=trace]').click();
    await truth('no-cross-shipment-trace', 'No process trace is supplied for the selected shipment.');
    await page.locator('[data-action=close-dialog]').click();
    await view('world-port-angle');
    await truth('western-port-linked-context', 'Linked SHP-031');
    await truth('western-port-planned-departure', '2026-04-08');
    assert.equal((await page.locator('#context').innerText()).includes('2026-04-02'), false);
    await view('world-reverse-installation');
    assert.equal(await page.locator('#inspector h2').innerText(), 'Demo Sokhna Cement');
    results.push({ id: 'installation-identity', selectedId: (await state()).selectedId, title: 'Demo Sokhna Cement' });
    assert.equal((await state()).businessExecutions, 0);
    return { measured: results.length, assertions: results };
  });
  await exercise('event-contract', async () => {
    await view('world-approved-overview');
    await page.locator('#register [data-select="shipment-026"]').click();
    await page.locator('#camera-select').selectOption('overview'); await page.waitForTimeout(1100);
    await page.locator('#layers button[data-layer=evidence]').click();
    await page.locator('#inspector [data-action=source]').last().click(); await page.locator('[data-action=close-dialog]').click();
    await page.locator('#context [data-action=history]').click();
    await view('finance-same-portfolio'); await page.locator('[data-action=compare]').click(); await page.locator('[data-action=close-dialog]').click();
    await page.locator('[data-action=finance-review]').click(); await page.locator('[data-action=close-dialog]').click();
    await view('technical-process-trace'); await page.locator('[data-action=tool-contract]').click(); await page.locator('[data-action=close-dialog]').click();
    await page.locator('#header [data-action=story]').click();
    const all = (await state()).intents, names = [...new Set(all.map(intent => intent.name))];
    const invalid = await page.evaluate(() => { try { window.cityFramework.validateIntent('review.request', { artifactId: 'x', revision: -1, role: 'x' }); return false; } catch { return true; } });
    assert.ok(invalid); return { measured: names.length, names, invalidPayloadRejected: invalid, intents: all };
  });
  await exercise('story-chapters', async () => {
    const chapters = [];
    for (let index = 0; index < 5; index++) {
      await page.waitForTimeout(1100); const actual = await state(); chapters.push(actual.chapter);
      assert.equal(actual.mode, 'story'); assert.equal(actual.businessExecutions, 0);
      assert.equal(await page.locator('#navigation').isVisible(), false);
      if (index < 4) await page.locator('#context [data-action=next]').click();
    }
    return { measured: new Set(chapters).size, chapters };
  });
  await exercise('state-restoration', async () => {
    await page.locator('#context [data-action=exit-story]').click();
    await view('world-port-angle');
    await page.locator('#context [data-action=history]').click();
    const before = await state();
    await page.locator('#header [data-action=story]').click(); await page.locator('#context [data-action=next]').click();
    await page.locator('#context [data-action=inspect-story]').click(); assert.equal((await state()).workspace, 'Documents');
    await page.locator('#header [data-action=story]').click(); assert.equal((await state()).chapter, 'evidence');
    await page.locator('#context [data-action=exit-story]').click(); const after = await state();
    assert.equal(after.workspace, before.workspace); assert.equal(after.selectedId, before.selectedId);
    assert.equal(after.timeline, before.timeline); assert.deepEqual(after.camera, before.camera);
    return { measured: 4, before: { workspace: before.workspace, selectedId: before.selectedId, timeline: before.timeline, camera: before.camera }, after: { workspace: after.workspace, selectedId: after.selectedId, timeline: after.timeline, camera: after.camera } };
  });
  await exercise('animation', async () => {
    await view('route-simulation-keyframes'); await page.locator('[data-action=focus]').click();
    await page.locator('#context [data-action=simulation]').click(); await page.waitForTimeout(250);
    const beforePoint = await page.evaluate(() => window.cityFramework.marker());
    const before = await screenshot('motion-before'); await page.waitForTimeout(1200);
    const after = await screenshot('motion-after'), afterPoint = await page.evaluate(() => window.cityFramework.marker());
    assert.ok(beforePoint.visible && afterPoint.visible);
    const rect = { left: Math.min(beforePoint.x, afterPoint.x) - 30, right: Math.max(beforePoint.x, afterPoint.x) + 30,
      top: Math.min(beforePoint.y, afterPoint.y) - 30, bottom: Math.max(beforePoint.y, afterPoint.y) + 30 };
    const pixels = changedPixels(decodePng(before.bytes), decodePng(after.bytes), rect);
    measured.set('motion-displacement', Math.hypot(afterPoint.x - beforePoint.x, afterPoint.y - beforePoint.y));
    return { measured: pixels, beforePoint, afterPoint, region: rect, images: [before.file, after.file], displacement: measured.get('motion-displacement') };
  });
  await exercise('frame-interval-p95', async () => {
    await page.waitForTimeout(500); const startedAt = performance.now();
    const before = await state(); await page.waitForTimeout(3500); const after = await state();
    const samples = after.worldMetrics.renders.filter(item => item.at >= before.worldMetrics.renders.at(-1).at).slice(1);
    assert.ok(samples.length >= 2, 'No actual motion renders');
    const intervals = samples.slice(1).map((item, index) => item.at - samples[index].at), summary = intervalSummary(intervals);
    measured.set('frame-interval-max', summary.maxMs);
    return { measured: summary.p95Ms, elapsedMs: performance.now() - startedAt, summary, samples, renderer: after.renderer, mode: 'normal launch / no video' };
  });
  await exercise('input-latency-p95', async () => {
    const offset = (await state()).inputLog.length;
    for (const layer of ['trade', 'evidence', 'finance', 'trade', 'evidence', 'finance', 'trade']) { await page.locator(`#layers button[data-layer="${layer}"]`).click(); await page.waitForTimeout(60); }
    const samples = (await state()).inputLog.slice(offset); assert.ok(samples.length >= 6);
    const summary = intervalSummary(samples.map(item => item.latency)); return { measured: summary.p95Ms, summary, samples };
  });
  await exercise('transition-frames', async () => {
    await page.locator('#camera-select').selectOption('reverse-network'); await page.waitForTimeout(1200);
    const transitions = (await state()).worldMetrics.transitions; assert.ok(transitions.length > 0);
    measured.set('transition-duration', Math.max(...transitions.map(item => item.duration)));
    return { measured: Math.min(...transitions.map(item => item.frames)), transitions };
  });
  await exercise('paused-render-growth', async () => {
    await page.evaluate(() => window.cityFramework.pause()); await page.waitForTimeout(300);
    const before = await state(); await page.waitForTimeout(500); const after = await state();
    return { measured: after.renderCount - before.renderCount, before: before.renderCount, after: after.renderCount, rafActive: after.rafActive };
  });
  await exercise('camera-interruption', async () => {
    await page.locator('#camera-select').selectOption('overview'); await page.waitForTimeout(1100);
    const preInput = await state();
    await page.locator('#world').focus();
    await page.locator('#camera-select').selectOption('reverse-network');
    await page.waitForFunction(() => {
      const state = window.cityFramework.getState();
      return state.cameraTransition && performance.now() - state.cameraTransition.started > 80;
    }, null, { timeout: 1500 });
    const inFlight = await state(), box = await page.locator('#world').boundingBox();
    assert.ok(inFlight.cameraTransition);
    assert.ok(distance(preInput.camera.position, inFlight.camera.position) > .01);
    await page.mouse.move(box.x + box.width * .5, box.y + box.height * .42);
    await page.mouse.down(); await page.mouse.move(box.x + box.width * .5 + 70, box.y + box.height * .42 + 12, { steps: 3 }); await page.mouse.up();
    const postInput = await state(), interruption = postInput.worldMetrics.interruptions.at(-1);
    assert.equal(postInput.cameraTransition, null); assert.ok(interruption);
    assert.ok(interruption.cancelledAt - interruption.started < 900);
    assert.ok(interruption.cancelledAt >= interruption.inputAt);
    assert.ok(interruption.cancelledAt - interruption.inputAt < 150);
    assert.equal(postInput.selectedId, preInput.selectedId); assert.equal(postInput.businessExecutions, preInput.businessExecutions);
    await page.waitForTimeout(250); const settled = await state();
    assert.deepEqual(settled.camera, postInput.camera);
    const focus = await page.evaluate(() => document.activeElement.id);
    assert.equal(focus, 'world');
    return { measured: 8, preInput: preInput.camera, inFlight: { camera: inFlight.camera, transition: inFlight.cameraTransition },
      postInput: postInput.camera, settled: settled.camera, selectedId: settled.selectedId, focus,
      businessExecutions: settled.businessExecutions, interruption, cancellationLatencyMs: interruption.cancelledAt - interruption.inputAt };
  });
  measured.set('real-geometry', (await state()).triangles);
  const captures = { binding, seed: contract.captures.seed, viewport: { width: contract.captures.width, height: contract.captures.height }, frames: [], scenarioFrames: [] };
  await page.setViewportSize(captures.viewport);
  for (const frame of contract.captures.frames) {
    await page.evaluate(frame => window.cityFramework.capture(frame), frame);
    const result = await screenshot(frame.id);
    captures.frames.push({ ...frame, file: result.file });
  }
  observations.preDisposal = await state();
  await exercise('disposal', async () => {
    await page.evaluate(() => window.cityFramework.dispose()); await page.waitForTimeout(250);
    const after = await state();
    const assertions = [after.rafActive === false, after.listenerCount === 0, after.rendererDisposed === true, after.geometryDisposed > 0 && after.materialDisposed > 0];
    assert.ok(assertions.every(Boolean)); return { measured: assertions.filter(Boolean).length, after };
  });
  await context.close();
  context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  page = await context.newPage(); await ready(page);
  for (const frame of scenarioCapturePlan(scenarios, captures.viewport)) {
    await page.setViewportSize(frame.viewport);
    await page.evaluate(frame => window.cityFramework.capture({ ...frame, scenarioId: frame.id }), frame);
    const result = await screenshot(`native-spatial-${frame.id}`), png = decodePng(result.bytes);
    assert.equal(png.width, frame.captureViewport.width); assert.equal(png.height, frame.captureViewport.height);
    captures.scenarioFrames.push({ ...frame, file: result.file });
  }
  for (const frame of contract.nativeCaptureInventory) {
    await page.setViewportSize(frame.viewport);
    await page.evaluate(frame => window.cityFramework.capture(frame), { ...frame, kind: 'detail' });
    const result = await screenshot(`native-${frame.scenarioId}`), png = decodePng(result.bytes);
    assert.equal(png.width, frame.captureViewport.width); assert.equal(png.height, frame.captureViewport.height);
    observations.nativeCaptures.push({ ...frame, file: result.file, actualWidth: png.width, actualHeight: png.height, devicePixelRatio: 2, sha256: createHash('sha256').update(result.bytes).digest('hex') });
  }
  observations.routeKeyframes = [];
  const routeScenario = scenarios.find(scenario => scenario.id === 'route-simulation-keyframes');
  for (const keyframe of routeScenario.frames) {
    const frame = { ...routeScenario, ...keyframe, scenarioId: routeScenario.id, kind: 'animation' };
    await page.setViewportSize(frame.viewport);
    await page.evaluate(frame => window.cityFramework.capture(frame), frame);
    const actual = await state(), result = await screenshot(`native-${keyframe.id}`), png = decodePng(result.bytes);
    assert.equal(actual.time, keyframe.time); assert.equal(actual.paused, true); assert.equal(actual.timeline, 'simulation');
    assert.equal(await page.locator('#map-labels .port-label:visible').filter({ hasText: /Origin|Destination/ }).count(), 2, 'Both route endpoints need visible direction/context badges');
    assert.equal(png.width, frame.captureViewport.width); assert.equal(png.height, frame.captureViewport.height);
    observations.routeKeyframes.push({ id: keyframe.id, time: keyframe.time, scenarioId: frame.scenarioId, binding, file: result.file,
      camera: actual.camera, selectedId: actual.selectedId, paused: actual.paused, actualWidth: png.width, actualHeight: png.height,
      sha256: createHash('sha256').update(result.bytes).digest('hex') });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await view('accessible-table-reduced-motion');
  await page.locator('#workspace [data-select=shipment-026]').focus(); await page.keyboard.press('Enter');
  await page.locator('#inspector [data-action=evidence-request]').focus();
  assert.equal(await page.locator('#inspector [data-action=evidence-request]').evaluate(element => element === document.activeElement), true);
  observations.focusedKeyboard = { selectedId: (await state()).selectedId, focusedAction: 'evidence-request', viewport: { width: 1440, height: 900 },
    file: (await screenshot('native-accessible-focused-next-step')).file };
  await page.locator('#inspector').focus(); await page.keyboard.press('End');
  await page.waitForFunction(() => {
    const inspector = document.querySelector('#inspector');
    return inspector.scrollTop + inspector.clientHeight >= inspector.scrollHeight - 2;
  }, null, { timeout: 3000 });
  observations.inspectorReachability = await page.locator('#inspector').evaluate(element => ({
    keyboardFocused: element === document.activeElement, scrollTop: element.scrollTop, clientHeight: element.clientHeight, scrollHeight: element.scrollHeight,
    bottomReached: element.scrollTop + element.clientHeight >= element.scrollHeight - 2,
  }));
  assert.ok(observations.inspectorReachability.keyboardFocused && observations.inspectorReachability.bottomReached);
  observations.inspectorReachability.file = (await screenshot('native-inspector-keyboard-bottom')).file;
  measured.set('native-capture-coverage', observations.nativeCaptures.length);
  await context.close();
  context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page = await context.newPage(); await ready(page);
  await exercise('responsive-layout', async () => {
    const results = [];
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 900 }, { width: 420, height: 900 }]) {
      await page.setViewportSize(viewport); await view('finance-same-portfolio');
      const layout = await page.evaluate(() => ({ viewport: innerWidth, contentWidth: document.documentElement.scrollWidth, bodyWidth: document.body.scrollWidth, qualification: [...document.querySelectorAll('.qualifier')].some(item => item.getBoundingClientRect().width > 0) }));
      assert.ok(layout.contentWidth <= viewport.width && layout.bodyWidth <= viewport.width && layout.qualification, JSON.stringify(layout));
      const result = await screenshot(`responsive-${viewport.width}`); results.push({ viewport, ...layout, file: result.file });
    }
    return { measured: results.length, results };
  });
  await exercise('text-contrast', async () => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const results = [];
    for (const id of ['world-approved-overview', 'finance-same-portfolio', 'document-provenance-review', 'presentation-cfo-value', 'presentation-cto-control']) {
      await view(id);
      results.push(...await page.evaluate(() => {
        const rgb = value => value.match(/[\d.]+/g)?.map(Number);
        const lum = value => value.slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, index) => sum + v * [.2126, .7152, .0722][index], 0);
        return [...document.querySelectorAll('.qualifier,.scope,.demo-label,.status,small,dt,dd,p,th,td')].filter(el => el.getBoundingClientRect().width > 0 && el.innerText.trim()).map(el => {
          const chain = []; for (let node = el; node; node = node.parentElement) chain.unshift(node);
          let bg = [6, 27, 42];
          for (const node of chain) { const color = rgb(getComputedStyle(node).backgroundColor); if (color) { const a = color[3] ?? 1; bg = bg.map((v, index) => v * (1 - a) + color[index] * a); } }
          const foreground = rgb(getComputedStyle(el).color), a = lum(foreground), b = lum(bg);
          return { text: el.innerText.slice(0, 100), foreground, background: bg, ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05) };
        });
      }));
    }
    return { measured: Math.min(...results.map(item => item.ratio)), method: 'Actual computed essential foreground / composited CSS surface; image-backed text remains subject to visual and hands-on review', results };
  });
  await exercise('reduced-motion', async () => {
    await view('world-approved-overview'); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.waitForTimeout(50);
    assert.ok((await state()).reducedMotion);
    await page.locator('#camera-select').selectOption('western-port-angle'); await page.waitForTimeout(100);
    assert.deepEqual((await state()).camera, source.cameraConventions.presets['western-port-angle']);
    await page.locator('#header [data-action=story]').click(); await page.locator('#context [data-action=next]').click();
    assert.equal((await state()).chapter, 'evidence');
    await page.locator('#context [data-action=exit-story]').click();
    await page.locator('#context [data-action=simulation]').click(); const before = await state(); await page.waitForTimeout(350); const after = await state();
    assert.equal(after.time, before.time); return { measured: 3, immediateCamera: true, chapter: 'evidence', routeTimeBefore: before.time, routeTimeAfter: after.time };
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const heldOut = scenarios.filter(item => item.kind === 'held-out');
  for (const scenario of heldOut) {
    await view('world-approved-overview');
    if (!(await state()).focus) await page.locator('[data-action=focus]').click();
    for (const step of scenario.steps) {
      if (step.action === 'camera') { await page.locator('#camera-select').selectOption(step.presetId); await page.waitForTimeout(1200); }
      else if (step.action === 'orbit' || step.action === 'pan') {
        const box = await page.locator('#world').boundingBox(), x = box.x + box.width / 2, y = box.y + box.height / 2;
        await page.mouse.move(x, y); await page.mouse.down({ button: step.action === 'pan' ? 'right' : 'left' });
        await page.mouse.move(x + step.delta[0], y + step.delta[1], { steps: 12 }); await page.mouse.up({ button: step.action === 'pan' ? 'right' : 'left' });
      } else if (step.action === 'zoom') { await page.mouse.wheel(0, step.deltaY); await page.waitForTimeout(100); }
      else if (step.action === 'pick') { const position = await page.evaluate(id => window.cityFramework.projectEntity(id), step.entityId); await page.mouse.click(position.x, position.y); assert.equal((await state()).selectedId, step.entityId); }
      else throw new Error(`Unsupported held-out action ${step.action}`);
      observations.heldOut.push({ id: scenario.id, step, camera: (await state()).camera, selectedId: (await state()).selectedId });
    }
  }
  await context.close();
  context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: path.join(directory, 'video'), size: { width: 1920, height: 1080 } } });
  const recordingPageCreatedAt = performance.now();
  page = await context.newPage(); await ready(page);
  observations.video = { containsUneditedStartup: true, readyAfterPageCreationMs: performance.now() - recordingPageCreatedAt,
    timingMethod: 'Node monotonic clock from page creation through ready-and-settled; not an exact encoded-frame offset' };
  await view('route-simulation-keyframes'); await page.locator('#context [data-action=simulation]').click();
  const routeStarted = performance.now();
  await page.waitForFunction(() => window.cityFramework.getState().time > 22.3, null, { timeout: 40000 });
  observations.video.routeObservationMs = performance.now() - routeStarted;
  observations.video.routeIncludesModuloBoundary = (await state()).time > 22;
  await page.locator('#context [data-action=pause]').click();
  await page.locator('#camera-select').selectOption('overview'); await page.waitForTimeout(1100);
  await page.locator('#world').focus();
  await page.locator('#camera-select').selectOption('reverse-network'); await page.waitForTimeout(180);
  const videoInFlight = await state(), videoCanvas = await page.locator('#world').boundingBox();
  assert.ok(videoInFlight.cameraTransition, 'Video interruption must begin during actual travel');
  await page.mouse.move(videoCanvas.x + videoCanvas.width / 2, videoCanvas.y + videoCanvas.height * .42);
  await page.mouse.down(); await page.mouse.move(videoCanvas.x + videoCanvas.width / 2 + 70, videoCanvas.y + videoCanvas.height * .42 + 12, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(300); const videoCancelled = await state();
  assert.equal(videoCancelled.cameraTransition, null);
  observations.video.interruption = { inFlight: videoInFlight.camera, cancelled: videoCancelled.camera,
    record: videoCancelled.worldMetrics.interruptions.at(-1), selectedId: videoCancelled.selectedId, businessExecutions: videoCancelled.businessExecutions };
  await page.locator('#header [data-action=story]').click();
  for (let index = 0; index < 4; index++) { await page.waitForTimeout(1300); await page.locator('#context [data-action=next]').click(); }
  await page.waitForTimeout(1800); await page.locator('#context [data-action=exit-story]').click(); await page.waitForTimeout(1000);
  const video = page.video(); await context.close(); context = null;
  await cp(await video.path(), path.join(directory, 'motion-story.webm'));
  const identity = getArtifactIdentity(options);
  assert.equal(identity.sha256 ?? identity.artifactHash, binding.artifactHash, 'Artifact changed during evidence');
  await writeFile(path.join(directory, 'observations.json'), JSON.stringify(observations, null, 2) + '\n');
  const functional = { binding, heldOutScenarioIds: contract.captures.heldOutScenarioIds,
    checks: contract.checks.map(check => {
      const value = measured.get(check.id), condition = value !== undefined && (check.operator === 'gte' ? value >= check.value : check.operator === 'lte' ? value <= check.value : value === check.value);
      const testFailed = observations.tests.some(item => item.id === check.id && item.status === 'FAIL');
      const unsupportedGraphics = ['frame-interval-p95', 'frame-interval-max', 'input-latency-p95'].includes(check.id) && observations.graphics.classification.classification !== 'HARDWARE_REPORTED';
      return { id: check.id, measured: value ?? 0, status: unsupportedGraphics ? 'BLOCKED' : value === undefined ? 'NOT_RUN' : condition && !testFailed ? 'PASS' : 'FAIL' };
    }), evidenceFiles: [`${incoming}/observations.json`, `${incoming}/motion-story.webm`,
      `${incoming}/motion-before.png`, `${incoming}/motion-after.png`, observations.focusedKeyboard.file, observations.inspectorReachability.file,
      ...observations.routeKeyframes.map(item => item.file), ...observations.nativeCaptures.map(item => item.file)] };
  await writeFile(path.join(directory, 'captures.json'), JSON.stringify(captures, null, 2) + '\n');
  await writeFile(path.join(directory, 'functional.json'), JSON.stringify(functional, null, 2) + '\n');
  assert.deepEqual(observations.errors, [], 'Runtime HTTP/page errors remain');
  recordEvidence({ ...options, type: 'captures', report: captures });
  const recorded = recordEvidence({ ...options, type: 'functional', report: functional });
  console.log(JSON.stringify({ incoming, cycle: binding.cycle, checks: functional.checks, judgePacket: recorded.cycles.at(-1).judgePacket }, null, 2));
} catch (error) {
  observations.fatal = { message: error.message, stack: error.stack };
  await writeFile(path.join(directory, 'failed-observations.json'), JSON.stringify(observations, null, 2) + '\n');
  throw error;
} finally {
  if (context) await context.close();
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
