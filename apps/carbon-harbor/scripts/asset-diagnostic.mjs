import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { startServer } from '../../../tools/ui-framework-tools/scripts/server.mjs';
import { decodePng } from './png.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const DIAGNOSTIC_BROWSER_LIFECYCLE = 'fresh-browser-per-phase';
export async function closeDiagnosticBrowser(context, browser, close = operation => operation()) {
  const errors = [];
  try { await close(() => context?.close()); } catch (error) { errors.push(error); }
  try { await close(() => browser?.close()); } catch (error) { errors.push(error); }
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) throw new AggregateError(errors, 'Context and browser cleanup both failed');
  const cleanup = { contextClosed: !context || context.pages().length === 0, browserClosed: !browser?.isConnected() };
  assert.ok(Object.values(cleanup).every(value => value === true), 'Owned browser cleanup incomplete');
  return cleanup;
}
const freeze = value => {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};
const authoredExtents = [
  ['sines', -2.0100000463426113, 2.0829999813064934],
  ['barcelona', -2.0100000463426113, 1.7725000477582216],
  ['tangier', -1.135000005364418, 1.7725000477582216],
  ['odesa', -1.1300000071525573, 2.0829999813064934],
  ['ain-sokhna', -.925000011920929, 2.0829999813064934],
];
export const PORT_COMPOSITION_PLAN = freeze({
  schemaVersion: 1, profile: 'port-compositions', version: 'port-compositions-v2',
  baselineArtifact: '.design-workbench\\projects\\carbon-harbor\\implementation\\recovery\\20261007-site-composition-03-local\\site-composition-03\\artifact',
  time: 0, viewport: { width: 1920, height: 1080, dpr: 2 },
  componentPrerolls: 2, applicationPrerolls: 2,
  candidateSokhnaContacts: { facadeBatchCounts: [6, 8, 10, 10], roofBatchCounts: [2, 4], maximumGap: .003, maximumDrawsPerBatch: 8 },
  components: authoredExtents.map(([id, rear, top]) => ({
    id: `port-composition-${id}`, portId: `port-${id}`, viewport: [1600, 1000],
    position: [-7, 6, 9], target: [0, .95, .18], fov: 38, near: .05, far: 500, zoom: 1,
    envelope: { min: [-1.7999999523162842, -.18, rear], max: [1.7999999523162842, top, 2.3575211840868] },
  })),
  native: authoredExtents.map(([id]) => ({
    id: `native-port-${id}`, scenarioId: 'world-port-angle', selectedId: `port-${id}`, time: 0,
    camera: { position: [-42, 33, 22], target: [-39, 0, -2], zoom: 1.5 },
    selector: `#inspector canvas[data-model-kind="port"][data-model-id="port-${id}"]`,
    // Original screenshot pixels: the inspector viewport, not a component render.
    crop: [3112, 168, 3808, 1904], canvasPixels: [574, 360],
  })),
  context: [
    { id: 'world-reverse-installation', scenarioId: 'world-reverse-installation', selectedId: 'installation-demo-sokhna', time: 0, camera: { position: [43, 15, 21], target: [34, 0, 12], zoom: 2 } },
    { id: 'presentation-evidence-journey', scenarioId: 'presentation-evidence-journey', selectedId: 'shipment-026', time: 0, camera: { position: [43, 15, 21], target: [34, 0, 12], zoom: 2 } },
    { id: 'world-approved-overview', scenarioId: 'world-approved-overview', selectedId: 'shipment-026', time: 0, camera: { position: [8, 68, 66], target: [3, 0, -1], zoom: 1 } },
    { id: 'world-port-angle', scenarioId: 'world-port-angle', selectedId: 'port-tangier', time: 0, camera: { position: [-42, 33, 22], target: [-39, 0, -2], zoom: 1.5 } },
  ],
  packetContextIds: ['presentation-evidence-journey', 'world-approved-overview'],
  packet: { components: 10, nativeCrops: 10, nativeContexts: 4, intentAnchors: 2, total: 26 },
  surfacePacket: {
    focus: 'surface-hierarchy',
    contextIds: ['presentation-evidence-journey', 'world-approved-overview', 'world-reverse-installation', 'world-port-angle'],
    nativeContexts: 8, intentAnchors: 2, total: 10,
    meaningfulImprovement: 'Native surface/landform gains in at least two of four contexts; no material regression in reviewed terrain, water, object legibility or geographic/UI coherence. All required technical guards remain binding.',
  },
  qualification: 'Prospective diagnostic only. Exact repeats include Story; no historical failure is waived. Native crops are unscaled original application pixels. All five ports required; omitted families, integrated acceptance, motion and human approval remain unjudged.',
});
export const PORT_COMPOSITION_USAGE = freeze({
  environment: {
    FRAMEWORK_DIAGNOSTIC_PROFILE: 'port-compositions',
    FRAMEWORK_DIAGNOSTIC_CONTROL: 'Absolute unchanged baselineArtifact path from PORT_COMPOSITION_PLAN',
    FRAMEWORK_ARTIFACT_ROOT: 'Absolute separate frozen candidate artifact directory',
    FRAMEWORK_OUTPUT: 'Absolute new, nonexistent evidence directory outside both artifacts',
    FRAMEWORK_DIAGNOSTIC_CONTRACT: 'Absolute parent-frozen JSON contract file',
    FRAMEWORK_DIAGNOSTIC_CONTROL_REPORT: 'Optional absolute prior complete PASS port-compositions diagnostic.json; omit for first run',
  },
  captureCommand: 'node apps\\carbon-harbor\\scripts\\asset-diagnostic.mjs',
  packetCommand: 'python apps\\carbon-harbor\\scripts\\diagnostic-packet.py --diagnostic <output>\\diagnostic.json --output <new-packet-directory> --profile port-compositions --reference <anchor-1> --reference <anchor-2>',
  contractFields: {
    schemaVersion: 1, profile: 'port-compositions', frozenAt: 'Actual parent freeze timestamp, not approval',
    plan: 'Exact PORT_COMPOSITION_PLAN object',
    adapterSha256: 'SHA256 of asset-diagnostic.mjs bytes',
    packetAdapterSha256: 'SHA256 of diagnostic-packet.py bytes',
    controlFiles: 'Sorted complete [{path: artifact-relative Windows path, sha256}] inventory',
    candidateFiles: 'Sorted complete [{path: artifact-relative Windows path, sha256}] inventory',
    nativeInspectorCameras: 'Explicit numeric results of portCompositionNativeCameras(THREE), persisted BEFORE rendering',
    intentAnchors: 'Ordered two existing [{path: absolute image path, sha256}] references',
    browserLifecycle: DIAGNOSTIC_BROWSER_LIFECYCLE,
  },
  prerequisites: [
    'Freeze all inventory, camera, selection, crop and reference bytes before the parent GPU queue starts; this module grants no run approval.',
    'Candidate must ship all five port-profile modules consumed by the integrated port models, preserving old geography, supported contacts and authored envelopes.',
    'Sokhna retains exactly34 facade fixtures:6 terminal,8 bulk offices,10 in each of two new warehouse court batches (formerly one20-fixture district batch); rooftop batches remain2 and4. Contact distance/draw guards are unchanged.',
    'New-profile probes traverse nested terminal/building/district geometry; all four real road-light bounds and nonempty structural contact probes are mandatory. Control never requires candidate-only sitePortId/siteComposition metadata.',
    'Native application must retain CSS1920x1080/DPR2 and the actual 574x360-pixel inspector canvas; a changed layout blocks rather than adapting or magnifying.',
    'One diagnostic retains 56 original frames per variant /112 total: five components + five native selections + four contexts, each with two pre-rolls and an exact pair.',
    'The blind packet has 26 images:10 components,10 native inspector crops,4 full unscaled native Story/regional context images and2 intent anchors. Fourteen full native primary originals and two original reference images are additionally retained outside its blind folder.',
    'The two context pairs use existing presentation-evidence-journey/world-approved-overview captures without crop, scale or masks. Judge only visible district/landscape/regional changes; occluded or unreadable families remain unapproved. Preserve the unused22-image contract as superseded and freeze new plan/adapter identities before comparison.',
    'GPU pixels, native visibility, actual candidate contacts, exact repeats, browser identity and cleanup are NOT verified by CPU/schema tests.',
  ],
});
export const CLARITY_REVIEWS = freeze({
  water: {
    id: 'water',
    contextIds: ['presentation-evidence-journey', 'world-approved-overview', 'world-reverse-installation', 'world-port-angle'],
    portIds: [], components: false, neutral: [],
    criterion: 'Sharper useful close reflections in at least one close native context, without distracting regional stripes, surface or route/vessel readability regression in any supplied context. Still images cannot establish shimmer-free motion.',
  },
  terrain: {
    id: 'terrain',
    contextIds: ['presentation-evidence-journey', 'world-approved-overview', 'world-reverse-installation', 'world-port-angle'],
    portIds: [], components: false,
    neutral: ['port-ain-sokhna', 'port-sines'].map(portId => ({
      id: `neutral-landform-${portId}`, portId, viewport: [1600, 1000],
      position: [12, 12, 15], target: [0, .5, -10], fov: 40, near: .05, far: 500,
      material: { color: '#8b9290', roughness: 1, metalness: 0 },
    })),
    criterion: 'At least one local ridge/valley silhouette gap and one regional material hierarchy gap close without any material regression. Inspect neutral geometry before finished native views; neutral magnification alone cannot qualify a native gain.',
  },
  objects: {
    id: 'objects', contextIds: [], portIds: ['port-tangier', 'port-ain-sokhna'], components: true, neutral: [],
    criterion: 'Both Tangier cargo/gantry separation and Ain Sokhna connected industrial mass improve at native inspector size without a material reviewed regression. Magnified detail alone cannot qualify.',
  },
  integrated: {
    id: 'integrated',
    contextIds: ['presentation-evidence-journey', 'world-approved-overview', 'world-reverse-installation', 'world-port-angle'],
    portIds: ['port-tangier', 'port-ain-sokhna'], components: false, neutral: [],
    criterion: 'At least two of four native contexts improve without any material regression in reviewed surfaces, objects, route/geographic/UI coherence, including changed-port native inspectors. All technical and human gates remain binding.',
  },
  construction: {
    id: 'construction',
    contextIds: ['presentation-evidence-journey', 'world-approved-overview', 'world-reverse-installation', 'world-port-angle'],
    portIds: ['port-tangier', 'port-ain-sokhna'], components: true, neutral: [],
    criterion: 'At least one useful native-scale connected-construction gain in crane joints, vessel supports or warehouse wall/roof connections, with no material regression in any reviewed family or context. Report each family separately; magnified-only or unreadable changes do not qualify. This is physical asset-library qualification, not surface-pilot or integrated approval.',
  },
});
export function portCompositionInventory() {
  return [...PORT_COMPOSITION_PLAN.components, ...PORT_COMPOSITION_PLAN.context, ...PORT_COMPOSITION_PLAN.native]
    .flatMap(({ id }) => [`${id}-preroll-0.png`, `${id}-preroll-1.png`, `${id}.png`, `${id}-repeat.png`]);
}
export function portCompositionFrame(view) {
  const { scenarioId, selectedId, time, camera } = view;
  return { scenarioId, selectedId, time, camera };
}
// CPU-only reproduction of the unchanged production time-zero inspector fit.
// Persist these explicit results in the parent contract before any capture.
export function portCompositionNativeCameras(THREE) {
  return Object.fromEntries(PORT_COMPOSITION_PLAN.components.map(({ portId, envelope }) => {
    const bounds = new THREE.Box3(new THREE.Vector3(...envelope.min), new THREE.Vector3(...envelope.max));
    const sphere = bounds.getBoundingSphere(new THREE.Sphere()), camera = new THREE.PerspectiveCamera(34, 574 / 360, .05, 500);
    const halfAngle = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * Math.min(1, camera.aspect));
    const distance = sphere.radius / Math.sin(halfAngle) * 1.04;
    camera.position.copy(sphere.center).add(new THREE.Vector3(Math.sin(-.9) * distance * .84, distance * .54, Math.cos(-.9) * distance * .84));
    camera.lookAt(sphere.center); camera.updateMatrixWorld();
    const projected = [];
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z])
      projected.push(new THREE.Vector3(x, y, z).project(camera));
    const zoom = Math.min(2, .87 / Math.max(...projected.map(point => Math.max(Math.abs(point.x), Math.abs(point.y)))));
    return [portId, { kind: 'port', id: portId, framing: 'inset', position: camera.position.toArray(), target: sphere.center.toArray(),
      zoom, fitZoom: zoom, zoomFactor: 1, fov: 34, aspect: camera.aspect, view: null, time: 0 }];
  }));
}
export function validatePortCompositionContract(contract, THREE) {
  assert.equal(contract.schemaVersion, 1);
  assert.equal(contract.profile, 'port-compositions');
  assert.equal(contract.browserLifecycle, DIAGNOSTIC_BROWSER_LIFECYCLE, 'Freeze the browser lifecycle explicitly');
  if (contract.browserMode !== undefined) assert.ok(['headless', 'headed'].includes(contract.browserMode), 'Unknown browser mode');
  assert.deepEqual(contract.plan, PORT_COMPOSITION_PLAN, 'Parent must freeze the exact prospective camera/selection/crop plan');
  assert.ok(contract.frozenAt && Number.isFinite(Date.parse(contract.frozenAt)) && Date.parse(contract.frozenAt) <= Date.now());
  assert.deepEqual(contract.nativeInspectorCameras, portCompositionNativeCameras(THREE), 'Freeze the unchanged production native cameras explicitly');
  if (contract.clarityReview !== undefined) {
    assert.ok(Object.hasOwn(CLARITY_REVIEWS, contract.clarityReview?.id), 'Unknown clarity review');
    assert.deepEqual(contract.clarityReview, CLARITY_REVIEWS[contract.clarityReview.id], 'Clarity review must be frozen before capture');
  }
  for (const key of ['adapterSha256', 'packetAdapterSha256']) assert.match(contract[key], /^[a-f0-9]{64}$/);
  for (const key of ['controlFiles', 'candidateFiles']) {
    const files = contract[key];
    assert.ok(Array.isArray(files) && files.length > 0, 'Complete artifact inventories required');
    assert.deepEqual(files.map(file => file.path), [...new Set(files.map(file => file.path))].sort());
    for (const file of files) {
      assert.ok(file.path && !path.isAbsolute(file.path) && !file.path.split(/[\\/]/).some(part => part === '..' || part === '.'));
      assert.match(file.sha256, /^[a-f0-9]{64}$/);
    }
  }
}
export function validateNativePortCrop(metadata, view) {
  assert.deepEqual(metadata.crop, view.crop, 'Native crop changed');
  assert.equal(metadata.selector, view.selector, 'Native selector changed');
  assert.equal(metadata.selectedId, view.selectedId, 'Native inspector selection changed');
  assert.deepEqual(metadata.canvasPixels, view.canvasPixels, 'Native backing resolution changed');
  assert.equal(metadata.dpr, 2);
  assert.equal(metadata.visible, true, 'Native inspector is hidden or occluded');
  assert.equal(metadata.scrollTop, 0, 'Native inspector must retain its original viewport');
  const rect = metadata.canvasRect;
  assert.ok(Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite));
  assert.deepEqual([rect[2] - rect[0], rect[3] - rect[1]], view.canvasPixels);
  assert.ok(rect[0] >= view.crop[0] && rect[1] >= view.crop[1] && rect[2] <= view.crop[2] && rect[3] <= view.crop[3],
    'Frozen crop does not contain the actual native inspector canvas');
  assert.equal(metadata.camera?.id, view.selectedId);
  assert.equal(metadata.camera?.framing, 'inset');
  assert.equal(metadata.camera?.aspect, view.canvasPixels[0] / view.canvasPixels[1]);
}
export function validatePortCompositionLighting(assemblies) {
  assert.deepEqual(assemblies.map(assembly => assembly.fixtures.length).sort((a, b) => a - b), [2, 6, 6]);
  for (const assembly of assemblies) {
    assert.ok(Number.isInteger(assembly.draws) && assembly.draws > 0 && assembly.draws <= 8);
    assert.ok(Number.isInteger(assembly.triangles) && assembly.triangles > 0 && assembly.triangles <= 1800 * assembly.fixtures.length);
  }
  const road = assemblies.flatMap(assembly => assembly.roadHeadBounds);
  assert.equal(road.length, 4, 'All four road-light clearance probes must be present');
  for (const bounds of road) {
    assert.ok(bounds.min.length === 3 && bounds.max.length === 3 && [...bounds.min, ...bounds.max].every(Number.isFinite));
    assert.ok(bounds.min.every((value, axis) => value < bounds.max[axis]));
    assert.ok(bounds.max[2] < -.72, 'Road luminaires must stay clear of bulk silo walls');
  }
}
export function validatePortCompositionEvidence(record, nativeCameras, requireRepeats = true) {
  assert.deepEqual(record.errors, []);
  assert.ok(!record.operationError);
  assert.deepEqual(record.componentCleanup, { contextClosed: true, browserClosed: true }, 'Component browser must close before application capture');
  assert.ok(typeof record.browserVersion === 'string' && record.browserVersion.length > 0);
  assert.equal(record.applicationBrowserVersion, record.browserVersion, 'Component and application browser versions differ');
  validatePortCompositionLighting(record.lighting);
  assert.deepEqual(record.portCompositions.map(entry => entry.portId), PORT_COMPOSITION_PLAN.components.map(view => view.portId));
  for (const entry of record.portCompositions) {
    const envelope = PORT_COMPOSITION_PLAN.components.find(view => view.portId === entry.portId).envelope;
    assert.deepEqual(entry.envelope, envelope);
    assert.ok([...entry.actual.min, ...entry.actual.max].every(Number.isFinite));
    assert.ok(entry.actual.min.every((value, axis) => value >= envelope.min[axis] - 1e-6 && value < entry.actual.max[axis]));
    assert.ok(entry.actual.max.every((value, axis) => value <= envelope.max[axis] + 1e-6));
    assert.ok(entry.contacts.length > 0);
    for (const contact of entry.contacts) assert.ok(Number.isFinite(contact.gap) && contact.gap >= 0 && contact.gap <= .003);
  }
  assert.deepEqual(record.captures.map(capture => capture.file).sort(), portCompositionInventory().sort(), 'Incomplete port composition inventory');
  for (const capture of record.captures) {
    const name = capture.file.replace(/(?:-repeat|-preroll-[01])?\.png$/, '');
    const component = PORT_COMPOSITION_PLAN.components.find(view => view.id === name);
    const native = PORT_COMPOSITION_PLAN.native.find(view => view.id === name);
    const view = native ?? PORT_COMPOSITION_PLAN.context.find(view => view.id === name);
    assert.equal(Boolean(capture.diagnosticPreroll), /-preroll-[01]\.png$/.test(capture.file));
    assert.ok(/^[a-f0-9]{64}$/.test(capture.sha256) && /^[a-f0-9]{64}$/.test(capture.pixelSha256));
    if (component) {
      assert.deepEqual(capture.camera, component); assert.equal(capture.time, 0);
      assert.deepEqual([capture.width, capture.height], component.viewport);
    } else {
      assert.ok(view); assert.deepEqual(capture.frame, portCompositionFrame(view));
      assert.deepEqual(capture.viewport, PORT_COMPOSITION_PLAN.viewport);
      assert.deepEqual([capture.width, capture.height], [3840, 2160]);
      assert.deepEqual(capture.atlasCamera, view.camera);
      assert.ok(Array.isArray(capture.cameras) && capture.cameras.length > 0);
      if (native) {
        validateNativePortCrop(capture.nativeInspector, native);
        assert.deepEqual(capture.nativeInspector.camera, nativeCameras[native.selectedId], 'Native camera differs from frozen explicit values');
        assert.ok(capture.cameras.some(camera => JSON.stringify(camera) === JSON.stringify(capture.nativeInspector.camera)));
      }
    }
    if (capture.file.endsWith('-repeat.png')) {
      const first = record.captures.find(item => item.file === `${name}.png`);
      if (requireRepeats) assert.equal(capture.pixelSha256, first.pixelSha256, `Exact repeat failed: ${name}`);
      if (component) assert.deepEqual(capture.camera, first.camera);
      else {
        assert.deepEqual(capture.cameras, first.cameras);
        assert.deepEqual(capture.atlasCamera, first.atlasCamera);
        assert.deepEqual(capture.nativeInspector, first.nativeInspector);
      }
    }
  }
}

