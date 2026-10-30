import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { commercialJourney } from './commercial-browser.mjs';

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
  const commands = [];
  page.setDefaultTimeout(180000);
  page.on('response', response => {
    if (response.request().method() === 'POST' && response.url().includes('/api/'))
      commands.push({ route: new URL(response.url()).pathname, status: response.status() });
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.waitForFunction(() => window.carbonHarborBusiness?.snapshot()?.shipments.length >= 6, null, { timeout: 180000 });
  assert.equal(await page.locator('[data-action="account"]').textContent(), 'Pilot account');
  assert.equal(await page.locator('[data-business="role-operator"]').count(), 0);
  await page.locator('[data-workspace="Trade"]').click();
  assert((await page.locator('#context').textContent()).includes('FiledSimulated'));
  assert((await page.locator('#workspace').textContent()).includes('all vessel positions unknown'));
  await page.screenshot({ path: path.join(destination, 'cloud-trade.png') });
  await page.locator('[data-workspace="Finance"]').click();
  assert((await page.locator('#workspace').textContent()).includes('Unknown'));
  assert((await page.locator('#workspace').textContent()).includes('Volume sensitivity'));
  await page.screenshot({ path: path.join(destination, 'cloud-finance.png') });
  await page.locator('[data-workspace="Evidence"]').click();
  assert((await page.locator('#workspace').textContent()).includes('p1:'));
  assert((await page.locator('#inspector').textContent()).includes('Foundry'));
  await page.screenshot({ path: path.join(destination, 'cloud-evidence.png') });
  await page.locator('[data-workspace="Declarations"]').click();
  assert((await page.locator('#workspace').textContent()).includes('SIMULATED-'));
  await page.screenshot({ path: path.join(destination, 'cloud-receipt.png') });
  const beforeReads = commands.length;
  await page.locator('[data-workspace="Trade"]').click();
  await page.locator('#workspace [data-business-id="SHP-034"]').click();
  await page.locator('#inspector [data-business="customs"]').click();
  await page.locator('#business-customs-mass').fill('5200');
  await page.locator('[data-action="close-dialog"]').click();
  await page.locator('#inspector [data-business="trace"]').click();
  await page.locator('#detail[open] .trace-code').waitFor();
  assert((await page.locator('#detail .trace-code').textContent()).includes('type'));
  await page.locator('[data-action="close-dialog"]').click();
  await page.locator('#inspector [data-business="source"]').click();
  const original = await page.evaluate(() => window.carbonHarborBusiness.snapshot().shipments.find(row => row.shipment.id === 'SHP-034').document);
  const retainedDownload = page.waitForEvent('download');
  await page.locator('#detail[open] a[download]').click();
  const retained = await retainedDownload;
  assert.equal(retained.suggestedFilename(), original.name);
  assert.equal(createHash('sha256').update(await readFile(await retained.path())).digest('hex'), original.digest);
  await page.locator('[data-action="close-dialog"]').click();
  await page.locator('[data-workspace="Declarations"]').click();
  await page.locator('#workspace [data-business="export"]').click();
  await page.locator('#detail[open] a[download]').waitFor();
  await page.locator('[data-action="close-dialog"]').click();
  assert.equal(commands.length, beforeReads, 'Read-only review and retained-artifact dialogs must not mutate business state.');
  assert.equal(await page.locator('#notification').isVisible(), false);
  const me = await (await fetch(`${base}/api/me`, { headers: { Authorization: `Bearer ${token}` } })).json();
  assert(me.id && me.kind.includes('Entra'));
  const commercial = await commercialJourney({ page, commands }, { switchFinance: false, financeIdentity: me.id, leaveRecommended: true });
  await page.screenshot({ path: path.join(destination, 'cloud-commercial.png') });
  assert.equal(errors.length, 0, JSON.stringify(errors));
  await writeFile(path.join(destination, 'cloud-browser.json'), JSON.stringify({
    status: 'PASS', mode: 'azure', errors, commands, commercial, humanAcceptance: 'NOT_GRANTED',
    readOnlyDialogs: { customsReview: true, eventTrace: true, exactOriginalDigest: original.digest, evidenceExport: true, mutationPosts: 0 },
    authentication: 'Actual CLI-issued delegated Entra API token. This is not proof of a human browser PKCE login.',
    scope: 'Real persisted cloud compliance plus actual commercial UI commands. No real supplier, purchase, payment or filing effect. Computer Use and owner acceptance are separate gates.',
  }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', mode: 'azure', humanAcceptance: 'NOT_GRANTED' }));
} finally { await browser.close(); }
