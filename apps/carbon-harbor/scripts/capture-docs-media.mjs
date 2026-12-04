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
  browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, reducedMotion: 'reduce' });
  const baseUrl = `http://127.0.0.1:${port}/?fx=low`;
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.carbonHarborBusiness?.snapshot()?.shipments?.length === 6 && window.cityFramework?.getState()?.triangles > 0, null, { timeout: 90000 });
  await page.waitForTimeout(1200);

  const snap = async (filename) => {
    const outPath = path.join(shotsDir, filename);
    await page.screenshot({ path: outPath, type: 'jpeg', quality: 88 });
    console.log(`Captured ${filename}`);
    return outPath;
  };

  // 1. Live Work Mode: Trade workspace + 3D ports
  await page.locator('[data-workspace="Trade"]').click();
  await page.waitForTimeout(800);
  await snap('02-work-trade.jpg');

  // 2. Live Work Mode: Evidence provenance for SHP-026
  await page.locator('[data-workspace="Evidence"]').click();
  await page.waitForTimeout(800);
  await snap('03-evidence.jpg');

  // 3. Enter Present mode and capture key slides + ALL deck slides for 16:9 PDF
  await page.locator('#header [data-action="story"]').click();
  await page.waitForFunction(() => document.getElementById('app')?.getAttribute('data-presentation-scene') === 'opening');
  await page.waitForTimeout(1000);

  const selectScene = async (id) => {
    await page.locator('[data-presentation-picker]').selectOption(id);
    await page.waitForFunction(target => document.getElementById('app')?.getAttribute('data-presentation-scene') === target, id, { timeout: 30000 });
    await page.waitForTimeout(900);
  };

  // Named showcase screenshots for README & dossier
  const showcaseMap = [
    ['opening', '01-opening.jpg'],
    ['results', '04-results.jpg'],
    ['business-case', '05-business-case.jpg'],
    ['radar', '06b-radar-3d.jpg'],
    ['opportunities', '06-radar.jpg'],
    ['mechanisms', '07-arch-mechanisms.jpg'],
    ['two-patterns', '08-arch-two-patterns.jpg'],
    ['alternatives', '09-arch-alternatives.jpg'],
    ['decision', '10-decision.jpg'],
  ];

  // Capture ALL presentation narrative/technical slides + key live scenes for the 16:9 landscape deck PDF!
  const deckSceneIds = [
    'opening', 'economics', 'foundation', 'cast',
    'arrive', 'verified', 'file',
    'results', 'business-case', 'next-level',
    'radar', 'opportunities', 'growth-result',
    'mechanisms', 'history', 'ledger', 'extension', 'agent-runtime', 'paid-io', 'scaling', 'resilience', 'azure-data', 'azure', 'two-patterns', 'alternatives',
    'options', 'decision',
  ];

  const deckDataUrls = [];
  const showcaseByScene = new Map(showcaseMap);

  for (const id of deckSceneIds) {
    await selectScene(id);
    const bytes = await page.screenshot({ type: 'jpeg', quality: 88 });
    if (showcaseByScene.has(id)) {
      const fname = showcaseByScene.get(id);
      await writeFile(path.join(shotsDir, fname), bytes);
      console.log(`Captured ${fname} (from scene ${id})`);
    }
    deckDataUrls.push({ id, dataUrl: `data:image/jpeg;base64,${bytes.toString('base64')}` });
  }

  // Export crisp 16:9 landscape slide deck PDF (1 real 1920x1080 3D-backed slide per page!)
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

  // Build updated self-contained executive handout HTML (with embedded screenshots) and print to A4 PDF!
  const { buildHandoutHtml } = await import('./export-handout.mjs');
  const handoutHtml = await buildHandoutHtml();
  const handoutPath = path.join(root, 'docs', 'cbam', 'executive-handout.html');
  await writeFile(handoutPath, handoutHtml, 'utf8');
  console.log(`Exported standalone HTML dossier (${handoutHtml.length} bytes) -> ${handoutPath}`);

  const dossierPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await dossierPage.setContent(handoutHtml, { waitUntil: 'load' });
  const dossierPdf = path.join(root, 'docs', 'cbam', 'carbon-harbor-dossier.pdf');
  await dossierPage.pdf({
    path: dossierPdf,
    format: 'A4',
    printBackground: true,
    margin: { top: '12mm', right: '10mm', bottom: '12mm', left: '10mm' },
  });
  console.log(`Exported A4 executive dossier PDF -> ${dossierPdf}`);
  await dossierPage.close();
} finally {
  if (browser) await browser.close();
  server.kill();
  await rm(tmpData, { recursive: true, force: true }).catch(() => {});
}
