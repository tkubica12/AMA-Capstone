import { test } from 'node:test';
import assert from 'node:assert/strict';
import { curveForRoute } from '../src/routes.mjs';

test('closed splines retain position and tangent continuity', () => {
  const curve = curveForRoute({ kind: 'water', points3: [[0, 0, 0], [4, 0, 0], [4, 0, 4], [0, 0, 4], [0, 0, 0]] });
  assert(curve.closed);
  assert(curve.getPointAt(0).distanceTo(curve.getPointAt(1)) < 1e-10);
  assert(curve.getTangentAt(0).dot(curve.getTangentAt(1)) > .9999);
});

test('linear roads do not overshoot declared elevations', () => {
  const curve = curveForRoute({ kind: 'road', points3: [[-4, 0, 0], [-2, 2, 0], [2, 2, 0], [4, 0, 0]] });
  for (const point of curve.getSpacedPoints(500)) assert(point.y >= 0 && point.y <= 2);
});
