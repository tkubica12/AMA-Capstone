import test from 'node:test';
import assert from 'node:assert/strict';
import { Business } from '../src/business.mjs';

function harness(t) {
  const notifications = [], focused = [];
  const dialog = { open: true, closed: 0, close() { this.open = false; this.closed++; } };
  const details = [];
  const panel = { innerHTML: '', querySelector: selector => ({ focus: () => focused.push(selector) }) };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    getElementById: id => id === 'business-account' ? panel : id === 'detail' ? dialog : null,
    querySelector: selector => selector === '[data-action="account"]' ? { focus: () => focused.push('header-account') } : null,
  } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else delete globalThis.document;
  });
  const business = new Business({
    render: () => business.renderAccount(), notify: text => notifications.push(text),
    detail: (title, content) => { details.push({ title, content }); dialog.open = true; },
    state: () => ({ mode: 'work', workspace: 'Declarations' }), select: () => {},
  });
  t.mock.method(business.commercial, 'read', async () => ({ catalog: null, cases: [], runs: [] }));
  t.mock.method(business.growth, 'read', async () => ({ catalog: null, supply: [], runs: [], offers: [] }));
  business.config = { mode: 'local' };
  business.role = 'operator';
  business.principal = { id: 'synthetic-importer-a-operator', roles: ['importer-a.operator'] };
  business.snapshot = { shipments: [], declaration: null, ruleset: null };
  business.identity = JSON.stringify([[], null, null]);
  business.renderAccount();
  return { business, panel, notifications, focused, dialog, details };
}

function draftSnapshot(finance = false) {
  const artifact = { digest: 'draft-digest', ruleset: 'synthetic-test', certificateQuantity: '10.000000',
    lines: [{ id: 'SHP-026', inputRevision: 3, sourceHash: 'source-digest', result: { inputHash: 'calculation-hash' } }],
    financeProposal: { fundingEUR: '800.00', recommendation: 'Review the synthetic proposal.' } };
  return {
    ruleset: 'synthetic-test',
    shipments: [{ shipment: { id: 'SHP-026' }, status: 'Ready', reconciliation: { status: 'Matched' },
      inputRevision: 3, document: { digest: 'source-digest' }, calculation: { inputHash: 'calculation-hash' } }],
    declaration: { artifact, status: 'Draft', revision: finance ? 2 : 1, finance: finance ? {
      digest: artifact.digest, actor: 'synthetic-importer-a-finance', at: '2026-10-16T06:44:04.548Z',
    } : null, approval: null, receipt: null },
  };
}

