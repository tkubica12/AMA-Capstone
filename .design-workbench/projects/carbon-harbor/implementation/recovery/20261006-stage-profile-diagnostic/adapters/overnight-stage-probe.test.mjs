import test from 'node:test';
import assert from 'node:assert/strict';
import { StageProbe } from './overnight-stage-probe.mjs';

function fixture(supported = true, options) {
  let disjoint = false, available = false;
  const live = new Set(), ext = { GPU_DISJOINT_EXT: 1, TIME_ELAPSED_EXT: 2 };
  const gl = {
    QUERY_RESULT_AVAILABLE: 3, QUERY_RESULT: 4,
    getExtension: () => supported ? ext : null,
    getParameter: () => disjoint,
    createQuery() { const query = {}; live.add(query); return query; },
    deleteQuery(query) { assert.ok(live.delete(query)); },
    beginQuery() {}, endQuery() {},
    getQueryParameter(query, key) {
      assert.ok(live.has(query));
      if (key === 3) return available;
      assert.ok(available, 'Never read an unavailable result');
      return 2500000;
    },
  };
  const renderer = { getContext: () => gl, info: { render: { calls: 4, triangles: 80 } }, render() {}, getRenderTarget: () => null };
  const original = renderer.render, probe = new StageProbe(renderer, options);
  probe.beginFrame(100, 1);
  return { probe, renderer, live, original, available: value => { available = value; }, disjoint: value => { disjoint = value; } };
}
test('queries remain nonblocking, resolve in milliseconds and release once', () => {
  const f = fixture();
  f.probe.measure('main', {}, () => f.renderer.render(), true);
  f.probe.poll(); assert.equal(f.probe.pending.length, 1);
  f.available(true); f.probe.poll();
  assert.equal(f.probe.records[0].gpuMs, 2.5);
  assert.equal(f.probe.records[0].calls, 4);
  f.probe.dispose(); f.probe.dispose();
  assert.equal(f.live.size, 0); assert.equal(f.renderer.render, f.original);
});
test('disjoint intervals are invalidated and outstanding queries bounded', () => {
  const f = fixture();
  for (let index = 0; index < 30; index++) f.probe.measure('main', {}, () => {}, true);
  assert.equal(f.live.size, 24); assert.equal(f.probe.stats.skipped, 6);
  f.disjoint(true); f.probe.poll();
  assert.equal(f.live.size, 0);
  assert.ok(f.probe.records.slice(0, 24).every(record => record.gpuStatus === 'DISJOINT' && record.gpuMs === undefined));
  f.probe.dispose();
});
test('unsupported timer is explicit, exceptions propagate, disposal cancels pending work', () => {
  const unsupported = fixture(false);
  unsupported.probe.measure('main', {}, () => {}, true);
  assert.equal(unsupported.probe.records[0].gpuStatus, 'UNSUPPORTED');
  unsupported.probe.dispose();
  const f = fixture();
  assert.throws(() => f.probe.measure('main', {}, () => { throw new Error('render failed'); }, true), /render failed/);
  assert.equal(f.probe.records[0].failed, true);
  f.probe.dispose(); assert.equal(f.live.size, 0);
  assert.equal(f.probe.records[0].gpuStatus, 'DISPOSED_UNRESOLVED');
});
test('CPU-only observer does not issue GPU queries or report support as absent', () => {
  const f = fixture(true, { gpu: false });
  f.probe.measure('main', {}, () => f.renderer.render(), true);
  assert.equal(f.probe.records[0].gpuStatus, 'DISABLED');
  assert.equal(f.probe.stats.supported, null); assert.equal(f.probe.stats.created, 0);
  f.probe.dispose();
});
