import assert from 'node:assert/strict';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
import { browserJourney } from '../../../tools/cbam-tests/browser.mjs';
import { PRESENTATION_SCENES } from '../src/presentation.mjs';
import { PRESENTATION_ARCHITECTURE } from '../src/presentation-architecture.mjs';
import { decodePng } from './png.mjs';

const fixtureRoot = process.argv[2], destination = process.argv[3], runtimeRoot = process.argv[4];
if (![fixtureRoot, destination, runtimeRoot].every(value => value && path.isAbsolute(value)))
  throw new Error('Supply absolute fixture, output and isolated runtime directories. Never use the accepted demo runtime.');
if (!path.basename(runtimeRoot).startsWith('presentation-'))
  throw new Error('Use a separately staged presentation-* runtime, not the accepted local demo.');

const result = await browserJourney(fixtureRoot, destination, runtimeRoot, { inspect: async ({ page, commands }) => {
  const select = id => page.locator('[data-presentation-picker]').selectOption(id);
  const record = () => page.evaluate(() => {
    const snapshot = window.carbonHarborBusiness.snapshot();
    return { shipments: snapshot.shipments, declaration: snapshot.declaration, ruleset: snapshot.ruleset };
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => !window.cityFramework.getState().reducedMotion);
  const original = await page.evaluate(() => window.cityFramework.getState()), before = await record();
  const postsBefore = commands.filter(item => item.route !== '/api/local-session').length, frames = [], mobilePans = [];
  await page.locator('#header [data-action="story"]').click();
  assert.equal(await page.locator('#app').getAttribute('data-presentation-scene'), 'opening');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#app').getAttribute('data-presentation-scene'), 'economics');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('#app').getAttribute('data-presentation-scene'), 'opening');
  assert.equal(await page.locator('[data-presentation-picker] option').count(), PRESENTATION_SCENES.length);
  await page.waitForFunction(() => window.cityFramework.getState().presentationFlight?.elapsed > .3);
  const moving = await page.evaluate(() => window.cityFramework.getState());
  assert.equal(moving.presentationFlight.settled, false, 'A scene starts with camera movement.');
  await page.waitForFunction(() => window.cityFramework.getState().presentationFlight.settled, null, { timeout: 120000 });
  const settled = await page.evaluate(() => window.cityFramework.getState());
  assert.notDeepEqual(settled.camera, moving.camera, 'The actual 3D camera must move, not only a status label.');
  assert.deepEqual(settled.camera, settled.presentationFlight.base, 'The camera must stop exactly on the resting shot.');
  await page.waitForTimeout(1500);
  const resting = await page.evaluate(() => window.cityFramework.getState());
  assert.deepEqual(resting.camera, settled.camera, 'After settling the camera must not move.');
  assert.ok(resting.renderCount > settled.renderCount && resting.presentationFlight.ambient > settled.presentationFlight.ambient,
    'Water and clouds keep animating after the camera stops.');
  assert.deepEqual(resting.worldMetrics.presentationShadow.frame, moving.worldMetrics.presentationShadow.frame,
    'Camera travel must not crawl the shadow projection across static geometry.');
  assert.equal(resting.worldMetrics.presentationShadow.terrainDepthBias, true);
  assert.ok(resting.triangles > 0);
  await page.locator('[data-presentation="motion"]').click();
  const paused = await page.evaluate(() => window.cityFramework.getState());
  const frozenBytes = await page.locator('#world').screenshot();
  const frozen = decodePng(frozenBytes);
  await page.waitForTimeout(2200);
  assert.deepEqual((await page.evaluate(() => window.cityFramework.getState())).camera, paused.camera);
  const repeatedBytes = await page.locator('#world').screenshot();
  await writeFile(path.join(destination, 'paused-before.png'), frozenBytes);
  await writeFile(path.join(destination, 'paused-after.png'), repeatedBytes);
  const repeated = decodePng(repeatedBytes);
  assert.equal(repeated.pixels.length, frozen.pixels.length);
  let maximumPausedChannelDelta = 0;
  for (let index = 0; index < frozen.pixels.length; index++)
    maximumPausedChannelDelta = Math.max(maximumPausedChannelDelta, Math.abs(repeated.pixels[index] - frozen.pixels[index]));
  // GPU/compositor quantization can differ by one channel level without motion.
  assert.ok(maximumPausedChannelDelta <= 1,
    `Paused frames changed beyond one-level quantization: ${maximumPausedChannelDelta}.`);
  await page.locator('[data-presentation="motion"]').click();
  await page.waitForFunction(ambient => window.cityFramework.getState().presentationFlight.ambient > ambient, paused.presentationFlight.ambient);
  await page.locator('#header [data-action="motion"]').click();
  const reduced = await page.evaluate(() => window.cityFramework.getState());
  await page.waitForTimeout(200);
  assert.deepEqual((await page.evaluate(() => window.cityFramework.getState())).camera, reduced.camera);
  await page.locator('#header [data-action="motion"]').click();
  await page.locator('[data-presentation="motion"]').click();

  const slideShares = new Map();
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 2560, height: 1440 }, { width: 3840, height: 2160 }, { width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    for (const scene of PRESENTATION_SCENES) {
      await select(scene.id);
      assert.equal(await page.locator('#app').getAttribute('data-presentation-scene'), scene.id);
      assert.equal(await page.locator('#presentation-heading').count(), 1);
      assert.equal(await page.locator('.presentation-notes').count(), 0, 'Presenter-only notes must not appear on slides.');
      assert.equal(await page.locator('#presentation-heading').isVisible(), true);
      assert.equal(await page.locator('[data-presentation="exit"]').isVisible(), true);
      assert.equal(await page.locator('#presentation-guide').isVisible(), scene.kind === 'live');
      assert.equal(await page.locator('#story').isVisible(), scene.kind !== 'live');
      assert.equal(await page.locator('[data-presentation-picker]').inputValue(), scene.id);
      assert.equal(await page.locator('#world').isVisible(), true, `No actual 3D world: ${scene.id}`);
      const flight = await page.evaluate(() => window.cityFramework.getState().presentationFlight);
      assert.equal(flight.id, scene.id);
      if (scene.technical) {
        assert.equal(await page.locator('[data-architecture] svg').count(), 1);
        const overflow = await page.locator('[data-architecture] svg').evaluate(svg =>
          [...svg.querySelectorAll('[data-architecture-node]')].flatMap(node => {
            const box = node.querySelector('rect').getBBox();
            return [...node.querySelectorAll('text')].filter(text => {
              const value = text.getBBox();
              return value.x < box.x || value.x + value.width > box.x + box.width || value.y + value.height > box.y + box.height;
            }).map(text => text.textContent);
          }));
        assert.deepEqual(overflow, [], 'Diagram text must fit its actual component bounds.');
      }
      const bounds = await page.evaluate(() => ({
        width: innerWidth, scroll: document.documentElement.scrollWidth,
        heading: document.getElementById('presentation-heading').getBoundingClientRect().toJSON(),
        footer: document.getElementById('context').getBoundingClientRect().toJSON(),
      }));
      assert.ok(bounds.scroll <= bounds.width + 1, `Horizontal page overflow: ${scene.id} / ${JSON.stringify(viewport)}`);
      assert.ok(bounds.heading.width > 100 && bounds.heading.x >= 0);
      if (viewport.width > 700) {
        assert.ok(bounds.heading.bottom <= bounds.footer.top, `Claim is covered by footer: ${scene.id}`);
        assert.ok(bounds.footer.bottom <= viewport.height + 1, `Footer is clipped: ${scene.id}`);
        if (scene.technical) {
          const benefits = await page.locator('.architecture-benefits > div').evaluateAll(elements =>
            elements.map(element => element.getBoundingClientRect().bottom));
          assert.ok(benefits.every(bottom => bottom <= bounds.footer.top), `Technical benefits are covered by footer: ${scene.id}`);
        }
      }
      if (scene.kind !== 'live' && viewport.width > 1000) {
        const slide = await page.evaluate(() => {
          const content = document.querySelector('#story .presentation-content').getBoundingClientRect(), story = document.getElementById('story');
          return { right: content.right, bottom: content.bottom, footer: document.getElementById('context').getBoundingClientRect().top,
            scroll: story.scrollHeight - story.clientHeight, svg: document.querySelector('#story .architecture-svg')?.getBoundingClientRect().width ?? null };
        });
        assert.ok(slide.bottom <= slide.footer + 1 && slide.scroll <= 1, `Whole slide must fit above the footer: ${scene.id} / ${JSON.stringify(viewport)}`);
        const shares = slideShares.get(scene.id) ?? {};
        shares[`${viewport.width}x${viewport.height}`] = { content: slide.right / viewport.width, svg: slide.svg && slide.svg / viewport.width };
        slideShares.set(scene.id, shares);
      }
      if (scene.workspace === 'Growth') {
        assert.match(await page.locator('#presentation-guide').innerText(), /Hand over|Load the eight|Prepare and submit|Complete the opportunity scan|Start the AI/);
        assert.equal(await page.locator('[data-presentation="skip"]').isVisible(), true, `Unseeded radar must offer an explicit skip: ${scene.id}`);
      }
      if ((scene.technical || ['opening', 'economics', 'foundation', 'cast', 'repair', 'funding', 'results', 'business-case', 'decision'].includes(scene.id))
        && (viewport.width < 2000 || ['cast', 'mechanisms'].includes(scene.id))) {
        const name = `${scene.id}-${viewport.width}x${viewport.height}.png`;
        await page.screenshot({ path: path.join(destination, name), fullPage: true });
        frames.push(name);
      }
      if (scene.technical && viewport.width === 390) {
        const scroller = page.locator('.architecture-scroll');
        assert.equal(await page.locator('.architecture-pan-hint').isVisible(), true);
        await scroller.hover();
        const pan = await scroller.evaluate(element => {
          const viewport = element.getBoundingClientRect();
          const rightmost = [...element.querySelectorAll('[data-architecture-node] rect')]
            .map(node => node.getBoundingClientRect()).sort((a, b) => b.right - a.right)[0];
          const target = Math.max(0, Math.min(element.scrollWidth - element.clientWidth,
            element.scrollLeft + rightmost.left - viewport.left - (element.clientWidth - rightmost.width) / 2));
          return { target, delta: target - element.scrollLeft };
        });
        assert.ok(pan.delta > 0, `Mobile diagram must require actual panning: ${scene.id}`);
        await page.mouse.wheel(pan.delta, 0);
        await page.waitForFunction(target => {
          const element = document.querySelector('.architecture-scroll');
          return Math.abs(element.scrollLeft - target) <= 1;
        }, pan.target);
        const bounds = await scroller.evaluate(element => {
          const viewport = element.getBoundingClientRect();
          const rightmost = [...element.querySelectorAll('[data-architecture-node] rect')]
            .map(node => node.getBoundingClientRect()).sort((a, b) => b.right - a.right)[0];
          return { scrollLeft: element.scrollLeft, viewportLeft: viewport.left, viewportRight: viewport.right,
            nodeLeft: rightmost.left, nodeRight: rightmost.right };
        });
        assert.ok(bounds.nodeLeft >= bounds.viewportLeft - 1 && bounds.nodeRight <= bounds.viewportRight + 1,
          `Mobile panning cannot reach the last component: ${scene.id} / ${JSON.stringify(bounds)}`);
        mobilePans.push({ scene: scene.id, ...bounds });
        const name = `${scene.id}-390x844-panned.png`;
        await page.screenshot({ path: path.join(destination, name), fullPage: true });
        frames.push(name);
      }
    }
  }
  // Slide canvas: the same slide covers the same share of 1080p, 1440p and 4K screens.
  const slideCanvas = [...slideShares].map(([id, shares]) => {
    const large = ['1920x1080', '2560x1440', '3840x2160'].map(key => shares[key]);
    const technical = PRESENTATION_SCENES.find(scene => scene.id === id).technical;
    const values = large.map(share => technical ? share.svg : share.content);
    assert.ok(Math.max(...values) - Math.min(...values) <= .03, `Slide share varies with resolution: ${id} / ${values}`);
    assert.ok(Math.min(...values) >= (technical ? .8 : .6), `Slide is too small: ${id} / ${values}`);
    return { id, share: +values[0].toFixed(3), spread: +(Math.max(...values) - Math.min(...values)).toFixed(3) };
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await select('repair');
  // An explicit hand-over click is a user action (local session switch), not guidance.
  const handover = page.locator('#presentation-guide [data-business="role-operator"]');
  if (await handover.count()) {
    await handover.click();
    await page.locator('[data-action="account"]').filter({ hasText: 'Mariana Silva' }).waitFor();
  }
  assert.ok((await page.locator('#presentation-guide').innerText()).includes('Indirect emissions are now extracted'));
  const sourceBounds = await page.locator('#inspector [data-business="source"]').boundingBox();
  const inspectorBounds = await page.locator('#inspector').boundingBox();
  assert.ok(sourceBounds.y >= inspectorBounds.y && sourceBounds.y + sourceBounds.height <= inspectorBounds.y + inspectorBounds.height,
    'The suggested real control must be visible automatically, not just outlined outside the scroll viewport.');
  await page.locator('[data-presentation="focus"]').click();
  assert.equal(await page.locator('#inspector [data-business="source"]').evaluate(element =>
    element === document.activeElement && element.classList.contains('presentation-target')), true);
  await page.locator('#workspace .source-lines li.used').first().waitFor();
  await page.locator('#inspector [data-business="source"]').click();
  await page.locator('#detail a[download]').waitFor();
  assert.equal(await page.locator('#detail a[download]').getAttribute('download'), 'SHP-034-clean.xlsx');
  const download = page.waitForEvent('download');
  await page.locator('#detail a[download]').click();
  assert.equal((await download).suggestedFilename(), 'SHP-034-clean.xlsx');
  await page.locator('[data-action="close-dialog"]').click();
  await select('gap');
  assert.ok((await page.locator('#presentation-guide').innerText()).includes('already has its corrected source'));
  await page.locator('#inspector [data-business="trace"]').click();
  await page.locator('#detail').filter({ hasText: 'SHP-034 / append-only event history' }).waitFor();
  assert.ok((await page.locator('#detail').innerText()).includes('SHP-034'));
  await page.locator('[data-action="close-dialog"]').click();
  await select('file');
  const fileGuide = await page.locator('#presentation-guide').innerText();
  assert.ok(fileGuide.includes('Receipt') || fileGuide.includes('Hand over'));
  if (fileGuide.includes('Receipt')) {
    assert.equal(await page.locator('#workspace [data-business="file"]').isDisabled(), true);
    await page.locator('#workspace [data-business="export"]').click();
    await page.locator('#detail a[download]').waitFor();
    assert.equal(await page.locator('#detail a[download]').getAttribute('download'), 'synthetic-evidence-pack.json');
    await page.locator('[data-action="close-dialog"]').click();
  }

  await select('repair');
  await page.locator('#navigation [data-workspace="Finance"]').click();
  assert.ok((await page.locator('#presentation-guide').innerText()).includes('Outside the guided view'));
  await page.locator('[data-presentation="return"]').click();
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).workspace, 'Evidence');
  await select('radar');
  await page.keyboard.press('PageDown');
  assert.equal(await page.locator('#app').getAttribute('data-presentation-scene'), 'radar');
  await page.locator('[data-presentation="skip"]').click();
  assert.equal(await page.locator('#app').getAttribute('data-presentation-scene'), 'scan');
  assert.ok((await page.locator('#context').innerText()).includes('1 skipped'));
  await select('mechanisms');
  await page.locator('[data-presentation="exit"]').click();
  await page.waitForFunction(() => window.cityFramework.getState().worldMetrics.presentationShadow === null);
  const restored = await page.evaluate(() => window.cityFramework.getState());
  for (const field of ['workspace', 'viewId', 'selectedId', 'layer', 'mode', 'focus', 'reducedMotion'])
    assert.deepEqual(restored[field], original[field], `${field} was not restored`);
  assert.deepEqual(restored.camera, original.camera);
  assert.equal(restored.presentationFlight, null);
  assert.equal(restored.worldMetrics.presentationShadow, null);
  assert.deepEqual(await record(), before, 'Presentation navigation changed persisted business data.');
  assert.equal(commands.filter(item => item.route !== '/api/local-session').length, postsBefore, 'Guidance issued a mutating API request.');
  assert.equal(await page.locator('.presentation-target').count(), 0);

  await page.locator('#header [data-action="story"]').click();
  assert.equal(await page.locator('#app').getAttribute('data-presentation-scene'), 'mechanisms');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#app').getAttribute('data-presentation-scene'), '');
  await page.locator('#view-select').selectOption('presentation-evidence-journey');
  assert.equal(await page.locator('#story .source-excerpt').count(), 1, 'Canonical view-only Story was replaced.');
  assert.equal(await page.locator('[data-presentation-picker]').count(), 0);
  await page.keyboard.press('Escape');
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).mode, 'work');

  const proof = { status: 'PASS', scope: 'LOCAL_ONLY', scenes: PRESENTATION_SCENES.length,
    viewports: ['1920x1080', '2560x1440', '3840x2160', '1366x768', '390x844'], screenshots: frames, slideCanvas,
    navigationPosts: commands.filter(item => item.route !== '/api/local-session').length - postsBefore, realSourceDownload: true, realTrace: true,
    currentReceipt: true, automaticVisibleHighlight: true, actual3DFlight: true, settlingMotion: true, ambientAfterSettle: true,
    stableShadowProjection: true, pausedPixelsIdentical: maximumPausedChannelDelta === 0,
    maximumPausedChannelDelta, maximumAllowedPausedChannelDelta: 1, presenterNotesRemoved: true, pauseAndReducedMotion: true,
    connectedArchitectureDiagrams: Object.keys(PRESENTATION_ARCHITECTURE).length, mobileDiagramPan: true, mobilePans,
    technicalScenes: PRESENTATION_SCENES.filter(scene => scene.technical).map(scene => scene.id),
    exactWorkContextRestored: true, growth: 'INTEGRATED_UNSEEDED_NO_FAKE_RESULT',
    ownerAcceptance: 'NOT_GRANTED', azureDeployment: 'NOT_PERFORMED' };
  await writeFile(path.join(destination, 'presentation-proof.json'), JSON.stringify(proof, null, 2) + '\n');
  return proof;
} });
console.log(JSON.stringify(result));