test('local account exposes named people, initials and one active role without cluttering the register', t => {
  const { business } = harness(t);
  assert.match(business.accountButton(), /aria-hidden="true">MS/);
  assert.match(business.accountButton(), /Mariana Silva/);
  assert.match(business.accountButton(), /Operations \/ Demo/);
  const panel = business.accountPanel();
  assert.match(panel, /Sofia Costa/);
  assert.match(panel, /Miguel Santos/);
  assert.equal((panel.match(/aria-pressed="true"/g) ?? []).length, 1);
  assert.match(panel, /data-business="role-operator" aria-pressed="true"/);
  assert.match(panel, /Cannot approve funding or file/);
  assert.match(business.controls(), /Switch demo user/);
  assert.doesNotMatch(business.controls(), /data-business="role-/);
});

test('role switch refreshes the identity, closes the dialog and focuses the header without changing business data', async t => {
  const { business, panel, notifications, focused, dialog } = harness(t);
  let finishSession;
  business.request = async route => {
    if (route === '/local-session') return new Promise(resolve => { finishSession = resolve; });
    if (route === '/me') return { id: 'synthetic-importer-a-finance', roles: ['importer-a.operator', 'importer-a.finance'] };
    if (route === '/portfolio') return business.snapshot;
    assert.fail(`Unexpected request ${route}`);
  };
  const command = business.command('role-finance');
  assert.equal(business.role, 'operator');
  assert.match(panel.innerHTML, /Switching to Sofia Costa/);
  assert.match(panel.innerHTML, /aria-busy="true"/);
  assert.match(panel.innerHTML, /disabled/);
  finishSession({ token: 'synthetic-test-session' });
  await command;
  assert.equal(business.role, 'finance');
  assert.match(business.accountButton(), /Sofia Costa/);
  assert.match(panel.innerHTML, /data-business="role-finance" aria-pressed="true"/);
  assert.match(panel.innerHTML, /Acting as Sofia Costa \/ Finance/);
  assert.doesNotMatch(panel.innerHTML, /Switching\.\.\.|disabled/);
  assert.equal(business.busy, false);
  assert.equal(business.snapshot.declaration, null);
  assert.equal(notifications.filter(Boolean).length, 0);
  assert.equal(dialog.open, false);
  assert.equal(dialog.closed, 1);
  assert.deepEqual(focused, ['header-account']);
});

test('failed switching retains the previous person and keeps the dialog open with an error', async t => {
  const { business, panel, dialog } = harness(t);
  business.request = async () => { throw new Error('Local session unavailable'); };
  await business.command('role-finance').catch(error => business.fail(error));
  assert.equal(business.role, 'operator');
  assert.match(business.accountButton(), /Mariana Silva/);
  assert.match(panel.innerHTML, /data-business="role-operator" aria-pressed="true"/);
  assert.match(panel.innerHTML, /role="alert"[^>]*>Local session unavailable/);
  assert.equal(business.busy, false);
  assert.equal(dialog.open, true);
  assert.equal(dialog.closed, 0);
});

test('a rejected candidate session cannot replace or clear the current identity', async t => {
  const { business, panel } = harness(t);
  business.token = 'current-synthetic-session';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.startsWith('/api/local-session')) return { ok: true, json: async () => ({ token: 'candidate-synthetic-session' }) };
    assert(url.startsWith('/api/me'));
    assert.equal(options.headers.Authorization, 'Bearer candidate-synthetic-session');
    return { ok: false, status: 401, json: async () => ({ code: 'INVALID_TOKEN', message: 'Candidate session rejected' }) };
  });
  await business.command('role-finance').catch(error => business.fail(error));
  assert.equal(business.token, 'current-synthetic-session');
  assert.equal(business.role, 'operator');
  assert.equal(business.principal.id, 'synthetic-importer-a-operator');
  assert.match(panel.innerHTML, /role="alert"[^>]*>INVALID_TOKEN: Candidate session rejected/);
});

test('Entra mode never offers demo people or issues local sessions, even with a stale local role', async t => {
  const { business } = harness(t);
  business.config = { mode: 'azure' };
  let requests = 0;
  business.request = async () => { requests++; };
  assert.equal(business.accountButton(), 'Pilot account');
  assert.doesNotMatch(business.accountPanel(), /role-operator|Mariana Silva|Sofia Costa|Miguel Santos/);
  await assert.rejects(() => business.command('role-finance'), /Entra permissions cannot be selected/);
  await assert.rejects(() => business.localRole('finance'), /Entra permissions cannot be selected/);
  assert.equal(requests, 0);
});

test('a failed candidate portfolio read cannot install the new identity or close the selector', async t => {
  const { business, dialog } = harness(t);
  business.token = 'original-synthetic-session';
  business.request = async route => {
    if (route === '/local-session') return { token: 'candidate-synthetic-session' };
    if (route === '/me') return { id: 'synthetic-importer-a-finance' };
    throw new Error('Portfolio unavailable');
  };
  await business.command('role-finance').catch(error => business.fail(error));
  assert.equal(business.role, 'operator');
  assert.equal(business.principal.id, 'synthetic-importer-a-operator');
  assert.equal(business.token, 'original-synthetic-session');
  assert.equal(dialog.open, true);
});

test('Finance approval has progress, confirmed read-back, named completion and no repeat submission', async t => {
  const { business, notifications } = harness(t);
  business.snapshot = draftSnapshot();
  let completeApproval, submissions = 0;
  business.request = async (route, value) => {
    if (route === '/declaration/finance') {
      submissions++;
      assert.deepEqual(value, { digest: 'draft-digest', revision: 1 });
      return new Promise(resolve => { completeApproval = resolve; });
    }
    assert.equal(route, '/portfolio');
    return draftSnapshot(true);
  };
  const command = business.command('finance');
  let html = business.workspace(business.state());
  assert.match(html, /Approving funding\.\.\./);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /data-business="finance"[^>]* disabled/);
  assert.doesNotMatch(html, /Funding approved \/ awaiting declarant/);
  completeApproval({ approved: true, digest: 'draft-digest' });
  await command;
  html = business.workspace(business.state());
  assert.equal(business.snapshot.declaration.status, 'Draft');
  assert.equal(business.snapshot.declaration.revision, 2);
  assert.match(html, /Funding approved \/ awaiting declarant/);
  assert.match(html, /Approved by Sofia Costa \/ Finance/);
  assert.match(html, /2026-10-16T06:44:04.548Z/);
  assert.match(html, /data-business="finance"[^>]* disabled>Funding approved/);
  assert.match(html, /Awaiting declarant/);
  assert.match(html, /role="status"[^>]*><strong>Action confirmed/);
  assert.equal(notifications.filter(Boolean).length, 0, 'Persistent workspace confirmation must not create a toast over the next action.');
  await assert.rejects(() => business.command('finance'), /already approved/);
  assert.equal(submissions, 1);
});

