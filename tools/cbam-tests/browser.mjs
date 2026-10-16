import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export async function browserJourney(fixtureRoot, destination) {
  await mkdir(destination, { recursive: true });
  const logs = [], errors = [], commands = [];
  const server = spawn(process.execPath, [path.join(root, 'apps', 'cbam-backend', 'src', 'main.mjs')], {
    cwd: root, env: { ...process.env, CBAM_MODE: 'local', CBAM_ROLE: 'api', PORT: '0', CBAM_DB: path.join(destination, 'browser.sqlite') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let browser;
  try {
    const address = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Browser proof API did not start.')), 15000);
      server.on('error', reject);
      server.on('exit', code => reject(new Error(`Browser proof API exited ${code}.`)));
      server.stderr.on('data', data => logs.push(data.toString()));
      server.stdout.on('data', data => {
        logs.push(data.toString());
        for (const line of data.toString().trim().split('\n')) {
          const result = JSON.parse(line);
          if (result.event === 'ready') { clearTimeout(timeout); resolve(`http://127.0.0.1:${result.port}`); }
        }
      });
    });
    const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
    const { chromium } = require('playwright');
    browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (response.request().method() === 'POST' && response.url().includes('/api/'))
        commands.push({ route: new URL(response.url()).pathname, status: response.status() });
    });
    await page.goto(address);
    await page.waitForFunction(() => window.carbonHarborBusiness?.snapshot());
    const wait = predicate => page.waitForFunction(predicate, null, { timeout: 60000 });
    const control = (action, region = '#app') => page.locator(`${region} [data-business="${action}"]`);
    const role = async name => {
      await page.locator('[data-action="account"]').click();
      await control(`role-${name}`, '#detail').click();
      await page.locator('[data-action="close-dialog"]').click();
    };
    assert.equal(await page.locator('[data-action="account"]').textContent(), 'Pilot account');
    await control('seed', '#register').click();
    await wait(() => {
      const rows = window.carbonHarborBusiness.snapshot().shipments;
      return rows.length === 6 && rows.every(item => ['Ready', 'NeedsReview'].includes(item.status));
    });
    await page.locator('[data-workspace="Trade"]').click();
    assert(await page.locator('body').evaluate(element => element.classList.contains('precise')));
    assert((await page.locator('#context').textContent()).includes('importer-a'));
    assert(!(await page.locator('#context').textContent()).includes('Verifier missing'));
    await page.locator('#workspace [data-business-id="SHP-034"]').click();
    assert((await page.locator('#inspector').textContent()).includes('MISSING_FIELD'));
    await page.locator('[data-workspace="Declarations"]').click();
    await control('prepare', '#workspace').click();
    await page.locator('#notification').filter({ hasText: 'NOT_READY:' }).waitFor();
    await page.locator('#business-upload').setInputFiles(path.join(fixtureRoot, 'SHP-034-clean.xlsx'));
    await control('upload', '#inspector').click();
    await wait(() => window.carbonHarborBusiness.snapshot().shipments.find(item => item.shipment.id === 'SHP-034').reconciliation?.status === 'Exception');
    await control('customs', '#inspector').click();
    await page.locator('#business-customs-mass').fill('5200');
    await control('save-customs', '#detail').click();
    await wait(() => window.carbonHarborBusiness.snapshot().shipments.every(item => item.status === 'Ready'));
    await control('verify', '#inspector').click();
    await wait(() => {
      const item = window.carbonHarborBusiness.snapshot().shipments.find(row => row.shipment.id === 'SHP-034');
      return item.status === 'Ready' && Boolean(item.evidence.verification);
    });
    await control('source', '#inspector').click();
    const download = page.waitForEvent('download');
    await page.locator('#detail a[download]').click();
    assert.equal((await download).suggestedFilename(), 'SHP-034-clean.xlsx');
    await page.locator('[data-action="close-dialog"]').click();
    await page.locator('[data-workspace="Finance"]').click();
    assert((await page.locator('#workspace').textContent()).includes('Unknown'));
    assert((await page.locator('#workspace').textContent()).includes('not a prediction'));
    await page.locator('[data-workspace="Declarations"]').click();
    await control('prepare', '#workspace').click();
    await wait(() => window.carbonHarborBusiness.snapshot().declaration?.status === 'Draft');
    await control('finance', '#workspace').click();
    await page.locator('#notification').filter({ hasText: 'FORBIDDEN:' }).waitFor();
    await role('finance');
    await control('finance', '#workspace').click();
    await wait(() => Boolean(window.carbonHarborBusiness.snapshot().declaration.finance));
    await role('declarant');
    await control('approve', '#workspace').click();
    await wait(() => window.carbonHarborBusiness.snapshot().declaration.status === 'Approved');
    await control('file', '#workspace').click();
    await wait(() => window.carbonHarborBusiness.snapshot().declaration.status === 'FiledSimulated');
    assert((await page.locator('#workspace').textContent()).includes('SIMULATED-'));
    await page.screenshot({ path: path.join(destination, 'approved-receipt.png') });
    await page.locator('[data-workspace="Trade"]').click();
    await page.screenshot({ path: path.join(destination, 'repaired-trade.png') });
    assert(commands.some(item => item.route === '/api/declaration/prepare' && item.status === 422));
    assert(commands.some(item => item.route === '/api/declaration/finance' && item.status === 403));
    assert.equal(errors.length, 0, JSON.stringify(errors));
    const result = { status: 'PASS', commands, errors, humanAcceptance: 'NOT_GRANTED',
      scope: 'Actual UI demo loading, source upload/download, manual correction, fake verifier, forecast, denied action, local role switching, approvals and mock receipt.' };
    await writeFile(path.join(destination, 'browser-controls.json'), JSON.stringify(result, null, 2) + '\n');
    return result;
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    await writeFile(path.join(destination, 'server.log'), logs.join(''));
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await browserJourney(path.resolve(process.argv[2]), path.resolve(process.argv[3]))));
}
