import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PORT_COMPOSITION_PLAN as plan, CLARITY_REVIEWS, portCompositionInventory, portCompositionFrame,
  portCompositionNativeCameras, validateNativePortCrop, validatePortCompositionEvidence, validatePortCompositionContract,
  probePortLighting, probeSiteAssemblies,
  DIAGNOSTIC_BROWSER_LIFECYCLE, closeDiagnosticBrowser,
} from '../scripts/asset-diagnostic.mjs';
import { portPreviewEnvelope } from '../src/preview-envelope.mjs';
import { industrialLights } from '../src/industrial-fixtures.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const nativeCameras = portCompositionNativeCameras(THREE);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const clone = value => structuredClone(value);
const nativeMetadata = view => ({
  crop: clone(view.crop), selector: view.selector, selectedId: view.selectedId, dpr: 2,
  canvasPixels: [574, 360], canvasRect: [3158, 365, 3732, 725],
  visible: true, scrollTop: 0, camera: nativeCameras[view.selectedId],
});
function fixtureRecord() {
  return {
    id: 'control', fixtureOnly: true, errors: [], files: [], cleanupComplete: true,
    componentCleanup: { contextClosed: true, browserClosed: true },
    browserVersion: 'fixture-browser', applicationBrowserVersion: 'fixture-browser',
    lighting: [2, 6, 6].map((count, index) => ({
      fixtures: Array.from({ length: count }, () => ({ kind: 'fixture-only' })), draws: 8, triangles: 100 * count,
      roadHeadBounds: index === 1 ? Array.from({ length: 4 }, () => ({ min: [0, .1, -1], max: [.2, .3, -.8] })) : [],
    })),
    portCompositions: plan.components.map(view => ({
      portId: view.portId, envelope: clone(view.envelope), actual: clone(view.envelope),
      contacts: [{ family: 'test-fixture', kind: 'fixture', gap: .002 }],
    })),
    captures: [...plan.components, ...plan.context, ...plan.native].flatMap(view => {
      const component = plan.components.includes(view), native = plan.native.includes(view);
      return ['-preroll-0', '-preroll-1', '', '-repeat'].map(suffix => ({
        file: `${view.id}${suffix}.png`, width: component ? 1600 : 3840, height: component ? 1000 : 2160,
        sha256: 'a'.repeat(64), pixelSha256: 'b'.repeat(64),
        ...(suffix.startsWith('-preroll') ? { diagnosticPreroll: true } : {}),
        ...(component ? { camera: clone(view), time: 0 } : {
          frame: portCompositionFrame(view), viewport: clone(plan.viewport), atlasCamera: clone(view.camera),
          cameras: [nativeCameras[native ? view.selectedId : 'port-tangier']],
          ...(native ? { nativeInspector: nativeMetadata(view) } : {}),
        }),
      }));
    }),
  };
}
function releaseScenes(scenes) {
  const resources = new Set();
  for (const scene of scenes) scene.traverse(object => {
    if (object.isInstancedMesh) resources.add(object);
    if (object.geometry) resources.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : object.material ? [object.material] : []) resources.add(material);
  });
  for (const resource of resources) resource.dispose();
}

test('browser cleanup closes both owned resources and verifies actual closure', async () => {
  const calls = [];
  let contextClosed = false, browserClosed = false;
  const context = { close: async () => { calls.push('context'); contextClosed = true; }, pages: () => contextClosed ? [] : [{}] };
  const browser = { close: async () => { calls.push('browser'); browserClosed = true; }, isConnected: () => !browserClosed };
  const bounded = async operation => { calls.push('bounded'); return operation(); };
  assert.deepEqual(await closeDiagnosticBrowser(context, browser, bounded), { contextClosed: true, browserClosed: true });
  assert.deepEqual(calls, ['bounded', 'context', 'bounded', 'browser']);
  await assert.rejects(closeDiagnosticBrowser(context, { close: async () => {}, isConnected: () => true }), /cleanup incomplete/);
});

test('failed context cleanup still closes the browser and never reports success', async () => {
  const contextError = new Error('context timeout'), browserError = new Error('browser timeout');
  let closed = false;
  const context = { close: async () => { throw contextError; } };
  await assert.rejects(closeDiagnosticBrowser(context, { close: async () => { closed = true; } }), error => error === contextError);
  assert.equal(closed, true);
  await assert.rejects(closeDiagnosticBrowser(context, { close: async () => { throw browserError; } }),
    error => error instanceof AggregateError && error.errors[0] === contextError && error.errors[1] === browserError);
  assert.deepEqual(await closeDiagnosticBrowser(undefined, undefined), { contextClosed: true, browserClosed: true });
});

