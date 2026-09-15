import assert from 'node:assert/strict';

export async function disposeFrameworkPage(page) {
  const idle = await page.evaluate(() => {
    window.cityFramework.pause();
    const state = window.cityFramework.getState();
    return { frameCount: state.frameCount, ...state.lifecycle };
  });
  await page.waitForTimeout(150);
  const stopped = await page.evaluate(() => {
    const state = window.cityFramework.getState();
    return { frameCount: state.frameCount, ...state.lifecycle };
  });
  assert.equal(stopped.animationScheduled, false, 'Paused framework must not keep an idle RAF chain alive');
  assert.equal(stopped.animationCallbacks, idle.animationCallbacks, 'Paused framework still receives animation callbacks');
  assert.equal(stopped.frameCount, idle.frameCount, 'Paused framework still renders without input');
  const released = await page.evaluate(() => {
    const proof = window.__motionProof;
    if (proof) { proof.canvas.width = 0; proof.canvas.height = 0; delete window.__motionProof; }
    window.cityFramework.dispose();
    const state = window.cityFramework.getState();
    return { frameCount: state.frameCount, ...state.lifecycle };
  });
  await page.waitForTimeout(100);
  const after = await page.evaluate(() => {
    window.cityFramework.dispose();
    const state = window.cityFramework.getState();
    let playRejected = false;
    try { window.cityFramework.play(); } catch (error) { playRejected = error.message === 'Scene framework has been disposed'; }
    return { frameCount: state.frameCount, ...state.lifecycle, canvasRemoved: !document.querySelector('#world canvas'), playRejected };
  });
  assert.equal(after.disposed, true);
  assert.equal(after.animationScheduled, false);
  assert.equal(after.animationCallbacks, released.animationCallbacks);
  assert.equal(after.frameCount, released.frameCount);
  assert.equal(after.rendererBookkeeping.geometries, 0);
  // Three's renderer-owned DFG LUT remains in CPU bookkeeping after context loss.
  // Actual GPU release is verified below, not inferred from a zero texture counter.
  assert(after.contextLost && after.canvasRemoved && after.playRejected, 'The disposed renderer must release its context and reject restart');
  return { idle, stopped, released: after };
}

export async function closeFrameworkContext(context, phase) {
  const started = performance.now(), pages = [];
  try {
    for (const page of context.pages()) pages.push(await disposeFrameworkPage(page));
  } finally {
    await context.close();
  }
  return { phase, pages, closeDurationMs: performance.now() - started };
}