export async function probePortLighting({ runtime } = {}) {
  const THREE = runtime?.THREE ?? await import('three');
  const rig = runtime?.rig ?? window.assetProbe.sceneFor('port', 'port-ain-sokhna');
  rig.scene.updateMatrixWorld(true);
  const assemblies = [], toPort = rig.model.matrixWorld.clone().invert();
  rig.scene.traverse(object => {
    if (object.userData.assetFamily !== 'industrial-lighting-v1') return;
    let inPort = false;
    for (let parent = object; parent; parent = parent.parent) if (parent === rig.model) inPort = true;
    const roadHeadBounds = [], meshes = [];
    object.traverse(node => { if (node.isMesh) meshes.push(node); });
    if (inPort) {
      const head = object.getObjectByName('lighting-housing-paint'), matrix = new THREE.Matrix4();
      const expectedHeads = object.userData.fixtures.reduce((sum, fixture) => sum + (fixture.kind === 'apron' ? 2 : 1), 0);
      if (!head?.isInstancedMesh || head.count !== expectedHeads)
        throw new Error('Missing or incomplete port light housing geometry');
      head.geometry.computeBoundingBox();
      const local = toPort.clone().multiply(head.matrixWorld);
      let headIndex = 0;
      object.userData.fixtures.forEach(fixture => {
        const index = headIndex;
        headIndex += fixture.kind === 'apron' ? 2 : 1;
        if (fixture.kind !== 'road') return;
        head.getMatrixAt(index, matrix);
        const bounds = head.geometry.boundingBox.clone().applyMatrix4(local.clone().multiply(matrix));
        roadHeadBounds.push({ min: bounds.min.toArray(), max: bounds.max.toArray() });
      });
    }
    assemblies.push({
      fixtures: object.userData.fixtures, roadHeadBounds, draws: meshes.length,
      triangles: meshes.reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * (mesh.isInstancedMesh ? mesh.count : 1), 0),
    });
  });
  if (assemblies.flatMap(assembly => assembly.roadHeadBounds).length !== 4)
    throw new Error('Expected four actual port road-light clearance probes, including nested families');
  return assemblies;
}

