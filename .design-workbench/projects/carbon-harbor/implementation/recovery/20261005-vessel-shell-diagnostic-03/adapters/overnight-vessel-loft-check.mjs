import { createRequire } from 'node:module';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { vesselShell as vesselLoft } from './overnight-vessel-shell.mjs';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire('D:\\AMA-Capstone\\tools\\ui-framework-tools\\package.json'), THREE = require('three');
const contract = await import('file:///D:/AMA-Capstone/apps/carbon-harbor/src/vessel-contract.mjs');
const { portPlacement, portPoint, containsLand } = await import('file:///D:/AMA-Capstone/apps/carbon-harbor/src/spatial-geometry.mjs');
const sourceRoot = 'D:\\AMA-Capstone\\.design-workbench\\projects\\carbon-harbor\\implementation\\recovery\\20261005-water-contact\\snapshot\\data';
const scene = JSON.parse(await readFile(path.join(sourceRoot, 'scene.json'))), land = JSON.parse(await readFile(path.join(sourceRoot, 'land.json')));
const report = { status: 'RUNNING', scope: 'Unified deck/shell actual geometry prototype; not adoption or visual quality evidence', checks: [],
  sourceSha256: createHash('sha256').update(await readFile(path.join(scratch, 'overnight-vessel-shell.mjs'))).digest('hex') };
try {
  for (const detail of [false, true]) {
    const data = vesselLoft(detail), edges = new Map();
    const point = id => new THREE.Vector3(...data.positions.slice(id * 3, id * 3 + 3));
    let volume = 0, minimumArea = Infinity;
    for (let i = 0; i < data.indices.length; i += 3) {
      const ids = data.indices.slice(i, i + 3), [a, b, c] = ids.map(point);
      const cross = b.clone().sub(a).cross(c.clone().sub(a));
      minimumArea = Math.min(minimumArea, cross.length() / 2); volume += a.dot(b.clone().cross(c)) / 6;
      for (let j = 0; j < 3; j++) {
        const from = ids[j], to = ids[(j + 1) % 3], key = [Math.min(from, to), Math.max(from, to)].join(':');
        const edge = edges.get(key) ?? { count: 0, orientation: 0 };
        edge.count++; edge.orientation += from < to ? 1 : -1; edges.set(key, edge);
      }
    }
    for (const edge of edges.values()) assert.deepEqual(edge, { count: 2, orientation: 0 }, 'Hull must be closed and consistently oriented');
    assert.ok(minimumArea > 1e-9); assert.ok(volume > 0); assert.ok(data.positions.every(Number.isFinite));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3)); geometry.setIndex(data.indices); geometry.computeVertexNormals();
    assert.ok(geometry.attributes.normal.array.every(Number.isFinite));
    const actual = Array.from({ length: data.positions.length / 3 }, (_, i) => point(i).multiply(new THREE.Vector3(...contract.VESSEL_MODEL_SCALE)).add(new THREE.Vector3(0, contract.VESSEL_MODEL_LIFT - contract.VESSEL_DRAFT, 0)));
    const bounds = new THREE.Box3().setFromPoints(actual);
    assert.ok(bounds.min.y < contract.WATER_LEVEL && bounds.max.y > contract.WATER_LEVEL);
    assert.ok(bounds.min.x >= contract.VESSEL_BOUNDS.left && bounds.max.x <= contract.VESSEL_BOUNDS.right);
    assert.ok(bounds.min.z >= contract.VESSEL_BOUNDS.stern && bounds.max.z <= contract.VESSEL_BOUNDS.bow);
    for (const port of scene.ports) {
      const placement = portPlacement(port, land.polygons); assert.ok(contract.clearsQuays(placement.boatRotation, placement.berth));
      for (const p of actual) {
        const local = [placement.berth[0] + Math.cos(placement.boatRotation) * p.x + Math.sin(placement.boatRotation) * p.z,
          placement.berth[1] - Math.sin(placement.boatRotation) * p.x + Math.cos(placement.boatRotation) * p.z];
        assert.ok(!containsLand(land.polygons, portPoint(port, placement, local)), `${port.id} hull intersects land`);
      }
    }
    report.checks.push({ detail, vertices: actual.length, triangles: data.indices.length / 3, minimumArea, volume, bounds: [bounds.min.toArray(), bounds.max.toArray()], portClearances: scene.ports.length });
    geometry.dispose();
  }
  report.status = 'PASS';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally { await writeFile(path.join(scratch, 'overnight-vessel-shell-check-02.json'), JSON.stringify(report, null, 2), { flag: 'wx' }); }
console.log(JSON.stringify(report));
