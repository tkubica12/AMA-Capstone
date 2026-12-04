import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildHandoutHtml } from '../scripts/export-handout.mjs';
import { PRESENTATION_ARCHITECTURE } from '../src/presentation-architecture.mjs';

test('standalone executive handout is self-contained and includes all architecture diagrams, trade-offs and eval evidence', async () => {
  const html = await buildHandoutHtml();
  assert.match(html, /^<!doctype html>/i);
  // Zero external script or stylesheet dependencies so panelists can open/print offline.
  assert.doesNotMatch(html, /<(script|link)[^>]+https?:\/\//i);
  for (const id of Object.keys(PRESENTATION_ARCHITECTURE)) {
    assert.ok(html.includes(`data-architecture="${id}"`), `handout missing architecture diagram ${id}`);
  }
  for (const needle of [
    'Built in Pilot vs. Production Target',
    'What we chose — and what we deliberately left out.',
    'Two agent patterns, one trust boundary.',
    '9/9 clean (100%)',
    '12/12 (100%)',
    'OpenTelemetry',
    'App Insights',
    'Synthetic Pilot',
    'data:image/jpeg;base64,',
  ]) {
    assert.ok(html.includes(needle), `handout missing expected section/fact: ${needle}`);
  }
  const committed = await readFile(new URL('../../../docs/cbam/executive-handout.html', import.meta.url), 'utf8');
  assert.equal(committed, html, 'docs/cbam/executive-handout.html must stay in sync with export-handout.mjs');
});