export async function probeSiteAssemblies({ portProfile = false, runtime } = {}) {
  const THREE = runtime?.THREE ?? await import('three'), views = runtime?.views ?? window.assetProbe;
  const result = { buildings: [], stacks: [], tanks: [] };
  const require = (value, message) => { if (!value) throw new Error(message); };
  for (const portId of ['port-tangier', 'port-barcelona']) {
    const rig = views.sceneFor('port', portId); rig.scene.updateMatrixWorld(true);
    const buildings = [], containers = [];
    rig.model.traverse(object => {
      if (object.userData.assetFamily === 'port-buildings-v1') buildings.push(object);
      if (object.userData.assetFamily === 'cargo-containers-v1') containers.push(object);
    });
    require(buildings.length === 1 && containers.length === 1, `Expected one building/container family for ${portId}`);
    const building = buildings[0], shell = portProfile ? [] : building.children.filter(child => child.isMesh), gaps = [];
    if (portProfile) {
      building.traverse(object => {
        if (!object.isMesh) return;
        for (let parent = object; parent && parent !== building; parent = parent.parent)
          if (['facade-fixtures-v1', 'roof-fixtures-v1'].includes(parent.userData.assetFamily)) return;
        shell.push(object);
      });
      require(shell.length > 0 && building.userData.wallSockets?.length > 0, `Missing structural facade probes for ${portId}`);
    }
    for (const socket of building.userData.wallSockets) {
      const outward = new THREE.Vector3(...socket.outward).transformDirection(building.matrixWorld);
      const origin = new THREE.Vector3(...socket.position);
      origin.y += socket.height / 2;
      building.localToWorld(origin).addScaledVector(outward, .002);
      const hit = new THREE.Raycaster(origin, outward.clone().negate(), 0, .025).intersectObjects(shell, false)[0];
      require(hit && hit.distance <= .0031, `Detached port facade ${portId}`);
      gaps.push(hit.distance);
    }
    result.buildings.push({ portId, profile: building.userData.siteProfile.id,
      probe: 'Facade vertical midpoint; bottom-edge Float32 ray miss is not detachment', facadeContacts: gaps });
    const fixtures = containers[0].userData.fixtures;
    const profile = portProfile ? runtime?.profiles?.[portId] ?? (await import(`./port-profile-${portId.slice(5)}.mjs`)).PORT_PROFILE : null;
    const expectedCount = portProfile ? profile.container.stackHeights.reduce((sum, count) => sum + count, 0) : 18;
    require(fixtures.length === expectedCount, portProfile ? `Unexpected container inventory for ${portId}` : `Expected three six-container rows for ${portId}`);
    for (const fixture of fixtures) {
      const [x, y, z] = fixture.position;
      if (Math.abs(y - .14) < 1e-9) continue;
      require(fixtures.some(lower => lower.position[0] === x && lower.position[2] === z &&
        Math.abs(lower.position[1] + lower.height - y) < 1e-9), `Unsupported container in ${portId}`);
    }
    if (portProfile) require(fixtures.filter(fixture => Math.abs(fixture.position[1] - .14) < 1e-9).length === 6, `Missing grounded container columns in ${portId}`);
    result.stacks.push({ portId, containers: fixtures.length, groundedBottomRows: 6 });
  }
  const rig = views.sceneFor('port', 'port-ain-sokhna'), tanks = [], foundations = [];
  rig.scene.updateMatrixWorld(true);
  rig.scene.traverse(object => {
    if (object.userData.assetFamily === 'storage-tanks-v1') tanks.push(object);
    if (object.name === 'district-foundation') {
      if (portProfile) object.traverse(child => { if (child.isMesh && !foundations.includes(child)) foundations.push(child); });
      else foundations.push(object);
    }
  });
  require(tanks.length === 1 && tanks[0].userData.fixtures.length === 4, 'Expected one four-tank coastal assembly');
  if (portProfile) require(foundations.some(object => object.isMesh), 'Missing actual nested district foundation geometry');
  for (const fixture of tanks[0].userData.fixtures) {
    const origin = tanks[0].localToWorld(new THREE.Vector3(...fixture.position).add(new THREE.Vector3(0, .002, 0)));
    const hit = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0), 0, .01).intersectObjects(foundations, false)[0];
    require(hit && hit.distance <= .0021, 'Tank footing detached from actual foundation');
    result.tanks.push({ position: fixture.position, gap: hit.distance });
  }
  return result;
}

