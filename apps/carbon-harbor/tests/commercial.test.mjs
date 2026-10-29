import test from 'node:test';
import assert from 'node:assert/strict';
import { CommercialWorkspace } from '../src/commercial.mjs';

const setup = request => {
  const dialogs = [];
  const business = { token: 'test-only', config: {}, importer: 'importer-a', request,
    detail: (...value) => dialogs.push(value) };
  const workspace = new CommercialWorkspace(business);
  workspace.snapshot = { catalog: { revision: 1, offers: [{ id: 'EG-A', source: { id: 'source', revision: 1 } }] },
    cases: ['feasible-order'], runs: [{ id: 'run', artifact: { alternatives: [{ offerId: 'EG-A', landedCostEUR: '1015585.00' }] } }] };
  return { business, workspace, dialogs };
};

test('read-only commercial source, revision review, selection and calculation never await a network refresh', async () => {
  const { workspace, dialogs, business } = setup(() => { throw new Error('Unexpected network request while opening a retained view'); });
  await workspace.command('source', 'EG-A');
  await workspace.command('change', 'EG-A');
  await workspace.command('calculation', 'run:EG-A');
  await workspace.command('select', 'run');
  assert.equal(dialogs.length, 3);
  assert.equal(workspace.selectedId, 'run');
  assert.equal(workspace.sourceReview.revision, 1);
  assert(dialogs[2][1].includes('1015585.00'));
  assert.equal(business.feedback, undefined);
});

test('accepted commercial seeding with failed read-back is explicitly unconfirmed', async () => {
  const requests = [];
  const { workspace } = setup(async (route, value) => {
    requests.push([route, value]);
    if (route === '/commercial/seed') return { seeded: 'feasible-order' };
    throw new Error('Read-back unavailable');
  });
  workspace.orderDraft = { goal: 'old draft' };
  await assert.rejects(workspace.command('seed', '', 'feasible-order'), /Admission or read-back is unconfirmed/);
  assert.equal(workspace.orderDraft, null);
  assert.deepEqual(requests.map(([route]) => route), ['/commercial/seed', '/commercial']);
});

test('commercial read-back requires explicit case and run arrays', async () => {
  const { workspace } = setup(async () => ({ catalog: {} }));
  await assert.rejects(workspace.read(), /read-back is malformed/);
});