test('a denied action stays visible in the workspace rather than only in a disappearing toast or hidden register', async t => {
  const { business } = harness(t);
  business.snapshot = draftSnapshot();
  business.request = async () => { throw new Error('FORBIDDEN: The finance role for this importer is required.'); };
  await business.command('finance').catch(error => business.fail(error));
  const html = business.workspace(business.state());
  assert.match(html, /id="business-feedback"[^>]*role="alert"/);
  assert.match(html, /FORBIDDEN: The finance role/);
  assert.match(html, /Refresh recorded state/);
  assert.equal(business.snapshot.declaration.finance, null);
  assert.doesNotMatch(html, /Action confirmed/);
});

test('an accepted request with failed read-back is unconfirmed, not a success or a safe-to-repeat failure', async t => {
  const { business } = harness(t);
  business.snapshot = draftSnapshot();
  business.request = async route => {
    if (route === '/declaration/finance') return { approved: true };
    throw new Error('Read-back unavailable');
  };
  await business.command('finance').catch(error => business.fail(error));
  assert.equal(business.feedback.kind, 'error');
  assert.match(business.feedback.message, /server accepted the action/);
  assert.match(business.feedback.message, /Refresh before retrying/);
  assert.doesNotMatch(business.workspace(business.state()), /Action confirmed/);
});

test('a success-shaped API acknowledgment alone cannot manufacture an approval', async t => {
  const { business } = harness(t);
  business.snapshot = draftSnapshot();
  business.request = async route => route === '/declaration/finance' ? { approved: true } : draftSnapshot();
  await business.command('finance').catch(error => business.fail(error));
  assert.equal(business.feedback.kind, 'error');
  assert.match(business.feedback.message, /approval is not confirmed/);
  assert.equal(business.snapshot.declaration.finance, null);
});

test('an older in-flight refresh cannot overwrite a newer confirmed approval', async t => {
  const { business } = harness(t);
  let completeOlderRead;
  business.request = async () => new Promise(resolve => { completeOlderRead = resolve; });
  const older = business.refresh();
  business.request = async () => draftSnapshot(true);
  await business.refresh();
  completeOlderRead(draftSnapshot());
  await older;
  assert.equal(business.snapshot.declaration.finance.actor, 'synthetic-importer-a-finance');
  assert.equal(business.snapshot.declaration.revision, 2);
});

test('replacing a draft requires an explicit confirmation before clearing approvals', async t => {
  const { business, dialog, details } = harness(t);
  business.snapshot = draftSnapshot(true);
  let submissions = 0;
  business.request = async route => {
    if (route === '/declaration/prepare') { submissions++; return { digest: 'draft-digest' }; }
    const snapshot = draftSnapshot(); snapshot.declaration.revision = 3;
    return snapshot;
  };
  await business.command('prepare');
  assert.equal(submissions, 0);
  assert.equal(business.snapshot.declaration.finance.actor, 'synthetic-importer-a-finance');
  assert.match(details[0].title, /Replace the annual draft/);
  assert.match(details[0].content, /clears both Finance and Declarant approvals/);
  await business.command('prepare-replace');
  assert.equal(submissions, 1);
  assert.equal(dialog.open, false);
  assert.equal(business.snapshot.declaration.finance, null);
  assert.match(business.feedback.message, /Both approvals must be obtained again/);
});

test('a changed draft must be reviewed again before confirming replacement', async t => {
  const { business } = harness(t);
  business.snapshot = draftSnapshot(true);
  await business.command('prepare');
  business.snapshot.declaration.revision++;
  business.request = async () => assert.fail('A changed review must not be submitted');
  await assert.rejects(() => business.command('prepare-replace'), /reviewed draft changed/);
});

