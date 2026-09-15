import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeBadge } from '../src/labels.mjs';

test('badge uses a short physical anchor and avoids occupied geometry/controls', () => {
  const anchors = [{ x: 500, y: 300 }], size = { width: 100, height: 30 }, viewport = { width: 1000, height: 600 };
  const geometry = [{ left: 475, top: 290, right: 525, bottom: 340 }];
  const placement = placeBadge(anchors, size, geometry, viewport);
  assert(placement && placement.length <= 96);
  assert.equal(placement.anchor, anchors[0]);
  assert(placement.bottom < geometry[0].top || placement.top > geometry[0].bottom || placement.left > geometry[0].right || placement.right < geometry[0].left);
  assert.deepEqual(placeBadge(anchors, size, geometry, viewport), placement);
});

test('no safe short association hides badge instead of detaching into open space', () => {
  assert.equal(placeBadge([{ x: 500, y: 300 }], { width: 120, height: 30 }, [{ left: 200, top: 50, right: 800, bottom: 550 }], { width: 1000, height: 600 }), null);
});
