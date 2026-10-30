import { createRequire } from 'node:module';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../../tools/ui-framework-tools/scripts/server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const artifact = process.env.FRAMEWORK_ARTIFACT_ROOT, output = process.env.FRAMEWORK_OUTPUT;
if (!artifact || !output || !path.isAbsolute(artifact) || !path.isAbsolute(output)) throw new Error('Explicit absolute artifact and new output roots are required');
await mkdir(output, { recursive: false });
const files = [];
for (const relative of (await readdir(artifact, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile()).map(entry => path.relative(artifact, path.join(entry.parentPath, entry.name))).sort()) {
  files.push({ path: relative, sha256: createHash('sha256').update(await readFile(path.join(artifact, relative))).digest('hex') });
}
const report = { status: 'RUNNING', scope: 'Supplemental recovery checks, not canonical acceptance', artifact, files, errors: [], checks: {}, performance: [] };
const adapterBytes = await readFile(fileURLToPath(import.meta.url));
report.adapterSha256 = createHash('sha256').update(adapterBytes).digest('hex');
await writeFile(path.join(output, 'preview-adapter.mjs'), adapterBytes);
await writeFile(path.join(output, 'artifact-files.json'), JSON.stringify(files, null, 2));
const server = await startServer({ root: artifact, port: 0 });
let browser = await chromium.launch({ channel: 'msedge', headless: true });
const url = `http://127.0.0.1:${server.address().port}`;
let page;
async function bounded(operation, label, milliseconds = 30000) {
  let timer;
  try {
    return await Promise.race([operation(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`Preview check timed out: ${label}`)), milliseconds);
    })]);
  } finally { clearTimeout(timer); }
}
const checkpoint = () => writeFile(path.join(output, 'checkpoint.json'), JSON.stringify(report, null, 2) + '\n');
function observe(page) {
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
}
const frame = (scenarioId, selectedId, time = 0) => ({ scenarioId, selectedId, time });
const pixels = async selector => page.locator(selector).evaluate(canvas => canvas.toDataURL());
const assertPreviewCameraMotion = async expectedTime => {
  const cameras = await page.evaluate(() => window.cityFramework.getState().miniatures.cameras);
  assert.ok(cameras.length > 0);
  for (const camera of cameras) {
    const harbor = camera.framing === 'harbor', phase = expectedTime * .36;
    const iconAngles = { 'shipment-026': -.9, 'shipment-031': .95, 'shipment-034': -1.35 };
    const baseTheta = harbor ? -.55 : camera.framing === 'icon' ? iconAngles[camera.id] : -.9;
    assert.equal(camera.baseTheta, baseTheta);
    const actualTheta = Math.atan2(camera.position[0] - camera.target[0], camera.position[2] - camera.target[2]);
    assert.equal(camera.time, expectedTime);
    if (camera.kind === 'port') {
      // Ports orbit endlessly (one turn per 96 s) with an incommensurate breathing zoom-out (37 s, 14% deep).
      assert.equal(camera.motion, 'orbit');
      const expectedTheta = baseTheta + Math.PI * 2 * (expectedTime % 96) / 96;
      assert.ok(Math.abs(Math.atan2(Math.sin(actualTheta - expectedTheta), Math.cos(actualTheta - expectedTheta))) < 1e-12, 'Actual camera must use the endless orbit');
      assert.equal(camera.zoomFactor, 1 - .14 / 2 * (1 - Math.cos(Math.PI * 2 * (expectedTime % 37) / 37)));
      assert.ok(camera.zoomFactor >= .86 && camera.zoomFactor <= 1);
    } else {
      const expectedTheta = baseTheta + Math.sin(phase) * (harbor ? .12 : .28);
      assert.ok(Math.abs(actualTheta - expectedTheta) < 1e-12, 'Actual camera must use the faster bounded orbit');
      assert.equal(camera.zoomFactor, 1 - .0125 * (1 - Math.cos(phase)));
      assert.ok(camera.zoomFactor >= .975 && camera.zoomFactor <= 1);
    }
    assert.ok(camera.fitZoom > 0 && camera.zoom <= camera.fitZoom, 'Zoom must never exceed the complete-model fit');
    assert.equal(camera.zoom, camera.fitZoom * camera.zoomFactor);
  }
  return cameras;
};
const assertVesselPresence = async () => {
  const fractions = await page.locator('canvas[data-model-kind=vessel]').evaluateAll(canvases => canvases.filter(canvas => canvas.getClientRects().length).map(canvas => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    let vesselPixels = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index] > data[index + 2] * .9 && data[index + 1] > 70) vesselPixels++;
    }
    return { id: canvas.dataset.modelId, fraction: vesselPixels / (data.length / 4) };
  }));
  assert.ok(fractions.length > 0, 'Expected visible vessel previews');
  for (const { id, fraction } of fractions) assert.ok(fraction > .01, `${id} must contain its light/deck palette, not only moving blue water`);
};
const capture = async (value, name) => {
  await page.evaluate(value => window.cityFramework.capture(value), value);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(output, `${name}.png`) });
};
try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  page = await context.newPage(); observe(page);
  await page.goto(url); await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
  await page.waitForFunction(() => window.cityFramework.getState().miniatures.renders > 5);
  const initial = await page.evaluate(() => window.cityFramework.getState());
      report.checks.bridgeGlazing=await page.evaluate(async variantId=>{
        const THREE=await import('three'),{vessel}=await import('./world.mjs');
        const checks=[];
        for(const detail of [false,true])for(const loading of [false,true]){
          const model=vessel('#244452',{detail,loading}),group=model.children[0];
          const panes=[];
          model.traverse(object=>{
            if(!object.isMesh)return;
            if(object.name==='bridge-window-glass'||object.material.color?.getHexString()==='8ab4bd')panes.push(object);
          });
          let paneCount=0;const offsets=[];
          for(const pane of panes){
            pane.geometry.computeBoundingBox();
            const matrix=new THREE.Matrix4();
            for(let i=0;i<pane.count;i++){
              pane.getMatrixAt(i,matrix);const center=new THREE.Vector3().setFromMatrixPosition(matrix);
              const box=pane.geometry.boundingBox.clone().applyMatrix4(matrix);paneCount++;
              const front=Math.abs(center.x)<.21;
              const offset=front?box.min.z+.455:Math.abs(center.x)-(box.max.x-box.min.x)/2-.235;
              offsets.push(offset);
              if(variantId==='control'&&Math.abs(offset-(front?.025:.0095))>1e-6)throw new Error('Original stand-off diagnosis differs');
              if(variantId==='flush-placement'&&Math.abs(offset-.0005)>1e-6)throw new Error('Pane not attached');
              if(variantId==='recessed-frames'){
                if(Math.abs(offset-.0015)>1e-6)throw new Error('Inset pane depth differs');
                const frame=group.getObjectByName('bridge-window-frame'),gasket=group.getObjectByName('bridge-window-gasket');
                if(!frame||!gasket||frame.count!==pane.count||gasket.count!==pane.count)throw new Error('Frame/pane instance mismatch');
                frame.getMatrixAt(i,matrix);
                const inverse=matrix.clone().invert();
                const local=center.clone().applyMatrix4(inverse);
                if(Math.abs(local.x)>1e-6||Math.abs(local.y)>1e-6||Math.abs(local.z-.001)>1e-6)throw new Error('Pane not inside aperture');
                const ray=new THREE.Raycaster(new THREE.Vector3(0,0,.02),new THREE.Vector3(0,0,-1),0,.04);
                for(const rim of [frame,gasket]){
                  const mesh=new THREE.Mesh(rim.geometry,rim.material);mesh.updateMatrixWorld();
                  if(ray.intersectObject(mesh).length)throw new Error('Window center aperture obstructed');
                }
                if(front){
                  if(box.min.x<-.213-1e-6||box.max.x>.213+1e-6)throw new Error('Front pane beyond cabin flat face');
                }else if(box.min.z<-.703-1e-6||box.max.z>-.477+1e-6)throw new Error('Side pane beyond cabin flat face');
              }
            }
          }
          if(paneCount!==(detail?15:7))throw new Error('Missing navigation panes');
          checks.push({detail,loading,paneCount,minWallOffset:Math.min(...offsets),maxWallOffset:Math.max(...offsets)});
          const geometries=new Set(),materials=new Set();
          model.traverse(object=>{if(object.isInstancedMesh)object.dispose();if(object.geometry)geometries.add(object.geometry);if(object.material)materials.add(object.material);});
          geometries.forEach(geometry=>geometry.dispose());materials.forEach(material=>material.dispose());
        }
        return checks;
      } ,'recessed-frames');

  report.checks.hullNormalContinuity = await page.evaluate(async () => {
    const inspectLoftedHull = function inspectLoftedHull(THREE, group) {
  const names = ['hero-hull-underwater', 'hero-hull-boot-topping', 'hero-hull-topsides'];
  const bands = names.map(name => {
    const mesh = group.getObjectByName(name);
    if (!mesh?.isMesh || !mesh.geometry.index) throw new Error(`Missing indexed hull band: ${name}`);
    return mesh;
  });
  let vertices = 0, triangles = 0, maxUnitError = 0, minOutwardDot = Infinity, minNormalOutwardDot = Infinity, downwardCapFaces = 0;
  const sections = [];
  for (const [band, mesh] of bands.entries()) {
    const geometry = mesh.geometry, position = geometry.attributes.position, normal = geometry.attributes.normal;
    if (!normal || normal.count !== position.count) throw new Error(`Incomplete hull normals: ${mesh.name}`);
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < position.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i), n = new THREE.Vector3().fromBufferAttribute(normal, i);
      if (![...p.toArray(), ...n.toArray()].every(Number.isFinite)) throw new Error(`Nonfinite hull vertex: ${mesh.name}`);
      maxUnitError = Math.max(maxUnitError, Math.abs(n.length() - 1));
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); vertices++;
    }
    for (let i = 0; i < position.count; i++) {
      const p = new THREE.Vector3().fromBufferAttribute(position, i), n = new THREE.Vector3().fromBufferAttribute(normal, i);
      if (band === 0 && Math.abs(p.y - minY) < 1e-7 && n.y < -.999999) continue;
      const dot = n.dot(new THREE.Vector3(p.x, 0, p.z - .2).normalize());
      if (dot <= 0) throw new Error(`Inward hull normal: ${mesh.name}`);
      minNormalOutwardDot = Math.min(minNormalOutwardDot, dot);
    }
    const boundary = height => new Set(Array.from({ length: position.count }, (_, i) => i)
      .filter(i => Math.abs(position.getY(i) - height) < 1e-7)
      .map(i => `${position.getX(i)},${position.getZ(i)}`));
    sections.push({ minY, maxY, bottom: boundary(minY), top: boundary(maxY) });
    for (let i = 0; i < geometry.index.count; i += 3) {
      const indices = [0, 1, 2].map(offset => geometry.index.getX(i + offset));
      if (indices.some(index => !Number.isInteger(index) || index < 0 || index >= position.count))
        throw new Error(`Invalid hull triangle: ${mesh.name}`);
      const [a, b, c] = indices.map(index => new THREE.Vector3().fromBufferAttribute(position, index));
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      if (face.lengthSq() < 1e-20) throw new Error(`Degenerate hull triangle: ${mesh.name}`);
      face.normalize(); triangles++;
      const center = a.clone().add(b).add(c).divideScalar(3);
      if (band === 0 && [a.y, b.y, c.y].every(y => Math.abs(y - minY) < 1e-7)) {
        if (face.y > -.999999) throw new Error('Keel cap must face downward');
        downwardCapFaces++;
      } else {
        const outward = new THREE.Vector3(center.x, 0, center.z - .2).normalize();
        const dot = face.dot(outward);
        if (dot <= 0) throw new Error(`Inward hull face: ${mesh.name}`);
        minOutwardDot = Math.min(minOutwardDot, dot);
      }
    }
  }
  for (let i = 0; i < sections.length - 1; i++) {
    const a = sections[i], b = sections[i + 1];
    if (Math.abs(a.maxY - b.minY) > 1e-7 || a.top.size !== b.bottom.size ||
      [...a.top].some(key => !b.bottom.has(key))) throw new Error('Hull paint bands have a geometric seam gap');
  }
  if (maxUnitError >= 1e-6 || !downwardCapFaces) throw new Error('Invalid loft normals or missing keel cap');
  if (!(sections[0].minY < .14 && sections.at(-1).maxY > .14)) throw new Error('Hull does not straddle actual local waterline');
  return { representation: 'lofted-three-band-hull', bands: bands.length, vertices, triangles,
    maxUnitError, minOutwardDot, minNormalOutwardDot, downwardCapFaces, seamGaps: 0,
    bandHeights: sections.map(({ minY, maxY }) => [minY, maxY]) };
};
    const [THREE, { vessel }, { vesselOutline, VESSEL_BEVEL }] = await Promise.all([
      import('three'), import('./world.mjs'), import('./vessel-contract.mjs'),
    ]);
    const checks = [];
    for (const detail of [false, true]) for (const loading of [false, true]) {
      const model = vessel('#244452', { detail, loading }), group = model.children[0];
      if (detail) {
        checks.push({ detail, loading, ...inspectLoftedHull(THREE, group) });
        const geometries = new Set(), materials = new Set();
        model.traverse(object => {
          if (object.isInstancedMesh) object.dispose();
          if (object.geometry) geometries.add(object.geometry);
          if (object.material) (Array.isArray(object.material) ? object.material : [object.material]).forEach(mat => materials.add(mat));
        });
        geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose());
        continue;
      }
      const hull = group.children.find(object => object.geometry?.parameters?.options?.depth === .22 && object.material.color.getHexString() === '244452');
      if (!hull) throw new Error('Actual hull mesh was not found');
      const reference = new THREE.ExtrudeGeometry(new THREE.Shape(vesselOutline().map(point => new THREE.Vector2(...point))),
        { depth: .22, bevelEnabled: true, bevelSize: VESSEL_BEVEL, bevelThickness: .045, bevelSegments: detail ? 4 : 2, steps: 1 });
      reference.rotateX(-Math.PI / 2); reference.rotateY(Math.PI);
      const attributes = hull.geometry.attributes, expected = reference.attributes;
      for (const name of Object.keys(expected).filter(name => name !== 'normal')) {
        if (attributes[name].array.length !== expected[name].array.length ||
          attributes[name].array.some((value, index) => value !== expected[name].array[index]))
          throw new Error('Hull non-normal attribute changed: ' + name);
      }
      let changed = 0, maxUnitError = 0, minOriginalDot = 1;
      for (let i = 0; i < attributes.normal.count; i++) {
        const actual = new THREE.Vector3().fromBufferAttribute(attributes.normal, i);
        const before = new THREE.Vector3().fromBufferAttribute(expected.normal, i);
        if (![actual.x, actual.y, actual.z].every(Number.isFinite)) throw new Error('Non-finite hull normal');
        maxUnitError = Math.max(maxUnitError, Math.abs(actual.length() - 1));
        minOriginalDot = Math.min(minOriginalDot, actual.dot(before));
        if (actual.distanceTo(before) > .00001) changed++;
      }
      const scaled = reference.clone(); scaled.scale(1000, 1000, 1000);
      const welds = new Map();
      for (let i = 0; i < scaled.attributes.position.count; i++) {
        const point = new THREE.Vector3().fromBufferAttribute(scaled.attributes.position, i);
        const key = point.toArray().map(value => Math.trunc(value * (1 + 1e-10) * 100)).join(',');
        if (welds.has(key) && welds.get(key).distanceTo(point) > .0001)
          throw new Error('Normal-source weld grid collapsed distinct hull positions');
        welds.set(key, point);
      }
      const stripe = group.children.find(object => object.geometry?.parameters?.options?.depth === .22 && object.material.color.getHexString() === '713c31');
      if (detail && (!stripe || stripe.geometry.attributes.normal.array.some((value, i) => value !== attributes.normal.array[i])))
        throw new Error('Bootstripe normals no longer derive from the hull');
      checks.push({ detail, loading, vertices: attributes.position.count, changed, maxUnitError, minOriginalDot,
        positionsAndUVsExact: true, separatedWeldPositions: true, bootstripeDerived: detail ? true : null });
      reference.dispose(); scaled.dispose();
      const geometries = new Set(), materials = new Set();
      model.traverse(object => {
        if (object.isInstancedMesh) object.dispose();
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) materials.add(object.material);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    }
    return checks;
  });
  for (const check of report.checks.hullNormalContinuity) {
    if (check.detail) {
      assert.equal(check.representation, 'lofted-three-band-hull');
      assert.equal(check.bands, 3); assert.equal(check.seamGaps, 0);
      assert.ok(check.downwardCapFaces > 0);
      assert.ok(check.maxUnitError < .000001 && check.minOutwardDot > 0 && check.minNormalOutwardDot > 0);
      continue;
    }
    assert.ok(check.changed > check.vertices * .1);
    assert.ok(check.maxUnitError < .000001);
    assert.ok(check.minOriginalDot > .4999);
  }

  assert.equal(initial.miniatures.contexts, 1);
  assert.ok(initial.miniatures.triangles > 1000, 'Preview must render actual model geometry');
  const modelChecks = await page.evaluate(async () => {
    const { vesselWorkingFrame } = await import('./vessel-contract.mjs');
    const { portSpatialProfile } = await import('./port-profiles.mjs');
    const [{ portModel }, { portPlacement }, THREE, source, land] = await Promise.all([
      import('./world.mjs'), import('./spatial-geometry.mjs'), import('three'),
      fetch('./data/scene.json').then(response => response.json()), fetch('./data/land.json').then(response => response.json()),
    ]);
    const checks = [];
    for (const port of source.ports) for (const detail of [false, true]) for (const inset of [false, true]) {
      const placement = portPlacement(port, land.polygons);
      if (inset) Object.assign(placement, { scale: 1, rotation: 0 });
      const model = portModel(port, placement, { detail }); model.updateMatrixWorld(true);
      const discharge = model.getObjectByName('bulk-discharge');
      const bulk = ['port-ain-sokhna', 'port-sines', 'port-odesa'].includes(port.id);
      const result = { portId: port.id, detail, inset, scale: model.scale.x, expectedScale: placement.scale * portSpatialProfile(port.id).localScale,
        bulk, dischargePresent: Boolean(discharge), finiteGeometry: true, workingFrame: vesselWorkingFrame(detail) };
      result.siteComposition = model.userData.siteComposition;
      result.siteConsumers = model.children.filter(object => object.userData.sitePortId === port.id).length;
      result.receivingHoldPresent = Boolean(model.getObjectByName('receiving-hold'));
      if (discharge) {
        const hatch = model.userData.berth.children[0].localToWorld(new THREE.Vector3(...vesselWorkingFrame(detail).receivingHatch));
        const outlet = discharge.localToWorld(new THREE.Vector3(0, -discharge.geometry.parameters.height / 2, 0));
        result.horizontalError = Math.hypot(outlet.x - hatch.x, outlet.z - hatch.z);
        result.verticalGap = outlet.y - hatch.y; result.expectedGap = .12 * result.scale;
        result.dischargeHeight = discharge.geometry.parameters.height;
        const ray = new THREE.Raycaster(outlet, new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObject(model.userData.berth, true)[0];
        result.receivingHit = hit?.object.name ?? null;
        result.receivingDepth = hit ? hatch.y - hit.point.y : null;
        result.deckOccludesOpening = ray.intersectObject(model.getObjectByName('working-deck')).length > 0;
      }
      const workingQuay = model.getObjectByName('working-quay'), mainQuay = model.getObjectByName('main-quay');
      const hardware = model.getObjectByName('berth-contact-assembly');
      const parts = name => {
        const result = [], inverse = model.matrixWorld.clone().invert();
        hardware.traverse(object => {
          if (!object.isMesh) return;
          for (let index = 0; index < (object.isInstancedMesh ? object.count : 1); index++) {
            const part = object.userData.parts?.[index];
            const named = name === 'bollard-base' ? part?.id?.startsWith('bollard-') && part.role === 'base'
              : part?.id?.startsWith('fender-') && part.role === 'wall-mount';
            if (object.name !== name && !named) continue;
            const matrix = new THREE.Matrix4();
            if (object.isInstancedMesh) object.getMatrixAt(index, matrix);
            matrix.premultiply(object.matrixWorld).premultiply(inverse);
            object.geometry.computeBoundingBox();
            const bounds = object.geometry.boundingBox.clone().applyMatrix4(matrix);
            result.push({ bounds, position: bounds.getCenter(new THREE.Vector3()) });
          }
        });
        return result;
      };
      const bases = parts('bollard-base');
      const surface = (x, z) => {
        const origin = model.localToWorld(new THREE.Vector3(x, 10, z));
        const hit = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObjects([mainQuay, workingQuay])[0];
        return hit ? model.worldToLocal(hit.point).y : null;
      };
      result.quayJoinHeights = Array.from({ length: 21 }, (_, index) => surface(0, .8 + index * .02));
      result.bollardGaps = bases.map(base =>
        base.bounds.min.y - surface(base.position.x, base.position.z));
      result.fenderMountGaps = parts('fender-wall-base').map(base => {
        const origin = model.localToWorld(new THREE.Vector3(base.position.x, base.position.y, 2));
        const direction = new THREE.Vector3(0, 0, -1).transformDirection(model.matrixWorld);
        const hit = new THREE.Raycaster(origin, direction).intersectObject(workingQuay)[0];
        return hit ? base.bounds.min.z - model.worldToLocal(hit.point).z : null;
      });
      result.mooringEndpoints = hardware.children.filter(object => object.name.startsWith('mooring-line-')).map(line => {
        const actualStart = line.localToWorld(line.geometry.parameters.path.getPoint(0));
        const expectedStart = model.userData.berth.children[0].localToWorld(new THREE.Vector3(...line.userData.endpoints.local));
        const actualEnd = model.worldToLocal(line.localToWorld(line.geometry.parameters.path.getPoint(1)));
        return { local: line.userData.endpoints.local, shipError: actualStart.distanceTo(expectedStart),
          shoreHorizontalError: Math.min(...bases.map(base => Math.hypot(base.position.x - actualEnd.x, base.position.z - actualEnd.z))),
          shoreHeight: actualEnd.y };
      });
      const geometries = new Set(), materials = new Set();
      model.traverse(object => {
        if (object.isInstancedMesh) object.dispose();
        if (object.geometry) {
          geometries.add(object.geometry);
          if (!object.geometry.attributes.position.array.every(Number.isFinite)) result.finiteGeometry = false;
          if (object.geometry.attributes.normal && !object.geometry.attributes.normal.array.every(Number.isFinite)) result.finiteGeometry = false;
        }
        if (object.material) for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      checks.push(result);
    }
    return checks;
  });
  assert.equal(modelChecks.length, 20);
  for (const check of modelChecks) {
    assert.ok(Math.abs(check.scale - check.expectedScale) < 1e-12, `${check.portId} must apply its whole-site scale once`);
    assert.equal(check.siteConsumers, 1, `${check.portId} must consume exactly one complete site composition`);
    assert.equal(check.siteComposition.portId, check.portId);
    assert.equal(check.siteComposition.kind, check.bulk ? 'bulk' : 'container');
    assert.equal(check.siteComposition.illustrative, true);
    assert.ok(check.siteComposition.identity.length > 0);
    const rise = check.detail ? .13 : 0;
    assert.equal(check.workingFrame.rise, rise);
    assert.ok(Math.abs(check.workingFrame.deckY - (.298 + rise)) < 1e-9);
    assert.ok(Math.abs(check.workingFrame.mooringY - (.35 + rise)) < 1e-9);
    assert.equal(check.workingFrame.receivingHatch[0], 0); assert.equal(check.workingFrame.receivingHatch[2], -.03);
    assert.ok(Math.abs(check.workingFrame.receivingHatch[1] - (.364 + rise)) < 1e-9);
    assert.equal(check.finiteGeometry, true, `${check.portId} must have finite actual geometry and normals`);
    assert.equal(check.dischargePresent, check.bulk, `${check.portId} must retain its terminal type`);
    assert.equal(check.receivingHoldPresent, check.bulk, `${check.portId} must use an open hold only for its representative bulk-loading configuration`);
    for (const height of check.quayJoinHeights) assert.ok(Number.isFinite(height) && height > .10 && height <= .141, `${check.portId} must have a connected working quay without a water gap`);
    assert.equal(check.bollardGaps.length, 5);
    for (const gap of check.bollardGaps) assert.ok(Math.abs(gap) < 1e-6, `${check.portId} bollard base must meet its actual quay`);
    assert.equal(check.fenderMountGaps.length, 4);
    for (const gap of check.fenderMountGaps) assert.ok(Number.isFinite(gap) && gap >= -.02 && gap <= 0, `${check.portId} fender mount must attach to the actual quay face`);
    assert.equal(check.mooringEndpoints.length, check.detail ? 2 : 0);
    for (const line of check.mooringEndpoints) {
      assert.ok(Math.abs(line.local[1] - (.35 + rise)) < 1e-9);
      assert.equal(Math.abs(line.local[0]), .255); assert.ok([.83, -.76].includes(line.local[2]));
      assert.ok(line.shipError < 1e-7, `${check.portId} mooring curve must use the actual vessel transform`);
      assert.ok(line.shoreHorizontalError < 1e-7 && Math.abs(line.shoreHeight - .207) < 1e-7, `${check.portId} mooring curve must terminate at a quay bollard`);
    }
    if (check.bulk) {
      assert.ok(check.horizontalError < 1e-7, `${check.portId} discharge must align with the rotated cargo hatch`);
      assert.ok(Math.abs(check.verticalGap - check.expectedGap) < 1e-7, `${check.portId} discharge must clear the actual scaled deck`);
      assert.ok(check.dischargeHeight > 0);
      assert.equal(check.receivingHit, 'receiving-cargo', `${check.portId} spout must point to actual cargo rather than a closed hatch or obstructing geometry`);
      assert.equal(check.deckOccludesOpening, false, `${check.portId} deck must have an actual aperture`);
      assert.ok(check.receivingDepth > .05 * check.scale && check.receivingDepth < .1 * check.scale, `${check.portId} receiving cargo must be recessed below the hatch plane`);
    }
  }
  report.checks.actualPortGeometry = modelChecks;
  const groundChecks = await page.evaluate(async () => {
    const { createTerminalGroundSampler } = await import('./terminal-ground-sampler.mjs');
    const { portSpatialProfile } = await import('./port-profiles.mjs');
    const { vesselFootprint, WATER_LEVEL } = await import('./vessel-contract.mjs');
    const [THREE, { terminalGround }, { portModel }, { portPlacement }, source, land] = await Promise.all([
      import('three'), import('./terminal-ground.mjs'), import('./world.mjs'), import('./spatial-geometry.mjs'),
      fetch('./data/scene.json').then(response => response.json()), fetch('./data/land.json').then(response => response.json()),
    ]);
    const checks = [];
    const height = (mesh, x, z) => new THREE.Raycaster(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0)).intersectObject(mesh)[0]?.point.y;
    for (const port of source.ports) {
      const ground = terminalGround(port.id), placement = { ...portPlacement(port, land.polygons), scale: 1, rotation: 0 };
      const model = portModel({ ...port, position: [0, 0, 0] }, placement);
      const spatial = portSpatialProfile(port.id), scale = spatial.localScale;
      ground.scale.setScalar(scale); ground.position.y = .055 * (1 - scale);
      ground.updateMatrixWorld(true); model.updateMatrixWorld(true);
      const localHeight = (mesh, x, z) => (height(mesh, x * scale, z * scale) - ground.position.y) / scale;
      const easternCourt = port.id === 'port-odesa';
      const apron = ground.getObjectByName('graded-terminal-apron'), road = ground.getObjectByName(easternCourt ? 'odesa-inland-access' : 'terminal-access-road');
      const result = { portId: port.id, spatial, finiteGeometry: true, warehouseSupports: [], apronHeights: [], accessGaps: [],
        coastalFoundations: [], coastalBuildings: [], coastalEquipment: [], coastalEquipmentFamilies: [],
        secondaryEquipment: [], secondaryEquipmentFamilies: [], coastalRoads: [], surfaceMeshes: 0, surfaceInstances: 0 };
      const district = ground.getObjectByName('representative-coastal-district'), inland = ground.getObjectByName('terminal-inland');
      if (port.id === 'port-ain-sokhna') {
        result.integratedRelief = {
          family: inland.geometry.userData.assetFamily,
          vertices: inland.geometry.attributes.position.count,
          triangles: inland.geometry.index.count / 3,
          ranges: [[-15, -12.4, -28], [-5, -11.4, -27], [5, -11.8, -26], [15, -14.2, -26]]
            .map(([x, nearZ, farZ]) => ({
              x, primary: localHeight(inland, x, nearZ),
              rear: localHeight(inland, x, farZ), valley: localHeight(inland, x, -21),
            })),
        };
      }
      const surfaces = ground.getObjectByName('terminal-surface-markings');
      surfaces?.traverse(object => {
        if (object.isMesh) result.surfaceMeshes++;
        if (object.isInstancedMesh) result.surfaceInstances += object.count;
      });
      if (district) {
        const descendants = []; district.traverse(object => descendants.push(object));
        const pads = district.children.filter(object => object.name === 'district-foundation');
        const padFor = object => {
          for (let owner = object; owner && owner !== district; owner = owner.parent) {
            if (Number.isInteger(owner.userData.lot)) {
              const pad = pads.find(item => item.userData.lot === owner.userData.lot);
              if (pad) return pad;
            }
            const pier = owner.getObjectByName('district-secondary-quay');
            if (pier?.isMesh) return pier;
          }
          throw new Error(`Missing district foundation for ${object.name}`);
        };
        for (const pad of pads) {
          const box = new THREE.Box3().setFromObject(pad);
          for (const x of [box.min.x + .01, box.max.x - .01]) for (const z of [box.min.z + .01, box.max.z - .01])
            result.coastalFoundations.push({ topGap: box.max.y - height(inland, x, z), bottomGap: box.min.y - height(inland, x, z) });
        }
        for (const building of descendants.filter(object => ['district-building', 'district-tank'].includes(object.name))) {
          const box = new THREE.Box3().setFromObject(building), pad = padFor(building);
          for (const x of [box.min.x + .01, box.max.x - .01]) for (const z of [box.min.z + .01, box.max.z - .01])
            result.coastalBuildings.push(box.min.y - height(pad, x, z));
        }
        for (const tanks of district.children.filter(object => object.userData.assetFamily === 'storage-tanks-v1')) {
          const pad = pads.find(object => object.userData.lot === tanks.userData.lot);
          for (const mesh of tanks.children) for (let index = 0; index < mesh.count; index++) {
            if (mesh.userData.parts[index].role !== 'footing') continue;
            const matrix = new THREE.Matrix4(); mesh.getMatrixAt(index, matrix); matrix.premultiply(mesh.matrixWorld);
            mesh.geometry.computeBoundingBox();
            const box = mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
            for (const x of [box.min.x + .01, box.max.x - .01]) for (const z of [box.min.z + .01, box.max.z - .01])
              result.coastalBuildings.push(box.min.y - height(pad, x, z));
          }
        }
        for (const equipment of descendants.filter(object => ['pipe-gallery-v1', 'utility-skids-v1'].includes(object.userData.assetFamily))) {
          const box = new THREE.Box3().setFromObject(equipment), pad = padFor(equipment);
          const secondary = pad.name === 'district-secondary-quay';
          (secondary ? result.secondaryEquipmentFamilies : result.coastalEquipmentFamilies).push(equipment.userData.assetFamily);
          for (const x of [box.min.x + .001, box.max.x - .001]) for (const z of [box.min.z + .001, box.max.z - .001])
            (secondary ? result.secondaryEquipment : result.coastalEquipment).push(box.min.y - height(pad, x, z));
        }
        for (const road of district.children.filter(object => object.name === 'district-access-road')) {
          const box = new THREE.Box3().setFromObject(road);
          for (let index = 0; index <= 12; index++) {
            const z = THREE.MathUtils.lerp(box.min.z + .001, box.max.z - .001, index / 12);
            result.coastalRoads.push(box.min.y - height(inland, road.getWorldPosition(new THREE.Vector3()).x, z));
          }
        }
      }
      {
        const landscape = ground.getObjectByName('terminal-landscape-bands');
        if (!landscape) throw new Error(`Missing landscape for ${port.id}`);
        const heightAt = createTerminalGroundSampler(inland.geometry), edges = new Map();
        const grounding = { meshes: 0, triangles: 0, vertices: 0, boundaryVertices: 0, exclusionHits: 0,
          maxContactError: 0, maxRecordedRiseError: 0, minVertexGap: Infinity, maxVertexGap: -Infinity, minTriangleGap: Infinity,
          minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, clearance: landscape.userData.clearance };
        const inverse = ground.matrixWorld.clone().invert();
        landscape.traverse(mesh => {
          if (!mesh.isMesh) return;
          grounding.meshes++;
          const position = mesh.geometry.attributes.position, rise = mesh.geometry.attributes.terrainRise;
          if (!rise) throw new Error('Landscape must expose actual terrain rise');
          const transform = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld), vertices = [];
          for (let index = 0; index < position.count; index++) {
            const p = new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(transform);
            const gap = p.y - heightAt(p.x, p.z);
            vertices.push(p); grounding.vertices++;
            grounding.minX = Math.min(grounding.minX, p.x); grounding.maxX = Math.max(grounding.maxX, p.x);
            grounding.minZ = Math.min(grounding.minZ, p.z); grounding.maxZ = Math.max(grounding.maxZ, p.z);
            grounding.minVertexGap = Math.min(grounding.minVertexGap, gap); grounding.maxVertexGap = Math.max(grounding.maxVertexGap, gap);
            grounding.maxRecordedRiseError = Math.max(grounding.maxRecordedRiseError, Math.abs(gap - rise.getX(index)));
            for (const rect of ground.userData.landscapeGrounding.excludedRects) {
              if (p.x > rect.min[0] - .2 + .00002 && p.x < rect.max[0] + .2 - .00002 &&
                  p.z > rect.min[1] - .2 + .00002 && p.z < rect.max[1] + .2 - .00002) grounding.exclusionHits++;
            }
          }
          const indices = mesh.geometry.index?.array ?? vertices.map((_, index) => index);
          for (let index = 0; index < indices.length; index += 3) {
            const points = [vertices[indices[index]], vertices[indices[index + 1]], vertices[indices[index + 2]]];
            grounding.triangles++;
            const samples = [new THREE.Vector3().addVectors(points[0], points[1]).add(points[2]).multiplyScalar(1 / 3)];
            for (let side = 0; side < 3; side++) {
              const a = points[side], b = points[(side + 1) % 3];
              const keys = [a.toArray().join(','), b.toArray().join(',')].sort(), key = keys.join('|');
              const edge = edges.get(key);
              if (edge) edge.count++;
              else edges.set(key, { count: 1, points: [a, b] });
              samples.push(new THREE.Vector3().addVectors(a, b).multiplyScalar(.5));
            }
            for (const p of samples) grounding.minTriangleGap = Math.min(grounding.minTriangleGap, p.y - heightAt(p.x, p.z));
          }
        });
        for (const edge of edges.values()) {
          if (edge.count > 2) throw new Error('Landscape contains a non-manifold edge');
          if (edge.count !== 1) continue;
          for (const p of edge.points) {
            grounding.boundaryVertices++;
            grounding.maxContactError = Math.max(grounding.maxContactError, Math.abs(p.y - heightAt(p.x, p.z)));
          }
        }
        result.landscapeGrounding = grounding;
      }
      for (const object of ground.children.filter(item => item.name === 'landside-warehouse')) {
        const bounds = new THREE.Box3().setFromObject(object);
        for (const x of [bounds.min.x + .01, bounds.max.x - .01]) for (const z of [bounds.min.z + .01, bounds.max.z - .01]) {
          result.warehouseSupports.push({ x, z, gap: bounds.min.y - height(apron, x, z) });
        }
      }
      for (const x of easternCourt ? [-.6, 0, 1, 2, 3] : [-3, -1, 0, 1, 3])
        for (const z of [-3.2, -2.8, -1.2, -.8]) result.apronHeights.push(localHeight(apron, x, z));
      for (let i = 0; i <= 30; i++) {
        const z = -3.3 + i * 2.5 / 30;
        result.accessGaps.push(localHeight(road, 0, z) - localHeight(apron, 0, z));
      }
      result.quayJoinGap = height(apron, 1.6 * scale, -.8 * scale) - height(model.children[0], 1.6 * scale, -.8 * scale);
      const warehouseCenters = ground.children.filter(item => item.name === 'landside-warehouse').map(mesh => mesh.position.x);
      result.warehouseCenters = warehouseCenters;
      result.groundMaxZ = new THREE.Box3().setFromObject(ground).max.z;
      // Remote headlands may project farther seaward without entering the working berth.
      result.berthWaterProbes = vesselFootprint(placement.boatRotation, placement.berth).map(([x, z]) => {
        const origin = model.localToWorld(new THREE.Vector3(x, 10, z));
        const hits = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObject(ground, true);
        return { x: origin.x, z: origin.z, aboveWaterHits: hits.filter(hit => hit.point.y >= WATER_LEVEL).length };
      });
      const geometries = new Set(), materials = new Set();
      for (const tree of [ground, model]) tree.traverse(object => {
        if (object.isInstancedMesh) object.dispose();
        if (object.geometry) {
          geometries.add(object.geometry);
          for (const attribute of Object.values(object.geometry.attributes)) if (!attribute.array.every(Number.isFinite)) result.finiteGeometry = false;
        }
        if (object.material) for (const mat of Array.isArray(object.material) ? object.material : [object.material]) materials.add(mat);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const mat of materials) mat.dispose();
      checks.push(result);
    }
    return checks;
  });
  report.checks.actualTerminalGround = groundChecks;
  assert.equal(groundChecks.length, 5);
  for (const check of groundChecks) {
    assert.equal(check.surfaceMeshes, check.portId === 'port-odesa' ? 4 : 3);
    assert.equal(check.surfaceInstances, (check.portId === 'port-odesa' ? 19 : 12) + 3 * check.spatial.warehouses.length);
    const landscape = check.landscapeGrounding;
    assert.equal(landscape.clearance, .2); assert.equal(landscape.exclusionHits, 0);
    if (check.portId === 'port-ain-sokhna') {
      assert.equal(landscape.meshes, 0, 'Connected Sokhna ranges must not regain detached outcrop patches');
      assert.equal(landscape.triangles, 0);
      const relief = check.integratedRelief;
      assert.equal(relief.family, 'terminal-landform');
      assert.equal(relief.vertices, 11011); assert.equal(relief.triangles, 21600);
      assert.equal(relief.ranges.length, 4);
      for (const range of relief.ranges) {
        assert.ok([range.primary, range.rear, range.valley].every(Number.isFinite));
        assert.ok(range.primary > .95 && range.rear > .8, 'Actual terrain must retain both connected mountain ranges');
        assert.ok(range.primary - range.valley > .35, 'Actual terrain must retain the broad separating valley');
      }
    } else {
      assert.ok(landscape.meshes > 0 && landscape.meshes <= 8);
      assert.ok(landscape.triangles > 0 && landscape.triangles <= 12000);
      assert.ok(landscape.boundaryVertices > 0);
      assert.ok(landscape.minX >= -19.00002 && landscape.maxX <= 19.00002 && landscape.minZ >= -24.00002 && landscape.maxZ <= -4.39998);
      assert.ok(landscape.maxContactError <= .00002, `${check.portId} landscape boundaries must meet rendered terrain`);
      assert.ok(landscape.maxRecordedRiseError <= .00002);
      assert.ok(landscape.minVertexGap >= -.00002 && landscape.maxVertexGap <= .22002);
      assert.ok(landscape.minTriangleGap >= -.00402, `${check.portId} landscape faces must follow terrain within the declared fit tolerance`);
    }
    if (check.portId === 'port-ain-sokhna') {
      assert.equal(check.coastalFoundations.length, 12); assert.equal(check.coastalBuildings.length, 24); assert.equal(check.coastalRoads.length, 39);
      for (const value of check.coastalFoundations) assert.ok(value.topGap > .01 && value.topGap < .02 && value.bottomGap < 0);
      for (const value of check.coastalBuildings) assert.ok(Math.abs(value) < 1e-6);
      assert.deepEqual(check.coastalEquipmentFamilies.sort(), ['pipe-gallery-v1', 'utility-skids-v1', 'utility-skids-v1']);
      assert.equal(check.coastalEquipment.length, 12);
      for (const gap of check.coastalEquipment) assert.ok(Number.isFinite(gap) && Math.abs(gap) < 1e-6);
      assert.deepEqual(check.secondaryEquipmentFamilies, ['utility-skids-v1']);
      assert.equal(check.secondaryEquipment.length, 4);
      for (const gap of check.secondaryEquipment) assert.ok(Number.isFinite(gap) && Math.abs(gap) < 1e-6);
      for (const value of check.coastalRoads) assert.ok(Math.abs(value) < 1e-6);
    } else assert.equal(check.coastalFoundations.length, 0);
    assert.equal(check.finiteGeometry, true);
    assert.deepEqual(check.warehouseCenters, check.spatial.warehouses.map(warehouse => warehouse.x));
    for (const support of check.warehouseSupports) assert.ok(Number.isFinite(support.gap) && Math.abs(support.gap) < 1e-6, `${check.portId} warehouse corner must meet the actual apron`);
    for (const height of check.apronHeights) assert.ok(Number.isFinite(height) && height >= .119 && height <= .196);
    for (const gap of check.accessGaps) assert.ok(Number.isFinite(gap) && gap >= -.001 && gap < .009, `${check.portId} access pavement must follow actual apron grade`);
    assert.ok(Number.isFinite(check.quayJoinGap) && Math.abs(check.quayJoinGap) < 1e-6, `${check.portId} apron must meet actual main quay height`);
    assert.equal(check.berthWaterProbes.length, 91);
    assert.ok(check.berthWaterProbes.every(probe => probe.aboveWaterHits === 0), `${check.portId} context must leave the complete conservative vessel footprint on water`);
  }
  const instanceResources = await page.evaluate(async () => {
    const [{ MiniatureViews }, { portPlacement }, source, land] = await Promise.all([
      import('./miniatures.mjs'), import('./spatial-geometry.mjs'),
      fetch('./data/scene.json').then(response => response.json()), fetch('./data/land.json').then(response => response.json()),
    ]);
    const errors = [], views = new MiniatureViews(source, source.ports.map(port => portPlacement(port, land.polygons)), true, error => errors.push(error.message));
    views.initialize(); views.renderer.setSize(320, 240, false);
    const gl = views.renderer.getContext(), buffers = new Map(), counts = [];
    for (const port of source.ports) {
      const rig = views.sceneFor('port', port.id);
      rig.scene.traverse(object => {
        if (!object.isInstancedMesh) return;
        object.frustumCulled = false;
        const attribute = object.instanceMatrix, previous = attribute.onUploadCallback;
        attribute.onUpload(function () {
          previous.call(this);
          buffers.set(gl.getParameter(gl.ARRAY_BUFFER_BINDING), { portId: port.id, surface: object.parent?.name === 'terminal-surface-markings' });
        });
      });
      rig.camera.aspect = 320 / 240; rig.camera.position.set(0, 8, 10); rig.camera.lookAt(rig.target); rig.camera.updateProjectionMatrix();
      views.renderer.render(rig.scene, rig.camera);
      counts.push({ portId: port.id, surfaceBuffers: [...buffers.values()].filter(value => value.portId === port.id && value.surface).length });
    }
    const before = [...buffers.keys()].filter(buffer => gl.isBuffer(buffer)).length;
    views.dispose();
    const after = [...buffers.keys()].filter(buffer => gl.isBuffer(buffer)).length;
    views.dispose();
    const result = { before, after, counts, errors, contextLost: gl.isContextLost(), repeatDisposeSurvivors: [...buffers.keys()].filter(buffer => gl.isBuffer(buffer)).length };
    views.renderer.forceContextLoss();
    return result;
  });
  assert.deepEqual(instanceResources.errors, []); assert.equal(instanceResources.contextLost, false);
  assert.ok(instanceResources.before >= 20); assert.equal(instanceResources.after, 0); assert.equal(instanceResources.repeatDisposeSurvivors, 0);
  assert.equal(instanceResources.counts.length, 5);
  assert.ok(instanceResources.counts.every(value => value.surfaceBuffers === (value.portId === 'port-odesa' ? 4 : 3)));
  report.checks.instanceGPUResources = instanceResources;
  report.checks.atlasGPUResources = await (async () => {
    const atlasContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    try {
      const atlasPage = await atlasContext.newPage(); observe(atlasPage);
      await atlasPage.goto(url);
      await atlasPage.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      await atlasPage.evaluate(async () => {
        const { SpatialViewport } = await import('./world.mjs'), original = SpatialViewport.prototype.render;
        SpatialViewport.prototype.render = function (...args) { window.disposalAtlas = this; return original.apply(this, args); };
        window.cityFramework.capture({ scenarioId: 'route-simulation-keyframes', selectedId: 'shipment-026', time: 0 });
      });
      await atlasPage.waitForFunction(() => !!window.disposalAtlas);
          const result = await atlasPage.evaluate(() => {
            const world = window.disposalAtlas, renderer = world.renderer, gl = renderer.getContext(), buffers = new Map();
            let instances = 0, attributes = 0;
            world.scene.traverse(object => {
              if (!object.isInstancedMesh) return;
              instances++; object.frustumCulled = false;
              for (const key of ['instanceMatrix', 'instanceColor']) {
                const attribute = object[key]; if (!attribute) continue;
                attributes++;
                const previous = attribute.onUploadCallback;
                attribute.onUpload(function () {
                  previous.call(this); buffers.set(gl.getParameter(gl.ARRAY_BUFFER_BINDING), { name: object.name, attribute: key });
                });
                attribute.needsUpdate = true;
              }
            });
            renderer.render(world.scene, world.camera);
            const target = world.sun.shadow.map;
            const shadowTexture = renderer.properties.get(target.texture).__webglTexture;
            const before = { buffers: [...buffers.keys()].filter(buffer => gl.isBuffer(buffer)).length, shadowTexture: gl.isTexture(shadowTexture) };
            window.cityFramework.dispose();
            const after = { buffers: [...buffers.keys()].filter(buffer => gl.isBuffer(buffer)).length, shadowTexture: gl.isTexture(shadowTexture) };
            world.dispose(); window.cityFramework.dispose();
            const repeat = { buffers: [...buffers.keys()].filter(buffer => gl.isBuffer(buffer)).length, shadowTexture: gl.isTexture(shadowTexture) };
            const result = { instances, attributes, trackedBuffers: buffers.size, before, after, repeat, contextLost: gl.isContextLost(),
              disposed: world.disposed, rendererDisposed: world.metrics.rendererDisposed, listeners: world.metrics.listeners,
              survivingAttributes: [...buffers.entries()].filter(([buffer]) => gl.isBuffer(buffer)).map(([, value]) => value) };
            renderer.forceContextLoss();
            return result;
          });

      report.checks.atlasGPUResources = result;
      assert.ok(result.before.buffers > 0); assert.equal(result.trackedBuffers, result.attributes);
      assert.equal(result.before.shadowTexture, true); assert.equal(result.contextLost, false);
      assert.equal(result.disposed, true); assert.equal(result.rendererDisposed, true); assert.equal(result.listeners, 0);
      assert.equal(result.after.buffers, 0); assert.equal(result.after.shadowTexture, false);
      assert.deepEqual(result.repeat, result.after);
      return result;
    } finally { await atlasContext.close(); }
  })();

  report.checks.stablePreviewTiles = [];
  for (const dpr of [1, 2]) {
    const tileContext = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dpr });
    try {
      const tilePage = await tileContext.newPage(); observe(tilePage);
      await tilePage.goto(url);
      await tilePage.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      await tilePage.evaluate(async () => {
        const { MiniatureViews } = await import('./miniatures.mjs'), render = MiniatureViews.prototype.render;
        MiniatureViews.prototype.render = function (...args) { window.phaseViews = this; return render.apply(this, args); };
        window.cityFramework.capture({ scenarioId: 'route-simulation-keyframes', selectedId: 'shipment-026', time: 0,
          camera: { position: [48, 45, 34], target: [20, 0, 1], zoom: 1.25 } });
      });
      await tilePage.waitForFunction(() => window.phaseViews?.state().visible === 4);
      await tilePage.waitForTimeout(250);
      for (const limited of [false, true]) {
        if (limited) await tilePage.evaluate(height => { window.phaseViews.limits.height = height; }, 250 * dpr);
        const frames = [];
        for (const [index, time] of [0, 12, 0].entries()) for (const mode of ['all', 'inspector']) {
    const result = await tilePage.evaluate(({ mode, time }) => {
      const views = window.phaseViews, canvas = document.querySelector('#inspector canvas[data-model-kind=vessel]');
      views.stop(); views.paused = true; views.time = time; views.last = null;
      const calls = [], renderer = views.renderer, render = renderer.render;
      renderer.render = function (scene, camera) {
        const value = render.call(this, scene, camera);
        calls.push({ target: !!this.getRenderTarget(), viewport: [this.getContext().getParameter(this.getContext().VIEWPORT)].flatMap(value => Array.from(value)) });
        return value;
      };
      try {
        for (const entry of views.entries.values()) entry.dirty = mode === 'all' || entry.canvas === canvas;
        views.render(performance.now());
        const rect = canvas.getBoundingClientRect(), entry = views.entries.get(canvas);
        return { image: canvas.toDataURL(), camera: entry.camera, backing: views.metrics.backingSize, calls, reportedCount: views.metrics.frames.at(-1).count,
          canvasRect: [rect.x * devicePixelRatio, rect.y * devicePixelRatio, canvas.width, canvas.height], time: views.time };
      } finally { renderer.render = render; views.stop(); }
    }, { mode, time });

          const bytes = Buffer.from(result.image.split(',')[1], 'base64');
          assert.equal(bytes.readUInt32BE(16), result.canvasRect[2]); assert.equal(bytes.readUInt32BE(20), result.canvasRect[3]);
          const file = `stable-tiles-dpr${dpr}-limited${limited}-${index}-${mode}.png`;
          await writeFile(path.join(output, file), bytes, { flag: 'wx' }); delete result.image;
          frames.push({ mode, time, file, sha256: createHash('sha256').update(bytes).digest('hex'), ...result });
        }
        for (let index = 0; index < frames.length; index += 2) {
          assert.equal(frames[index].sha256, frames[index + 1].sha256);
          assert.deepEqual(frames[index].camera, frames[index + 1].camera);
          assert.deepEqual(frames[index].backing, frames[index + 1].backing);
          assert.equal(frames[index].calls.filter(call => !call.target).length, 4);
          assert.equal(frames[index + 1].calls.filter(call => !call.target).length, 1);
          assert.equal(frames[index].reportedCount, 4); assert.equal(frames[index + 1].reportedCount, 1);
        }
        assert.equal(frames[0].sha256, frames[4].sha256); assert.notEqual(frames[0].sha256, frames[2].sha256);
        report.checks.stablePreviewTiles.push({ dpr, limited, frames });
      }
      await tilePage.evaluate(() => window.cityFramework.dispose());
    } finally { await tileContext.close(); }
  }

  const planeGuard = await page.evaluate(async () => {
    const [THREE, { batchDetails }] = await Promise.all([import('three'), import('./world.mjs')]);
    const group = new THREE.Group(), material = new THREE.MeshStandardMaterial();
    const first = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material), second = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
    second.geometry.attributes.position.setY(0, .123); group.add(first, second);
    let error = null;
    try { batchDetails(group, { geometryTypes: ['PlaneGeometry'] }); } catch (caught) { error = caught.message; }
    first.geometry.dispose(); second.geometry.dispose(); material.dispose();
    return { error, children: group.children.length };
  });
  assert.match(planeGuard.error, /Modified surface geometry/); assert.equal(planeGuard.children, 2);
  report.checks.modifiedPlaneGuard = planeGuard;
  const reflectionChecks = await page.evaluate(async () => {
    const [THREE, { ocean }, { waterReflection }] = await Promise.all([import('three'), import('./world.mjs'), import('./water-reflection.mjs')]);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(160, 96, false); renderer.shadowMap.enabled = true;
    const scene = new THREE.Scene(), background = new THREE.Color('#123456'); scene.background = background;
    const water = ocean(), geometry = new THREE.BoxGeometry(.8, .8, .8);
    const red = new THREE.MeshBasicMaterial({ color: '#ff0000' }), green = new THREE.MeshBasicMaterial({ color: '#00ff00' });
    const above = new THREE.Mesh(geometry, red), below = new THREE.Mesh(geometry, green);
    above.position.y = .7; above.castShadow = true; below.position.y = -1;
    const sun = new THREE.DirectionalLight('#ffffff', 2); sun.position.set(2, 4, 3); sun.castShadow = true;
    sun.shadow.mapSize.set(64, 64); sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true;
    scene.add(water, above, below, sun); scene.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera(45, 1, .1, 100);
    camera.position.set(3, 3, 4); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
    let shader;
    const reflection = waterReflection(water), target = new THREE.WebGLRenderTarget(128, 96);
    const compile = water.material.onBeforeCompile;
    water.material.onBeforeCompile = (value, activeRenderer) => {
      compile.call(water.material, value, activeRenderer); shader = value;
    };
    const render = renderer.render.bind(renderer);
    let reflectionTarget, calls = 0, waterExcluded = true;
    renderer.render = (scene, camera) => {
      reflectionTarget = renderer.getRenderTarget(); calls++; waterExcluded &&= !water.visible && scene.background === null;
      return render(scene, camera);
    };
    renderer.setClearColor('#2f4051', .7); renderer.setRenderTarget(target);
    renderer.setViewport(4, 5, 72, 58); renderer.setScissor(6, 7, 60, 42); renderer.setScissorTest(true);
    const state = () => ({
      target: renderer.getRenderTarget() === target, viewport: renderer.getViewport(new THREE.Vector4()).toArray(),
      scissor: renderer.getScissor(new THREE.Vector4()).toArray(), scissorTest: renderer.getScissorTest(),
      clearColor: renderer.getClearColor(new THREE.Color()).toArray(), alpha: renderer.getClearAlpha(),
      xr: renderer.xr.enabled, shadowAuto: renderer.shadowMap.autoUpdate, waterVisible: water.visible, background: scene.background === background,
    });
    const before = JSON.stringify(state()), result = {};
    try {
      result.largePass = reflection.update(renderer, scene, camera, 574, 360);
      result.restoredAfterRender = JSON.stringify(state()) === before;
      result.initialShadowReady = Boolean(sun.shadow.map);
      result.waterExcluded = waterExcluded; result.targetSize = [reflectionTarget.width, reflectionTarget.height];
      const rgba = new Uint16Array(reflectionTarget.width * reflectionTarget.height * 4);
      renderer.readRenderTargetPixels(reflectionTarget, 0, 0, reflectionTarget.width, reflectionTarget.height, rgba);
      result.redPixels = 0; result.submergedGreenPixels = 0; result.transparentPixels = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        const r = THREE.DataUtils.fromHalfFloat(rgba[i]), g = THREE.DataUtils.fromHalfFloat(rgba[i + 1]), a = THREE.DataUtils.fromHalfFloat(rgba[i + 3]);
        if (a === 0) result.transparentPixels++;
        if (r > .1 && g < .01 && a > .5) result.redPixels++;
        if (g > .1 && r < .01 && a > .5) result.submergedGreenPixels++;
      }
      render(scene, camera);
      result.shaderEnabled = shader.uniforms.harborReflectionEnabled.value;
      result.finiteTextureMatrix = shader.uniforms.harborReflectionMatrix.value.elements.every(Number.isFinite);
      const rendered = calls;
      result.smallSkipped = !reflection.update(renderer, scene, camera, 1000, 191) && calls === rendered;
      result.smallShaderDisabled = shader.uniforms.harborReflectionEnabled.value === 0;
      camera.position.y = -2; camera.updateMatrixWorld(true);
      result.submergedCameraSkipped = !reflection.update(renderer, scene, camera, 574, 360) && calls === rendered;
      camera.position.y = 3; camera.updateMatrixWorld(true);
      renderer.render = () => { throw new Error('Expected reflection render failure'); };
      try { reflection.update(renderer, scene, camera, 574, 360); }
      catch (error) { if (error.message !== 'Expected reflection render failure') throw error; result.renderFailurePropagated = true; }
      result.restoredAfterFailure = JSON.stringify(state()) === before;
      renderer.render = render;
      result.usableAfterFailure = reflection.update(renderer, scene, camera, 574, 360);
      let released = 0; reflectionTarget.addEventListener('dispose', () => released++);
      reflection.dispose(); result.targetDisposed = released === 1;
    } finally {
      renderer.render = render; renderer.setRenderTarget(null); target.dispose(); geometry.dispose(); red.dispose(); green.dispose();
      water.geometry.dispose(); water.material.dispose(); sun.shadow.dispose(); renderer.dispose();
    }
    return result;
  });
  for (const key of ['largePass', 'restoredAfterRender', 'initialShadowReady', 'waterExcluded', 'finiteTextureMatrix', 'smallSkipped', 'smallShaderDisabled',
    'submergedCameraSkipped', 'renderFailurePropagated', 'restoredAfterFailure', 'usableAfterFailure', 'targetDisposed']) assert.equal(reflectionChecks[key], true, key);
  assert.deepEqual(reflectionChecks.targetSize, [768, 768]); assert.equal(reflectionChecks.shaderEnabled, 1);
  assert.ok(reflectionChecks.redPixels > 100, 'Reflection must contain actual above-water geometry');
  assert.equal(reflectionChecks.submergedGreenPixels, 0, 'The reflected camera must clip submerged geometry');
  assert.ok(reflectionChecks.transparentPixels > 100, 'Only reflected scene geometry should contribute');
  report.checks.actualWaterReflection = reflectionChecks;
  const preview = '#inspector canvas[data-model-kind=vessel]';
  await capture(frame('shipment-tracking-declaration', 'shipment-026', 0), 'shipment');
  const atZero = await pixels(preview);
  report.checks.previewCameraMotion = { insetZero: await assertPreviewCameraMotion(0) };
  const iconCameras = report.checks.previewCameraMotion.insetZero.filter(camera => camera.framing === 'icon');
  assert.equal(iconCameras.length, 3);
  assert.equal(new Set(iconCameras.map(camera => camera.baseTheta)).size, 3);
  assert.ok(report.checks.previewCameraMotion.insetZero.some(camera => camera.kind === 'vessel' && camera.framing === 'inset' && camera.baseTheta === -.9));
  await page.locator(preview).screenshot({ path: path.join(output, 'ship-closeup.png') });
  await assertVesselPresence();
  await capture(frame('shipment-tracking-declaration', 'shipment-026', 12), 'shipment-orbit');
  report.checks.previewCameraMotion.insetLater = await assertPreviewCameraMotion(12);
  assert.notEqual(await pixels(preview), atZero, 'Different camera times must change actual model pixels');
  await capture(frame('shipment-tracking-declaration', 'shipment-026', 0), 'shipment-repeat');
  assert.equal(await pixels(preview), atZero, 'Frozen camera time must reproduce model pixels');
  report.checks.vesselInspectorCommonPose = [];
  for (const id of ['shipment-026', 'shipment-031', 'shipment-034']) {
    await capture(frame('shipment-tracking-declaration', id, 0), `common-inspector-${id}`);
    const cameras = await assertPreviewCameraMotion(0);
    const inspector = cameras.find(camera => camera.kind === 'vessel' && camera.framing === 'inset');
    assert.equal(inspector.id, id);
    const pose = { position: inspector.position, target: inspector.target, baseTheta: inspector.baseTheta,
      fov: inspector.fov, aspect: inspector.aspect, zoom: inspector.zoom, fitZoom: inspector.fitZoom };
    if (report.checks.vesselInspectorCommonPose.length) assert.deepEqual(pose, report.checks.vesselInspectorCommonPose[0].pose,
      'Inspector viewpoints must expose structural differences rather than differently fitted copies');
    report.checks.vesselInspectorCommonPose.push({ id, pose });
  }
  assert.equal(await page.locator('[data-action=preview-motion]').count(), 0, 'Camera pause controls were removed');
  await page.locator('#view-select').selectOption('shipment-tracking-declaration');
  const moving = await pixels(preview);
  await page.waitForTimeout(650);
  assert.notEqual(await pixels(preview), moving, 'Default model motion must really render');
  await page.locator('[data-action=motion]').click();
  await page.waitForTimeout(100);
  const pausedPixels = await pixels(preview), paused = await page.evaluate(() => window.cityFramework.getState().miniatures);
  await page.waitForTimeout(250);
  assert.equal(await pixels(preview), pausedPixels);
  assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).renders, paused.renders);
  assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).reflectionRenders, paused.reflectionRenders);
  await page.locator('[data-action=motion]').click();
  await page.locator('#inspector').evaluate(element => { element.scrollTop = element.scrollHeight; });
  await page.waitForTimeout(150);
  const offscreenPixels = await pixels(preview);
  await page.waitForTimeout(250);
  assert.equal(await pixels(preview), offscreenPixels, 'A scrolled-out inspector must stop rendering while register previews continue');
  await page.locator('#inspector').evaluate(element => { element.scrollTop = 0; });
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.waitForTimeout(150);
  const reduced = await page.evaluate(() => window.cityFramework.getState().miniatures);
  await page.waitForTimeout(250);
  assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).renders, reduced.renders);
  assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).reflectionRenders, reduced.reflectionRenders);
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).reducedMotion, true);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(200);
  const resized = await page.locator('#inspector canvas').evaluate(canvas => {
    const box = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 2);
    return { actual: [canvas.width, canvas.height], expected: [Math.round(box.width * dpr), Math.round(box.height * dpr)] };
  });
  assert.deepEqual(resized.actual, resized.expected, 'Resizing must preserve native DPR preview resolution');
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(200);
  await page.locator('#view-select').selectOption('world-approved-overview');
  await page.locator('#register [data-select=shipment-031]').click();
  assert.equal(await page.locator('#inspector canvas').getAttribute('data-model-id'), 'shipment-031');
  await page.locator('#register [data-action=register-mode]').click();
  await page.locator('#register [data-select=port-tangier]').click();
  assert.equal(await page.locator('#inspector canvas').getAttribute('data-model-id'), 'port-tangier');
  await capture(frame('world-reverse-installation', 'installation-demo-sokhna'), 'installation');
  const installationPixelsBeforeStory = await pixels('#workspace canvas');
  await page.locator('#workspace canvas').screenshot({ path: path.join(output, 'port-closeup.png') });
  await page.locator('#view-select').selectOption('world-reverse-installation');
  await page.locator('[data-action=focus]').click(); await page.waitForTimeout(150);
  const hidden = await page.evaluate(() => window.cityFramework.getState().miniatures);
  await page.waitForTimeout(250);
  assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).renders, hidden.renders);
  assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).reflectionRenders, hidden.reflectionRenders);
  assert.equal(hidden.visible, 0);
  await page.locator('[data-action=focus]').click();
  await page.locator('#view-select').selectOption('presentation-business-stakes');
  for (let index = 0; index < 4; index++) {
    await page.locator('#context [data-action=next]').click();
    const opacity = await page.locator('#story h1').evaluate(heading => {
      let opacity = 1;
      for (let element = heading; element; element = element.parentElement) opacity *= Number(getComputedStyle(element).opacity);
      return opacity;
    });
    assert.ok(opacity >= .99, 'Story claim must stay opaque during the chapter transition');
  }
  await page.locator('#context [data-action=exit-story]').click();
  await capture(frame('world-approved-overview', 'shipment-026'), 'overview');
  await assertVesselPresence();
  report.checks.vesselPixelsPresentAfterTransitions = true;
  await capture(frame('route-simulation-keyframes', 'shipment-026'), 'rehearsal-route');
  assert.deepEqual((await page.evaluate(() => window.cityFramework.getState())).visibleRouteIds, ['route-026']);
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).layer, 'evidence');
  await page.locator('#layers [data-layer=finance]').click();
  assert.deepEqual((await page.evaluate(() => window.cityFramework.getState())).visibleRouteIds, ['route-026']);
  await page.locator('#workspace [data-action=current]').click();
  assert.deepEqual((await page.evaluate(() => window.cityFramework.getState())).visibleRouteIds, [], 'Exiting rehearsal must restore the chosen layer visibility');
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).layer, 'finance');
  await page.locator('#layers [data-layer=trade]').click();
  assert.deepEqual((await page.evaluate(() => window.cityFramework.getState())).visibleRouteIds.sort(), ['route-026', 'route-031']);
  await capture(frame('route-simulation-keyframes', 'shipment-031'), 'rehearsal-selected-route');
  assert.deepEqual((await page.evaluate(() => window.cityFramework.getState())).visibleRouteIds, ['route-031']);
  await capture(frame('route-simulation-keyframes', 'shipment-034'), 'rehearsal-unsupported-route');
  assert.deepEqual((await page.evaluate(() => window.cityFramework.getState())).visibleRouteIds, [], 'An unsupported shipment must not borrow a rehearsal route');
  report.checks.rehearsalRouteAndLayerRestoration = true;
  await capture(frame('presentation-evidence-journey', 'shipment-026'), 'story-evidence');
  assert.deepEqual((await page.evaluate(() => window.cityFramework.getState())).visibleRouteIds, [], 'Story must not inherit a rehearsal route');
  const storyPreview = '#story-spatial-context canvas';
  assert.equal(await page.locator(storyPreview).getAttribute('data-model-id'), 'port-ain-sokhna');
  assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).visible, 1);
  assert.equal(await page.locator('#spatial').isVisible(), false, 'Evidence harbor replaces the duplicated atlas on desktop');
  assert.equal(await page.locator('#story-link-leader').isVisible(), false);
  assert.equal(await page.locator(storyPreview).getAttribute('data-model-framing'), 'harbor');
  const storyCamera = (await page.evaluate(() => window.cityFramework.getState().miniatures)).cameras;
  assert.equal(storyCamera.length, 1); assert.equal(storyCamera[0].framing, 'harbor');
  assert.ok(storyCamera[0].view.enabled, 'Story must expose the actual asymmetric camera in evidence');
  const sourceUnobstructed = await page.locator('#story .source-excerpt').evaluate(source => {
    const rect = source.getBoundingClientRect();
    return [[.1, .1], [.9, .1], [.1, .9], [.9, .9], [.5, .5]].every(([x, y]) =>
      source.contains(document.elementFromPoint(rect.left + rect.width * x, rect.top + rect.height * y)));
  });
  assert.equal(sourceUnobstructed, true, 'The background scene must never intercept or cover source content');
  const storyStartPixels = await pixels(storyPreview);
  report.checks.previewCameraMotion.harborZero = await assertPreviewCameraMotion(0);
  await capture(frame('presentation-evidence-journey', 'shipment-026', 12), 'story-evidence-later');
  report.checks.previewCameraMotion.harborLater = await assertPreviewCameraMotion(12);
  assert.notEqual(await pixels(storyPreview), storyStartPixels);
  await capture(frame('presentation-evidence-journey', 'shipment-026', 37 / 2), 'story-evidence-wide');
  report.checks.previewCameraMotion.harborWide = await assertPreviewCameraMotion(37 / 2);
  assert.ok(report.checks.previewCameraMotion.harborWide.every(camera => Math.abs(camera.zoomFactor - .86) < 1e-12), 'Harbour breathes out to its widest framing');
  await capture(frame('presentation-evidence-journey', 'shipment-026'), 'story-evidence-repeat');
  assert.equal(await pixels(storyPreview), storyStartPixels, 'Actual 3D canvas must repeat exactly at time zero');
  const hiddenAtlasRenders = (await page.evaluate(() => window.cityFramework.getState())).renderCount;
  await page.locator('#context [data-action=pause]').click();
  await page.waitForTimeout(150);
  const storyMovingPixels = await pixels(storyPreview);
  await page.waitForTimeout(650);
  assert.notEqual(await pixels(storyPreview), storyMovingPixels, 'Story Resume must animate its actual 3D illustration');
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).renderCount, hiddenAtlasRenders, 'Hidden atlas must not keep rendering behind the moving Story harbor');
  await page.locator('#context [data-action=pause]').click();
  await page.waitForTimeout(150);
  const storyPausedPixels = await pixels(storyPreview);
  await page.waitForTimeout(250);
  assert.equal(await pixels(storyPreview), storyPausedPixels, 'Story Pause must freeze its illustration');
  await page.emulateMedia({ reducedMotion: 'reduce' }); await page.waitForTimeout(150);
  const storyReducedPixels = await pixels(storyPreview);
  await page.waitForTimeout(250);
  assert.equal(await pixels(storyPreview), storyReducedPixels);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  report.checks.storyResponsive = [];
  for (const [width, height] of [[1440, 900], [1280, 720]]) {
    await page.setViewportSize({ width, height });
    await capture(frame('presentation-evidence-journey', 'shipment-026'), `story-${width}`);
    const sourceAction = await page.locator('#story [data-action=inspect-story]').boundingBox();
    const navigation = await page.locator('#context').boundingBox();
    assert.ok(sourceAction.y >= 0 && sourceAction.y + sourceAction.height <= navigation.y, 'Open source must fit above navigation without scrolling at desktop sizes');
    report.checks.storyResponsive.push({ width, height, sourceAction, navigation });
  }
  await page.setViewportSize({ width: 1000, height: 900 }); await page.waitForTimeout(200);
  assert.equal(await page.locator('#app').getAttribute('data-story-harbor'), 'false');
  assert.equal(await page.locator('#spatial').isVisible(), true);
  assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).visible, 0);
  await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(200);
  assert.equal(await page.locator('#app').getAttribute('data-story-harbor'), 'true');
  await page.locator('#story [data-action=inspect-story]').click(); await page.waitForTimeout(200);
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).viewId, 'document-provenance-review');
  await page.locator('#header [data-action=story]').click(); await page.waitForTimeout(200);
  assert.equal((await page.evaluate(() => window.cityFramework.getState())).viewId, 'presentation-evidence-journey');
  await page.locator('#context [data-action=next]').click(); await page.waitForTimeout(150);
  assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).visible, 0, 'Other chapters must not retain an irrelevant model');
  await page.locator('#context [data-action=exit-story]').click();
  await capture(frame('world-reverse-installation', 'installation-demo-sokhna'), 'installation-after-story');
  assert.equal(await pixels('#workspace canvas'), installationPixelsBeforeStory, 'Cached port cameras must reset Story framing for ordinary installation previews');
  assert.ok((await page.evaluate(() => window.cityFramework.getState().miniatures)).cameras.every(camera => camera.view === null &&
    (camera.framing === 'inset' || camera.kind === 'vessel' && camera.framing === 'icon')));
  report.checks = { ...report.checks, realSharedRenderer: true, timeChangesPixels: true, deterministicRepeat: true, reducedMotionControlFreezesPixelsAndRenders: true,
    redundantCameraPauseControlsAbsent: true,
    reducedMotionFreezes: true, nativeResolutionAfterResize: true, entityBinding: true, hiddenViewsStop: true, offscreenInspectorStops: true, storyClaimNeverFadesOut: true,
    storySingleLinkedModel: true, storyMotionPauseAndReducedMotion: true, storySourceUnobstructed: true,
    storyHiddenAtlasSuspended: true, storySourceNavigation: true, storyCameraReset: true, storyRawCanvasRepeat: true };
  await page.evaluate(() => window.cityFramework.dispose());
  const disposed = await page.evaluate(() => window.cityFramework.getState().miniatures);
  assert.equal(disposed.disposed, true); assert.equal(disposed.contexts, 0); assert.equal(disposed.rafActive, false);
  await page.waitForTimeout(150);
  assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).renders, disposed.renders);
  assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).reflectionRenders, disposed.reflectionRenders);
  report.checks.disposal = true;
  await context.close();

  const boundedContext = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  await boundedContext.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      const context = original.call(this, kind, ...args);
      if (kind === 'webgl2' && context && !this.isConnected && !window.previewTestContext) {
        window.previewTestContext = context;
        const getParameter = context.getParameter.bind(context);
        context.getParameter = parameter => parameter === context.MAX_RENDERBUFFER_SIZE ? 640 : getParameter(parameter);
      }
      return context;
    };
  });
  try {
    page = await boundedContext.newPage();
    const expectedErrors = [];
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') expectedErrors.push(message.text()); });
    await page.goto(url); await page.waitForFunction(() => window.cityFramework?.ready);
    await page.waitForFunction(() => window.cityFramework.getState().miniatures.renders > 5);
    const tiled = await page.evaluate(() => window.cityFramework.getState().miniatures);
    assert.ok(tiled.batches >= 2 && tiled.backingSize.every(size => size <= 640), 'An oversized combined preview atlas must split without reducing resolution');
    assert.deepEqual(expectedErrors, []);
    await page.evaluate(() => {
      const extension = window.previewTestContext.getExtension('WEBGL_lose_context');
      if (!extension) throw new Error('Required context-loss test extension unavailable');
      extension.loseContext();
    });
    await page.waitForFunction(() => !window.cityFramework.getState().miniatures.available);
    const lost = await page.evaluate(() => window.cityFramework.getState().miniatures);
    await page.waitForTimeout(200);
    assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).renders, lost.renders);
    assert.equal(lost.rafActive, false);
    assert.ok(expectedErrors.length > 0 && expectedErrors.every(message => message.includes('3D preview graphics context was lost')));
    assert.ok((await page.locator('#inspector').innerText()).includes('3D preview failed / text context retained'));
    await page.locator('#layers button[data-layer=finance]').click();
    assert.ok((await page.locator('#inspector').innerText()).includes('3D preview failed / text context retained'), 'UI refresh must not relabel a lost renderer as working');
    await page.locator('#register [data-select=shipment-031]').click();
    assert.ok((await page.locator('#inspector').innerText()).includes('3D preview failed / text context retained'), 'New preview surfaces must retain the failure');
    assert.equal(await page.locator('[data-action=preview-motion]').count(), 0);
    assert.equal((await page.evaluate(() => window.cityFramework.getState().miniatures)).renders, lost.renders);
    await page.evaluate(() => window.cityFramework.dispose());
    report.checks.boundedBatchFallback = true; report.checks.contextLossExplicitlyStopsPreviews = true;
    report.expectedContextLossErrors = expectedErrors;
  } finally { await bounded(() => boundedContext.close(), 'context-loss context cleanup'); }
  await checkpoint();
  await bounded(() => browser.close(), 'functional browser cleanup');

  for (const dpr of [1, 2]) for (const scenario of ['world-reverse-installation', 'route-simulation-keyframes', 'presentation-evidence-journey']) {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const perfContext = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dpr });
    page = await perfContext.newPage(); observe(page);
    await page.goto(url); await page.waitForFunction(() => window.cityFramework?.ready);
    await page.locator('#view-select').selectOption(scenario);
    if (scenario === 'route-simulation-keyframes') await page.locator('#context [data-action=simulation]').click();
    if (scenario === 'presentation-evidence-journey') await page.locator('#context [data-action=pause]').click();
    await page.waitForTimeout(1500);
    const observation = await bounded(() => page.evaluate(async () => {
      const before = window.cityFramework.getState(), intervals = [], start = performance.now();
      let last;
      await new Promise(resolve => {
        const sample = now => {
          if (last != null) intervals.push(now - last); last = now;
          if (now - start < 3500) requestAnimationFrame(sample); else resolve();
        };
        requestAnimationFrame(sample);
      });
      const after = window.cityFramework.getState();
      return { renderer: after.renderer, rendererDpr: after.rendererPixelRatio, deviceDpr: devicePixelRatio,
        viewport: [innerWidth, innerHeight], intervals, previewFrames: after.miniatures.frames.filter(frame => frame.at >= start),
        previewRenders: after.miniatures.renders - before.miniatures.renders, visiblePreviews: after.miniatures.visible,
        atlasRenders: after.worldMetrics.renders.filter(frame => frame.at >= start), errors: after.miniatures.errors };
    }), `moving workload ${scenario} DPR${dpr}`);
    observation.scenario = scenario;
    const ordered = [...observation.intervals].sort((a, b) => a - b);
    observation.p95 = ordered[Math.ceil(ordered.length * .95) - 1]; observation.max = ordered.at(-1);
    report.performance.push(observation);
    await checkpoint();
    assert.ok(observation.previewRenders > 20 && observation.visiblePreviews >= (scenario === 'presentation-evidence-journey' ? 1 : 2), 'Performance observation must include actual animated geometry');
    if (scenario === 'route-simulation-keyframes') assert.ok(observation.atlasRenders.length > 20, 'Route performance observation must include a moving atlas as well as previews');
    if (scenario === 'presentation-evidence-journey') assert.equal(observation.atlasRenders.length, 0, 'Story workload must not render the hidden atlas');
    assert.deepEqual(observation.errors, []);
    await bounded(() => perfContext.close(), `performance context cleanup ${scenario} DPR${dpr}`);
    await bounded(() => browser.close(), `performance browser cleanup ${scenario} DPR${dpr}`);
  }
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const videoContext = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1,
    recordVideo: { dir: path.join(output, 'video'), size: { width: 1920, height: 1080 } } });
  page = await videoContext.newPage(); observe(page);
  await page.goto(url); await page.waitForFunction(() => window.cityFramework?.ready);
  await page.waitForTimeout(2000);
  await page.locator('#view-select').selectOption('world-reverse-installation'); await page.waitForTimeout(6500);
  await page.locator('#view-select').selectOption('shipment-tracking-declaration'); await page.waitForTimeout(5000);
  await page.locator('#view-select').selectOption('presentation-business-stakes'); await page.waitForTimeout(1800);
  for (let index = 0; index < 4; index++) {
    await page.locator('#context [data-action=next]').click();
    if (index === 0) { await page.locator('#context [data-action=pause]').click(); await page.waitForTimeout(5000); }
    else await page.waitForTimeout(1800);
  }
  const video = page.video(); await bounded(() => videoContext.close(), 'video context cleanup');
  await video.saveAs(path.join(output, 'recovery-motion.webm'));
  await video.delete();
  assert.deepEqual(report.errors, []);
  report.status = 'PASS';
} catch (error) {
  report.status = 'FAIL'; report.failure = error.stack;
  await checkpoint();
  if (page && !page.isClosed()) {
    try {
      await bounded(() => page.screenshot({ path: path.join(output, 'failure.png') }), 'failure screenshot');
      report.state = await bounded(() => page.evaluate(() => window.cityFramework?.getState()), 'failure state');
    } catch (diagnosticError) {
      report.diagnosticFailure = diagnosticError.stack;
    }
  }
  throw error;
} finally {
  try { await bounded(() => browser.close(), 'final browser cleanup'); }
  catch (cleanupError) {
    report.status = 'FAIL'; report.cleanupFailure = cleanupError.stack; process.exitCode = 1;
  }
  server.closeAllConnections();
  await bounded(() => new Promise(resolve => server.close(resolve)), 'server cleanup');
  report.cleanup = { browserClosed: !browser.isConnected(), serverClosed: !server.listening };
  await writeFile(path.join(output, 'preview-check.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ status: report.status, checks: report.checks, performance: report.performance.map(({ scenario, rendererDpr, p95, max }) => ({ scenario, rendererDpr, p95, max })), errors: report.errors }));
}