async function main() {
const { chromium } = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'))('@playwright/test');
const control = process.env.FRAMEWORK_DIAGNOSTIC_CONTROL, candidate = process.env.FRAMEWORK_ARTIFACT_ROOT, output = process.env.FRAMEWORK_OUTPUT;
if (![control, candidate, output].every(value => value && path.isAbsolute(value))) throw new Error('Explicit absolute control, artifact and new output roots required');
const profile = process.env.FRAMEWORK_DIAGNOSTIC_PROFILE;
if (!['industrial-lighting', 'industrial-kit', 'site-hierarchy', 'hierarchy-assemblies', 'port-compositions'].includes(profile)) throw new Error('Choose a trusted asset profile');
const portProfile = profile === 'port-compositions';
const siteProfile = ['site-hierarchy', 'hierarchy-assemblies', 'port-compositions'].includes(profile);
const controlReport = process.env.FRAMEWORK_DIAGNOSTIC_CONTROL_REPORT;
if (controlReport && !path.isAbsolute(controlReport)) throw new Error('Inherited control report must be absolute');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const inventory = async artifact => Promise.all((await readdir(artifact, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile()).map(entry => path.relative(artifact, path.join(entry.parentPath, entry.name))).sort()
  .map(async file => ({ path: file, sha256: hash(await readFile(path.join(artifact, file))) })));
const profiles = portProfile ? PORT_COMPOSITION_PLAN.components : siteProfile ? [
  { id: 'tangier-buildings', portId: 'port-tangier', viewport: [1600, 1000], position: [2.2, 2.8, -3.2], target: [0, .42, -.42], fov: 42 },
  { id: 'barcelona-buildings', portId: 'port-barcelona', viewport: [1600, 1000], position: [2.2, 2.8, -3.2], target: [0, .42, -.42], fov: 42 },
  { id: 'cargo-assembly', portId: 'port-tangier', viewport: [1600, 1000], position: [1.9, 1.5, 1.7], target: [0, .37, .05], fov: 42 },
  { id: 'storage-assembly', viewport: [1600, 1000], position: [9.9, 2.3, -2.3], target: [6.7, .55, -6.08], fov: 36 },
  ...(profile === 'hierarchy-assemblies' ? [
    { id: 'quay-assembly', portId: 'port-tangier', viewport: [1600, 1000], position: [0, 1.1, 4], target: [0, .1, 1.3], fov: 40 },
    { id: 'district-assembly', viewport: [1600, 1000], position: [-10, 2, -2.6], target: [-7.1, .4, -6.4], fov: 38 },
  ] : []),
] : [
  { id: 'apron-fixture-front', viewport: [1600, 1000], position: [-2.3, 1.04, 1.53], target: [-1.63, .61, .65], fov: 38 },
  { id: 'road-fixture-reverse', viewport: [1600, 1000], position: [2.03, 1.03, -1.72], target: [1.52, .50, -.84], fov: 38 },
  ...(profile === 'industrial-kit' ? [
    { id: 'office-assembly', viewport: [1600, 1000], position: [-2.1, .97, 1.4], target: [-1.3, .39, .26], fov: 42 },
    { id: 'warehouse-assembly', viewport: [1600, 1000], position: [-2.7, 1.48, -.25], target: [-1.75, .39, -2.35], fov: 40 },
  ] : []),
];
const scenarios = ['world-reverse-installation', 'presentation-evidence-journey', 'world-approved-overview',
  ...(siteProfile ? ['world-port-angle'] : [])];
const applicationViews = portProfile ? [...PORT_COMPOSITION_PLAN.context, ...PORT_COMPOSITION_PLAN.native] : scenarios.map(scenarioId => ({
  id: scenarioId, scenarioId, selectedId: scenarioId === 'world-reverse-installation' ? 'installation-demo-sokhna' : scenarioId === 'world-port-angle' ? 'port-tangier' : 'shipment-026', time: 0,
}));
let frozenContract, contractBytes;
if (portProfile) {
  assert.equal(path.resolve(control), path.resolve(root, PORT_COMPOSITION_PLAN.baselineArtifact), 'Port composition baseline changed');
  assert.notEqual(path.resolve(control), path.resolve(candidate), 'Candidate must be a separate immutable artifact');
  for (const artifact of [control, candidate]) {
    const relative = path.relative(artifact, output);
    assert.ok(relative && (relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)), 'Output must not mutate either artifact');
  }
  const contractPath = process.env.FRAMEWORK_DIAGNOSTIC_CONTRACT;
  assert.ok(contractPath && path.isAbsolute(contractPath), 'Port compositions require an absolute parent-frozen diagnostic contract');
  contractBytes = await readFile(contractPath); frozenContract = JSON.parse(contractBytes);
  validatePortCompositionContract(frozenContract, createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'))('three'));
  assert.ok(!controlReport || !frozenContract.clarityReview?.neutral.length, 'Neutral shape comparisons require fresh paired captures');
  assert.equal(frozenContract.adapterSha256, hash(await readFile(fileURLToPath(import.meta.url))));
  assert.equal(frozenContract.packetAdapterSha256, hash(await readFile(path.join(root, 'apps', 'carbon-harbor', 'scripts', 'diagnostic-packet.py'))));
  assert.ok(Array.isArray(frozenContract.intentAnchors) && frozenContract.intentAnchors.length === 2);
  assert.notEqual(frozenContract.intentAnchors[0].path, frozenContract.intentAnchors[1].path);
  assert.notEqual(frozenContract.intentAnchors[0].sha256, frozenContract.intentAnchors[1].sha256, 'Two distinct existing intent images required');
  for (const reference of frozenContract.intentAnchors) {
    assert.ok(path.isAbsolute(reference.path));
    assert.equal(reference.sha256, hash(await readFile(reference.path)), 'Frozen intent anchor changed');
  }
  assert.deepEqual(frozenContract.controlFiles, await inventory(control), 'Frozen control artifact changed');
  assert.deepEqual(frozenContract.candidateFiles, await inventory(candidate), 'Frozen candidate artifact changed');
}
await mkdir(output, { recursive: false });
const adapterBytes = await readFile(fileURLToPath(import.meta.url));
await writeFile(path.join(output, 'adapter.mjs'), adapterBytes, { flag: 'wx' });
const report = { schemaVersion: 1, status: 'RUNNING', profile, startedAt: new Date().toISOString(),
  adapterSha256: hash(adapterBytes), browserLifecycle: DIAGNOSTIC_BROWSER_LIFECYCLE, variants: [], failures: [],
  rasterReadiness: { retainedPrerollFramesPerScenario: profile !== 'industrial-lighting' ? 2 : 0,
    qualification: 'The kit diagnostic prospectively uses two fixed retained raster pre-roll captures before the exact repeated pair. No adaptive matching, pixel mask or tolerance; historical first-pair failures remain unchanged.' },
  qualification: 'Asset diagnostic only, not scene/human acceptance. Fixed1600x1000 component framing is magnified; native3840x2160 application frames establish actual use scale. Same production model/light/render path, not a proxy model.' };
if (portProfile) {
  assert.equal(report.adapterSha256, frozenContract.adapterSha256, 'Adapter changed after freezing');
  report.portCompositionPlan = PORT_COMPOSITION_PLAN;
  report.contractSha256 = hash(contractBytes);
  report.nativeInspectorCameras = frozenContract.nativeInspectorCameras;
  report.browserMode = frozenContract.browserMode ?? 'headless';
  if (frozenContract.clarityReview) report.clarityReview = frozenContract.clarityReview;
  report.rasterReadiness.retainedPrerollFramesPerComponent = 2;
  await writeFile(path.join(output, 'frozen-contract.json'), contractBytes, { flag: 'wx' });
}
const fail = message => report.failures.push(message);
const deadline = Date.now() + 8 * 60 * 1000;
let checkpoint = 0;
const persist = async phase => {
  report.phase = phase; report.lastProgressAt = new Date().toISOString();
  await writeFile(path.join(output, `checkpoint-${String(++checkpoint).padStart(3, '0')}.json`), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
};
async function bounded(operation, milliseconds = 60000, cleanup = false) {
  const remaining = cleanup ? milliseconds : Math.min(milliseconds, deadline - Date.now());
  if (remaining <= 0) throw new Error('Asset diagnostic elapsed deadline reached');
  let timer;
  try {
    return await Promise.race([operation(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Asset diagnostic operation timed out in phase ${report.phase}`)), remaining);
    })]);
  } finally { clearTimeout(timer); }
}
await persist('starting');
try {
  for (const [id, artifact] of [['control', control], ['candidate', candidate]]) {
    const folder = path.join(output, id); await mkdir(folder);
    if (id === 'control' && controlReport) {
      const bytes = await readFile(controlReport), previous = JSON.parse(bytes);
      assert.equal(previous.profile, profile, 'Inherited control profile changed');
      const inherited = previous.variants.find(variant => variant.id === 'control');
      assert.ok(inherited && !inherited.operationError, 'Control operations must have completed');
      assert.deepEqual(inherited.errors, []);
      assert.deepEqual(await inventory(artifact), inherited.files, 'Inherited control artifact changed');
      assert.deepEqual(previous.rasterReadiness, report.rasterReadiness, 'Inherited raster policy changed');
      if (portProfile) {
        const inheritedContractBytes = await readFile(path.join(path.dirname(controlReport), 'frozen-contract.json'));
        const inheritedContract = JSON.parse(inheritedContractBytes);
        assert.equal(hash(inheritedContractBytes), previous.contractSha256, 'Inherited frozen contract changed');
        assert.equal(hash(await readFile(path.join(path.dirname(controlReport), 'adapter.mjs'))), previous.adapterSha256, 'Inherited adapter bytes changed');
        assert.deepEqual(inheritedContract.plan, PORT_COMPOSITION_PLAN);
        assert.deepEqual(inheritedContract.controlFiles, inherited.files);
        assert.deepEqual(inheritedContract.nativeInspectorCameras, report.nativeInspectorCameras);
        assert.equal(inheritedContract.adapterSha256, report.adapterSha256);
        assert.equal(previous.status, 'PASS', 'Cannot inherit a failed or unfinished port diagnostic');
        assert.deepEqual(previous.failures, []);
        assert.equal(previous.adapterSha256, report.adapterSha256, 'Inherited adapter changed');
        assert.deepEqual(previous.portCompositionPlan, PORT_COMPOSITION_PLAN);
        assert.deepEqual(previous.nativeInspectorCameras, report.nativeInspectorCameras);
        assert.equal(previous.browserMode ?? 'headless', report.browserMode, 'Inherited browser mode changed');
        assert.equal(previous.browserLifecycle, report.browserLifecycle, 'Inherited browser lifecycle changed');
        assert.equal(inherited.cleanupComplete, true, 'Inherited cleanup was not verified');
        assert.equal(previous.portCompositionGuardsComplete, true, 'Inherited guards incomplete');
        validatePortCompositionEvidence(inherited, report.nativeInspectorCameras);
      }
      const expected = portProfile ? portCompositionInventory() : profiles.flatMap(camera => [`${camera.id}.png`, `${camera.id}-repeat.png`]);
      for (const scenarioId of portProfile ? [] : scenarios) {
        for (let i = 0; i < report.rasterReadiness.retainedPrerollFramesPerScenario; i++) expected.push(`${scenarioId}-preroll-${i}.png`);
        expected.push(`${scenarioId}.png`, `${scenarioId}-repeat.png`);
      }
      assert.deepEqual(inherited.captures.map(capture => capture.file).sort(), expected.sort(), 'Incomplete inherited control');
      for (const capture of inherited.captures) {
        const image = await readFile(path.join(path.dirname(controlReport), 'control', capture.file));
        const decoded = decodePng(image);
        assert.equal(hash(image), capture.sha256);
        assert.equal(hash(decoded.pixels), capture.pixelSha256);
        assert.equal(decoded.width, capture.width); assert.equal(decoded.height, capture.height);
        if (portProfile) {
          // Complete metadata is validated above, including pre-rolls and native selection/crop provenance.
        } else if (capture.camera) {
          assert.deepEqual(capture.camera, profiles.find(camera => capture.file === `${camera.id}.png` || capture.file === `${camera.id}-repeat.png`));
          assert.equal(capture.time, 0);
        } else {
          const scenario = scenarios.find(scenario => capture.file.startsWith(`${scenario}.`) || capture.file.startsWith(`${scenario}-`));
          const selectedId = scenario === 'world-reverse-installation' ? 'installation-demo-sokhna' : scenario === 'world-port-angle' ? 'port-tangier' : 'shipment-026';
          assert.deepEqual(capture.frame, { scenarioId: scenario, selectedId, time: 0 });
        }
        if (capture.file.endsWith('-repeat.png')) {
          assert.equal(capture.pixelSha256, inherited.captures.find(item => item.file === capture.file.replace('-repeat.png', '.png')).pixelSha256);
        }
        await writeFile(path.join(folder, capture.file), image, { flag: 'wx' });
      }
      await writeFile(path.join(folder, 'artifact-files.json'), JSON.stringify(inherited.files, null, 2) + '\n', { flag: 'wx' });
      await copyFile(controlReport, path.join(folder, 'inherited-report.json'));
      report.variants.push({ ...inherited, inheritedFrom: { report: controlReport, sha256: hash(bytes),
        startedAt: previous.startedAt, adapterSha256: previous.adapterSha256,
        qualification: 'Untouched earlier control frames; complete inventory, camera/profile, policy, image bytes and exact repeats reverified. Not newly captured.' } });
      await persist('control:verified-inherited-evidence');
      continue;
    }
    const record = { id, artifact, files: await inventory(artifact), errors: [], captures: [] }; report.variants.push(record);
    if (portProfile) assert.deepEqual(record.files, frozenContract[`${id}Files`], 'Artifact changed after contract preflight');
    await writeFile(path.join(folder, 'artifact-files.json'), JSON.stringify(record.files, null, 2) + '\n', { flag: 'wx' });
    await persist(`${id}:inventoried`);
    const server = await startServer({ root: artifact, port: 0 });
    let browser, context;
    try {
      const openBrowser = async () => {
        browser = await bounded(() => chromium.launch({ channel: 'msedge', headless: frozenContract?.browserMode !== 'headed', timeout: 30000 }));
        record.browserVersion ??= browser.version();
        assert.equal(browser.version(), record.browserVersion, 'Component and application browser versions differ');
        if (id === 'candidate' && controlReport) assert.equal(record.browserVersion, report.variants[0].browserVersion, 'Inherited control browser changed');
        if (portProfile && id === 'candidate') assert.equal(record.browserVersion, report.variants[0].browserVersion, 'Matched browser required');
        context = await bounded(() => browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 }));
      };
      await openBrowser();
      let page;
      const preparePage = async () => {
        page = await context.newPage();
        page.setDefaultTimeout(20000); page.setDefaultNavigationTimeout(60000);
        page.on('pageerror', error => record.errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') record.errors.push(message.text()); });
        page.on('response', response => { if (response.status() >= 400) record.errors.push(`HTTP${response.status()} ${response.url()}`); });
      };
      await preparePage();
      const evaluate = (...args) => bounded(() => page.evaluate(...args));
      const url = `http://127.0.0.1:${server.address().port}/`;
      const save = async (name, bytes, metadata, captures = record.captures) => {
        const decoded = decodePng(bytes), file = `${name}.png`;
        await writeFile(path.join(folder, file), bytes, { flag: 'wx' });
        captures.push({ file, width: decoded.width, height: decoded.height, sha256: hash(bytes), pixelSha256: hash(decoded.pixels), ...metadata });
        await persist(`${id}:saved:${file}`);
        return captures.at(-1);
      };
      await page.goto(url); await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      await persist(`${id}:browser-ready`);
      await evaluate(async portIds => {
        window.cityFramework.dispose();
        const [{ MiniatureViews }, { portPlacement }, source, land] = await Promise.all([
          import('./miniatures.mjs'), import('./spatial-geometry.mjs'),
          fetch('./data/scene.json').then(r => r.json()), fetch('./data/land.json').then(r => r.json()),
        ]);
        const views = new MiniatureViews(source, source.ports.map(port => portPlacement(port, land.polygons)), true, error => { throw error; });
        views.initialize(); window.assetProbe = views;
        for (const portId of portIds) views.sceneFor('port', portId);
      }, portProfile ? profiles.map(camera => camera.portId) : []);
      record.lighting = portProfile ? await evaluate(probePortLighting) : await evaluate(async () => {
        const THREE = await import('three');
        const rig = window.assetProbe.sceneFor('port', 'port-ain-sokhna'), assemblies = [];
        rig.scene.traverse(object => {
          if (object.userData.assetFamily !== 'industrial-lighting-v1') return;
          const head = object.getObjectByName('lighting-housing-paint'), roadHeadBounds = [];
          if (object.parent === rig.model) {
            const matrix = new THREE.Matrix4(); head.geometry.computeBoundingBox();
            for (let i = 0; i < 4; i++) {
              head.getMatrixAt(i, matrix);
              const bounds = head.geometry.boundingBox.clone().applyMatrix4(matrix);
              roadHeadBounds.push({ min: bounds.min.toArray(), max: bounds.max.toArray() });
            }
          }
          assemblies.push({ fixtures: object.userData.fixtures, roadHeadBounds, draws: object.children.length,
            triangles: object.children.reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * mesh.count, 0) });
        });
        return assemblies;
      });
      if (portProfile) validatePortCompositionLighting(record.lighting);
      if (id === 'candidate') {
        assert.deepEqual(record.lighting.map(a => a.fixtures.length).sort((a, b) => a - b), [2, 6, 6]);
        for (const assembly of record.lighting) { assert.ok(assembly.draws <= 8); assert.ok(assembly.triangles <= 1800 * assembly.fixtures.length); }
        for (const bounds of record.lighting.flatMap(a => a.roadHeadBounds))
          assert.ok(bounds.max[2] < -.72, 'Road luminaires must stay clear of bulk silo walls');
      }
      if ((profile === 'industrial-kit' || siteProfile) && id === 'candidate') {
        record.assetContacts = await evaluate(async portProfile => {
          const THREE = await import('three'), rig = window.assetProbe.sceneFor('port', 'port-ain-sokhna');
          rig.scene.updateMatrixWorld(true);
          const assemblies = [], solid = [];
          rig.scene.traverse(object => {
            if (['facade-fixtures-v1', 'roof-fixtures-v1'].includes(object.userData.assetFamily)) assemblies.push(object);
            if (!object.isMesh || object === rig.water) return;
            for (let parent = object; parent; parent = parent.parent)
              if (['facade-fixtures-v1', 'roof-fixtures-v1'].includes(parent.userData.assetFamily)) return;
            solid.push(object);
          });
          return assemblies.map(group => {
            const roof = group.userData.assetFamily === 'roof-fixtures-v1';
            let draws = group.children.length;
            if (portProfile) {
              draws = 0; group.traverse(object => { if (object.isMesh) draws++; });
              if (!draws) throw new Error(`Missing actual nested ${group.userData.assetFamily} geometry`);
            }
            return {
              family: group.userData.assetFamily, count: group.userData.fixtures.length, draws,
              contacts: group.userData.fixtures.map(fixture => {
                const position = new THREE.Vector3(...fixture.position);
                if (!roof) position.y += fixture.height / 2;
                group.localToWorld(position);
                const direction = roof ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), fixture.rotation ?? 0);
                if (portProfile) direction.transformDirection(group.matrixWorld);
                const ray = new THREE.Raycaster(position.clone().addScaledVector(direction, -.002), direction, 0, .025);
                const hit = ray.intersectObjects(solid, false)[0];
                return { kind: fixture.kind, position: position.toArray(), gap: hit?.distance ?? null };
              }),
            };
          });
        }, portProfile);
        assert.deepEqual(record.assetContacts.filter(a => a.family === 'facade-fixtures-v1').map(a => a.count).sort((a, b) => a - b),
          portProfile ? PORT_COMPOSITION_PLAN.candidateSokhnaContacts.facadeBatchCounts : [6, 8, 20]);
        assert.deepEqual(record.assetContacts.filter(a => a.family === 'roof-fixtures-v1').map(a => a.count).sort((a, b) => a - b), [2, 4]);
        for (const assembly of record.assetContacts) {
          assert.ok(assembly.draws <= 8);
          for (const contact of assembly.contacts) assert.ok(contact.gap !== null && contact.gap <= .003, `Detached ${assembly.family}/${contact.kind} at ${contact.position}`);
        }
      }
      if (siteProfile && id === 'candidate') {
        record.siteAssemblies = await evaluate(probeSiteAssemblies, { portProfile });
        await persist('candidate:site-assembly-contacts');
      }
      if (portProfile) {
        record.portCompositions = await evaluate(async cameras => {
          const THREE = await import('three'), { portPreviewEnvelope } = await import('./preview-envelope.mjs');
          return cameras.map(camera => {
            const rig = window.assetProbe.sceneFor('port', camera.portId);
            rig.scene.updateMatrixWorld(true);
            const actual = new THREE.Box3().setFromObject(rig.model);
            const retained = portPreviewEnvelope(THREE, camera.portId, actual);
            const assemblies = [], solids = [];
            rig.scene.traverse(object => {
              if (['facade-fixtures-v1', 'roof-fixtures-v1'].includes(object.userData.assetFamily)) assemblies.push(object);
              if (!object.isMesh || object === rig.water) return;
              for (let parent = object; parent; parent = parent.parent)
                if (['facade-fixtures-v1', 'roof-fixtures-v1'].includes(parent.userData.assetFamily)) return;
              solids.push(object);
            });
            return {
              portId: camera.portId, actual: { min: actual.min.toArray(), max: actual.max.toArray() },
              envelope: { min: retained.min.toArray(), max: retained.max.toArray() },
              contacts: assemblies.flatMap(group => group.userData.fixtures.map(fixture => {
                const roof = group.userData.assetFamily === 'roof-fixtures-v1';
                const position = new THREE.Vector3(...fixture.position);
                if (!roof) position.y += fixture.height / 2;
                group.localToWorld(position);
                const direction = (roof ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), fixture.rotation ?? 0)).transformDirection(group.matrixWorld);
                const hit = new THREE.Raycaster(position.clone().addScaledVector(direction, -.002), direction, 0, .025).intersectObjects(solids, false)[0];
                return { family: group.userData.assetFamily, kind: fixture.kind, gap: hit?.distance ?? null };
              })),
            };
          });
        }, profiles);
        for (const entry of record.portCompositions) {
          assert.deepEqual(entry.envelope, profiles.find(camera => camera.portId === entry.portId).envelope);
          assert.ok(entry.contacts.length > 0, `Missing contacts for ${entry.portId}`);
          for (const contact of entry.contacts) assert.ok(contact.gap !== null && contact.gap <= .003, `Detached ${entry.portId}/${contact.family}/${contact.kind}`);
        }
      }
      for (const camera of profiles) {
        const images = [];
        for (const suffix of portProfile ? ['-preroll-0', '-preroll-1', '', '-repeat'] : ['', '-repeat']) {
          const frame = await evaluate(camera => {
            const views = window.assetProbe, rig = views.sceneFor('port', camera.portId ?? 'port-ain-sokhna'), renderer = views.renderer;
            renderer.setSize(...camera.viewport, false); renderer.setViewport(0, 0, ...camera.viewport); renderer.setScissorTest(false);
            rig.camera.aspect = camera.viewport[0] / camera.viewport[1]; rig.camera.fov = camera.fov; rig.camera.zoom = 1; rig.camera.clearViewOffset();
            if (camera.near !== undefined) { rig.camera.near = camera.near; rig.camera.far = camera.far; }
            rig.camera.position.fromArray(camera.position); rig.camera.lookAt(...camera.target); rig.camera.updateProjectionMatrix(); rig.camera.updateMatrixWorld();
            rig.water.userData.time.value = 0; rig.scene.updateMatrixWorld(true);
            rig.reflection.update(renderer, rig.scene, rig.camera, ...camera.viewport); renderer.render(rig.scene, rig.camera);
            return { image: renderer.domElement.toDataURL(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
          }, camera);
          const bytes = Buffer.from(frame.image.split(',')[1], 'base64'); delete frame.image;
          const capture = await save(`${camera.id}${suffix}`, bytes, { camera, time: 0, ...frame, ...(suffix.startsWith('-preroll') ? { diagnosticPreroll: true } : {}) });
          if (!suffix.startsWith('-preroll')) images.push(capture);
        }
        if (images[0].pixelSha256 !== images[1].pixelSha256) fail(`${id}/${camera.id} repeat mismatch`);
      }
      if (frozenContract?.clarityReview?.neutral.length) {
        record.supplementCaptures = [];
        for (const camera of frozenContract.clarityReview.neutral) {
          const images = [];
          for (const suffix of ['-preroll-0', '-preroll-1', '', '-repeat']) {
            const frame = await evaluate(async camera => {
              const THREE = await import('three'), views = window.assetProbe;
              const rig = views.sceneFor('port', camera.portId), renderer = views.renderer;
              const previous = rig.scene.overrideMaterial, material = new THREE.MeshStandardMaterial(camera.material);
              try {
                rig.scene.overrideMaterial = material;
                renderer.setSize(...camera.viewport, false); renderer.setViewport(0, 0, ...camera.viewport); renderer.setScissorTest(false);
                rig.camera.aspect = camera.viewport[0] / camera.viewport[1]; rig.camera.fov = camera.fov; rig.camera.zoom = 1;
                rig.camera.near = camera.near; rig.camera.far = camera.far; rig.camera.clearViewOffset();
                rig.camera.position.fromArray(camera.position); rig.camera.lookAt(...camera.target);
                rig.camera.updateProjectionMatrix(); rig.camera.updateMatrixWorld(); rig.scene.updateMatrixWorld(true);
                renderer.render(rig.scene, rig.camera);
                return { image: renderer.domElement.toDataURL(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
              } finally { rig.scene.overrideMaterial = previous; material.dispose(); }
            }, camera);
            const bytes = Buffer.from(frame.image.split(',')[1], 'base64'); delete frame.image;
            const capture = await save(`${camera.id}${suffix}`, bytes,
              { camera, time: 0, ...frame, diagnosticPreroll: suffix.startsWith('-preroll') }, record.supplementCaptures);
            if (!suffix.startsWith('-preroll')) images.push(capture);
          }
          if (images[0].pixelSha256 !== images[1].pixelSha256) fail(`${id}/${camera.id} repeat mismatch`);
        }
      }
      await evaluate(() => window.assetProbe.dispose());
      await persist(`${id}:closing-component-browser`);
      record.componentCleanup = await closeDiagnosticBrowser(context, browser, operation => bounded(operation, 15000, true));
      context = null; browser = null;
      await persist(`${id}:component-browser-closed`);
      await openBrowser();
      record.applicationBrowserVersion = browser.version();
      await preparePage();
      await persist(`${id}:starting-application-context`);
      await page.goto(url); await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      await persist(`${id}:application-ready`);
      const applicationMetadata = async view => {
        const state = await evaluate(() => window.cityFramework.getState());
        assert.equal(state.time, 0); assert.equal(state.selectedId, view.selectedId); assert.deepEqual(state.miniatures.errors, []);
        const metadata = { cameras: state.miniatures.cameras, atlasCamera: state.camera, viewport: { width: 1920, height: 1080, dpr: 2 } };
        if (portProfile) assert.deepEqual(state.camera, view.camera, 'Frozen application camera changed');
        if (view.selector) {
          metadata.nativeInspector = await evaluate(view => {
            const canvas = document.querySelector(view.selector), inspector = document.querySelector('#inspector');
            if (!canvas) throw new Error(`Missing native inspector ${view.selectedId}`);
            const rect = canvas.getBoundingClientRect(), state = window.cityFramework.getState();
            const visible = [[rect.left + 2, rect.top + 2], [rect.right - 2, rect.bottom - 2], [(rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2]]
              .every(([x, y]) => document.elementFromPoint(x, y) === canvas);
            const cameras = state.miniatures.cameras.filter(camera => camera.id === view.selectedId && camera.aspect === view.canvasPixels[0] / view.canvasPixels[1]);
            if (cameras.length !== 1) throw new Error('Native inspector camera is absent or ambiguous');
            return { crop: view.crop, selector: view.selector, selectedId: inspector.dataset.entityId, dpr: devicePixelRatio,
              canvasPixels: [canvas.width, canvas.height], canvasRect: [rect.left, rect.top, rect.right, rect.bottom].map(value => value * devicePixelRatio),
              visible, scrollTop: inspector.scrollTop, camera: cameras[0] };
          }, view);
          validateNativePortCrop(metadata.nativeInspector, view);
          assert.deepEqual(metadata.nativeInspector.camera, report.nativeInspectorCameras[view.selectedId], 'Frozen native camera changed');
        }
        return metadata;
      };
      for (const view of applicationViews) {
        const { id: frameId, scenarioId, selectedId } = view;
        const frame = portProfile ? portCompositionFrame(view) : { scenarioId, selectedId, time: 0 }, images = [];
        await persist(`${id}:${frameId}:fonts`);
        await evaluate(() => document.fonts.ready.then(() => document.fonts.status));
        await persist(`${id}:${frameId}:capture-api`);
        await evaluate(frame => window.cityFramework.capture(frame), frame);
        await page.waitForTimeout(700);
        for (let preroll = 0; preroll < report.rasterReadiness.retainedPrerollFramesPerScenario; preroll++) {
          await evaluate(frame => window.cityFramework.capture(frame), frame);
          await page.waitForTimeout(300);
          const metadata = portProfile ? await applicationMetadata(view) : {};
          await save(`${frameId}-preroll-${preroll}`, await bounded(() => page.screenshot({ timeout: 20000 })), { frame, diagnosticPreroll: true, ...metadata });
        }
        for (const repeat of [false, true]) {
          await evaluate(frame => window.cityFramework.capture(frame), frame); await page.waitForTimeout(300);
          const metadata = await applicationMetadata(view);
          images.push(await save(`${frameId}${repeat ? '-repeat' : ''}`, await bounded(() => page.screenshot({ timeout: 20000 })), { frame, ...metadata }));
        }
        if (images[0].pixelSha256 !== images[1].pixelSha256) fail(`${id}/${frameId} repeat mismatch`);
      }
      if (portProfile) validatePortCompositionEvidence(record, report.nativeInspectorCameras, false);
      await evaluate(() => window.cityFramework.dispose()); assert.deepEqual(record.errors, []);
      assert.deepEqual(await inventory(artifact), record.files, 'Artifact changed during diagnostics');
    } catch (error) {
      record.operationError = error.stack;
      await persist(`${id}:operation-failed`);
      throw error;
    } finally {
      await persist(`${id}:closing-owned-resources`);
      let browserCleanup;
      try {
        browserCleanup = await closeDiagnosticBrowser(context, browser, operation => bounded(operation, 15000, true));
        await persist(`${id}:browser-closed`);
      }
      catch (error) {
        record.cleanupError = error.stack;
        await persist(`${id}:cleanup-failed`);
        throw record.operationError
          ? new AggregateError([new Error(record.operationError), error], 'Capture failed and owned browser cleanup also failed')
          : error;
      } finally {
        server.closeAllConnections();
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      }
      if (portProfile) {
        record.cleanup = { ...browserCleanup, serverClosed: !server.listening };
        assert.ok(Object.values(record.cleanup).every(value => value === true), 'Owned resource cleanup incomplete');
        record.cleanupComplete = true;
      }
    }
  }
  const [a, b] = report.variants;
  const unchanged = 'world-approved-overview.png';
  if (siteProfile) {
    for (const file of ['data\\terrain.bin', 'data\\land.json', 'data\\scene.json', 'data\\waterways.json']) {
      const before = a.files.find(entry => entry.path === file), after = b.files.find(entry => entry.path === file);
      assert.ok(before && after, `Missing geographic evidence: ${file}`);
      assert.equal(before.sha256, after.sha256, `Geographic data changed: ${file}`);
    }
  } else assert.equal(a.captures.find(c => c.file === unchanged).pixelSha256, b.captures.find(c => c.file === unchanged).pixelSha256, 'Coarse atlas and vessel-only overview must stay exact');
  for (const scenario of applicationViews.map(view => view.id)) {
    const before = a.captures.find(c => c.file === `${scenario}.png`), after = b.captures.find(c => c.file === `${scenario}.png`);
    assert.deepEqual(before.cameras, after.cameras, 'Camera fit/clock must not change');
    assert.deepEqual(before.atlasCamera, after.atlasCamera, 'Atlas camera must not change');
    if (portProfile) assert.deepEqual(before.nativeInspector, after.nativeInspector, 'Native inspector layout/crop/camera must not change');
  }
  if (portProfile) report.portCompositionGuardsComplete = true;
  report.status = report.failures.length ? 'FAIL' : 'PASS';
} catch (error) { report.status = 'FAIL'; fail(error.stack); throw error; }
finally {
  report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'diagnostic.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, frames: report.variants.reduce((sum, v) => sum + v.captures.length, 0), failures: report.failures, output }));
}
if (report.status !== 'PASS') process.exitCode = 1;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
