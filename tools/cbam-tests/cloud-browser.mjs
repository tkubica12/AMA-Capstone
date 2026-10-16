import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';

const base = process.argv[2], destination = path.resolve(process.argv[3]), token = process.env.CBAM_TOKEN;
assert(token, 'Actual delegated Entra token required; no local identity in the cloud browser.');
const config = await (await fetch(`${base}/api/config`)).json();
assert.equal(config.mode, 'azure');
const require = createRequire(path.join(process.cwd(), 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  await mkdir(destination, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript(({ token, clientId }) => sessionStorage.setItem('cbam-session', JSON.stringify({ token, clientId })), { token, clientId: config.clientId });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => window.carbonHarborBusiness?.snapshot()?.shipments.length >= 6);
  assert.equal(await page.locator('[data-action="account"]').textContent(), 'Pilot account');
  assert.equal(await page.locator('[data-business="role-operator"]').count(), 0);
  await page.locator('[data-workspace="Trade"]').click();
  assert((await page.locator('#context').textContent()).includes('FiledSimulated'));
  assert((await page.locator('#workspace').textContent()).includes('all vessel positions unknown'));
  await page.screenshot({ path: path.join(destination, 'cloud-trade.png') });
  await page.locator('[data-workspace="Finance"]').click();
  assert((await page.locator('#workspace').textContent()).includes('Unknown'));
  assert((await page.locator('#workspace').textContent()).includes('not a prediction'));
  await page.screenshot({ path: path.join(destination, 'cloud-finance.png') });
  await page.locator('[data-workspace="Evidence"]').click();
  assert((await page.locator('#workspace').textContent()).includes('p1:'));
  assert((await page.locator('#inspector').textContent()).includes('Foundry'));
  await page.screenshot({ path: path.join(destination, 'cloud-evidence.png') });
  await page.locator('[data-workspace="Declarations"]').click();
  assert((await page.locator('#workspace').textContent()).includes('SIMULATED-'));
  await page.screenshot({ path: path.join(destination, 'cloud-receipt.png') });
  assert.equal(errors.length, 0, JSON.stringify(errors));
  await writeFile(path.join(destination, 'cloud-browser.json'), JSON.stringify({
    status: 'PASS', mode: 'azure', errors, humanAcceptance: 'NOT_GRANTED',
    authentication: 'Actual CLI-issued delegated Entra API token. This is not proof of a human browser PKCE login.',
    scope: 'Real persisted cloud trade, unknown costs, scenario forecast, field anchors, model identity and mock receipt; no new business command.',
  }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', mode: 'azure', humanAcceptance: 'NOT_GRANTED' }));
} finally { await browser.close(); }
