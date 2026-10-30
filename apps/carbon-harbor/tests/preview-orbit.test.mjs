import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { portPreviewMotion, smoothOrbitFit, PORT_PREVIEW_ORBIT, previewCameraMotion } from '../src/motion.mjs';
import { portPreviewEnvelope } from '../src/preview-envelope.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');

test('port previews orbit endlessly all the way round with a gentle incommensurate breathing zoom', () => {
  const { revolution, breath, depth } = PORT_PREVIEW_ORBIT;
  assert.ok(revolution >= 80 && revolution <= 100, 'one slow revolution');
  assert.ok(Math.abs(revolution / breath - Math.round(revolution / breath)) > .2, 'zoom and orbit do not lock into a short repeat');
  assert.deepEqual(portPreviewMotion(0, -.55), { theta: -.55, zoomFactor: 1 });
  const position = motion => [Math.sin(motion.theta), Math.cos(motion.theta)];
  let previous = portPreviewMotion(0, -.9), turned = 0, low = 1, maxStep = 0, maxAccel = 0, lastStep = null;
  for (let step = 1; step <= 60 * 2 * revolution; step++) {
    const time = step / 60, motion = portPreviewMotion(time, -.9);
    const [x0, z0] = position(previous), [x1, z1] = position(motion);
    const angle = Math.atan2(z0 * x1 - x0 * z1, x0 * x1 + z0 * z1);
    assert.ok(angle > 0, `always turning the same way (${time})`);
    turned += angle;
    assert.ok(motion.zoomFactor <= 1 && motion.zoomFactor >= 1 - depth - 1e-12, 'never closer than the safe fit');
    const zoomStep = Math.abs(motion.zoomFactor - previous.zoomFactor);
    maxStep = Math.max(maxStep, zoomStep);
    if (lastStep != null) maxAccel = Math.max(maxAccel, Math.abs((motion.zoomFactor - previous.zoomFactor) - lastStep));
    lastStep = motion.zoomFactor - previous.zoomFactor;
    low = Math.min(low, motion.zoomFactor);
    assert.deepEqual(portPreviewMotion(time, -.9), motion, 'a pure function of time');
    previous = motion;
  }
  assert.ok(Math.abs(turned - 4 * Math.PI) < 1e-6, 'two full revolutions in two periods, no reversal');
  assert.ok(low < 1 - depth * .99, 'breathes out to its full depth');
  // C1-smooth zoom: bounded speed and acceleration per 60 Hz frame.
  assert.ok(maxStep <= depth / 2 * 2 * Math.PI / breath / 60 + 1e-12);
  assert.ok(maxAccel <= depth / 2 * (2 * Math.PI / breath) ** 2 / 3600 + 1e-9);
  // Seamless wrap of the orbit angle.
  const before = portPreviewMotion(revolution - 1e-6, .3), after = portPreviewMotion(revolution, .3);
  assert.ok(Math.hypot(Math.sin(before.theta) - Math.sin(after.theta), Math.cos(before.theta) - Math.cos(after.theta)) < 1e-6);
  for (const invalid of [-1, NaN, Infinity, '1']) assert.throws(() => portPreviewMotion(invalid), RangeError);
  assert.throws(() => portPreviewMotion(0, 4), RangeError);
  // Vessel previews keep their identity-angle sway.
  assert.deepEqual(previewCameraMotion(0, false, .95), { theta: .95, zoomFactor: 1 });
});

test('the smoothed orbit fit never exceeds the raw fit and has no kinks', () => {
  // A raw fit with corner switches (kinks), like the max over projected box corners.
  const raw = theta => .9 / Math.max(Math.abs(Math.cos(theta)) * 1.6 + .2, Math.abs(Math.sin(theta)) + .35);
  const fit = smoothOrbitFit(raw);
  let previousSlope = null, maxCurvature = 0;
  for (let index = 0; index < 7200; index++) {
    const theta = index / 7200 * Math.PI * 2;
    assert.ok(fit(theta) <= raw(theta) + 1e-12, `safe at ${theta}`);
    assert.ok(fit(theta) > .6 * raw(theta), 'still frames closely');
    const slope = (fit(theta + 1e-4) - fit(theta - 1e-4)) / 2e-4;
    if (previousSlope != null) maxCurvature = Math.max(maxCurvature, Math.abs(slope - previousSlope));
    previousSlope = slope;
  }
  assert.ok(maxCurvature < .01, 'slope changes gradually (no corner switches)');
  assert.throws(() => smoothOrbitFit(() => NaN), RangeError);
});

test('every port stays fully framed through the whole orbit with the smoothed fit', () => {
  for (const portId of ['port-sines', 'port-barcelona', 'port-tangier', 'port-odesa', 'port-ain-sokhna']) for (const harbor of [false, true]) {
    const envelope = portPreviewEnvelope(THREE, portId, new THREE.Box3(new THREE.Vector3(-.5, 0, -.5), new THREE.Vector3(.5, 1, .5)));
    const sphere = envelope.getBoundingSphere(new THREE.Sphere()), corners = [];
    for (const x of [envelope.min.x, envelope.max.x]) for (const y of [envelope.min.y, envelope.max.y]) for (const z of [envelope.min.z, envelope.max.z]) corners.push(new THREE.Vector3(x, y, z));
    for (const aspect of [287 / 180, 1.6, 16 / 9]) {
      const camera = new THREE.PerspectiveCamera(34, aspect, .05, 500), fov = THREE.MathUtils.degToRad(34);
      const distance = sphere.radius / Math.sin(Math.atan(Math.tan(fov / 2) * Math.min(1, aspect))) * 1.04;
      const elevation = harbor ? .32 : .54, horizontal = harbor ? Math.sqrt(1 - elevation ** 2) : .84, point = new THREE.Vector3();
      const place = theta => {
        camera.zoom = 1; camera.updateProjectionMatrix();
        camera.position.copy(sphere.center).add(new THREE.Vector3(Math.sin(theta) * distance * horizontal, distance * elevation, Math.cos(theta) * distance * horizontal));
        camera.lookAt(sphere.center); camera.updateMatrixWorld();
      };
      const extents = theta => {
        place(theta);
        let x = 0, y = 0;
        for (const corner of corners) { point.copy(corner).project(camera); x = Math.max(x, Math.abs(point.x)); y = Math.max(y, Math.abs(point.y)); }
        return [x, y];
      };
      const fit = smoothOrbitFit(theta => { const [x, y] = extents(theta); return harbor ? Math.min(2.4, .55 / x, .82 / y) : Math.min(2, .87 / Math.max(x, y)); });
      for (let time = 0; time < PORT_PREVIEW_ORBIT.revolution; time += .25) {
        const { theta, zoomFactor } = portPreviewMotion(time, harbor ? -.55 : -.9), zoom = fit(theta) * zoomFactor, [x, y] = extents(theta);
        // Zoom scales projected extents; every envelope corner stays inside the framing limits.
        if (harbor) assert.ok(x * zoom <= .55 + 1e-9 && y * zoom <= .82 + 1e-9, `${portId} harbour framing at ${time}`);
        else assert.ok(Math.max(x, y) * zoom <= .87 + 1e-9, `${portId} inset framing at ${time}`);
      }
    }
  }
});
