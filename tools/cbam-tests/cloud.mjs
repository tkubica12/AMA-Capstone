import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hash } from '../../apps/cbam-backend/src/domain.mjs';

export async function cloudProof(base, fixtureRoot, destination, token) {
  assert(token, 'An actual delegated Entra token is required.');
  await mkdir(destination, { recursive: true });
  const save = (name, value) => writeFile(path.join(destination, name), JSON.stringify(value, null, 2) + '\n');
  const request = async (route, value, expected = 200) => {
    const response = await fetch(`${base}/api${route}`, {
      method: value === undefined ? 'GET' : 'POST',
      headers: { Authorization: `Bearer ${token}`, ...(value === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: value === undefined ? undefined : JSON.stringify(value), signal: AbortSignal.timeout(120000),
    });
    const result = await response.json();
    assert.equal(response.status, expected, `${route}: ${JSON.stringify(result)}`);
    return result;
  };
  assert.equal((await request('/config')).mode, 'azure', 'Local mode cannot satisfy cloud proof.');
  const before = await request('/operations');
  const snapshotBefore = await request('/portfolio');
  assert.equal(before.effects, 1, 'Run the verified fresh cloud journey before this driver.');
  assert.equal(snapshotBefore.declaration.status, 'FiledSimulated');
  const load = await request('/pilot/load', { count: 200 }, 202);
  await save('cloud-load-start.json', { ...load, operationsBefore: before });
  let measured;
  for (let attempt = 0; attempt < 240; attempt++) {
    measured = await request(`/pilot/load-status?id=${load.id}`);
    await save('cloud-load-progress.json', measured);
    if (measured.calculated === 200 && measured.projected === 200) break;
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  assert.equal(measured.calculated, 200, 'Every original calculation delivery must reach its inbox.');
  assert.equal(measured.projected, 200, 'Every unique calculation must reach the reporting inbox.');
  assert.equal(measured.samples.length, 200, 'Duplicate deliveries must not create a second calculation.');
  assert(measured.samples.every(item => Number.isFinite(item.brokerAgeMilliseconds)), 'Actual broker enqueue timestamps are required.');
  const afterLoad = await request('/operations');
  assert.equal(afterLoad.paidOperations, before.paidOperations);
  assert.equal(afterLoad.effects, before.effects);
  const elapsed = Math.max(...measured.samples.map(item => item.endToEndMilliseconds));
  const p95 = values => [...values].sort((a, b) => a - b)[Math.floor(values.length * .95)];
  const loadReport = { status: 'PASS', ...measured, elapsedMilliseconds: elapsed,
    throughputCalculationsPerSecond: 200000 / elapsed,
    p95EndToEndMilliseconds: p95(measured.samples.map(item => item.endToEndMilliseconds)),
    p95BrokerAgeMilliseconds: p95(measured.samples.map(item => item.brokerAgeMilliseconds)),
    operationsBefore: before, operationsAfter: afterLoad,
    qualification: '200 calculations and projections through real Azure SQL and Service Bus, one replica per pool. Latencies end at the calculation event known-at timestamp, not projection/UI completion. Not document/OCR throughput or production capacity.' };
  await save('cloud-load.json', loadReport);

  const manifest = JSON.parse(await readFile(path.join(fixtureRoot, 'manifest.json'), 'utf8'));
  const results = [];
  for (const fixture of manifest.holdout) {
    const shipment = structuredClone(fixture.shipment);
    shipment.customs = { ...shipment.customs, id: shipment.id, mass: shipment.mass, lineId: `HOLDOUT-${shipment.id}` };
    const registered = await request('/shipments', shipment, 201);
    assert(!registered.duplicate, 'Holdout proof requires a fresh held-out identifier; do not reset paid counters to rerun.');
    const bytes = await readFile(path.join(fixtureRoot, fixture.name));
    await request(`/shipments/${shipment.id}/document`, { name: fixture.name, revision: 1, base64: bytes.toString('base64') }, 202);
    let item;
    for (let attempt = 0; attempt < 120; attempt++) {
      item = (await request('/portfolio')).shipments.find(row => row.shipment.id === shipment.id);
      if (['Ready', 'NeedsReview'].includes(item.status)) break;
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    assert(['Ready', 'NeedsReview'].includes(item.status), `Holdout ${fixture.name} did not finish.`);
    const comparisons = Object.entries(fixture.facts).map(([field, expected]) => ({
      field, expected, actual: item.evidence?.facts[field] ?? null,
      matches: JSON.stringify(item.evidence?.facts[field]) === JSON.stringify(expected),
    }));
    const provenance = item.evidence?.fields.filter(field => field.value !== null) ?? [];
    const exact = item.status === 'Ready' && comparisons.every(field => field.matches) &&
      provenance.length > 0 && provenance.every(field => typeof field.anchor === 'string') && item.evidence.documentHash === hash(bytes);
    const detected = item.status === 'NeedsReview' &&
      ['MISSING_FIELD', 'EVIDENCE_PERIOD', 'SOURCE_MISMATCH', 'HOSTILE_DOCUMENT', 'UNSOURCED_FIELD'].includes(item.exception?.code);
    const result = { name: fixture.name, expected: fixture.expected, status: item.status, exact, detected,
      exception: item.exception ?? null, comparisons, provenance, usage: item.evidence?.usage ?? null, modelIdentity: item.evidence?.modelIdentity ?? null };
    results.push(result);
    await save('cloud-holdout-progress.json', results);
    assert(item.status !== 'Ready' || exact, 'An accepted holdout cannot contain a critical error.');
    if (fixture.expected === 'REVIEW') assert(detected, `Bad holdout ${fixture.name} must fail for an evidence reason, not a platform failure.`);
  }
  const acceptedClean = results.filter(item => item.expected === 'ACCEPT' && item.exact).length;
  const detectedBad = results.filter(item => item.expected === 'REVIEW' && item.detected).length;
  assert(acceptedClean >= 6, 'The fixed release gate requires at least six of eight clean holdouts.');
  assert.equal(detectedBad, 4);
  const after = await request('/operations');
  assert(after.paidOperations <= 60);
  assert.equal(after.effects, 1);
  const report = { status: 'PASS', acceptedClean, cleanCount: 8, detectedBad, badCount: 4, results,
    operations: after, humanAcceptance: 'NOT_GRANTED', actualBilledCostEUR: null };
  await save('cloud-holdout.json', report);
  await save('final-cloud-evidence-pack.json', await request('/evidence-pack'));
  return { load: loadReport, holdout: report };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await cloudProof(process.argv[2], path.resolve(process.argv[3]), path.resolve(process.argv[4]), process.env.CBAM_TOKEN);
  console.log(JSON.stringify({ status: 'PASS', calculations: result.load.calculated, projected: result.load.projected,
    acceptedClean: result.holdout.acceptedClean, detectedBad: result.holdout.detectedBad, paidOperations: result.holdout.operations.paidOperations }));
}
