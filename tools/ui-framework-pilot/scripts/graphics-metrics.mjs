import assert from 'node:assert/strict';

export function intervalSummary(intervals) {
  assert(Array.isArray(intervals) && intervals.length > 0, 'Timing samples are required');
  assert(intervals.every(value => Number.isFinite(value) && value >= 0), 'Timing samples must be finite and nonnegative');
  const sorted = [...intervals].sort((a, b) => a - b);
  const totalMs = intervals.reduce((sum, value) => sum + value, 0);
  return { count: intervals.length, totalMs, meanMs: totalMs / intervals.length, p95Ms: sorted[Math.ceil(sorted.length * .95) - 1], maxMs: sorted.at(-1), minMs: sorted[0] };
}

export function classifyGraphics(gl) {
  if (!gl.unmaskedRenderer || !gl.unmaskedVendor) return { classification: 'UNKNOWN', reason: 'Unmasked renderer/vendor are unavailable; hardware is not established.' };
  const identity = `${gl.unmaskedVendor} ${gl.unmaskedRenderer}`;
  if (/swiftshader|llvmpipe|softpipe|lavapipe|\bwarp\b|software|basic render|gdi generic/i.test(identity)) {
    return { classification: 'SOFTWARE_FALLBACK', reason: 'The reported GL identity explicitly identifies software rendering.' };
  }
  if (/\b(intel|nvidia|amd|ati|apple|qualcomm|adreno|mali)\b/i.test(identity)) {
    return { classification: 'HARDWARE_REPORTED', reason: 'The browser reports a recognized hardware renderer. This is not a performance pass or an independent hardware attestation.' };
  }
  return { classification: 'UNKNOWN', reason: 'Renderer identity is recorded but cannot be confidently classified as hardware.' };
}

export function summarizeObservation(raw) {
  const elapsedMs = raw.endedAtMs - raw.startedAtMs;
  assert(elapsedMs > 0 && raw.rafTimestampsMs.length >= 2, 'A nonempty elapsed observation is required');
  const rafIntervals = raw.rafTimestampsMs.slice(1).map((time, index) => time - raw.rafTimestampsMs[index]);
  const raf = intervalSummary(rafIntervals);
  assert(raf.totalMs > 0, 'RAF timestamps must advance');
  const renderedFrames = raw.after.frameCount - raw.before.frameCount;
  assert(Number.isInteger(renderedFrames) && renderedFrames > 0, 'RAF activity without actual application rendering is not motion evidence');
  const animationFrames = raw.after.render.animationFrameCount - raw.before.render.animationFrameCount;
  assert(Number.isInteger(animationFrames) && animationFrames > 0 && animationFrames <= renderedFrames, 'Actual animation-frame counter is required');
  assert(raw.applicationSamples.length > 0, 'Application render timing instrumentation is required');
  const markers = raw.before.markers.map(before => {
    const after = raw.after.markers.find(item => item.id === before.id);
    assert(after, `Marker disappeared during observation: ${before.id}`);
    return { id: before.id, worldDisplacement: Math.hypot(...after.world.map((value, index) => value - before.world[index])), screenDisplacement: Math.hypot(after.x - before.x, after.y - before.y), visibleAtBothEndpoints: before.visible && after.visible };
  });
  assert(markers.some(marker => marker.visibleAtBothEndpoints && marker.screenDisplacement > 0), 'No visible marker movement was observed');
  return {
    elapsedMs, renderedFrames, animationFrames, nonAnimationRenders: renderedFrames - animationFrames, applicationFps: renderedFrames * 1000 / elapsedMs,
    raf: { ...raf, fps: raf.count * 1000 / raf.totalMs },
    applicationIntervals: intervalSummary(raw.applicationSamples.map(sample => sample.intervalMs)),
    applicationRenderCpu: intervalSummary(raw.applicationSamples.map(sample => sample.renderMs)),
    applicationHistoryTruncated: raw.applicationSamples.length < animationFrames,
    labelLayoutDelta: raw.after.render.labelLayoutPasses - raw.before.render.labelLayoutPasses,
    boundsProjectionDelta: raw.after.render.boundsProjectionPasses - raw.before.render.boundsProjectionPasses,
    simulationElapsedMs: (raw.after.time - raw.before.time) * 1000, markers,
  };
}
