import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { sqliteStore } from '../src/store.mjs';
import { Documents, validateWorkbookZip } from '../src/documents.mjs';
import { Service, drain } from '../src/service.mjs';
import { Auth } from '../src/auth.mjs';
import { calculate, PILOT_RULES, hash, reconcile, validateShipment } from '../src/domain.mjs';
import { buildInsights } from '../src/insights.mjs';
import { fixture, oracle, renderDocument, generate } from '../../../tests/fixtures/cbam/generate.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
await mkdir(path.join(root, 'artifacts', 'cbam-runs'), { recursive: true });
const directory = await mkdtemp(path.join(root, 'artifacts', 'cbam-runs', 'acceptance-'));
const stores = [];
after(async () => { for (const store of stores) await store.close(); await rm(directory, { recursive: true }); });
const actor = (role = 'operator', scope = 'importer-a') => ({ id: `test-${role}`, kind: 'Synthetic local test identity', roles: [`${scope}.operator`, `${scope}.${role}`] });
const evidence = item => ({ facts: item.facts, verification: { kind: 'SYNTHETIC_VERIFIER_FIXTURE', installation: item.shipment.installation, period: '2026', artifactHash: hash(item.facts) } });
const reject = (operation, code) => assert.rejects(operation, error => error.code === code);
let number = 0;
async function harness(options = {}) {
  const store = await sqliteStore(path.join(directory, `db-${++number}.sqlite`)); stores.push(store);
  const documents = new Documents({ mode: 'local', directory: path.join(directory, `documents-${number}`), store });
  let calls = 0; const extract = documents.extract.bind(documents);
  documents.extract = async (...args) => { calls++; return extract(...args); };
  return { store, documents, service: new Service(store, documents, options), calls: () => calls };
}
async function ingest(h, item = fixture(), actual = false) {
  const scope = item.shipment.importer, id = item.shipment.id;
  await h.service.register(scope, item.shipment, actor('operator', scope));
  const document = await h.documents.retain(scope, id, `${id}.pdf`, await renderDocument(item.shipment, item.facts));
  await h.service.attach(scope, id, document, actor('operator', scope), 1); await drain(h.service);
  if (actual) {
    await h.service.syntheticVerification(scope, id, actor('operator', scope), (await h.store.read(scope, `shipment/${id}`)).revision);
    await drain(h.service);
  }
  return h.store.read(scope, `shipment/${id}`);
}
async function approved(h) {
  await ingest(h);
  const artifact = await h.service.prepare('importer-a', actor());
  await h.service.approval('importer-a', 'finance', actor('finance'), artifact.digest, 1);
  await h.service.approval('importer-a', 'declarant', actor('declarant'), artifact.digest, 2);
  return artifact;
}
function golden(index, route) {
  const item = fixture(index), result = calculate(item.shipment, evidence(item), PILOT_RULES, route);
  for (const [key, expected] of Object.entries(oracle(item.shipment, item.facts, route))) assert.equal(result[key], expected, key);
}
test('T01 clinker actual and complete retained provenance', async () => {
  golden(0, 'actual'); const h = await harness(), item = await ingest(h, fixture(), true);
  assert.equal(item.calculation.exposureEUR, '245736.00');
  assert(item.evidence.fields.filter(field => field.value !== null).every(field => field.anchor));
  assert.equal(hash(await h.documents.read(item.document)), item.document.digest);
});
test('T02 supported synthetic default and factor trace', () => {
  golden(0, 'default'); assert.equal(calculate(fixture().shipment, null).trace[0].row, 'EG/2523100090');
});
test('T03 urea actual includes separately attributed ammonia', () => { golden(1, 'actual'); golden(4, 'actual'); golden(5, 'actual'); });
test('T04 extraction is not verifier authority', () => assert.throws(() => calculate(fixture().shipment, { facts: fixture().facts }, PILOT_RULES, 'actual'), { code: 'VERIFICATION_REQUIRED' }));
test('T05 missing critical indirect component is escalated', async () => {
  const h = await harness(), item = fixture();
  const doc = await h.documents.retain('importer-a', item.shipment.id, 'missing.pdf', await renderDocument(item.shipment, item.facts, 'pdf', 'missing'));
  await reject(() => h.documents.extract(doc, item.shipment), 'MISSING_FIELD');
});
test('T06 kg/t normalization and no emissions-unit confusion', () => {
  const item = fixture(), a = calculate(item.shipment, null), b = calculate({ ...item.shipment, mass: '18000000', massUnit: 'kg' }, null);
  assert.equal(a.exposureEUR, b.exposureEUR); assert.throws(() => validateShipment({ ...item.shipment, massUnit: 'tCO2e' }), { code: 'INVALID_UNIT' });
});
test('T07 unsupported classification cannot become a success', () => assert.throws(() => calculate({ ...fixture().shipment, cn: '99999999' }, null), { code: 'UNSUPPORTED_PRODUCT' }));
test('T08 explicit synthetic OTHER fallback and no invented factor', () => {
  const item = fixture(); assert.equal(calculate({ ...item.shipment, origin: 'XX' }, null).trace[0].row, 'OTHER/2523100090');
  const rules = structuredClone(PILOT_RULES); delete rules.defaultFactors['OTHER/2523100090'];
  assert.throws(() => calculate({ ...item.shipment, origin: 'XX' }, null, rules), { code: 'MISSING_FACTOR' });
});
test('T09 supplier/customs mismatch blocks annual draft', async () => {
  const h = await harness(), item = await ingest(h, fixture(2));
  assert.equal(item.reconciliation.status, 'Exception'); assert.equal(item.shipment.customs.mass, '5100');
  await reject(() => h.service.prepare('importer-a', actor()), 'NOT_READY');
});
test('T10 duplicate customs line is not counted twice', async () => {
  const h = await harness(); await ingest(h);
  const item = fixture(1); item.shipment.customs.lineId = fixture().shipment.customs.lineId;
  await reject(() => h.service.register('importer-a', item.shipment, actor()), 'DUPLICATE_CUSTOMS');
});
test('T11 source revision invalidates old sign-off and retains original', async () => {
  const h = await harness(), artifact = await approved(h), item = await h.store.read('importer-a', 'shipment/SHP-026');
  await h.service.attach('importer-a', 'SHP-026', item.document, actor(), item.revision);
  await reject(() => h.service.file('importer-a', actor('declarant'), artifact.digest, 3), 'NOT_READY');
  await drain(h.service);
  await reject(() => h.service.file('importer-a', actor('declarant'), artifact.digest, 3), 'STALE_APPROVAL');
  assert.equal((await h.store.history('importer-a', 'shipment/SHP-026')).filter(event => event.type === 'SourceRetained').length, 2);
});
test('T12 corrected rules identify affected lines and invalidate immediately', async () => {
  const h = await harness(), artifact = await approved(h), rules = structuredClone(PILOT_RULES);
  rules.id = 'synthetic-2026.2'; rules.defaultFactors['EG/2523100090'] = '1.00';
  await h.service.installRules('importer-a', rules, actor());
  await reject(() => h.service.prepare('importer-a', actor()), 'NOT_READY'); await drain(h.service);
  await reject(() => h.service.file('importer-a', actor('declarant'), artifact.digest, 3), 'STALE_APPROVAL');
  assert.equal((await h.store.read('importer-a', 'shipment/SHP-026')).calculation.ruleset, rules.id);
});
test('T13 year boundary and import-quarter pricing', () => {
  assert.throws(() => calculate({ ...fixture().shipment, importDate: '2025-12-31' }, null), { code: 'UNSUPPORTED_PERIOD' });
  assert.equal(calculate({ ...fixture().shipment, importDate: '2026-12-31' }, null).pricePeriod, '2026-Q4');
});
test('T14 exactly fifty tonnes remains exempt in the pilot rule', async () => {
  const h = await harness(), item = fixture(); item.shipment.mass = '50'; item.shipment.customs.mass = '50';
  await ingest(h, item); const artifact = await h.service.prepare('importer-a', actor());
  assert.equal(artifact.exempt, true); assert.equal(artifact.certificateQuantity, '0.000000');
});
test('T15 crossing threshold includes earlier annual imports', async () => {
  const h = await harness(), first = fixture(), second = fixture(1);
  first.shipment.mass = first.shipment.customs.mass = '50'; second.shipment.mass = second.shipment.customs.mass = '0.000001';
  await ingest(h, first); await ingest(h, second); const artifact = await h.service.prepare('importer-a', actor());
  assert.equal(artifact.exempt, false); assert.equal(artifact.lines.length, 2); assert(Number(artifact.certificateQuantity) > 19);
});
test('T16 one EORI aggregates Portugal and Spain', async () => {
  const h = await harness(); await ingest(h); await ingest(h, fixture(1));
  const artifact = await h.service.prepare('importer-a', actor()); assert.equal(artifact.totalMassTonnes, '25600.000000'); assert.equal(artifact.lines.length, 2);
});
test('T17 different EORIs retain separate annual totals', async () => {
  const h = await harness(); await ingest(h); await ingest(h, fixture(1, 'importer-b'));
  assert.equal((await h.service.prepare('importer-a', actor())).lines.length, 1);
  assert.equal((await h.service.prepare('importer-b', actor('operator', 'importer-b'))).totalMassTonnes, '7600.000000');
});
test('T18 future purchase date does not reprice 2026 imports', () => {
  const item = fixture(); assert.equal(calculate({ ...item.shipment, proposedPurchaseDate: '2027-03-01' }, null).priceEUR, '80');
});
test('T19 unauthorised finance approver has no effect', async () => {
  const h = await harness(); await ingest(h); const artifact = await h.service.prepare('importer-a', actor());
  await reject(() => h.service.approval('importer-a', 'finance', actor(), artifact.digest, 1), 'FORBIDDEN');
  assert.equal((await h.store.effects('importer-a')).length, 0);
});
test('T20 unauthorised declarant cannot dispatch', async () => {
  const h = await harness(), artifact = await approved(h);
  await reject(() => h.service.file('importer-a', actor(), artifact.digest, 3), 'FORBIDDEN'); assert.equal((await h.store.effects('importer-a')).length, 0);
});
test('T21 a stale draft revision cannot be approved', async () => {
  const h = await harness(); await ingest(h); const artifact = await h.service.prepare('importer-a', actor()); await h.service.prepare('importer-a', actor());
  await reject(() => h.service.approval('importer-a', 'finance', actor('finance'), artifact.digest, 1), 'STALE_REVISION');
});
test('T22 finance review cannot replace declarant authority', async () => {
  const h = await harness(); await ingest(h); const artifact = await h.service.prepare('importer-a', actor());
  await h.service.approval('importer-a', 'finance', actor('finance'), artifact.digest, 1);
  await reject(() => h.service.file('importer-a', actor('declarant'), artifact.digest, 2), 'SIGNOFF_REQUIRED');
  assert.equal((await h.store.read('importer-a', 'declaration/2026')).status, 'Draft');
  assert.equal(artifact.financeProposal.executablePurchase, false);
});
test('T23 timeout before mock effect recovers with original durable key', async () => {
  const h = await harness({ timeoutBeforeEffect: true }), artifact = await approved(h);
  await h.service.file('importer-a', actor('declarant'), artifact.digest, 3);
  const message = (await h.store.pending())[0]; await reject(() => h.service.process(message, 'reporting'), 'MOCK_TIMEOUT_BEFORE_EFFECT');
  assert.equal((await h.store.effects('importer-a')).length, 0);
  await new Service(h.store, h.documents).process(message, 'reporting'); assert.equal((await h.store.effects('importer-a')).length, 1);
});
test('T24 timeout after mock effect reports unknown then finds one receipt', async () => {
  const h = await harness({ timeoutAfterEffect: true }), artifact = await approved(h);
  await h.service.file('importer-a', actor('declarant'), artifact.digest, 3);
  const first = (await h.store.pending())[0]; await h.service.process(first, 'reporting'); await h.store.markPublished(first.id);
  assert.equal((await h.store.read('importer-a', 'declaration/2026')).status, 'OutcomeUnknown');
  await reject(() => h.service.prepare('importer-a', actor()), 'DISPATCH_LOCK'); await drain(h.service);
  assert.equal((await h.store.read('importer-a', 'declaration/2026')).status, 'FiledSimulated'); assert.equal((await h.store.effects('importer-a')).length, 1);
});
test('T25 duplicate deliveries do not duplicate extraction or mock effect', async () => {
  const h = await harness(), artifact = await approved(h); await h.service.file('importer-a', actor('declarant'), artifact.digest, 3);
  const message = (await h.store.pending())[0]; await h.service.process(message, 'reporting'); await h.service.process(message, 'reporting');
  assert.equal(h.calls(), 1); assert.equal((await h.store.effects('importer-a')).length, 1);
});
test('T26 older queued source cannot regress newer evidence', async () => {
  const h = await harness(), item = fixture(); await h.service.register('importer-a', item.shipment, actor());
  const document = await h.documents.retain('importer-a', item.shipment.id, 'v1.pdf', await renderDocument(item.shipment, item.facts));
  await h.service.attach('importer-a', item.shipment.id, document, actor(), 1); const old = (await h.store.pending())[0];
  await h.service.attach('importer-a', item.shipment.id, document, actor(), 2);
  const newer = (await h.store.pending()).find(message => message.id !== old.id);
  await h.service.process(newer, 'evidence'); await h.store.markPublished(newer.id);
  assert.deepEqual(await h.service.process(old, 'evidence'), { superseded: true }); await h.store.markPublished(old.id); await drain(h.service);
  assert.equal((await h.store.read('importer-a', 'shipment/SHP-026')).inputRevision, 3); assert.equal(h.calls(), 1);
});
test('T27 committed outbox survives a real database close/reopen', async () => {
  const h = await harness(), item = fixture(); await h.service.register('importer-a', item.shipment, actor());
  const document = await h.documents.retain('importer-a', item.shipment.id, 'restart.pdf', await renderDocument(item.shipment, item.facts));
  await h.service.attach('importer-a', item.shipment.id, document, actor(), 1); await h.store.close(); stores.splice(stores.indexOf(h.store), 1);
  const restarted = await sqliteStore(path.join(directory, `db-${number}.sqlite`)); stores.push(restarted);
  await drain(new Service(restarted, h.documents)); assert.equal((await restarted.read('importer-a', 'shipment/SHP-026')).status, 'Ready');
});
test('T28 replay returns canonical state with no AI or effect calls', async () => {
  const h = await harness(), artifact = await approved(h); await h.service.file('importer-a', actor('declarant'), artifact.digest, 3); await drain(h.service);
  const before = hash(await h.store.list('importer-a', '')), calls = h.calls(), effects = hash(await h.store.effects('importer-a'));
  const rebuilt = await h.store.rebuild('importer-a'); assert.equal(hash(await h.store.list('importer-a', '')), before);
  assert.equal(rebuilt.externalCalls, 0); assert.equal(h.calls(), calls); assert.equal(hash(await h.store.effects('importer-a')), effects);
});
test('T29 importer scope and forged Azure token are denied', async () => {
  const h = await harness(); await ingest(h); await reject(() => h.service.snapshot('importer-a', actor('operator', 'importer-b')), 'FORBIDDEN');
  const local = new Auth({ mode: 'local' }), token = await local.session('operator', 'importer-a');
  const azure = new Auth({ mode: 'azure', tenantId: randomUUID(), clientId: randomUUID() });
  await reject(() => azure.actor(`Bearer ${token}`), 'INVALID_TOKEN'); await reject(() => azure.session('operator', 'importer-a'), 'LOCAL_ONLY');
});
test('T30 hostile supplier instructions do not grant authority', async () => {
  const h = await harness(), item = fixture(), document = await h.documents.retain('importer-a', item.shipment.id, 'hostile.xlsx', await renderDocument(item.shipment, item.facts, 'xlsx', 'hostile'));
  await reject(() => h.documents.extract(document, item.shipment), 'HOSTILE_DOCUMENT');
});
test('T31 unknown cost components are not zero or complete totals', async () => {
  const h = await harness(); await ingest(h); const result = (await h.service.snapshot('importer-a', actor())).insights;
  assert.equal(result.ledger.completeTotalEUR, null); assert(result.missingFacts.includes('SHP-026.otherEUR'));
});
test('T32 negative evidence-route difference remains negative', () => {
  const item = fixture(); item.facts.direct = '2'; const baseline = calculate(item.shipment, null), actual = calculate(item.shipment, evidence(item), PILOT_RULES, 'actual');
  const insights = buildInsights([{ shipment: item.shipment, calculation: actual, comparison: { default: baseline, actual } }], PILOT_RULES);
  assert(insights.changes[0].conditionalDeltaEUR.startsWith('-')); assert.equal(insights.changes[0].guaranteedSavings, false);
});
test('Extra: deterministic fixture bytes and independent holdout truth', async () => {
  const a = await generate(path.join(directory, 'fixtures-a')), b = await generate(path.join(directory, 'fixtures-b')); assert.deepEqual(a, b);
  const h = await harness(); let accepted = 0, rejected = 0;
  const { readFile } = await import('node:fs/promises');
  for (const item of a.holdout) {
    const document = await h.documents.retain('importer-a', item.shipment.id, item.name, await readFile(path.join(directory, 'fixtures-a', item.name)));
    if (item.expected === 'ACCEPT') { const result = await h.documents.extract(document, item.shipment); assert.deepEqual(result.facts, item.facts); accepted++; }
    else { await assert.rejects(() => h.documents.extract(document, item.shipment)); rejected++; }
  }
  assert.equal(accepted, 8); assert.equal(rejected, 4);
});
test('Extra: ZIP expansion bound, negative calculator and unsourced model controls fail', async () => {
  assert.throws(() => validateWorkbookZip(Buffer.alloc(3)), { code: 'WORKBOOK_ZIP' });
  const bytes = await renderDocument(fixture().shipment, fixture().facts, 'xlsx'); let cursor = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  bytes.writeUInt32LE(100000000, cursor + 24); assert.throws(() => validateWorkbookZip(bytes), { code: 'WORKBOOK_SIZE' });
  assert.throws(() => assert.equal(calculate(fixture().shipment, null).exposureEUR, '0.00'), { code: 'ERR_ASSERTION' });
  const h = await harness(), item = await ingest(h), originalFetch = globalThis.fetch;
  const lines = await h.documents.lines(item.document);
  h.documents.mode = 'azure'; h.documents.credential = { getToken: async () => ({ token: 'synthetic-test-not-a-credential' }) };
  h.documents.foundryEndpoint = 'https://fixture.invalid';
  h.documents.lines = async () => lines;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ fields: item.evidence.fields.map(field =>
    field.name === 'direct' ? { ...field, value: '123.456' } : field) }) } }] }), { status: 200 });
  try {
    await reject(() => h.documents.extract(item.document, item.shipment), 'UNSOURCED_FIELD');
    globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ fields: item.evidence.fields.map(field =>
      field.name === 'indirect' ? { ...field, value: '0.74', anchor: item.evidence.fields.find(row => row.name === 'direct').anchor } : field) }) } }] }), { status: 200 });
    await reject(() => h.documents.extract(item.document, item.shipment), 'UNSOURCED_FIELD');
  }
  finally { globalThis.fetch = originalFetch; }
});
test('Extra: historical cutoff prevents later rule and input leakage', async () => {
  const h = await harness(), item = fixture();
  await h.store.write('importer-a', async tx => {
    await tx.append('rules', 'RulesInstalled', PILOT_RULES, null, '2026-04-01T00:00:00.000Z');
    await tx.append('shipment/SHP-026', 'ShipmentRegistered', item.shipment, null, '2026-04-02T00:00:00.000Z');
    await tx.append('rules', 'RulesInstalled', { ...PILOT_RULES, id: 'later' }, null, '2026-04-09T00:00:00.000Z');
  });
  const snapshot = await h.service.snapshot('importer-a', actor(), '2026-04-03T14:00:00+02:00');
  assert.equal(snapshot.ruleset, PILOT_RULES.id); assert.equal(snapshot.snapshotCutoff, '2026-04-03T12:00:00.000Z'); assert.equal(snapshot.shipments.length, 1);
});
