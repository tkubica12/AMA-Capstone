import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export async function browserJourney(fixtureRoot, destination, runtimeRoot = path.join(root, 'apps', 'cbam-backend'), { inspect } = {}) {
  await mkdir(destination, { recursive: true });
  const logs = [], errors = [], commands = [];
  const backend = path.join(root, 'apps', 'cbam-backend');
  const executable = path.join(backend, '.venv', process.platform === 'win32' ? 'Scripts' : 'bin', process.platform === 'win32' ? 'python.exe' : 'python');
  const server = spawn(executable, ['-m', 'carbon_harbor'], {
    cwd: backend, env: { ...process.env, CBAM_MODE: 'local', CBAM_ROLE: 'api', PORT: '0',
      CBAM_PUBLIC: path.join(runtimeRoot, 'public'), CBAM_DATA: path.join(destination, 'runtime') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let browser, page;
  try {
    const address = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Browser proof API did not start.')), 60000);
      server.on('error', reject);
      server.on('exit', code => reject(new Error(`Browser proof API exited ${code}.`)));
      const output = data => {
        logs.push(data.toString());
        const match = logs.join('').match(/Uvicorn running on http:\/\/127\.0\.0\.1:(\d+)/);
        if (match) { clearTimeout(timeout); resolve(`http://127.0.0.1:${match[1]}`); }
      };
      server.stderr.on('data', output);
      server.stdout.on('data', output);
    });
    const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
    const { chromium } = require('playwright');
    browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      if (response.request().method() === 'POST' && response.url().includes('/api/'))
        commands.push({ route: new URL(response.url()).pathname, status: response.status() });
    });
    await page.goto(address);
    await page.waitForFunction(() => window.carbonHarborBusiness?.snapshot(), null, { timeout: 180000 });
    const wait = predicate => page.waitForFunction(predicate, null, { timeout: 180000 });
    const control = (action, region = '#app') => page.locator(`${region} [data-business="${action}"]`);
    const role = async name => {
      await page.locator('[data-action="account"]').click();
      await control(`role-${name}`, '#detail').focus();
      await control(`role-${name}`, '#detail').press('Enter');
      const person = name === 'finance' ? 'Sofia Costa' : 'Miguel Santos';
      await page.locator('[data-action="account"]').filter({ hasText: person }).waitFor();
      assert.equal(await page.locator('#detail').isVisible(), false);
      assert.equal(await page.locator('[data-action="account"]').evaluate(element => element === document.activeElement), true);
      assert.equal(await page.locator('#notification').isVisible(), false, 'A previous error toast must not cover the next action after switching.');
    };
    assert((await page.locator('[data-action="account"]').textContent()).includes('Mariana Silva'));
    assert.equal(await page.locator('[data-business="role-operator"]').count(), 0);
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
    assert((await page.locator('#inspector').textContent()).includes('Evidence gap'));
    await page.locator('[data-workspace="Declarations"]').click();
    await control('prepare', '#workspace').click();
    await page.locator('#notification').filter({ hasText: 'NOT_READY:' }).waitFor();
    assert((await page.locator('#business-feedback[role="alert"]').textContent()).includes('NOT_READY:'));
    assert.equal(await page.locator('#inspector').isVisible(), false);
    await page.locator('[data-workspace="Trade"]').click();
    // Work mode offers the prepared file first; an arbitrary file stays available under "Choose another file...".
    await page.locator('#inspector [data-business="upload-prepared"]').waitFor();
    const otherFile = page.locator('#inspector details.other-file');
    if (!(await otherFile.evaluate(element => element.open))) await otherFile.locator('summary').click();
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
    assert((await page.locator('#workspace').textContent()).includes('Volume sensitivity'));
    await page.locator('[data-workspace="Declarations"]').click();
    await control('prepare', '#workspace').click();
    await wait(() => window.carbonHarborBusiness.snapshot().declaration?.status === 'Draft');
    await control('finance', '#workspace').click();
    await page.locator('#notification').filter({ hasText: 'FORBIDDEN:' }).waitFor();
    assert((await page.locator('#business-feedback[role="alert"]').textContent()).includes('FORBIDDEN:'));
    await role('finance');
    let releaseApproval;
    const approvalGate = new Promise(resolve => { releaseApproval = resolve; });
    await page.route('**/api/declaration/finance?*', async route => { await approvalGate; await route.continue(); });
    await control('finance', '#workspace').click();
    await page.locator('#business-feedback').filter({ hasText: 'Approving funding...' }).waitFor();
    assert.equal(await control('finance', '#workspace').isDisabled(), true);
    releaseApproval();
    await wait(() => Boolean(window.carbonHarborBusiness.snapshot().declaration.finance));
    await page.locator('#business-feedback').filter({ hasText: 'Funding approved for this exact draft' }).waitFor();
    const financeStep = page.locator('.declaration-step[aria-label="Finance approval"]');
    assert((await financeStep.textContent()).includes('Approved by Sofia Costa / Finance'));
    assert.equal(await control('finance', '#workspace').isDisabled(), true);
    assert((await page.locator('.declaration-summary').textContent()).includes('Funding approved / awaiting declarant'));
    await page.unroute('**/api/declaration/finance?*');
    await role('declarant');
    await control('approve', '#workspace').click();
    await wait(() => window.carbonHarborBusiness.snapshot().declaration.status === 'Approved');
    await page.locator('#business-feedback').filter({ hasText: 'Declarant approval recorded' }).waitFor();
    assert.equal(await control('approve', '#workspace').isDisabled(), true);
    await control('file', '#workspace').click();
    await wait(() => window.carbonHarborBusiness.snapshot().declaration.status === 'FiledSimulated');
    assert((await page.locator('#workspace').textContent()).includes('SIMULATED-'));
    assert.equal(await control('file', '#workspace').isDisabled(), true);
    await page.locator('#business-feedback').filter({ hasText: 'Filing confirmed' }).waitFor();
    await page.screenshot({ path: path.join(destination, 'approved-receipt.png') });
    const steps = await page.locator('.declaration-step').all();
    const footer = await page.locator('#context').boundingBox();
    for (const step of steps) {
      const bounds = await step.boundingBox();
      assert(bounds.y + bounds.height <= footer.y, `Each declaration step must fit above the footer at 1440 x 900: ${JSON.stringify({ step: bounds, footer })}`);
    }
    await page.locator('[data-workspace="Trade"]').click();
    await page.screenshot({ path: path.join(destination, 'repaired-trade.png') });
    assert(commands.some(item => item.route === '/api/declaration/prepare' && item.status === 422));
    assert(commands.some(item => item.route === '/api/declaration/finance' && item.status === 403));
    const inspection = inspect ? await inspect({ page, commands }) : undefined;
    assert.equal(errors.length, 0, JSON.stringify(errors));
    const result = { status: 'PASS', commands, errors, humanAcceptance: 'NOT_GRANTED', ...(inspection ? { inspection } : {}),
      scope: 'Actual UI demo loading, source upload/download, manual correction, synthetic verifier report, forecast, persistent denied-action feedback, keyboard persona selection with automatic close/focus return, approval progress/read-back/completion, repeat-action prevention and mock receipt.' };
    await writeFile(path.join(destination, 'browser-controls.json'), JSON.stringify(result, null, 2) + '\n');
    return result;
  } catch (error) {
    if (page) {
      await writeFile(path.join(destination, 'browser-failure.json'), JSON.stringify({
        error: error.message, errors, commands,
        page: await page.evaluate(() => ({
          url: location.href, connected: Boolean(document.querySelector('meta[name="cbam-api"]')),
          loading: document.getElementById('loading')?.textContent,
          failure: document.getElementById('failure')?.textContent,
          body: document.body.innerText.slice(0, 6000),
        })),
      }, null, 2) + '\n');
    }
    throw error;
  } finally {
    if (browser) await browser.close();
    const stopped = new Promise(resolve => server.exitCode !== null || server.signalCode !== null ? resolve() : server.once('exit', resolve));
    server.kill('SIGTERM');
    await stopped;
    await writeFile(path.join(destination, 'server.log'), logs.join(''));
    await writeFile(path.join(destination, 'browser-errors.json'), JSON.stringify(errors, null, 2) + '\n');
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(await browserJourney(path.resolve(process.argv[2]), path.resolve(process.argv[3]),
    process.argv[4] ? path.resolve(process.argv[4]) : undefined)));
}