test('opening customs review releases the command guard without a refresh before an immediate save', async t => {
  const { business, details, dialog } = harness(t);
  business.snapshot = draftSnapshot();
  const item = business.snapshot.shipments[0];
  item.revision = 9;
  item.shipment.mass = '5200';
  item.shipment.customs = { mass: '5100', massUnit: 't', revision: 1 };
  business.refresh = async () => assert.fail('Opening a read-only review must not refresh.');
  business.request = async () => assert.fail('Opening a review must not submit anything.');
  await business.command('customs', 'SHP-026');
  assert.equal(business.busy, false);
  assert.match(details[0].content, /5100 t.*5200/);
  assert.equal(business.customsReview.revision, 9);
  const getElementById = document.getElementById;
  t.mock.method(document, 'getElementById', id => id === 'business-customs-mass' ? { value: '5200' } : getElementById(id));
  let submissions = 0, refreshes = 0;
  business.request = async (route, value) => {
    assert.equal(route, '/shipments/SHP-026/customs');
    assert.deepEqual(value, { revision: 9, customs: {
      mass: '5200', massUnit: 't', revision: 2, sourceKind: 'Manual synthetic correction',
    } });
    submissions++;
  };
  business.refresh = async () => { refreshes++; };
  await business.command('save-customs', 'SHP-026');
  assert.equal(submissions, 1);
  assert.equal(refreshes, 1);
  assert.equal(business.busy, false);
  assert.equal(dialog.open, false);
});

test('trace, retained source and evidence export do not keep the command guard for an unrelated refresh', async t => {
  const { business, details } = harness(t);
  business.snapshot = draftSnapshot();
  business.snapshot.shipments[0].document.name = 'retained.pdf';
  business.refresh = async () => assert.fail('Reading a retained artifact must not refresh business state.');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(URL, 'createObjectURL', () => 'blob:retained-artifact');
  const revoke = t.mock.method(URL, 'revokeObjectURL', () => {});
  const requests = [];
  business.request = async route => { requests.push(route); return route.endsWith('/source') ? new Blob(['retained']) : { retained: true }; };
  for (const action of ['trace', 'source', 'export']) {
    await business.command(action, 'SHP-026');
    assert.equal(business.busy, false);
  }
  assert.deepEqual(requests, ['/shipments/SHP-026/trace', '/shipments/SHP-026/source', '/evidence-pack']);
  assert.match(details[0].content, /retained/);
  assert.match(details[1].content, /download="retained.pdf"/);
  assert.match(details[2].content, /download="synthetic-evidence-pack.json"/);
  t.mock.timers.tick(60000);
  assert.equal(revoke.mock.callCount(), 2);
});

test('changed inputs cannot keep showing current approvals or enable dependent actions', t => {
  const { business } = harness(t);
  business.snapshot = draftSnapshot(true);
  business.snapshot.shipments[0].inputRevision++;
  const html = business.declarationPanel();
  assert.match(html, /Inputs changed \/ new review required/);
  assert.match(html, /Needs replacement/);
  assert.doesNotMatch(html, /Approved by Sofia Costa/);
  for (const action of ['finance', 'approve', 'file']) assert.match(html, new RegExp(`data-business="${action}"[^>]* disabled`));
});

test('mock filing distinguishes queued requests from recorded receipts and blocks repeats', async t => {
  const { business } = harness(t);
  business.snapshot = draftSnapshot(true);
  business.snapshot.declaration.approval = { digest: 'draft-digest', actor: 'synthetic-importer-a-declarant', at: '2026-10-16T07:00:00.000Z' };
  business.snapshot.declaration.status = 'Approved';
  const dispatching = structuredClone(business.snapshot);
  dispatching.declaration.status = 'Dispatching';
  business.request = async route => route === '/declaration/file' ? { queued: true } : dispatching;
  await business.command('file');
  assert.match(business.feedback.message, /request accepted/);
  assert.match(business.declarationPanel(), /Waiting for mock registry receipt/);
  assert.doesNotMatch(business.declarationPanel(), /Simulated receipt received/);
  const filed = structuredClone(dispatching);
  filed.declaration.status = 'FiledSimulated';
  filed.declaration.receipt = { id: 'SIMULATED-receipt', digest: 'draft-digest' };
  business.applySnapshot(filed);
  assert.match(business.declarationPanel(), /Simulated receipt received/);
  assert.match(business.declarationPanel(), /SIMULATED-receipt/);
  assert.match(business.declarationPanel(), /data-business="file"[^>]* disabled/);
  assert.equal(business.feedback.title, 'Mock filing confirmed');
  assert.match(business.feedback.message, /receipt recorded: SIMULATED-receipt/);
  assert.doesNotMatch(business.feedback.message, /Wait for/);
  await assert.rejects(() => business.command('file'), /already exists or is being reconciled/);
});
