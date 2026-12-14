import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRESENTATION_SCENES } from '../src/presentation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const shotsDir = path.join(root, 'docs', 'cbam', 'screenshots');
await mkdir(shotsDir, { recursive: true });

const tmpData = path.join(os.tmpdir(), `ch-showcase-${Date.now()}`);
const backendDir = path.join(root, 'apps', 'cbam-backend');
const python = path.join(backendDir, '.venv', process.platform === 'win32' ? 'Scripts' : 'bin', process.platform === 'win32' ? 'python.exe' : 'python');
const port = 18090 + Math.floor(Math.random() * 900);

const server = spawn(python, ['-u', '-m', 'evaluation.seed_showcase', '--data', tmpData, '--port', String(port)], {
  cwd: backendDir,
  env: { ...process.env, PYTHONUNBUFFERED: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

const logs = [];
let exited = null;
server.on('exit', code => { exited = code; });
server.stdout.on('data', chunk => logs.push(chunk.toString()));
server.stderr.on('data', chunk => logs.push(chunk.toString()));

let browser;
try {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (exited !== null) throw new Error(`Showcase API exited ${exited}:\n${logs.join('')}`);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/healthz`);
      if (res.ok) break;
    } catch {}
    await new Promise(r => setTimeout(r, 400));
  }
  if (Date.now() >= deadline) throw new Error(`Showcase API timed out:\n${logs.join('')}`);

  const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
  const { chromium } = require('playwright');
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  const baseUrl = `http://127.0.0.1:${port}/?fx=high`;
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.carbonHarborBusiness?.snapshot()?.shipments?.length === 6 && window.cityFramework?.getState()?.triangles > 0, null, { timeout: 90000 });
  await page.waitForTimeout(1200);

  const snap = async (filename) => {
    const outPath = path.join(shotsDir, filename);
    await page.screenshot({ path: outPath, type: 'jpeg', quality: 88 });
    console.log(`Captured ${filename}`);
    return outPath;
  };

  // 1. Live Work Mode: 3D Atlas Hero + Trade workspace
  // Keep the README's oblique Iberian framing and the Sines inspector, not the default World preset.
  await page.evaluate(() => window.cityFramework.capture({
    scenarioId: 'world-approved-overview', selectedId: 'port-sines', time: 0,
    camera: { target: [-32, 0, -5], position: [-34, 29, 43], zoom: 1 },
  }));
  await page.locator('#inspector canvas[data-model-id="port-sines"]').waitFor();
  await page.waitForFunction(() => document.querySelector('#inspector canvas').width > 0 && window.cityFramework.getState().miniatures.renders > 0);
  await snap('00-hero-3d.jpg');

  await page.locator('button[data-workspace="Trade"]').click();
  await page.waitForTimeout(800);
  await snap('02-work-trade.jpg');

  // 2. Live Work Mode: Evidence provenance for SHP-026
  await page.locator('button[data-workspace="Evidence"]').click();
  await page.waitForTimeout(800);
  await snap('03-evidence.jpg');

  // 3. Enter Present mode and capture key slides + ALL deck slides (including mid-video Teams hero frames) for 16:9 PDF
  await page.locator('#header [data-action="story"]').click();
  await page.waitForFunction(() => document.getElementById('app')?.getAttribute('data-presentation-scene') === 'title');
  await page.waitForTimeout(900);

  const selectScene = async (id) => {
    await page.evaluate(target => {
      const picker = document.querySelector('[data-presentation-picker]');
      picker.value = target;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    }, id);
    await page.waitForFunction(target => {
      const flight = window.cityFramework.getState().presentationFlight;
      return flight?.id === target && flight.settled;
    }, id, { timeout: 30000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('#story img')].map(image => image.decode()));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  };

  // Named showcase screenshots for README & docs
  const showcaseMap = [
    ['title', '01-opening.jpg'],
    ['results', '04-results.jpg'],
    ['business-case', '05-business-case.jpg'],
    ['radar', '06b-radar-3d.jpg'],
    ['opportunities', '06-radar.jpg'],
    ['mechanisms', '07-arch-mechanisms.jpg'],
    ['two-patterns', '08-arch-two-patterns.jpg'],
    ['alternatives', '09-arch-alternatives.jpg'],
    ['decision', '10-decision.jpg'],
  ];

  // Exact mid-video hero timestamps (seconds) so PDF shows the sharpest Teams widget / Adaptive Card / Markdown frame
  const videoFrames = new Map([
    ['dw-01-video', 9.5],
    ['dw-02-video', 37.5],
    ['dw-03-video', 21.5],
    ['dw-04-video', 30.0],
    ['dw-05-video', 32.4],
    ['dw-06-video', 9.5],
    ['dw-07-video', 10.5],
  ]);

  // Complete 16:9 presentation PDF sequence (narratives + key walkthrough screens + Teams video hero frames + architecture + proof + close)
  const deckSceneIds = [
    'title', 'opening', 'axis-value', 'axis-work', 'cast',
    'arrive', 'gap',
    'dw-01-intro', 'dw-01-video',
    'dw-02-intro', 'dw-02-video',
    'dw-03-intro', 'dw-03-video',
    'repair', 'customs', 'verified', 'draft', 'funding', 'sign', 'file', 'results',
    'radar', 'opportunities',
    'dw-04-intro', 'dw-04-video',
    'dw-05-intro', 'dw-05-video',
    'dw-06-intro', 'dw-06-video',
    'dw-07-intro', 'dw-07-video',
    'offer', 'offer-approval',
    'two-patterns', 'mechanisms', 'ledger', 'agent-runtime', 'azure', 'azure-proof-infra', 'azure-proof-durable', 'hermes-arch', 'alternatives',
    'business-case', 'summary-value', 'decision', 'closing',
  ];

  const deckDataUrls = [];
  const showcaseByScene = new Map(showcaseMap);

  for (const id of deckSceneIds) {
    await selectScene(id);
    if (videoFrames.has(id)) {
      const targetSec = videoFrames.get(id);
      await page.waitForFunction(() => {
        const v = document.getElementById('presentation-video');
        return v && v.readyState >= 2 && v.videoWidth > 0;
      }, null, { timeout: 25000 });
      const seekTime = await page.evaluate(sec => {
        const v = document.getElementById('presentation-video');
        v.pause();
        v.currentTime = Math.min(sec, Math.max(0, (v.duration || sec) - 0.5));
        return v.currentTime;
      }, targetSec);
      await page.waitForFunction(sec => {
        const v = document.getElementById('presentation-video');
        return !v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - sec) < .1;
      }, seekTime);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    }
    const bytes = await page.screenshot({ type: 'jpeg', quality: 92 });
    if (showcaseByScene.has(id)) {
      const fname = showcaseByScene.get(id);
      await writeFile(path.join(shotsDir, fname), bytes);
      console.log(`Captured ${fname} (from scene ${id})`);
    }
    deckDataUrls.push({ id, dataUrl: `data:image/jpeg;base64,${bytes.toString('base64')}` });
  }

  // Export crisp 16:9 landscape slide deck PDF (1 real 1920x1080 frame per page!)
  const deckPage = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const deckHtml = `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: 13.333in 7.5in; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: #061b2a; }
    .slide { width: 13.333in; height: 7.5in; page-break-after: always; overflow: hidden; }
    .slide:last-child { page-break-after: auto; }
    .slide img { width: 100%; height: 100%; object-fit: cover; display: block; }
  </style></head><body>${deckDataUrls.map(s => `<div class="slide"><img src="${s.dataUrl}" alt="${s.id}"></div>`).join('')}</body></html>`;
  await deckPage.setContent(deckHtml, { waitUntil: 'load' });
  const slidesPdf = path.join(root, 'docs', 'cbam', 'carbon-harbor-slides.pdf');
  await deckPage.pdf({ path: slidesPdf, width: '13.333in', height: '7.5in', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  console.log(`Exported 16:9 presentation PDF (${deckDataUrls.length} slides) -> ${slidesPdf}`);
  await deckPage.close();

  // Refresh self-contained executive handout HTML (stays synced for handout.test.mjs)
  const { buildHandoutHtml } = await import('./export-handout.mjs');
  const handoutHtml = await buildHandoutHtml();
  const handoutPath = path.join(root, 'docs', 'cbam', 'executive-handout.html');
  await writeFile(handoutPath, handoutHtml, 'utf8');
  console.log(`Exported standalone HTML dossier (${handoutHtml.length} bytes) -> ${handoutPath}`);
} finally {
  if (browser) await browser.close();
  server.kill();
  await rm(tmpData, { recursive: true, force: true }).catch(() => {});
}
