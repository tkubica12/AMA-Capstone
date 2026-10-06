import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-07-receiving-hold'), output = path.join(scratch, 'overnight-freeboard-poc-01');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const originals = Object.fromEntries(await Promise.all(['world.mjs', 'vessel-contract.mjs', 'berth-detail.mjs'].map(async file =>
  [file, await readFile(path.join(artifact, file), 'utf8')])));
const replace = (source, before, after) => {
  const newline = source.includes('\r\n') ? '\r\n' : '\n', expected = before.replaceAll('\n', newline);
  assert.equal(source.split(expected).length, 2, `Expected one replacement: ${before}`);
  return source.replace(expected, after.replaceAll('\n', newline));
};
const variant = lift => {
  if (!lift) return originals;
  let world = replace(originals['world.mjs'], 'VESSEL_RECEIVING_HATCH, vesselOutline', 'VESSEL_RECEIVING_HATCH, VESSEL_FREEBOARD_LIFT, vesselOutline');
  world = replace(world, '  const mesh = new THREE.Mesh(geometry, hull); mesh.castShadow = true; group.add(mesh);', `  const raisedHull = geometry.clone(), hullPositions = raisedHull.attributes.position;
  for (let vertex = 0; vertex < hullPositions.count; vertex++) {
    const y = hullPositions.getY(vertex);
    if (y > VESSEL_DRAFT) hullPositions.setY(vertex, y + VESSEL_FREEBOARD_LIFT);
  }
  raisedHull.computeVertexNormals();
  const mesh = new THREE.Mesh(raisedHull, hull); mesh.castShadow = true; group.add(mesh);`);
  world = replace(world, '  waterline.scale.set(1.008, .22, 1.008); waterline.position.y = VESSEL_BOOTSTRIPE_Y; group.add(waterline);',
    "  waterline.name = 'vessel-bootstripe';\n  waterline.scale.set(1.008, .22, 1.008); waterline.position.y = VESSEL_BOOTSTRIPE_Y; group.add(waterline);");
  world = replace(world, '  batchDetails(group);\n  group.scale.fromArray(VESSEL_MODEL_SCALE);', `  for (const child of group.children) if (child !== mesh && child.name !== 'vessel-bootstripe') child.position.y += VESSEL_FREEBOARD_LIFT;
  geometry.dispose();
  batchDetails(group);
  group.scale.fromArray(VESSEL_MODEL_SCALE);`);
  let contract = replace(originals['vessel-contract.mjs'], 'export const VESSEL_RECEIVING_HATCH = [0, .364, -.03];',
    `export const VESSEL_FREEBOARD_LIFT = ${lift};\nexport const VESSEL_RECEIVING_HATCH = [0, .364 + VESSEL_FREEBOARD_LIFT, -.03];`);
  let berth = replace(originals['berth-detail.mjs'], "import * as THREE from 'three';",
    "import * as THREE from 'three';\nimport { VESSEL_FREEBOARD_LIFT } from './vessel-contract.mjs';");
  berth = replace(berth, 'new THREE.Vector3(facingSide * .255, .35, z)', 'new THREE.Vector3(facingSide * .255, .35 + VESSEL_FREEBOARD_LIFT, z)');
  return { 'world.mjs': world, 'vessel-contract.mjs': contract, 'berth-detail.mjs': berth };
};
const variants = [{ id: 'control', lift: 0 }, { id: 'moderate', lift: .08 }, { id: 'strong', lift: .14 }].map(item => ({ ...item, sources: variant(item.lift) }));
const files = JSON.parse(await readFile(path.join(scratch, 'overnight-07-captures', 'artifact-files.json')));
for (const file of files) assert.equal(hash(await readFile(path.join(artifact, file.path))), file.sha256);
const report = { status: 'RUNNING', artifact, files, createdAt: new Date().toISOString(),
  scope: 'Primary freeboard/mass diagnostic. Same hull outline and submerged vertices; upper extrusion/bevel translated rigidly, deck/superstructure/receiving and mooring anchors lifted coherently. Bootstripe geometry unchanged. Existing auto-fit camera may change framing. No adoption or acceptance.',
  launch: { channel: 'msedge', headless: true }, variants: [], errors: [] };
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch(report.launch);
report.browserVersion = browser.version();
try {
  for (const variant of variants) {
    const folder = path.join(output, variant.id); await mkdir(folder);
    const record = { id: variant.id, lift: variant.lift, sources: [], geometry: [], captures: [] }; report.variants.push(record);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      for (const [file, source] of Object.entries(variant.sources)) {
        await writeFile(path.join(folder, file), source, { flag: 'wx' });
        record.sources.push({ file, sha256: hash(source) });
        await context.route(`**/${file}`, route => route.fulfill({ contentType: 'text/javascript', body: source }));
      }
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${variant.id}: ${message.text()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      record.geometry = await page.evaluate(async lift => {
        const [THREE, { vessel, portModel }, contract, { portPlacement }, scene, land] = await Promise.all([
          import('three'), import('./world.mjs'), import('./vessel-contract.mjs'), import('./spatial-geometry.mjs'),
          fetch('./data/scene.json').then(r => r.json()), fetch('./data/land.json').then(r => r.json()),
        ]);
        const checks = [];
        const outline = new THREE.Shape(contract.vesselOutline().map(([x,z]) => new THREE.Vector2(x,z)));
        for (const detail of [false, true]) {
          const baseline = new THREE.ExtrudeGeometry(outline, { depth: .22, bevelEnabled: true, bevelSize: contract.VESSEL_BEVEL, bevelThickness: .045, bevelSegments: detail ? 4 : 2, steps: 1 });
          baseline.rotateX(-Math.PI/2); baseline.rotateY(Math.PI);
          const model = vessel(undefined, { detail }), positions = model.children[0].children[0].geometry.attributes.position, expected = baseline.attributes.position;
          let horizontalError = 0, submergedError = 0, raisedError = 0;
          for (let i=0; i<positions.count; i++) {
            horizontalError = Math.max(horizontalError, Math.abs(positions.getX(i)-expected.getX(i)), Math.abs(positions.getZ(i)-expected.getZ(i)));
            const dy = positions.getY(i)-expected.getY(i);
            if (expected.getY(i)<=contract.VESSEL_DRAFT) submergedError = Math.max(submergedError, Math.abs(dy));
            else raisedError = Math.max(raisedError, Math.abs(dy-lift));
          }
          const painted = model.children[0].children.find(child => child.name==='vessel-bootstripe');
          checks.push({ detail, horizontalError, submergedError, raisedError, bootstripeExact: !lift || !detail || painted.geometry.attributes.position.array.every((v,i)=>v===expected.array[i]) });
          baseline.dispose();
        }
        for (const port of scene.ports) for (const detail of [false,true]) for (const inset of [false,true]) {
          const placement = portPlacement(port, land.polygons); if (inset) Object.assign(placement, { scale:1, rotation:0 });
          const model = portModel(port, placement, { detail }); model.updateMatrixWorld(true);
          const discharge = model.getObjectByName('bulk-discharge');
          if (!discharge) continue;
          const hatch = model.userData.berth.children[0].localToWorld(new THREE.Vector3(...contract.VESSEL_RECEIVING_HATCH));
          const outlet = discharge.localToWorld(new THREE.Vector3(0,-discharge.geometry.parameters.height/2,0));
          const ray = new THREE.Raycaster(outlet,new THREE.Vector3(0,-1,0)), hit = ray.intersectObject(model.userData.berth,true)[0];
          const lines = model.getObjectByName('berth-contact-assembly').children.filter(object=>object.name.startsWith('mooring-line-'));
          checks.push({ portId:port.id, detail, inset, gapError:Math.abs(outlet.y-hatch.y-.12*placement.scale),
            horizontalError:Math.hypot(outlet.x-hatch.x,outlet.z-hatch.z), receivingHit:hit?.object.name,
            depth:(hatch.y-hit.point.y)/placement.scale, deckOccludes:ray.intersectObject(model.getObjectByName('working-deck')).length>0,
            mooringHeightErrors:lines.map(line=>Math.abs(line.userData.endpoints.local[1]-(.35+lift))) });
        }
        return checks;
      }, variant.lift);
      for (const check of record.geometry) {
        assert.ok(check.horizontalError < 1e-7);
        if (check.portId) {
          assert.ok(check.gapError < 1e-7); assert.equal(check.receivingHit, 'receiving-cargo'); assert.equal(check.deckOccludes, false);
          assert.ok(check.depth > .05 && check.depth < .1); assert.ok(check.mooringHeightErrors.every(error=>error<1e-7));
        } else { assert.equal(check.submergedError, 0); assert.ok(check.raisedError < 1e-7); assert.equal(check.bootstripeExact, true); }
      }
      for (const [scenarioId, selectedId, name, selector] of [
        ['world-reverse-installation','installation-demo-sokhna','installation','#workspace canvas[data-model-kind=port]'],
        ['presentation-evidence-journey','shipment-026','story','#story-spatial-context canvas'],
        ['shipment-tracking-declaration','shipment-026','vessel','#inspector canvas[data-model-kind=vessel]'],
      ]) for (const [index,time] of [0,12,0].entries()) {
        await page.evaluate(frame=>window.cityFramework.capture(frame),{scenarioId,selectedId,time}); await page.waitForTimeout(250);
        const state = await page.evaluate(()=>window.cityFramework.getState()); assert.equal(state.selectedId,selectedId); assert.deepEqual(state.miniatures.errors,[]);
        const raw = Buffer.from((await page.locator(selector).evaluate(canvas=>canvas.toDataURL())).split(',')[1],'base64');
        const file = `${name}-${time}-${index}-native.png`; await writeFile(path.join(folder,file),raw,{flag:'wx'});
        const capture = {file,sha256:hash(raw),scenarioId,selectedId,time,viewport:[1920,1080],dpr:2,renderer:state.renderer,
          miniatureTime:state.miniatures.time,primaryCamera:state.camera,miniatureCameras:state.miniatures.cameras,capturedAt:new Date().toISOString()};
        record.captures.push(capture);
        if (index===2) assert.equal(capture.sha256,record.captures.find(item=>item.scenarioId===scenarioId && item.time===0).sha256);
        if (index===0) {
          const full = `${name}-full.png`, bytes = await page.screenshot({path:path.join(folder,full)});
          record.captures.push({...capture,file:full,sha256:hash(bytes),kind:'full-page'});
        }
      }
      await page.evaluate(()=>window.cityFramework.dispose());
    } finally { await context.close(); }
  }
  assert.deepEqual(report.errors,[]); report.status='CAPTURED';
} catch (error) { report.status='FAIL'; report.failure=error.stack; throw error; }
finally {
  await writeFile(path.join(output,'report.json'),JSON.stringify(report,null,2),{flag:'wx'});
  await browser.close(); await new Promise(resolve=>server.close(resolve));
}
console.log(JSON.stringify({status:report.status,output,errors:report.errors}));