test('nested road-light probes use actual port-local matrices and work without candidate metadata', async () => {
  const scene = new THREE.Scene(), model = new THREE.Group(), site = new THREE.Group(), nested = new THREE.Group();
  scene.add(model); model.add(site); site.add(nested);
  model.position.set(4, 3, 1); model.rotation.y = .55;
  const fixtures = [
    ...[-1.63, 1.6].map(x => ({ kind: 'apron', position: [x, .14, .65], height: .75, rotation: Math.PI })),
    ...[-1.52, -.55, .55, 1.52].map(x => ({ kind: 'road', position: [x, .14, -.84], height: .5825, rotation: x < 0 ? Math.PI / 2 : -Math.PI / 2 })),
  ];
  const lights = industrialLights(THREE, fixtures); nested.add(lights);
  try {
    const runtime = { THREE, rig: { scene, model } };
    const observed = await probePortLighting({ runtime });
    assert.equal(observed.length, 1);
    assert.equal(observed[0].roadHeadBounds.length, 4);
    assert.ok(observed[0].roadHeadBounds.every(bounds => bounds.max[2] < -.72));
    assert.ok(observed[0].draws <= 8);
    assert.ok(observed[0].triangles <= 1800 * fixtures.length);
    nested.remove(lights);
    await assert.rejects(probePortLighting({ runtime }), /four actual port road-light/);
    nested.add(lights);
    site.userData.sitePortId = 'port-ain-sokhna';
    model.userData.siteComposition = { portId: 'port-ain-sokhna' };
    assert.deepEqual(await probePortLighting({ runtime }), observed);
    site.position.z = 2;
    assert.ok((await probePortLighting({ runtime }))[0].roadHeadBounds.every(bounds => bounds.max[2] > -.72));
    site.position.z = 0;
    const head = lights.getObjectByName('lighting-housing-paint'); head.count--;
    await assert.rejects(probePortLighting({ runtime }), /incomplete port light housing/);
    head.count++;
    fixtures.forEach(fixture => { fixture.kind = 'apron'; });
    lights.userData.fixtures = clone(fixtures);
    await assert.rejects(probePortLighting({ runtime }), /incomplete port light housing|four actual port road-light/);
  } finally { releaseScenes([scene]); }
});

test('nested structural and district contacts are tested; facade fittings cannot stand in for missing walls', async () => {
  const rigs = {}, profiles = {}, walls = {}, buildings = {}, foundations = [];
  const mesh = (geometry, position) => {
    const value = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()); value.position.fromArray(position); return value;
  };
  for (const portId of ['port-tangier', 'port-barcelona', 'port-ain-sokhna']) {
    const scene = new THREE.Scene(), model = new THREE.Group(), site = new THREE.Group(), nested = new THREE.Group();
    scene.add(model); model.add(site); site.add(nested);
    rigs[portId] = { scene, model };
    if (portId === 'port-ain-sokhna') {
      const district = new THREE.Group(), services = new THREE.Group(), tanks = new THREE.Group();
      district.position.set(5, 1, -4); scene.add(district); district.add(services); services.add(tanks);
      tanks.userData = { assetFamily: 'storage-tanks-v1', fixtures: [0, 2, 4, 6].map(x => ({ position: [x, 0, 0] })) };
      for (const x of [0, 2, 4, 6]) {
        const wrapper = new THREE.Group(), foundation = mesh(new THREE.BoxGeometry(1, .1, 1), [x, -.05, 0]);
        wrapper.name = 'district-foundation'; services.add(wrapper); wrapper.add(foundation); foundations.push(foundation);
      }
      continue;
    }
    const building = new THREE.Group(), structuralWrapper = new THREE.Group(), facade = new THREE.Group();
    nested.add(building); building.add(structuralWrapper, facade);
    const wall = mesh(new THREE.BoxGeometry(1, .4, .5), [0, .2, 0]);
    structuralWrapper.add(wall); walls[portId] = wall; buildings[portId] = building;
    facade.userData.assetFamily = 'facade-fixtures-v1';
    facade.add(mesh(new THREE.PlaneGeometry(1, .4), [0, .2, .25]));
    building.userData = { assetFamily: 'port-buildings-v1', siteProfile: { id: portId },
      wallSockets: [{ position: [0, 0, .25], height: .4, outward: [0, 0, 1] }] };
    const containers = new THREE.Group(); nested.add(containers);
    containers.userData = { assetFamily: 'cargo-containers-v1', fixtures: [0, 1, 2].flatMap(level =>
      [0, 1, 2, 3, 4, 5].map(x => ({ position: [x, .14 + .16 * level, 0], height: .16 }))) };
    profiles[portId] = { container: { stackHeights: [3, 3, 3, 3, 3, 3] } };
  }
  try {
    const runtime = { THREE, views: { sceneFor: (_, id) => rigs[id] }, profiles };
    const observed = await probeSiteAssemblies({ portProfile: true, runtime });
    assert.deepEqual(observed.buildings.map(value => value.facadeContacts.length), [1, 1]);
    assert.deepEqual(observed.stacks.map(value => value.containers), [18, 18]);
    assert.equal(observed.tanks.length, 4);
    walls['port-tangier'].position.z = -1;
    await assert.rejects(probeSiteAssemblies({ portProfile: true, runtime }), /Detached port facade port-tangier/);
    walls['port-tangier'].position.z = 0;
    const sockets = buildings['port-tangier'].userData.wallSockets;
    buildings['port-tangier'].userData.wallSockets = [];
    await assert.rejects(probeSiteAssemblies({ portProfile: true, runtime }), /Missing structural facade probes/);
    buildings['port-tangier'].userData.wallSockets = sockets;
    foundations[0].position.y -= .02;
    await assert.rejects(probeSiteAssemblies({ portProfile: true, runtime }), /Tank footing detached/);
  } finally { releaseScenes(Object.values(rigs).map(rig => rig.scene)); }
});

