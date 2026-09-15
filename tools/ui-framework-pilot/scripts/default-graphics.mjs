import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { chromium } from '@playwright/test';
import { startServer } from './server.mjs';
import { classifyGraphics, summarizeObservation } from './graphics-metrics.mjs';
import { closeFrameworkContext } from './browser-lifecycle.mjs';
import { getArtifactIdentity, projectPath, safePath } from '../../../.agents/skills/ui-framework-loop/scripts/run.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const state = page => page.evaluate(() => window.cityFramework.getState());
const dimensions = { width: 1920, height: 1080 };
const contextOptions = { viewport: dimensions, deviceScaleFactor: 1, locale: 'en-US', timezoneId: 'UTC', colorScheme: 'dark' };

export function verifyObservationArtifact(options, binding) {
  const identity = getArtifactIdentity(options);
  assert.equal(identity.artifactHash, binding.artifactHash, 'Default-graphics observation artifact no longer matches the cycle binding');
  return identity;
}

async function graphics(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('#world canvas'), gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl || gl.isContextLost()) throw new Error('No live application WebGL context');
    const debug = gl.getExtension('WEBGL_debug_renderer_info'), rect = canvas.getBoundingClientRect();
    return {
      unmaskedRenderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
      unmaskedVendor: debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : null,
      renderer: gl.getParameter(gl.RENDERER), vendor: gl.getParameter(gl.VENDOR),
      version: gl.getParameter(gl.VERSION), shadingLanguageVersion: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
      contextAttributes: gl.getContextAttributes(), viewport: [innerWidth, innerHeight],
      canvasCss: [rect.width, rect.height], drawingBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], dpr: devicePixelRatio,
    };
  });
}

