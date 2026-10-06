export class StageProbe {
  constructor(renderer, { gpu = true } = {}) {
    this.renderer = renderer;
    this.gl = renderer.getContext();
    this.ext = gpu ? this.gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
    this.gpuRequested = gpu;
    this.records = [];
    this.frames = [];
    this.pending = [];
    this.active = null;
    this.stats = { gpuRequested: gpu, supported: gpu ? Boolean(this.ext) : null, created: 0, deleted: 0, disjointPolls: 0, skipped: 0, evicted: 0, pollCpuMs: 0, disposed: false };
    this.originalRender = renderer.render;
    renderer.render = (...args) => {
      const result = this.originalRender.apply(renderer, args);
      if (this.active) {
        this.active.renderInvocations++;
        this.active.calls += renderer.info.render.calls;
        this.active.triangles += renderer.info.render.triangles;
        const target = renderer.getRenderTarget();
        this.active.targets.push(target ? [target.width, target.height] : null);
      }
      return result;
    };
  }
  remove(item, status) {
    this.gl.deleteQuery(item.query);
    this.stats.deleted++;
    if (status) { item.record.gpuStatus = status; delete item.record.gpuMs; }
  }
  poll() {
    if (!this.ext || !this.pending.length) return;
    const started = performance.now(), gl = this.gl;
    if (gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
      this.stats.disjointPolls++;
      for (const item of this.pending) this.remove(item, 'DISJOINT');
      this.pending = [];
    } else {
      const ready = [], waiting = [];
      for (const item of this.pending) {
        if (gl.getQueryParameter(item.query, gl.QUERY_RESULT_AVAILABLE)) ready.push(item);
        else waiting.push(item);
      }
      for (const item of ready) {
        const nanoseconds = gl.getQueryParameter(item.query, gl.QUERY_RESULT);
        if (!Number.isFinite(nanoseconds) || nanoseconds < 0) throw new Error('Invalid GPU elapsed query result');
        item.record.gpuMs = nanoseconds / 1e6;
        item.record.gpuStatus = 'RESOLVED';
      }
      const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
      if (disjoint) this.stats.disjointPolls++;
      for (const item of ready) this.remove(item, disjoint ? 'DISJOINT' : null);
      if (disjoint) for (const item of waiting) this.remove(item, 'DISJOINT');
      this.pending = disjoint ? [] : waiting;
    }
    this.stats.pollCpuMs += performance.now() - started;
  }
  beginFrame(at, time) {
    this.frame = { at, time, started: performance.now() };
    this.poll();
  }
  endFrame() {
    this.frames.push({ at: this.frame.at, time: this.frame.time, cpuMs: performance.now() - this.frame.started });
    if (this.frames.length > 1500) this.frames.shift();
  }
  measure(stage, metadata, operation, gpu = false) {
    if (this.active) throw new Error('Nested stage measurement');
    const record = { at: this.frame.at, time: this.frame.time, stage, ...metadata, calls: 0, triangles: 0, renderInvocations: 0, targets: [],
      gpuStatus: gpu ? (this.gpuRequested ? (this.ext ? 'PENDING' : 'UNSUPPORTED') : 'DISABLED') : 'NOT_APPLICABLE' };
    let query = null;
    if (gpu && this.ext && this.pending.length < 24) {
      query = this.gl.createQuery();
      if (!query) throw new Error('GPU query allocation failed');
      this.stats.created++;
      this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
    } else if (gpu && this.ext) { record.gpuStatus = 'BACKLOG_SKIPPED'; this.stats.skipped++; }
    this.active = record;
    const started = performance.now();
    try { return operation(); }
    catch (error) { record.failed = true; throw error; }
    finally {
      record.cpuMs = performance.now() - started;
      this.active = null;
      if (query) {
        this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
        this.pending.push({ query, record });
      }
      this.records.push(record);
      if (this.records.length > 12000) { this.records.shift(); this.stats.evicted++; }
    }
  }
  snapshot() {
    return { ...this.stats, pending: this.pending.length, records: this.records, frames: this.frames };
  }
  dispose() {
    if (this.stats.disposed) return;
    if (this.active) throw new Error('Cannot dispose active stage measurement');
    this.poll();
    for (const item of this.pending) this.remove(item, 'DISPOSED_UNRESOLVED');
    this.pending = [];
    this.renderer.render = this.originalRender;
    this.stats.disposed = true;
  }
}