test('import is CPU-only; frozen inventory retains all five ports and every context', () => {
  assert.equal(Object.isFrozen(plan.native[0].crop), true);
  assert.equal(Object.isFrozen(plan.components[0].position), true);
  assert.equal(portCompositionInventory().length, 56);
  assert.equal(new Set(portCompositionInventory()).size, 56);
  assert.equal(portCompositionInventory().filter(file => file.includes('-preroll-')).length, 28);
  assert.equal(portCompositionInventory().filter(file => file.endsWith('-repeat.png')).length, 14);
  assert.equal(plan.version, 'port-compositions-v2');
  assert.equal(plan.baselineArtifact, '.design-workbench\\projects\\carbon-harbor\\implementation\\recovery\\20261007-site-composition-03-local\\site-composition-03\\artifact');
  assert.deepEqual(plan.packet, { components: 10, nativeCrops: 10, nativeContexts: 4, intentAnchors: 2, total: 26 });
  assert.deepEqual(plan.packetContextIds, ['presentation-evidence-journey', 'world-approved-overview']);
  assert.deepEqual(plan.surfacePacket.contextIds, ['presentation-evidence-journey', 'world-approved-overview',
    'world-reverse-installation', 'world-port-angle']);
  assert.equal(plan.surfacePacket.total, 10);
  assert.equal(plan.surfacePacket.nativeContexts, 8);
  assert.equal(Object.isFrozen(plan.surfacePacket.contextIds), true);
  assert.deepEqual(plan.components.map(view => view.portId), ['port-sines', 'port-barcelona', 'port-tangier', 'port-odesa', 'port-ain-sokhna']);
  assert.ok(portCompositionInventory().includes('presentation-evidence-journey-repeat.png'));
  assert.ok(portCompositionInventory().includes('world-approved-overview.png'));
  assert.deepEqual(plan.context.map(view => [view.id, view.camera]), [
    ['world-reverse-installation', { position: [43, 15, 21], target: [34, 0, 12], zoom: 2 }],
    ['presentation-evidence-journey', { position: [43, 15, 21], target: [34, 0, 12], zoom: 2 }],
    ['world-approved-overview', { position: [8, 68, 66], target: [3, 0, -1], zoom: 1 }],
    ['world-port-angle', { position: [-42, 33, 22], target: [-39, 0, -2], zoom: 1.5 }],
  ]);
});

test('one fixed complete-port camera contains every original authored envelope without fitting per variant', () => {
  for (const view of plan.components) {
    const bounds = new THREE.Box3(new THREE.Vector3(...view.envelope.min), new THREE.Vector3(...view.envelope.max));
    assert.deepEqual(portPreviewEnvelope(THREE, view.portId, bounds), bounds);
    const camera = new THREE.PerspectiveCamera(view.fov, view.viewport[0] / view.viewport[1], view.near, view.far);
    camera.position.fromArray(view.position); camera.lookAt(...view.target); camera.updateMatrixWorld();
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
      const point = new THREE.Vector3(x, y, z).project(camera);
      assert.ok(Math.abs(point.x) < .9 && Math.abs(point.y) < .9 && point.z > -1 && point.z < 1, `${view.portId}: clipped original envelope`);
    }
  }
});

test('CPU native camera reconstruction equals retained production Tangier metadata exactly', () => {
  assert.deepEqual(nativeCameras['port-tangier'], {
    kind: 'port', id: 'port-tangier', framing: 'inset',
    position: [-6.298893763978122, 5.965597327672514, 5.609754965902842],
    target: [0, .7962500238791108, .6112605893611909],
    zoom: .9788552415025571, fitZoom: .9788552415025571, zoomFactor: 1,
    fov: 34, aspect: 1.5944444444444446, view: null, time: 0,
  });
  for (const view of plan.native) validateNativePortCrop(nativeMetadata(view), view);
});