async function measure(page, durationMs) {
  const raw = await page.evaluate(async duration => {
    const framework = window.cityFramework;
    const snapshot = () => {
      const value = framework.getState();
      const { animationSamples, ...render } = value.render;
      return { frameCount: value.frameCount, camera: value.camera, time: value.time, render, markers: framework.markerPositions() };
    };
    const before = snapshot(), startedAt = new Date().toISOString(), startedAtMs = performance.now(), rafTimestampsMs = [];
    await new Promise(resolve => {
      function sample(now) {
        rafTimestampsMs.push(now);
        if (performance.now() - startedAtMs >= duration) resolve();
        else requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    });
    const endedAtMs = performance.now(), endedAt = new Date().toISOString(), after = snapshot();
    const applicationSamples = framework.getState().render.animationSamples.filter(sample => sample.completedAtMs >= startedAtMs && sample.completedAtMs <= endedAtMs);
    return { requestedDurationMs: duration, startedAt, endedAt, startedAtMs, endedAtMs, rafTimestampsMs, before, after, applicationSamples };
  }, durationMs);
  return { ...raw, summary: summarizeObservation(raw) };
}

export async function observeDefaultGraphics({ workspaceRoot, projectId, binding, evidencePrefix }) {
  assert(/^implementation\/incoming\/[a-zA-Z0-9-]+$/.test(evidencePrefix), 'Observation output must be a scoped incoming directory');
  const options = { workspaceRoot, projectId }, root = projectPath(workspaceRoot, projectId);
  const artifactBefore = verifyObservationArtifact(options, binding), artifact = safePath(root, 'implementation/artifact');
  const output = safePath(root, evidencePrefix);
  fs.mkdirSync(output, { recursive: true });
  const server = await startServer({ root: artifact, port: 0 });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const errors = [], pendingResponses = [], servedFiles = [], media = [];
  const expectedFiles = new Map(artifactBefore.artifactFiles.map(file => [file.path, file.sha256]));
  let browser, browserServer, timer, stage = 'browser launch';
  const launch = { api: 'chromium.launchServer + chromium.connect', channel: 'msedge', headless: true, additionalArgs: [], defaultArguments: 'Playwright defaults; exact effective command line recorded below', timeoutMs: 30000 };
  try {
    // No graphics override, driver/blocklist switch or added Chromium argument.
    browserServer = await chromium.launchServer({ channel: launch.channel, headless: launch.headless, timeout: launch.timeoutMs, host: '127.0.0.1', port: 0 });
    browser = await chromium.connect(browserServer.wsEndpoint(), { timeout: launch.timeoutMs });
    return await Promise.race([observe(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`Default-graphics observation exceeded its 120-second safety timeout during ${stage}`)), 120000); })]);
  } finally {
    clearTimeout(timer);
    try {
      try { if (browser) await browser.close(); }
      finally { if (browserServer) await browserServer.close(); }
    } finally { server.closeAllConnections(); await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
  }

  async function open(recordVideo, phase) {
    stage = `${phase}: context creation`;
    const context = await browser.newContext({ ...contextOptions, ...(recordVideo ? { recordVideo: { dir: output, size: { width: 1280, height: 720 } } } : {}) });
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.on('pageerror', error => errors.push(`${phase}: ${error.message}`));
    page.on('response', response => {
      const task = (async () => {
        const url = new URL(response.url());
        if (url.origin !== origin) throw new Error(`Unexpected application response origin: ${url.origin}`);
        const file = decodeURIComponent(url.pathname).slice(1) || 'index.html';
        if (!response.ok()) throw new Error(`Application response ${response.status()} for ${file}`);
        const hash = sha(await response.body());
        assert.equal(hash, expectedFiles.get(file), `Served application bytes differ from hashed artifact: ${file}`);
        servedFiles.push({ phase, path: file, sha256: hash });
      })().catch(error => { errors.push(`${phase}: ${error.message}`); });
      pendingResponses.push(task);
    });
    stage = `${phase}: application loading`;
    await page.goto(`${origin}/?capture=1`);
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => {
      window.cityFramework.pause();
      window.__graphicsInputs = [];
      for (const type of ['pointerdown', 'pointerup', 'wheel', 'click', 'keydown']) document.addEventListener(type, event => {
        window.__graphicsInputs.push({ type, isTrusted: event.isTrusted, atMs: performance.now(), x: event.clientX ?? null, y: event.clientY ?? null, button: event.button ?? null, deltaY: event.deltaY ?? null, key: event.key ?? null, target: event.target.tagName });
      }, true);
      window.cityFramework.clearEvents();
    });
    const gl = await graphics(page);
    assert.deepEqual(gl.viewport, [1920, 1080]);
    assert.deepEqual(gl.drawingBuffer, [1920, 1080]);
    assert.equal(gl.dpr, 1);
    return { context, page, gl, backend: classifyGraphics(gl) };
  }

  async function capture(page, file, role) {
    const capturedAt = new Date().toISOString(), value = await state(page);
    const bytes = await page.screenshot({ type: 'png', scale: 'device' });
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1920, 1080]);
    fs.writeFileSync(path.join(output, file), bytes, { flag: 'wx' });
    media.push({ file: `${evidencePrefix}/${file}`, sha256: sha(bytes), role, capturedAt, viewport: dimensions, pixelSize: dimensions, camera: value.camera, time: value.time, frameCount: value.frameCount });
  }

  async function observe() {
    stage = 'browser metadata';
    const startedAt = new Date().toISOString();
    const cdp = await browser.newBrowserCDPSession();
    const browserIdentity = await cdp.send('Browser.getVersion');
    // Owned ChildProcess argv works even when managed Edge denies the CDP command-line query.
    const effectiveLaunchArguments = [...browserServer.process().spawnargs];
    await cdp.detach();
    const noVideo = await open(false, 'no-video');
    stage = 'no-video: start animation';
    await noVideo.page.getByRole('button', { name: 'Play animation', exact: true }).click();
    await noVideo.page.waitForTimeout(1000);
    stage = 'no-video: measurement';
    const unrecorded = await measure(noVideo.page, 8000);
    await noVideo.page.getByRole('button', { name: 'Pause animation', exact: true }).click();
    const noVideoEvents = await noVideo.page.evaluate(() => ({ browserInputs: window.__graphicsInputs, frameworkEvents: window.cityFramework.getState().events }));
    assert.deepEqual(await graphics(noVideo.page), noVideo.gl, 'Graphics context changed during no-video measurement');
    stage = 'no-video: closing context';
    await Promise.all(pendingResponses);
    const lifecycle = [await closeFrameworkContext(noVideo.context, 'default-no-video-complete')];

    const recorded = await open(true, 'recorded-interaction'), page = recorded.page, video = page.video();
    const interactions = [];
    for (const id of ['overview', 'angle', 'detail', 'overview']) {
      stage = `recorded: ${id} preset`;
      await page.locator(`.view-controls button[data-preset="${id}"]`).click();
      const value = await state(page);
      assert(value.events.some(event => event.type === 'camera-preset' && event.detail.presetId === id));
      interactions.push({ type: 'camera-preset', id, camera: value.camera });
    }
    for (const [type, dx, dy, button] of [['orbit', 130, -40, 'left'], ['pan', 65, 25, 'right']]) {
      stage = `recorded: ${type} input`;
      const before = (await state(page)).camera;
      await page.mouse.move(990, 650); await page.mouse.down({ button });
      await page.mouse.move(990 + dx, 650 + dy, { steps: 12 }); await page.mouse.up({ button });
      const after = (await state(page)).camera;
      assert.notDeepEqual(after[type === 'pan' ? 'target' : 'position'], before[type === 'pan' ? 'target' : 'position'], `Real ${type} input did not change camera`);
      interactions.push({ type, before, after });
    }
    stage = 'recorded: zoom input';
    const beforeZoom = (await state(page)).camera;
    await page.mouse.wheel(0, -200);
    await page.waitForFunction(zoom => window.cityFramework.getState().camera.zoom !== zoom, beforeZoom.zoom);
    interactions.push({ type: 'zoom', before: beforeZoom, after: (await state(page)).camera });
    await page.locator('.view-controls button[data-preset="overview"]').click();
    const entities = (await state(page)).entities;
    for (const kind of ['city', 'landmark']) {
      stage = `recorded: ${kind} picking`;
      const entity = entities.find(item => item.kind === kind);
      assert(entity, `Missing ${kind} entity`);
      const point = await page.evaluate(id => window.cityFramework.projectEntity(id), entity.id);
      assert(point.visible, `${entity.id} is not visibly pickable`);
      assert.equal(await page.evaluate(p => document.elementFromPoint(p.x, p.y)?.tagName, point), 'CANVAS', 'Picking must hit the canvas, not a DOM proxy');
      await page.mouse.click(point.x, point.y);
      const value = await state(page), selected = value.events.at(-2), hit = value.events.at(-1);
      assert.equal(value.selectedId, entity.id);
      assert.equal(selected.type, 'entity-select'); assert.equal(selected.detail.origin, 'pointer-raycast');
      assert.equal(hit.type, 'pick-result'); assert.equal(hit.detail.entityId, entity.id); assert.notEqual(hit.detail.triangle, null);
      interactions.push({ type: 'pointer-pick', entityId: entity.id, point, selected, hit });
    }
    stage = 'recorded: motion evidence';
    await capture(page, 'default-graphics-motion-before.png', 'recorded-motion-before');
    await page.getByRole('button', { name: 'Play animation', exact: true }).click();
    const recordedMeasurement = await measure(page, 4000);
    await page.getByRole('button', { name: 'Pause animation', exact: true }).click();
    const paused = await state(page);
    await page.waitForTimeout(200);
    assert.equal((await state(page)).time, paused.time, 'Pause control did not stop simulation time');
    await capture(page, 'default-graphics-motion-after.png', 'recorded-motion-after');
    const recordedEvents = await page.evaluate(() => ({ browserInputs: window.__graphicsInputs, frameworkEvents: window.cityFramework.getState().events }));
    assert(recordedEvents.browserInputs.some(event => event.type === 'pointerdown' && event.target === 'CANVAS' && event.isTrusted), 'Actual browser pointer evidence missing');
    assert.deepEqual(await graphics(page), recorded.gl, 'Graphics context changed during recorded interactions');
    stage = 'recorded: finalizing video';
    await Promise.all(pendingResponses);
    lifecycle.push(await closeFrameworkContext(recorded.context, 'default-recorded-complete'));
    const videoFile = path.join(output, 'default-graphics.webm');
    assert(!fs.existsSync(videoFile), 'Default-graphics video evidence is append-only');
    await video.saveAs(videoFile);
    await video.delete();
    assert(fs.statSync(videoFile).size > 0, 'Recorded interaction video is empty');
    media.push({ file: `${evidencePrefix}/${path.basename(videoFile)}`, sha256: sha(fs.readFileSync(videoFile)), role: 'default-graphics-interaction-video', recordingSize: { width: 1280, height: 720 }, applicationViewport: dimensions, encodedFps: 'Not measured; an encoded video rate would not establish application FPS.' });
    await Promise.all(pendingResponses);
    assert.deepEqual(errors, [], 'Default-graphics browser/served-artifact errors');
    const artifactAfter = verifyObservationArtifact(options, binding);
    const report = {
      schemaVersion: 1, kind: 'supplementary-default-graphics-observation', observationStatus: 'RECORDED', binding,
      startedAt, endedAt: new Date().toISOString(), launch: { ...launch, effectiveLaunchArguments, processId: browserServer.process().pid, transport: 'Ephemeral loopback Playwright server; no added browser arguments' },
      browser: { playwrightVersion: JSON.parse(fs.readFileSync(new URL('../node_modules/@playwright/test/package.json', import.meta.url))).version, version: browser.version(), ...browserIdentity },
      context: contextOptions, artifactBefore, artifactAfter, servedFiles,
      noVideo: { phase: 'no-video-no-screenshots-during-measurement', gl: noVideo.gl, backend: noVideo.backend, measurement: unrecorded, ...noVideoEvents },
      recorded: { phase: 'separate-video-context', gl: recorded.gl, backend: recorded.backend, measurement: recordedMeasurement, interactions, pauseVerified: true, ...recordedEvents },
      media, lifecycle,
      limitations: [
        'Supplementary observation, not a machine performance PASS, visual approval or human hands-on approval. Frozen SwiftShader evidence remains independently visible.',
        'Automation uses real browser pointer input and application raycasts; no human operated this pass.',
        'RAF callback pacing and actual application render-count deltas are separate measurements. CPU render timing does not measure GPU completion or input-to-photon latency.',
        'The unrecorded eight-second window contains no video, screenshot, pixel readback or per-frame state/layout polling. Application timing history retains at most 600 samples; truncation is disclosed.',
        'A separate four-second recorded motion sample includes capture overhead. The 1280x720 video is not the 1920x1080 application buffer; encoded FPS is not application FPS.',
        'One browser/machine observation cannot establish cross-device fluidity. Software fallback and unknown identities are not reported as hardware success.',
      ],
    };
    const file = `${evidencePrefix}/default-graphics.json`;
    fs.writeFileSync(safePath(root, file), JSON.stringify(report, null, 2), { flag: 'wx' });
    return { report, evidenceFiles: [file, ...media.map(item => item.file)] };
  }
}
