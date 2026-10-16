import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { hash } from '../../apps/cbam-backend/src/domain.mjs';
import { oracle } from '../../tests/fixtures/cbam/generate.mjs';

export async function journey(base, fixtureRoot, destination, suppliedToken = null, { resumeRejected = false } = {}) {
  await mkdir(destination, { recursive: true });
  const manifest = JSON.parse(await readFile(path.join(fixtureRoot, 'manifest.json'), 'utf8'));
  let token = suppliedToken;
  const timings = [], checkpoints = [];
  const request = async (route, value, status = 200, raw = false) => {
    const start = performance.now();
    const response = await fetch(`${base}/api${route}`, { method: value === undefined ? 'GET' : 'POST',
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(value === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: value === undefined ? undefined : JSON.stringify(value), signal: AbortSignal.timeout(120000) });
    timings.push({ route, status: response.status, milliseconds: performance.now() - start });
    const result = raw ? Buffer.from(await response.arrayBuffer()) : await response.json();
    assert.equal(response.status, status, `${route}: ${raw ? 'raw' : JSON.stringify(result)}`);
    return result;
  };
  const config = await request('/config');
  if (config.mode === 'local') token = (await request('/local-session', { role: 'operator', importer: 'importer-a' })).token;
  else assert(token, 'Azure proof requires an actual Entra token; no mock login is permitted.');
  const wait = async predicate => {
    for (let attempt = 0; attempt < 180; attempt++) {
      const snapshot = await request('/portfolio');
      if (predicate(snapshot)) return snapshot;
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    throw new Error('The bounded asynchronous workflow did not reach its required state.');
  };
  const upload = async (id, name, action = 'document') => {
    const item = (await request('/portfolio')).shipments.find(row => row.shipment.id === id);
    return request(`/shipments/${id}/${action}`, { name, revision: item.revision, base64: (await readFile(path.join(fixtureRoot, name))).toString('base64') }, 202);
  };
  const me = await request('/me'); assert(me.roles.includes('importer-a.operator'));
  await request('/portfolio?importer=importer-b', undefined, 403);
  if (resumeRejected) {
    assert.equal(config.mode, 'azure');
    assert.equal((await request('/operations')).effects, 0, 'Do not restart a journey with an existing effect.');
    const prior = await request('/portfolio');
    assert.equal(prior.shipments.length, 6);
    assert(prior.shipments.every(item => item.status === 'NeedsReview' && item.exception?.code === 'UNSOURCED_FIELD'),
      'This repair path is restricted to the evidenced anchor-format rejection.');
  }
  for (const item of manifest.demo) {
    const registered = await request('/shipments', item.shipment, 201);
    if (!registered.duplicate) {
      await upload(item.shipment.id, item.customs, 'customs-document');
      await upload(item.shipment.id, item.source);
    } else if (resumeRejected) await upload(item.shipment.id, item.source);
  }
  let snapshot = await wait(value => value.shipments.length === 6 && value.shipments.every(item => ['Ready', 'NeedsReview'].includes(item.status)));
  const bad = snapshot.shipments.find(item => item.shipment.id === 'SHP-034');
  assert.equal(bad.status, 'NeedsReview'); assert.equal(bad.exception.code, 'MISSING_FIELD');
  await request('/declaration/prepare', {}, 422);
  const sourceBytes = await request('/shipments/SHP-026/source', undefined, 200, true);
  assert.equal(hash(sourceBytes), manifest.files.find(item => item.name === 'SHP-026.pdf').sha256);
  await upload('SHP-034', 'SHP-034-clean.xlsx');
  snapshot = await wait(value => value.shipments.find(item => item.shipment.id === 'SHP-034').reconciliation?.status === 'Exception');
  const correction = snapshot.shipments.find(item => item.shipment.id === 'SHP-034');
  await request('/shipments/SHP-034/customs', { revision: correction.revision, customs: { ...correction.shipment.customs, mass: '5200', revision: 2, sourceKind: 'Manual synthetic correction' } }, 202);
  snapshot = await wait(value => value.shipments.every(item => item.status === 'Ready'));
  for (const item of snapshot.shipments) {
    const fixture = manifest.demo.find(row => row.shipment.id === item.shipment.id);
    for (const [key, expected] of Object.entries(oracle(fixture.shipment, fixture.facts, 'default'))) assert.equal(item.calculation[key], expected, `${item.shipment.id}.${key}`);
    await request(`/shipments/${item.shipment.id}/verification`, { revision: item.revision }, 202);
  }
  snapshot = await wait(value => value.shipments.every(item => item.status === 'Ready' && item.evidence.verification));
  for (const item of snapshot.shipments) {
    const fixture = manifest.demo.find(row => row.shipment.id === item.shipment.id);
    for (const [key, expected] of Object.entries(oracle(fixture.shipment, fixture.facts, 'actual'))) assert.equal(item.calculation[key], expected, `${item.shipment.id}.${key}`);
    for (const [key, expected] of Object.entries(fixture.facts)) assert.deepEqual(item.evidence.facts[key], expected, `${item.shipment.id}.extracted.${key}`);
  }
  const artifact = await request('/declaration/prepare', {}, 201); assert.equal(artifact.lines.length, 6);
  snapshot = await request('/portfolio');
  await request('/declaration/file', { digest: artifact.digest, revision: snapshot.declaration.revision }, config.mode === 'local' ? 403 : 422);
  if (config.mode === 'local') {
    await request('/declaration/finance', { digest: artifact.digest, revision: snapshot.declaration.revision }, 403);
    token = (await request('/local-session', { role: 'finance', importer: 'importer-a' })).token;
  }
  await request('/declaration/finance', { digest: artifact.digest, revision: snapshot.declaration.revision }, 202);
  snapshot = await request('/portfolio');
  if (config.mode === 'local') token = (await request('/local-session', { role: 'declarant', importer: 'importer-a' })).token;
  await request('/declaration/approve', { digest: artifact.digest, revision: snapshot.declaration.revision }, 202);
  snapshot = await request('/portfolio');
  await request('/pilot/fault', { fault: 'after-effect', revision: snapshot.declaration.revision }, 202);
  snapshot = await request('/portfolio');
  await request('/declaration/file', { digest: artifact.digest, revision: snapshot.declaration.revision }, 202);
  snapshot = await wait(value => value.declaration?.status === 'FiledSimulated');
  assert(snapshot.declaration.receipt.id.startsWith('SIMULATED-'));
  const trace = await request('/shipments/SHP-026/trace');
  assert(trace.some(event => event.type === 'VerificationAttached'));
  const before = await request('/operations'), canonicalState = hash(snapshot.shipments);
  const replay = await request('/pilot/rebuild', {}); assert.equal(replay.externalCalls, 0);
  const after = await request('/operations'), replayed = await request('/portfolio');
  assert.equal(hash(replayed.shipments), canonicalState); assert.equal(before.paidOperations, after.paidOperations);
  assert.equal(before.effects, 1); assert.equal(after.effects, 1);
  assert.equal(snapshot.insights.ledger.completeTotalEUR, null);
  const pack = await request('/evidence-pack');
  await writeFile(path.join(destination, 'evidence-pack.json'), JSON.stringify(pack, null, 2) + '\n');
  const latencies = timings.map(item => item.milliseconds).sort((a, b) => a - b);
  const report = { status: 'PASS', mode: config.mode, base, fixtureManifestHash: hash(manifest), actorKind: me.kind,
    imports: 6, sourcesReadBack: 1, actualComparisons: 6, effectCount: after.effects, paidOperations: after.paidOperations,
    replay, checkpoints, requests: timings.length, p95HTTPMilliseconds: latencies[Math.floor(latencies.length * .95)],
    qualification: 'Synthetic business pilot; local mode is not Azure proof. HTTP p95 is not full workflow latency.', timings };
  await writeFile(path.join(destination, 'journey.json'), JSON.stringify(report, null, 2) + '\n');
  return report;
}
if (process.argv[1]?.endsWith('journey.mjs')) {
  const result = await journey(process.argv[2], path.resolve(process.argv[3]), path.resolve(process.argv[4]), process.env.CBAM_TOKEN,
    { resumeRejected: process.argv.includes('--resume-rejected') });
  console.log(JSON.stringify({ ...result, timings: undefined }));
}
