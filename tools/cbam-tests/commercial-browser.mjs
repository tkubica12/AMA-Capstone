import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserJourney } from './browser.mjs';

export async function commercialJourney({ page, commands }, { switchFinance = true, financeIdentity = 'synthetic-importer-a-finance', leaveRecommended = false } = {}) {
  const control = name => page.locator(`#workspace [data-business="commercial-${name}"]`);
  const panel = page.locator('[aria-label="Current commercial investigation"]');
  const wait = predicate => page.waitForFunction(predicate, null, { timeout: 240000 });
  const chooseCase = async name => {
    await page.locator('#commercial-case').selectOption(name);
    await control('seed').click();
    await wait(() => document.querySelector('#business-feedback')?.textContent.includes('Commercial state confirmed'));
  };
  const start = async status => {
    await control('start').click();
    await wait(() => document.querySelector('#business-feedback')?.textContent.includes('Commercial state confirmed'));
    await panel.locator('h2').filter({ hasText: `Investigation / ${status}` }).waitFor({ timeout: 240000 });
  };
  await page.locator('[data-workspace="Commercial"]').click();
  await chooseCase('feasible-order');
  await page.locator('[data-commercial-field="goal"]').fill('Serve an explicit additional synthetic order after human review');
  assert.equal(await control('start').isDisabled(), true);
  await control('save').click();
  await wait(() => !document.querySelector('[data-business="commercial-start"]')?.disabled);
  await start('Recommended');
  assert((await panel.textContent()).includes('EG-A'));
  assert((await panel.textContent()).includes('284,415.00'));
  await control('source').first().click();
  assert((await page.locator('#detail-content').textContent()).includes('Synthetic'));
  await page.locator('[data-action="close-dialog"]').click();
  await control('calculation').first().click();
  assert((await page.locator('#detail-content').textContent()).includes('1015585.00'));
  await page.locator('[data-action="close-dialog"]').click();
  await control('review').click();
  await wait(() => !document.querySelector('[data-business="commercial-approve"]')?.disabled);
  if (switchFinance) {
    await control('approve').click();
    await page.locator('#business-feedback').filter({ hasText: 'FORBIDDEN:' }).waitFor();
    await page.locator('[data-action="account"]').click();
    await page.locator('#detail [data-business="role-finance"]').click();
    await page.locator('#detail').waitFor({ state: 'hidden' });
  }
  await control('approve').click();
  await page.waitForFunction(identity => document.querySelector('[aria-label="Current commercial investigation"]')?.textContent.includes(`Finance: ${identity}`), financeIdentity);
  assert.equal(await control('approve').isDisabled(), true);
  const identifier = (await panel.locator('p').first().textContent()).match(/[a-f0-9]{32}/)[0];
  await page.reload();
  await page.waitForFunction(() => window.carbonHarborBusiness?.snapshot(), null, { timeout: 180000 });
  await page.locator('[data-workspace="Commercial"]').click();
  assert((await panel.textContent()).includes(identifier));
  assert((await panel.textContent()).includes('284,415.00'));
  await control('change').first().click();
  await page.locator('#commercial-source-value').fill('1.28');
  await page.locator('#detail [data-business="commercial-save-source"]').click();
  await page.locator('#detail').waitFor({ state: 'hidden' });
  await panel.locator('h2').filter({ hasText: 'Investigation / Stale' }).waitFor();
  assert.equal(await control('approve').isDisabled(), true);
  await chooseCase('missing-critical-freight');
  await start('NeedsFacts');
  assert((await panel.textContent()).includes('Unknown'));
  await control('resolve').click();
  await page.locator('#commercial-source-value').fill('6');
  await page.locator('#detail [data-business="commercial-save-source"]').click();
  await page.locator('#detail').waitFor({ state: 'hidden' });
  await start('Recommended');
  await chooseCase('exhausted-budget');
  await start('Capped');
  await chooseCase('cancelled-run');
  await control('start').click();
  await control('cancel').waitFor();
  await control('cancel').click();
  await panel.locator('h2').filter({ hasText: 'Investigation / Cancelled' }).waitFor();
  if (switchFinance) assert(commands.some(row => row.route.includes('/commercial/runs/') && row.route.endsWith('/approve') && row.status === 403));
  if (leaveRecommended) {
    await chooseCase('feasible-order');
    await start('Recommended');
  }
  return { status: 'PASS', scope: 'Actual order edit/save, real Foundry investigation, source/calculation inspection, persisted reload, changed-input staleness, missing-fact repair, cap and cancellation. No real commercial effect.',
    authority: switchFinance ? 'Denied Operator approval and subsequent explicit Finance approval.' : 'Actual owner with all pilot roles; this run does not prove an independent Finance denial or human segregation.' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  console.log(JSON.stringify(await browserJourney(path.resolve(process.argv[2]), path.resolve(process.argv[3]), undefined, { inspect: commercialJourney })));
