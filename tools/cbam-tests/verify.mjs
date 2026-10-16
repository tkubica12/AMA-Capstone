import { spawn, execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { journey } from './journey.mjs';
import { load } from './load.mjs';
import { generate } from '../../tests/fixtures/cbam/generate.mjs';
import { browserJourney } from './browser.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const destination = path.join(root, 'artifacts', 'cbam-runs', process.env.CBAM_RUN_ID ?? 'local', `verification-${Date.now()}`);
await mkdir(destination, { recursive: true });
const inventory = await readFile(path.join(root, 'apps', 'cbam-backend', 'tests', 'acceptance.test.mjs'), 'utf8');
for (let index = 1; index <= 32; index++) assert(inventory.includes(`test('T${String(index).padStart(2, '0')} `));
const output = execFileSync(process.execPath, ['--test', path.join(root, 'apps', 'cbam-backend', 'tests', 'acceptance.test.mjs'), path.join(root, 'apps', 'cbam-backend', 'tests', 'identity.test.mjs')], { cwd: root, encoding: 'utf8' });
await writeFile(path.join(destination, 'acceptance.txt'), output);
const fixtureRoot = path.join(destination, 'fixtures'); await generate(fixtureRoot);
const server = spawn(process.execPath, [path.join(root, 'apps', 'cbam-backend', 'src', 'main.mjs')], {
  cwd: root, env: { ...process.env, CBAM_MODE: 'local', CBAM_ROLE: 'api', PORT: '0', CBAM_DB: path.join(destination, 'api.sqlite') },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const logs = []; server.stderr.on('data', chunk => logs.push(chunk.toString()));
const address = await new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error('Local API did not start.')), 15000);
  server.on('error', reject); server.on('exit', code => { if (code) reject(new Error(`API exited ${code}: ${logs.join('')}`)); });
  server.stdout.on('data', chunk => {
    const text = chunk.toString(); logs.push(text);
    for (const line of text.trim().split('\n')) {
      const result = JSON.parse(line);
      if (result.event === 'ready') { clearTimeout(timeout); resolve(`http://127.0.0.1:${result.port}`); }
    }
  });
});
let browser;
try {
  const proof = await journey(address, fixtureRoot, destination);
  const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
  const { chromium } = require('playwright');
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(address); await page.waitForFunction(() => window.cityFramework?.ready && window.carbonHarborBusiness?.snapshot()?.shipments.length === 6);
  await page.locator('[data-workspace="Finance"]').click();
  await page.getByRole('heading', { name: 'Known costs are not a complete landed total' }).waitFor();
  assert((await page.locator('#workspace').textContent()).includes('Unknown'));
  assert(!(await page.locator('#workspace').textContent()).includes('EUR 40m'));
  await page.screenshot({ path: path.join(destination, 'finance.png') });
  await page.locator('[data-workspace="Evidence"]').click();
  await page.getByRole('heading', { name: 'Retained field provenance' }).waitFor();
  assert((await page.locator('#workspace').textContent()).includes('p1:'));
  await page.locator('[data-workspace="Declarations"]').click();
  assert((await page.locator('#workspace').textContent()).includes('SIMULATED-'));
  await page.screenshot({ path: path.join(destination, 'declaration.png') });
  const eventsBeforeStory = (await (await page.request.post(`${address}/api/local-session`, { data: { role: 'operator', importer: 'importer-a' } })).json()).token;
  const operationBefore = await (await page.request.get(`${address}/api/operations`, { headers: { Authorization: `Bearer ${eventsBeforeStory}` } })).json();
  await page.locator('[data-action="story"]').first().click(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Escape');
  const operationAfter = await (await page.request.get(`${address}/api/operations`, { headers: { Authorization: `Bearer ${eventsBeforeStory}` } })).json();
  assert.equal(operationBefore.events, operationAfter.events); assert.equal(operationBefore.effects, operationAfter.effects);
  assert.equal(await page.evaluate(() => window.cityFramework.getState().reducedMotion), true);
  await page.setViewportSize({ width: 1440, height: 900 }); await page.locator('[data-workspace="Trade"]').click(); await page.screenshot({ path: path.join(destination, 'trade.png') });
  assert.equal(errors.length, 0, JSON.stringify(errors));
  await writeFile(path.join(destination, 'browser.json'), JSON.stringify({ status: 'PASS', scope: 'Connected data, costs, source anchors, receipt, keyboard Story and reduced motion', errors, screenshots: ['finance.png', 'declaration.png', 'trade.png'], humanAcceptance: 'NOT_GRANTED' }, null, 2) + '\n');
  const controls = await browserJourney(fixtureRoot, path.join(destination, 'browser-controls'));
  const loadReport = await load(destination);
  await writeFile(path.join(destination, 'report.json'), JSON.stringify({ status: 'TECHNICAL_PASS_PENDING_CLOUD_AND_HUMAN_REVIEW', acceptanceCases: 32, localJourney: proof, browserControls: controls, localLoad: loadReport, humanAcceptance: 'NOT_GRANTED' }, null, 2) + '\n');
  console.log(JSON.stringify({ event: 'local_verification_passed', destination, cases: 32, imports: 6, events: 100000, humanAcceptance: 'NOT_GRANTED' }));
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
  await writeFile(path.join(destination, 'server.log'), logs.join(''));
}
