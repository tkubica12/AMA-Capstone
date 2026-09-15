function requireValue(condition, message) {
  if (!condition) throw Object.assign(new Error(message), { code: 'CAPTURE_SCENARIO_CONFLICT' });
}
function viewport(value, fallback) {
  const size = value === undefined ? fallback : Array.isArray(value) ? { width: value[0], height: value[1] } : value;
  requireValue(size && [size.width, size.height].every(n => Number.isInteger(n) && n >= 320 && n <= 8192) &&
    size.width * size.height <= 16_777_216, 'Scenario viewport must have bounded positive pixel dimensions');
  return { width: size.width, height: size.height };
}

// Supplement the frozen baseline; never replace its camera/size with a similarly named scenario.
export function scenarioCapturePlan(scenarios, baseline) {
  const entries = Array.isArray(scenarios) ? scenarios : scenarios?.frames ?? [];
  const frames = entries.filter(item => item?.camera && item.kind !== 'held-out' && (item.viewport !== undefined || item.captureViewport !== undefined)).map(item => {
    requireValue(/^[a-z0-9-]{1,64}$/.test(item.id), 'Scenario capture needs a safe ID');
    const css = viewport(item.viewport, baseline), pixels = viewport(item.captureViewport, css);
    const scale = pixels.width / css.width;
    requireValue(scale >= 1 && scale <= 4 && scale === pixels.height / css.height, 'captureViewport must uniformly scale viewport without changing composition');
    const camera = { ...structuredClone(item.camera), zoom: item.camera.zoom ?? 1 };
    requireValue(camera.position?.length === 3 && camera.target?.length === 3 &&
      [...camera.position, ...camera.target, camera.zoom].every(Number.isFinite) && camera.zoom >= .65 && camera.zoom <= 4 &&
      Number.isFinite(item.time) && item.time >= 0, 'Scenario capture requires a valid deterministic camera/time');
    return { id: item.id, viewport: css, captureViewport: pixels, camera, time: item.time, selectedId: item.selectedId ?? null };
  });
  requireValue(new Set(frames.map(frame => frame.id)).size === frames.length, 'Scenario capture IDs must be unique');
  return frames;
}