test('parent contract must freeze explicit native cameras, exact plan and complete sorted identities before execution', () => {
  const valid = {
    schemaVersion: 1, profile: 'port-compositions', frozenAt: '2026-10-07T00:00:00Z',
    browserLifecycle: DIAGNOSTIC_BROWSER_LIFECYCLE,
    plan: clone(plan), nativeInspectorCameras: clone(nativeCameras),
    adapterSha256: 'a'.repeat(64), packetAdapterSha256: 'b'.repeat(64),
    controlFiles: [{ path: 'index.html', sha256: 'c'.repeat(64) }],
    candidateFiles: [{ path: 'index.html', sha256: 'd'.repeat(64) }],
  };
  validatePortCompositionContract(valid, THREE);
  for (const browserMode of ['headed', 'headless']) validatePortCompositionContract({ ...clone(valid), browserMode }, THREE);
  assert.throws(() => validatePortCompositionContract({ ...clone(valid), browserMode: 'software' }, THREE), /Unknown browser mode/);
  for (const review of Object.values(CLARITY_REVIEWS)) {
    const bound = { ...clone(valid), clarityReview: clone(review) };
    validatePortCompositionContract(bound, THREE);
    bound.clarityReview.criterion = 'weakened';
    assert.throws(() => validatePortCompositionContract(bound, THREE), /Clarity review must be frozen/);
  }
  assert.throws(() => validatePortCompositionContract({ ...valid, clarityReview: { id: 'invented' } }, THREE), /Unknown clarity/);
  for (const mutate of [
    value => { delete value.browserLifecycle; },
    value => { value.browserLifecycle = 'reused-browser'; },
    value => { value.nativeInspectorCameras['port-sines'].zoom += .000001; },
    value => { value.plan.native[0].crop[0] += 1; },
    value => { value.plan.componentPrerolls = 3; },
    value => { value.frozenAt = '9999-01-01T00:00:00Z'; },
    value => { value.controlFiles = []; },
    value => { value.controlFiles[0].path = '..\\index.html'; },
    value => { value.candidateFiles.push(clone(value.candidateFiles[0])); },
    value => { value.packetAdapterSha256 = 'stale'; },
    value => { value.plan.version = 'port-compositions-v1'; },
    value => { value.plan.packet = { components: 10, nativeCrops: 10, intentAnchors: 2, total: 22 }; },
    value => { value.plan.packetContextIds.pop(); },
    value => { delete value.plan.surfacePacket; },
    value => { value.plan.surfacePacket.contextIds.pop(); },
    value => { value.plan.surfacePacket.meaningfulImprovement = 'Weakened'; },
  ]) {
    const invalid = clone(valid); mutate(invalid);
    assert.throws(() => validatePortCompositionContract(invalid, THREE));
  }
  const environment = {
    ...process.env, FRAMEWORK_DIAGNOSTIC_PROFILE: 'port-compositions',
    FRAMEWORK_DIAGNOSTIC_CONTROL: path.join(root, plan.baselineArtifact),
    FRAMEWORK_ARTIFACT_ROOT: path.join(root, 'not-a-candidate-fixture'),
    FRAMEWORK_OUTPUT: path.join(root, 'not-created-port-fixture-output'),
  };
  delete environment.FRAMEWORK_DIAGNOSTIC_CONTRACT;
  delete environment.FRAMEWORK_DIAGNOSTIC_CONTROL_REPORT;
  const result = spawnSync(process.execPath, [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'asset-diagnostic.mjs')], {
    encoding: 'utf8', env: environment, timeout: 15000,
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Port compositions require an absolute parent-frozen diagnostic contract/);
});

test('native crop rejects hidden, resized, moved, scrolled, wrong-selected and substitute component views', () => {
  const view = plan.native[0];
  for (const mutate of [
    value => { value.visible = false; },
    value => { value.selectedId = 'port-tangier'; },
    value => { value.canvasPixels = [1600, 1000]; },
    value => { value.canvasRect[2] += 1; },
    value => { value.canvasRect = [0, 0, 574, 360]; },
    value => { value.crop = [0, 0, 1600, 1000]; },
    value => { value.dpr = 1; },
    value => { value.scrollTop = 10; },
    value => { value.selector = 'canvas'; },
  ]) {
    const metadata = clone(nativeMetadata(view)); mutate(metadata);
    assert.throws(() => validateNativePortCrop(metadata, view));
  }
});

test('inheritance validates complete inventory, explicit cameras, contacts, dimensions and repeat pixels', () => {
  validatePortCompositionEvidence(fixtureRecord(), nativeCameras);
  for (const mutate of [
    value => value.captures.pop(),
    value => { value.componentCleanup.browserClosed = false; },
    value => { value.applicationBrowserVersion = 'different-browser'; },
    value => value.captures.push(clone(value.captures[0])),
    value => { value.captures[0].camera.position[0] += 1; },
    value => { value.captures[0].diagnosticPreroll = false; },
    value => { value.captures[0].width = 100; },
    value => { value.captures[0].sha256 = 'bad'; },
    value => { value.captures.find(frame => frame.file === 'native-port-sines.png').nativeInspector.camera.zoom += .01; },
    value => { value.portCompositions[0].contacts[0].gap = .004; },
    value => { value.portCompositions[0].actual.max[1] += .1; },
    value => { value.lighting[1].roadHeadBounds.pop(); },
    value => { value.lighting[1].roadHeadBounds[0].max[2] = -.7; },
    value => { value.errors.push('renderer error'); },
  ]) {
    const record = clone(fixtureRecord()); mutate(record);
    assert.throws(() => validatePortCompositionEvidence(record, nativeCameras));
  }
});

