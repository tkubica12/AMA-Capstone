import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { sqliteStore } from '../../apps/cbam-backend/src/store.mjs';
import { calculate, hash } from '../../apps/cbam-backend/src/domain.mjs';
import { fixture } from '../../tests/fixtures/cbam/generate.mjs';

export async function load(destination) {
  await mkdir(destination, { recursive: true });
  const store = await sqliteStore(path.join(destination, `load-${Date.now()}.sqlite`));
  const latencies = [], start = performance.now();
  try {
    for (let index = 0; index < 10000; index++) {
      const item = fixture(index % 6), id = `SHP-${100000 + index}`, stream = `shipment/${id}`;
      item.shipment.id = id; item.shipment.customs = { ...item.shipment.customs, id, mass: item.shipment.mass };
      const result = calculate(item.shipment, null);
      const apply = async tx => {
        await tx.append(stream, 'ShipmentRegistered', item.shipment);
        await tx.append(stream, 'SourceRetained', { digest: hash(id), qualifier: 'Load fixture; source I/O not exercised.' });
        await tx.append(stream, 'EvidenceExtracted', { facts: item.facts });
        await tx.append(stream, 'CalculationCompleted', { calculation: result, comparison: null, reconciliation: { status: 'Matched' } });
        await tx.append(stream, 'CustomsCorrected', item.shipment.customs);
        await tx.append(stream, 'EvidenceExtracted', { facts: item.facts });
        await tx.append(stream, 'VerificationAttached', { facts: item.facts, qualification: 'Synthetic load event, not real verification.' });
        await tx.append(stream, 'CalculationCompleted', { calculation: result, comparison: null, reconciliation: { status: 'Matched' } });
        await tx.append(stream, 'SupplierClarificationRequested', { mock: true });
        await tx.append(stream, 'SupplierClarificationRequested', { mock: true, revision: 2 });
      };
      const delivery = { consumer: 'load', id: `${String(index).padStart(8, '0')}-0000-0000-0000-000000000000` };
      const before = performance.now(); await store.write('load', apply, delivery);
      latencies.push(performance.now() - before);
      await store.write('load', () => { throw new Error('Duplicate delivery must not run the command.'); }, delivery);
    }
    const writeMilliseconds = performance.now() - start, before = hash(await store.list('load', ''));
    const replayStart = performance.now(), replay = await store.rebuild('load'), after = hash(await store.list('load', ''));
    assert.equal(before, after); assert.equal(replay.events, 100000); assert.equal(replay.streams, 10000);
    latencies.sort((a, b) => a - b);
    const report = { status: 'PASS', environment: 'Local SQLite on the current machine; not an Azure SQL throughput result',
      shipments: 10000, uniqueEvents: 100000, duplicateDeliveries: 10000, writeMilliseconds,
      eventsPerSecond: 100000 / (writeMilliseconds / 1000), p95ShipmentTransactionMilliseconds: latencies[9500],
      replayMilliseconds: performance.now() - replayStart, lostEvents: 0, duplicateEffects: 0, paidCalls: 0,
      beforeHash: before, afterHash: after, scope: 'Event store, fixed fold, deterministic calculation and replay; source parsing and broker I/O are excluded.' };
    await writeFile(path.join(destination, 'load.json'), JSON.stringify(report, null, 2) + '\n');
    return report;
  } finally { await store.close(); }
}
if (process.argv[1]?.endsWith('load.mjs')) console.log(JSON.stringify(await load(path.resolve(process.argv[2]))));
