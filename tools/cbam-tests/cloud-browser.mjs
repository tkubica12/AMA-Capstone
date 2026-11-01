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
const errors = [], commands = [];
let page;
try {
  await mkdir(destination, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript(({ token, clientId }) => sessionStorage.setItem('cbam-session', JSON.stringify({ token, clientId })), { token, clientId: config.clientId });
  page = await context.newPage();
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
  const snapshot = await page.evaluate(() => window.carbonHarborBusiness.snapshot());
  assert.equal(snapshot.declaration?.status, 'FiledSimulated', 'This read expects a filed annual declaration in the current demo epoch; finish the guided journey or the live suite first.');
  const pdf = snapshot.shipments.find(row => row.status === 'Ready' && row.document?.name?.endsWith('.pdf') && row.evidence?.extractor?.includes('Foundry'));
  assert(pdf, 'A ready PDF import extracted by Foundry is required.');
  const gap = snapshot.shipments.find(row => row.exception?.code === 'MISSING_FIELD' && !row.demoFallback);
  // Trade lists every persisted import of the current epoch with its evidence and customs state.
  await page.locator('[data-workspace="Trade"]').click();
  assert(await page.locator('body').evaluate(element => element.classList.contains('precise')));
  const tradeContext = await page.locator('#context').textContent();
  assert(tradeContext.includes(snapshot.importer) && tradeContext.includes('FiledSimulated'), tradeContext);
  assert((await page.locator('#workspace').textContent()).includes('Every value traceable to its source'));
  assert.equal(await page.locator('#workspace [data-business="select"]').count(), snapshot.shipments.length);
  await page.screenshot({ path: path.join(destination, 'cloud-trade.png') });
  if (gap) {
    // Read-only: the missing-value path must look the same as in the guided demo; nothing is requested here.
    await page.locator(`#workspace [data-business-id="${gap.shipment.id}"]`).click();
    const inspector = await page.locator('#inspector').textContent();
    assert(inspector.includes('Evidence gap') && inspector.includes('Request the missing value from the supplier'), inspector);
    await page.locator('[data-workspace="Evidence"]').click();
    const card = page.locator('#workspace .evidence-gap');
    assert((await card.textContent()).includes('Evidence gap: nothing calculated, nothing defaulted'));
    if (gap.clarification) assert((await card.textContent()).includes('Request recorded for the supplier'));
    else assert.equal(await card.locator('[data-business="clarify"]').textContent(), 'Request missing value from supplier');
    assert.equal(gap.calculation ?? null, null, 'An evidence gap must not carry a calculation.');
    await page.screenshot({ path: path.join(destination, 'cloud-evidence-gap.png') });
    await page.locator('[data-workspace="Trade"]').click();
  }
  await page.locator(`#workspace [data-business-id="${pdf.shipment.id}"]`).click();
  await page.locator('[data-workspace="Finance"]').click();
  assert((await page.locator('#workspace').textContent()).includes('Unknown'));
  assert((await page.locator('#workspace').textContent()).includes('Volume sensitivity'));
  await page.screenshot({ path: path.join(destination, 'cloud-finance.png') });
  await page.locator('[data-workspace="Evidence"]').click();
  await page.locator('#workspace .source-lines code').filter({ hasText: 'p1:' }).first().waitFor();
  assert((await page.locator('#workspace').textContent()).includes(pdf.evidence.extractor));
  assert((await page.locator('#inspector').textContent()).includes(pdf.evidence.extractor));
  await page.screenshot({ path: path.join(destination, 'cloud-evidence.png') });
  await page.locator('[data-workspace="Declarations"]').click();
  assert((await page.locator('#workspace').textContent()).includes('SIMULATED-'));
  // A filed draft stays filed; imports added or changed after filing require a replacement draft (e.g. after the live holdout suite).
  const filed = snapshot.declaration.artifact;
  const changedInputs = filed.ruleset !== snapshot.ruleset || filed.lines.length !== snapshot.shipments.length || filed.lines.some(line => {
    const row = snapshot.shipments.find(item => item.shipment.id === line.id);
    return !row || row.status !== 'Ready' || row.reconciliation?.status !== 'Matched' || row.inputRevision !== line.inputRevision ||
      row.document?.digest !== line.sourceHash || row.calculation?.inputHash !== line.result.inputHash;
  });
  const declarationTitle = changedInputs ? 'Inputs changed / new review required' : 'Filed to registry';
  assert((await page.locator('.declaration-summary').textContent()).includes(declarationTitle), declarationTitle);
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
    portfolio: { importer: snapshot.importer, imports: snapshot.shipments.length, declaration: snapshot.declaration.status, declarationView: declarationTitle, filedImports: filed.lines.length, evidenceRead: pdf.shipment.id, extractor: pdf.evidence.extractor },
    evidenceGap: gap ? { shipment: gap.shipment.id, code: gap.exception.code, calculated: false, nextAction: gap.clarification ? 'Supplier request recorded' : 'Request missing value from supplier' } : 'No MISSING_FIELD import in this epoch; not checked.',
    readOnlyDialogs: { customsReview: true, eventTrace: true, exactOriginalDigest: original.digest, evidenceExport: true, mutationPosts: 0 },
    authentication: 'Actual CLI-issued delegated Entra API token. This is not proof of a human browser PKCE login.',
    scope: 'Real persisted cloud compliance plus actual commercial UI commands. No real supplier, purchase, payment or filing effect. Computer Use and owner acceptance are separate gates.',
  }, null, 2) + '\n');
  console.log(JSON.stringify({ status: 'PASS', mode: 'azure', humanAcceptance: 'NOT_GRANTED' }));
} catch (error) {
  if (page) await writeFile(path.join(destination, 'cloud-browser-failure.json'), JSON.stringify({
    error: error.message, errors, commands,
    page: await page.evaluate(() => ({ url: location.href, body: document.body.innerText.slice(0, 6000) })).catch(failure => ({ unavailable: failure.message })),
  }, null, 2) + '\n');
  throw error;
} finally { await browser.close(); }