test('Story mismatch blocks inheritance but remains reportable as failed diagnostic evidence, never waived', () => {
  const record = fixtureRecord();
  record.captures.find(frame => frame.file === 'presentation-evidence-journey-repeat.png').pixelSha256 = 'c'.repeat(64);
  assert.throws(() => validatePortCompositionEvidence(record, nativeCameras), /Exact repeat failed: presentation-evidence-journey/);
  validatePortCompositionEvidence(record, nativeCameras, false);
});

test('real packet adapter labels synthetic CPU pixels, retains originals and rejects incomplete or changed evidence', { timeout: 300000 }, async () => {
  const directory = path.join(root, 'apps', 'carbon-harbor', `.port-composition-test-${randomUUID()}`);
  await mkdir(directory);
  try {
    const adapter = await readFile(path.join(root, 'apps', 'carbon-harbor', 'scripts', 'asset-diagnostic.mjs'));
    const packetScript = path.join(root, 'apps', 'carbon-harbor', 'scripts', 'diagnostic-packet.py');
    const record = fixtureRecord();
    const report = {
      schemaVersion: 1, fixtureOnly: true, profile: 'port-compositions', status: 'FAIL',
      browserLifecycle: DIAGNOSTIC_BROWSER_LIFECYCLE,
      adapterSha256: hash(adapter), portCompositionPlan: plan, nativeInspectorCameras: nativeCameras,
      portCompositionGuardsComplete: true, failures: ['control/presentation-evidence-journey repeat mismatch'],
      variants: [record, { ...clone(record), id: 'candidate' }],
    };
    await writeFile(path.join(directory, 'adapter.mjs'), adapter);
    const fixture = {
      directory, report, contract: {
        fixtureOnly: true, schemaVersion: 1, profile: 'port-compositions', frozenAt: '2026-10-07T00:00:00Z', plan, adapterSha256: hash(adapter),
        browserLifecycle: DIAGNOSTIC_BROWSER_LIFECYCLE,
        packetAdapterSha256: hash(await readFile(packetScript)), nativeInspectorCameras: nativeCameras,
        controlFiles: [], candidateFiles: [],
      },
    };
    const generate = spawnSync('python', ['-c', `
import hashlib,json,sys
from pathlib import Path
from PIL import Image,ImageDraw
data=json.load(sys.stdin); root=Path(data["directory"]); report=data["report"]; contract=data["contract"]
digest=lambda b:hashlib.sha256(b).hexdigest()
images={}
for size in [(1600,1000),(3840,2160)]:
    image=Image.new("RGB",size,"#31546c")
    ImageDraw.Draw(image).rectangle((20,20,120,100),fill="#aa7755")
    filename=root/("fixture-%s.png"%size[0]); image.save(filename)
    images[size]=(filename.read_bytes(),digest(image.tobytes()))
for variant in report["variants"]:
    folder=root/variant["id"]; folder.mkdir()
    for capture in variant["captures"]:
        image,pixels=images[(capture["width"],capture["height"])]
        if variant["id"]=="control" and capture["file"]=="presentation-evidence-journey-repeat.png":
            changed=Image.new("RGB",(3840,2160),"#31546d"); filename=root/"fixture-repeat-failure.png"; changed.save(filename)
            image=filename.read_bytes(); pixels=digest(changed.tobytes())
        (folder/capture["file"]).write_bytes(image)
        capture["sha256"]=digest(image); capture["pixelSha256"]=pixels
contract["intentAnchors"]=[]
for index in range(2):
    filename=root/("intent-%s.png"%index)
    Image.new("RGB",(64,36),("#244452","#465d60")[index]).save(filename)
    contract["intentAnchors"].append({"path":str(filename.resolve()),"sha256":digest(filename.read_bytes())})
raw=json.dumps(contract).encode(); (root/"frozen-contract.json").write_bytes(raw)
report["contractSha256"]=digest(raw); (root/"diagnostic.json").write_text(json.dumps(report))
`], { input: JSON.stringify(fixture), encoding: 'utf8', timeout: 60000 });
    assert.equal(generate.status, 0, generate.stderr);
    const command = output => [packetScript, '--diagnostic', path.join(directory, 'diagnostic.json'), '--output', path.join(directory, output),
      '--profile', 'port-compositions', '--reference', path.join(directory, 'intent-0.png'), '--reference', path.join(directory, 'intent-1.png')];
    const result = spawnSync('python', command('packet'), { encoding: 'utf8', timeout: 90000 });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).images, 26);
    const packet = JSON.parse(await readFile(path.join(directory, 'packet', 'blind', 'packet.json')));
    assert.equal(packet.outputSchema.perPort.length, 5);
    assert.ok(packet.outputSchema.comparisonBasis);
    assert.equal(packet.outputSchema.omittedFamiliesNotApproved, true);
    assert.equal(packet.outputSchema.occludedOrUnreadableFamiliesNotApproved, true);
    assert.deepEqual(packet.outputSchema.nativeContextFindings.map(entry => entry.scenarioId), plan.packetContextIds);
    assert.deepEqual(packet.requiredCoverage.nativeContextPairs, plan.packetContextIds.map(scenarioId => ({
      scenarioId, files: ['A', 'B'].map(label => `${label}-${scenarioId}.png`),
    })));
    assert.deepEqual(packet.requiredCoverage.omittedContextNotVisuallyApproved, ['world-reverse-installation', 'world-port-angle']);
    assert.ok(packet.qualifications.some(text => text.includes('presentation-evidence-journey.png') && text.includes('repeat failures')));
    assert.ok(packet.qualifications.some(text => text.includes('fresh-browser-per-phase')));
    const mapping = JSON.parse(await readFile(path.join(directory, 'packet', 'mapping.json')));
    const crops = mapping.filter(entry => entry.provenance?.surface === 'native-application-inspector');
    assert.equal(crops.length, 10);
    for (const entry of crops) {
      assert.deepEqual(entry.transform.scale, [1, 1]);
      assert.deepEqual(entry.crop, [3112, 168, 3808, 1904]);
      assert.deepEqual(entry.size, [696, 1772]);
      assert.equal(hash(await readFile(entry.retainedOriginal)), entry.sourceSha256);
      assert.match(entry.file, /^[AB]-native-port-[a-z-]+-native\.png$/);
    }
    const contexts = mapping.filter(entry => entry.provenance?.surface === 'native-application-context');
    assert.equal(contexts.length, 4);
    assert.equal(mapping.filter(entry => entry.provenance?.nativeUseScale).length, 14);
    for (const entry of contexts) {
      assert.equal(entry.crop, null);
      assert.equal(entry.native, true);
      assert.equal(entry.provenance.nativeUseScale, true);
      assert.deepEqual(entry.originalSize, [3840, 2160]);
      assert.deepEqual(entry.size, [3840, 2196]);
      assert.deepEqual(entry.transform, { sourceRect: [0, 0, 3840, 2160], scale: [1, 1], destinationRect: [0, 36, 3840, 2196] });
      assert.equal(entry.contentPixelSha256, entry.originalPixelSha256);
      assert.equal(hash(await readFile(entry.retainedOriginal)), entry.sourceSha256);
      assert.match(entry.file, /^[AB]-(presentation-evidence-journey|world-approved-overview)\.png$/);
    }
    const verify = spawnSync('python', ['-c', `
import json,sys,hashlib
from pathlib import Path
from PIL import Image
root=Path(sys.argv[1])
for entry in json.loads((root/"mapping.json").read_text()):
    if not entry.get("provenance",{}): continue
    source=Image.open(entry["source"])
    content=source.crop(entry["crop"]) if entry["crop"] else source
    labelled=Image.open(root/"blind"/entry["file"])
    assert content.tobytes()==labelled.crop((0,36,labelled.width,labelled.height)).tobytes()
    assert hashlib.sha256(content.tobytes()).hexdigest()==entry["contentPixelSha256"]
`, path.join(directory, 'packet')], { encoding: 'utf8', timeout: 30000 });
    assert.equal(verify.status, 0, verify.stderr);
    const original = JSON.parse(await readFile(path.join(directory, 'diagnostic.json')));
    const surfaces = spawnSync('python', [...command('surfaces'), '--focus', 'surface-hierarchy'],
      { encoding: 'utf8', timeout: 90000 });
    assert.equal(surfaces.status, 0, surfaces.stderr);
    assert.equal(JSON.parse(surfaces.stdout).images, 10);
    const surfacePacket = JSON.parse(await readFile(path.join(directory, 'surfaces', 'blind', 'packet.json')));
    assert.equal(surfacePacket.outputSchema.perPort, undefined);
    assert.equal(surfacePacket.meaningfulImprovement, plan.surfacePacket.meaningfulImprovement);
    assert.deepEqual(surfacePacket.outputSchema.nativeContextFindings.map(frame => frame.scenarioId), plan.surfacePacket.contextIds);
    assert.deepEqual(surfacePacket.requiredCoverage.nativeContextPairs, plan.surfacePacket.contextIds.map(scenarioId => ({
      scenarioId, files: ['A', 'B'].map(label => `${label}-${scenarioId}.png`),
    })));
    assert.ok(surfacePacket.qualifications.some(text => text.includes('repeat failures')));
    const surfaceMapping = JSON.parse(await readFile(path.join(directory, 'surfaces', 'mapping.json')));
    assert.equal(surfaceMapping.filter(entry => entry.provenance?.surface === 'native-application-context').length, 8);
    for (const entry of surfaceMapping) {
      assert.deepEqual(entry.transform.scale, [1, 1]);
      assert.equal(entry.crop, null);
      assert.equal(entry.contentPixelSha256, entry.originalPixelSha256);
      assert.equal(hash(await readFile(entry.retainedOriginal)), entry.sourceSha256);
      assert.deepEqual(entry.size, entry.file.startsWith('intent-') ? [64, 72] : [3840, 2196]);
    }
    const verifySurfaces = spawnSync('python', ['-c', `
import json,sys
from pathlib import Path
from PIL import Image
root=Path(sys.argv[1])
for entry in json.loads((root/"mapping.json").read_text()):
    source=Image.open(entry["source"]); labelled=Image.open(root/"blind"/entry["file"])
    assert source.tobytes()==labelled.crop((0,36,labelled.width,labelled.height)).tobytes()
`, path.join(directory, 'surfaces')], { encoding: 'utf8', timeout: 30000 });
    assert.equal(verifySurfaces.status, 0, verifySurfaces.stderr);
    const frozenBytes = await readFile(path.join(directory, 'frozen-contract.json'));
    const unboundContract = JSON.parse(frozenBytes), unboundReport = clone(original);
    delete unboundContract.plan.surfacePacket; delete unboundReport.portCompositionPlan.surfacePacket;
    const unboundBytes = Buffer.from(JSON.stringify(unboundContract));
    unboundReport.contractSha256 = hash(unboundBytes);
    await writeFile(path.join(directory, 'frozen-contract.json'), unboundBytes);
    await writeFile(path.join(directory, 'diagnostic.json'), JSON.stringify(unboundReport));
    const unbound = spawnSync('python', [...command('unbound-surfaces'), '--focus', 'surface-hierarchy'],
      { encoding: 'utf8', timeout: 30000 });
    assert.notEqual(unbound.status, 0);
    assert.match(unbound.stderr, /selection was not prospectively frozen/);
    await writeFile(path.join(directory, 'frozen-contract.json'), frozenBytes);
    await writeFile(path.join(directory, 'diagnostic.json'), JSON.stringify(original));
    const unfrozenClarity = spawnSync('python', [...command('unfrozen-clarity'), '--focus', 'clarity'], { encoding: 'utf8', timeout: 30000 });
    assert.notEqual(unfrozenClarity.status, 0);
    assert.match(unfrozenClarity.stderr, /Clarity selection was not prospectively frozen/);
    for (const [id, expectedCount] of [['water', 10], ['terrain', 14], ['objects', 10], ['integrated', 14], ['construction', 18]]) {
      const review = clone(CLARITY_REVIEWS[id]), report = clone(original), contract = JSON.parse(frozenBytes);
      report.clarityReview = review; contract.clarityReview = review;
      for (const variant of report.variants) {
        variant.supplementCaptures = [];
        const sourceCapture = variant.captures.find(capture => capture.file === 'port-composition-sines.png');
        for (const view of review.neutral) for (const suffix of ['-preroll-0', '-preroll-1', '', '-repeat']) {
          const capture = { ...clone(sourceCapture), file: view.id + suffix + '.png', camera: view,
            diagnosticPreroll: suffix.startsWith('-preroll') };
          variant.supplementCaptures.push(capture);
          await writeFile(path.join(directory, variant.id, capture.file),
            await readFile(path.join(directory, variant.id, sourceCapture.file)));
        }
      }
      const bytes = Buffer.from(JSON.stringify(contract)); report.contractSha256 = hash(bytes);
      await writeFile(path.join(directory, 'frozen-contract.json'), bytes);
      await writeFile(path.join(directory, 'diagnostic.json'), JSON.stringify(report));
      const result = spawnSync('python', [...command(`clarity-${id}`), '--focus', 'clarity'], { encoding: 'utf8', timeout: 90000 });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(JSON.parse(result.stdout).images, expectedCount);
      const packet = JSON.parse(await readFile(path.join(directory, `clarity-${id}`, 'blind', 'packet.json')));
      assert.equal(packet.meaningfulImprovement, review.criterion);
      assert.deepEqual(packet.requiredCoverage.nativePortPairs, review.portIds);
      const mapping = JSON.parse(await readFile(path.join(directory, `clarity-${id}`, 'mapping.json')));
      assert.equal(mapping.filter(entry => entry.provenance?.surface === 'neutral-geometry-diagnostic').length, 2 * review.neutral.length);
      for (const entry of mapping) {
        assert.deepEqual(entry.transform.scale, [1, 1]);
        if (!entry.crop) assert.equal(entry.contentPixelSha256, entry.originalPixelSha256);
      }
      if (review.neutral.length) {
        report.variants[0].supplementCaptures.pop();
        await writeFile(path.join(directory, 'diagnostic.json'), JSON.stringify(report));
        const missing = spawnSync('python', [...command('missing-neutral'), '--focus', 'clarity'], { encoding: 'utf8', timeout: 90000 });
        assert.notEqual(missing.status, 0); assert.match(missing.stderr, /Missing neutral shape evidence/);
      }
    }
    await writeFile(path.join(directory, 'frozen-contract.json'), frozenBytes);
    await writeFile(path.join(directory, 'diagnostic.json'), JSON.stringify(original));
    for (const [name, mutate, message] of [
      ['lifecycle', value => { value.browserLifecycle = 'reused-browser'; }, /Changed frozen browser lifecycle/],
      ['component-cleanup', value => { value.variants[0].componentCleanup.browserClosed = false; }, /Unverified component browser cleanup/],
      ['application-browser', value => { value.variants[0].applicationBrowserVersion = 'different-browser'; }, /changed application browser/],
      ['paired-browser', value => { value.variants[1].browserVersion = value.variants[1].applicationBrowserVersion = 'different-browser'; }, /Changed paired browser version/],
      ['missing', value => value.variants[0].captures.pop(), /Incomplete captures/],
      ['missing-context', value => { value.variants[0].captures = value.variants[0].captures.filter(frame => frame.file !== 'presentation-evidence-journey.png'); }, /Incomplete captures/],
      ['resized-context', value => { value.variants[0].captures.find(frame => frame.file === 'world-approved-overview.png').width = 1920; }, /Changed retained pixel evidence/],
      ['resized', value => { value.variants[0].captures.find(frame => frame.file === 'native-port-sines.png').nativeInspector.canvasPixels = [1600, 1000]; }, /Native crop/],
      ['incomplete', value => { value.portCompositionGuardsComplete = false; }, /Incomplete port composition/],
    ]) {
      const invalid = clone(original); mutate(invalid);
      await writeFile(path.join(directory, 'diagnostic.json'), JSON.stringify(invalid));
      const rejected = spawnSync('python', command(name), { encoding: 'utf8', timeout: 90000 });
      assert.notEqual(rejected.status, 0); assert.match(rejected.stderr, message);
    }
    const legacy = spawnSync('python', ['-c', `
import hashlib,json,subprocess,sys
from pathlib import Path
root=Path(sys.argv[1]); script=Path(sys.argv[2]); digest=lambda b:hashlib.sha256(b).hexdigest()
common=[("apron-fixture-front",None,None),("road-fixture-reverse",None,None),
        ("presentation-evidence-journey",None,[1920,1080]),
        ("presentation-evidence-journey",[2060,650,3600,1810],None),
        ("world-reverse-installation",None,[1920,1080])]
site=[("tangier-buildings",None,None),("barcelona-buildings",None,None),("cargo-assembly",None,None),
      ("storage-assembly",None,None),("world-port-angle",None,[1920,1080]),
      ("world-port-angle",[850,300,2650,1800],None),
      ("presentation-evidence-journey",[2060,300,3800,1810],None)]
cases={
    "industrial-lighting":common,
    "industrial-kit":common+[("office-assembly",None,None),("warehouse-assembly",None,None)],
    "site-hierarchy":site,
    "hierarchy-assemblies":site+[("quay-assembly",None,None),("district-assembly",None,None)],
    "atlas-detail":[("world-port-angle",None,[1920,1080]),("world-port-angle",[1030,780,2100,1510],None)]
}
for profile,selections in cases.items():
    base=root/("legacy-"+profile); base.mkdir(); variants=[]
    for variant in ["control","candidate"]:
        folder=base/variant; folder.mkdir(); captures=[]
        for name in dict.fromkeys(selection[0] for selection in selections):
            source=root/("fixture-3840.png" if name.startswith(("world-","presentation-")) else "fixture-1600.png")
            image=source.read_bytes()
            for suffix in ["","-repeat"]:
                filename=name+suffix+".png"; (folder/filename).write_bytes(image)
                capture={"file":filename,"sha256":digest(image),"pixelSha256":"identical-fixture-pixels"}
                if profile=="atlas-detail": capture.update({"camera":{},"miniatureCameras":[]})
                elif name.startswith(("world-","presentation-")): capture.update({"atlasCamera":{},"cameras":[]})
                captures.append(capture)
        variants.append({"id":variant,("frames" if profile=="atlas-detail" else "captures"):captures})
    diagnostic=base/"diagnostic.json"; diagnostic.write_text(json.dumps({"profile":profile,"status":"PASS","variants":variants}))
    output=base/"packet"
    result=subprocess.run([sys.executable,str(script),"--diagnostic",str(diagnostic),"--output",str(output),
                           "--reference",str(root/"intent-0.png"),"--reference",str(root/"intent-1.png")],capture_output=True,text=True)
    assert result.returncode==0,result.stderr
    mapping=json.loads((output/"mapping.json").read_text())
    assert len(mapping)==2*len(selections)+2,(profile,len(mapping))
    for index,(name,crop,size) in enumerate(selections):
        for offset in [0,len(selections)]:
            entry=mapping[index+offset]
            assert entry["crop"]==crop and entry["native"]==(size is None), (profile,entry)
            assert "provenance" not in entry and "transform" not in entry, "Legacy mapping semantics changed"
            dimensions=size or ([crop[2]-crop[0],crop[3]-crop[1]] if crop else entry["originalSize"])
            assert entry["size"]==[dimensions[0],dimensions[1]+36]
print("All five legacy packet inventories, crops, resize flags and labels unchanged")
`, directory, packetScript], { encoding: 'utf8', timeout: 60000 });
    assert.equal(legacy.status, 0, legacy.stderr);
    assert.match(legacy.stdout, /All five legacy packet inventories/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
