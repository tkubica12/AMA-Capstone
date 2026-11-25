import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../../tools/ui-framework-tools/scripts/server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const artifact = process.env.FRAMEWORK_ARTIFACT_ROOT ?? path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'artifact');
if (!path.isAbsolute(artifact)) throw new Error('The smoke artifact root must be absolute');
const output = process.env.FRAMEWORK_OUTPUT;
if (!output || !path.isAbsolute(output)) throw new Error('An explicit absolute smoke-output directory is required');
await mkdir(path.dirname(output), { recursive: true });
await mkdir(output, { recursive: false });
const server = await startServer({ root: artifact, port: 0 });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`); });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
  await page.waitForTimeout(600);
  const attribution = page.locator('.map-caption a');
  assert.equal(await attribution.getAttribute('href'), './data/elevation-regional-source.json');
  assert.ok((await attribution.innerText()).includes('USGS'));
  const elevationResponse = await page.request.get(new URL(await attribution.getAttribute('href'), page.url()).href);
  assert.equal(elevationResponse.status(), 200);
  const elevationSource = await elevationResponse.json();
  assert.equal(elevationSource.tileManifest.length, 308);
  assert.ok(elevationSource.qualification.includes('No navigation'));
  const baseResponse = await page.request.get(new URL(elevationSource.base.metadata, elevationResponse.url()).href);
  assert.equal(baseResponse.status(), 200);
  const baseSource = await baseResponse.json();
  assert.equal(baseSource.tileManifest.length, 99);
  assert.equal(baseSource.derivedGridSha256, elevationSource.base.derivedGridSha256);
  const state = await page.evaluate(() => window.cityFramework.getState());
  assert.ok(state.triangles >= 20000, `Only ${state.triangles} real rendered triangles`);
  const acceptance = JSON.parse(await readFile(path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation', 'frozen-acceptance.json')));
  const emptySelections = [];
  for (const frame of acceptance.captures.frames.filter(frame => frame.selectedId === null && !frame.scenarioId)) {
    await page.evaluate(frame => window.cityFramework.capture(frame), frame);
    assert.equal((await page.evaluate(() => window.cityFramework.getState())).selectedId, null);
    assert.equal(await page.locator('#inspector [data-empty-selection]').count(), 1);
    assert.equal(await page.locator('#register .entity-card[aria-pressed=true]').count(), 0);
    assert.equal(await page.locator('#inspector [data-action=source],#inspector [data-action=evidence-request]').count(), 0);
    assert.ok((await page.locator('#context').innerText()).includes('0 linked shipments'));
    await page.screenshot({ path: path.join(output, `empty-${frame.id}.png`) });
    emptySelections.push({ id: frame.id, selectedId: null, inspector: await page.locator('#inspector').innerText() });
  }
  await page.locator('#view-select').selectOption('world-approved-overview'); await page.waitForTimeout(1100);
  assert.equal(await page.locator('#map-labels button:visible').count(), 5, 'All five regional labels must be collision-free and visible');
  await page.locator('#map-labels [data-select=port-sines]').click();
  assert.equal(await page.locator('#app').getAttribute('data-selected'), 'port-sines');
  assert.equal(await page.locator('#inspector').getAttribute('data-entity-id'), 'port-sines');
  assert.equal(await page.locator('#inspector h2').innerText(), 'Sines');
  await page.locator('#register [data-select=port-tangier]').focus(); await page.keyboard.press('Enter');
  assert.equal(await page.locator('#app').getAttribute('data-selected'), 'port-tangier');
  assert.equal(await page.locator('#inspector h2').innerText(), 'Tangier');
  assert.equal(await page.locator('#register [data-select=port-tangier]').getAttribute('aria-pressed'), 'true');
  assert.ok((await page.locator('#context').innerText()).includes('Linked SHP-031'));
  await writeFile(path.join(output, 'selection-surfaces.json'), JSON.stringify({ emptySelections, pointer: 'port-sines', keyboard: 'port-tangier' }, null, 2) + '\n');
  await page.locator('#view-select').selectOption('world-approved-overview'); await page.waitForTimeout(1100);
  await page.locator('#register [data-select="shipment-031"]').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#register [data-select="shipment-031"]').evaluate(element => element === document.activeElement), true);
  await page.locator('[data-register-filter]').selectOption('planned');
  assert.equal(await page.locator('#register .entity-card').count(), 2);
  assert.equal(await page.locator('#register [data-select="shipment-026"]').count(), 0);
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).selectedId, 'shipment-031');
  await page.locator('[data-register-filter]').selectOption('all');
  await page.locator('#search-input').fill('Odesa'); await page.locator('#entity-search button').click();
  await page.locator('[data-search-select="port-odesa"]').click();
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).selectedId, 'port-odesa');
  await page.locator('#map-labels [data-select=port-tangier]').click();
  assert.ok((await page.locator('#context').innerText()).includes('Linked SHP-031'));
  assert.ok((await page.locator('#context').innerText()).includes('2026-04-08'));
  assert.equal((await page.locator('#context').innerText()).includes('2026-04-02'), false);
  await page.locator('#map-labels [data-select=port-sines]').click();
  await page.locator('#context [data-action=linked-shipment]').click();
  assert.equal(await page.locator('#detail [data-select]').count(), 2);
  await page.locator('#detail [data-select=shipment-031]').click();
  assert.equal(await page.locator('#detail').isVisible(), false);
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).selectedId, 'shipment-031');
  await page.locator('#context [data-action=simulation]').click();
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).simulationShipId, 'shipment-031');
  await page.locator('#register [data-select=shipment-034]').click();
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).timeline, 'current');
  await page.locator('#context [data-action=simulation]').click();
  assert.ok((await page.locator('#detail').innerText()).includes('No track or position is invented'));
  await page.locator('[data-action=close-dialog]').click();
  await page.locator('#view-select').selectOption('world-reverse-installation');
  assert.equal(await page.locator('#inspector h2').innerText(), 'Demo Sokhna Cement');
  await page.locator('#register [data-select=installation-demo-tangier]').click();
  assert.equal(await page.locator('#inspector h2').innerText(), 'Demo Tangier Fertilisers');
  assert.equal((await page.locator('#inspector').innerText()).includes('Synthetic exhibit v1 / p.2'), false);
  await page.locator('#register [data-action=register-mode]').click();
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).selectedId, 'shipment-031');
  await page.locator('#view-select').selectOption('document-provenance-review');
  await page.locator('[data-source-field=product]').click();
  assert.equal(await page.locator('#detail .source-highlight').innerText(), 'Clinker');
  await page.locator('[data-action=close-dialog]').click();
  await page.locator('#view-select').selectOption('world-approved-overview');
  await page.locator('#camera-select').selectOption('western-port-angle');
  await page.waitForTimeout(1100);
  await page.locator('#view-select').selectOption('world-approved-overview');
  await page.waitForTimeout(1100);
  assert.equal(await page.locator('#camera-select').inputValue(), 'overview');
  await page.locator('#view-select').selectOption('route-simulation-keyframes');
  await page.locator('#context [data-action=simulation]').click(); await page.waitForTimeout(350);
  assert.equal(await page.locator('#notification').isVisible(), false, 'Starting a supported route supersedes its previous stopped-simulation notice');
  const beforeSelection = await page.evaluate(() => window.cityFramework.getState());
  await page.locator('#layers button[data-layer=finance]').click();
  const afterSelection = await page.evaluate(() => window.cityFramework.getState());
  assert.ok(afterSelection.time >= beforeSelection.time, 'A layer change resets simulation time');
  await page.locator('#context [data-action=simulation]').click();
  await page.waitForTimeout(100);
  const paused = await page.evaluate(() => window.cityFramework.getState());
  await page.locator('#context [data-action=simulation]').click();
  const resumed = await page.evaluate(() => window.cityFramework.getState());
  assert.ok(resumed.time >= paused.time, 'Resuming jumps back to stale application time');
  await page.locator('[data-action=focus]').click();
  const expandedControls = await page.locator('#atlas-controls').boundingBox();
  assert.ok(expandedControls && expandedControls.height < 100, 'Expanded route controls must remain a compact row, not a stretched map-height overlay');
  const expandedPointer = await page.locator('#world').evaluate(canvas => {
    const box = canvas.getBoundingClientRect();
    return document.elementFromPoint(box.x + box.width / 2, box.y + box.height * .42)?.id;
  });
  assert.equal(expandedPointer, 'world', 'Expanded atlas must keep its central canvas input region unobstructed');
  await page.screenshot({ path: path.join(output, 'route-expanded-controls.png') });
  await page.locator('#world').focus();
  const expandedBox = await page.locator('#world').boundingBox();
  await page.mouse.move(expandedBox.x + expandedBox.width / 2, expandedBox.y + expandedBox.height * .42);
  const expandedBefore = await page.evaluate(() => {
    const state = window.cityFramework.getState();
    return { selectedId: state.selectedId, businessExecutions: state.businessExecutions };
  });
  await page.locator('#camera-select').selectOption('reverse-network');
  await page.waitForFunction(() => {
    const state = window.cityFramework.getState();
    return state.cameraTransition && performance.now() - state.cameraTransition.started > 80;
  });


  await page.mouse.down(); await page.mouse.move(expandedBox.x + expandedBox.width / 2 + 70, expandedBox.y + expandedBox.height * .42 + 12, { steps: 3 }); await page.mouse.up();
  const expandedAfter = await page.evaluate(() => {
    const state = window.cityFramework.getState();
    return { camera: state.camera, transition: state.cameraTransition, selectedId: state.selectedId, businessExecutions: state.businessExecutions, record: state.worldMetrics.interruptions.at(-1) };
  });
  assert.equal(expandedAfter.transition, null);
  assert.ok(expandedAfter.record && expandedAfter.record.cancelledAt - expandedAfter.record.started < 900);
  assert.equal(expandedAfter.selectedId, expandedBefore.selectedId); assert.equal(expandedAfter.businessExecutions, expandedBefore.businessExecutions);
  await page.waitForTimeout(250);
  assert.deepEqual(await page.evaluate(() => window.cityFramework.getState().camera), expandedAfter.camera);
  await writeFile(path.join(output, 'route-expanded-interruption.json'), JSON.stringify({ controls: expandedControls, before: expandedBefore, after: expandedAfter }, null, 2) + '\n');
  await page.locator('[data-action=focus]').click();
  await page.locator('#view-select').selectOption('world-approved-overview');
  await page.waitForTimeout(1100);
  await page.screenshot({ path: path.join(output, 'first-world.png') });
  await page.evaluate(() => window.cityFramework.pause());
  await page.locator('#world').focus();
  const canvasBox = await page.locator('#world').boundingBox();
  await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height * .42);
  const beforeInterrupt = await page.evaluate(() => window.cityFramework.getState());
  await page.locator('#camera-select').selectOption('reverse-network');
  await page.waitForFunction(() => {
    const state = window.cityFramework.getState();
    return state.cameraTransition && performance.now() - state.cameraTransition.started > 80;
  }, null, { timeout: 1500 });
  const inFlight = await page.evaluate(() => window.cityFramework.getState());


  await page.mouse.down(); await page.mouse.move(canvasBox.x + canvasBox.width / 2 + 70, canvasBox.y + canvasBox.height * .42 + 12, { steps: 3 }); await page.mouse.up();
  const cancelled = await page.evaluate(() => window.cityFramework.getState());
  await page.waitForTimeout(250); const settled = await page.evaluate(() => window.cityFramework.getState());
  const interruption = settled.worldMetrics.interruptions.at(-1);
  assert.ok(inFlight.cameraTransition); assert.ok(interruption && interruption.cancelledAt - interruption.started < 900);
  assert.equal(settled.cameraTransition, null); assert.deepEqual(settled.camera, cancelled.camera);
  assert.equal(settled.selectedId, beforeInterrupt.selectedId); assert.equal(settled.businessExecutions, beforeInterrupt.businessExecutions);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'world');
  await writeFile(path.join(output, 'camera-interruption.json'), JSON.stringify({
    before: beforeInterrupt.camera, inFlight: inFlight.camera, cancelled: cancelled.camera, settled: settled.camera,
    interruption, selectedId: settled.selectedId, businessExecutions: settled.businessExecutions, focus: 'world',
  }, null, 2) + '\n');
  const views = await page.locator('#view-select option').evaluateAll(options => options.map(item => item.value));
  for (const id of views) {
    await page.locator('#view-select').selectOption(id);
    await page.waitForTimeout(1100);
    assert.equal(await page.locator('#app').getAttribute('data-view-id'), id);
    if (id === 'route-simulation-keyframes') {
      assert.equal(await page.locator('#map-labels .port-label:visible').filter({ hasText: /Origin|Destination/ }).count(), 2);
      const marker = await page.evaluate(() => window.cityFramework.marker()), viewport = await page.locator('#world').boundingBox();
      assert.ok(marker.visible && marker.x >= viewport.x && marker.x <= viewport.x + viewport.width && marker.y >= viewport.y && marker.y <= viewport.y + viewport.height);
      for (const selector of ['#atlas-controls', '.floating-summary', '#simulation-progress', '#register', '#inspector']) {
        const box = await page.locator(selector).boundingBox();
        assert.ok(!box || marker.x < box.x || marker.x > box.x + box.width || marker.y < box.y || marker.y > box.y + box.height, `Start vessel is hidden by ${selector}`);
      }
      await page.evaluate(() => {
        const state = window.cityFramework.getState();
        return window.cityFramework.capture({ scenarioId: state.viewId, camera: state.camera, selectedId: state.selectedId, time: 22.2 });
      });
      const progress = page.locator('#simulation-progress');
      assert.equal(await progress.isVisible(), true);
      assert.match(await progress.innerText(), /^Restarted \/ Illustrative route: 1%$/);
      await page.screenshot({ path: path.join(output, 'route-replay-cue.png') });
    }
    assert.equal(await page.locator('#story-spatial-context').isVisible(), id === 'presentation-evidence-journey', 'The linked installation caption belongs only to its evidence chapter');
    if (id === 'presentation-evidence-journey') {
      assert.equal(await page.locator('#story-spatial-context strong').innerText(), 'Demo Sokhna Cement');
      assert.ok((await page.locator('#story-spatial-context').innerText()).includes('SHP-026 / retained source v1 / p.2'));
    }
    if (['finance-same-portfolio', 'document-provenance-review', 'world-reverse-installation', 'route-simulation-keyframes',
      'presentation-evidence-journey', 'presentation-cfo-value', 'presentation-cto-control'].includes(id)) {
      await page.screenshot({ path: path.join(output, `${id}.png`) });
    }
    if (id.startsWith('presentation-')) {
      const claim = page.locator('#story h1');
      assert.ok((await claim.innerText()).length >= 10);
      const box = await claim.boundingBox();
      assert.ok(box && box.y >= 0 && box.y + box.height <= 988, 'Story claim is hidden or outside the presentation');
      await page.locator('#context [data-action="exit-story"]').click();
      assert.equal(await page.locator('#app').getAttribute('data-mode'), 'work');
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('#view-select').selectOption('accessible-table-reduced-motion');
  await page.locator('#workspace [data-select=shipment-026]').focus(); await page.keyboard.press('Enter');
  await page.locator('#inspector [data-action=evidence-request]').focus();
  const focusedAction = page.locator('#inspector [data-action=evidence-request]');
  const actionBox = await focusedAction.boundingBox();
  assert.ok(actionBox && actionBox.y >= 68 && actionBox.y + actionBox.height <= 824);
  assert.equal(await focusedAction.evaluate(element => element === document.activeElement), true);
  await page.screenshot({ path: path.join(output, 'focused-accessible-next-step.png') });
  assert.deepEqual(errors, []);
  const unsupported = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await unsupported.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (name, ...arguments_) {
      return name === 'webgl2' || name === 'webgl' || name === 'experimental-webgl' ? null : getContext.call(this, name, ...arguments_);
    };
  });
  await unsupported.goto(`http://127.0.0.1:${server.address().port}`);
  await unsupported.waitForFunction(() => window.cityFramework?.ready);
  const unavailableState = await unsupported.evaluate(() => window.cityFramework.getState());
  assert.equal(unavailableState.spatialAvailable, false);
  assert.equal(unavailableState.camera, null);
  assert.equal(unavailableState.triangles, 0);
  assert.equal(unavailableState.miniatures.contexts, 0);
  assert.equal(unavailableState.miniatures.renders, 0);
  assert.ok((await unsupported.locator('#register').innerText()).includes('3D unavailable / text context retained'));
  assert.equal(await unsupported.locator('.spatial-unavailable').isVisible(), true);
  await unsupported.locator('.spatial-unavailable [data-workspace=Finance]').click();
  assert.equal((await unsupported.evaluate(() => window.cityFramework.getState())).workspace, 'Finance');
  assert.equal(await unsupported.locator('#workspace h1').innerText(), 'Evidence changes the forecast.');
  const report = { result: 'PASS', views: views.length, renderer: state.renderer, triangles: state.triangles, errors,
    unsupportedCapability: { method: 'Separate injected null-WebGL-context regression, not graphics performance evidence', spatialFailure: unavailableState.spatialFailure, mapFreeFinanceWorks: true } };
  await writeFile(path.join(output, 'smoke.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
} catch (error) {
  const pages = browser.contexts().flatMap(context => context.pages());
  const diagnostic = { message: error.message, errors,
    state: pages[0] ? await pages[0].evaluate(() => window.cityFramework?.getState()) : null };
  await writeFile(path.join(output, 'smoke-failure.json'), JSON.stringify(diagnostic, null, 2) + '\n');
  if (pages[0]) await pages[0].screenshot({ path: path.join(output, 'smoke-failure.png') });
  console.error(JSON.stringify({ message: error.message, errors }));
  throw error;
} finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
