import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { normalizeScene } from '../src/scene-schema.mjs';
import { buildHarborlight } from '../src/harborlight.mjs';
import { circleBoxClearance, TREE_CLEARANCE } from '../src/footprints.mjs';

function model() {
  const input = JSON.parse(fs.readFileSync(new URL('../data/scene.json', import.meta.url)));
  const data = normalizeScene(input), parent = new THREE.Group(), materials = new Map();
  let seed = data.seed;
  const random = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
  const mat = (color, roughness = .83) => {
    const key = `${color}/${roughness}`;
    if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness }));
    return materials.get(key);
  };
  const mesh = (geometry, color, x, y, z, group = parent, id) => {
    const item = new THREE.Mesh(geometry, mat(color)); item.position.set(x, y, z);
    item.userData.entityId = id; group.add(item); return item;
  };
  const box = (w, h, d, color, x, y, z, group = parent, id) => mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z, group, id);
  const cylinder = (rt, rb, h, color, x, y, z, id, segments = 12) => mesh(new THREE.CylinderGeometry(rt, rb, h, segments), color, x, y, z, parent, id);
  const result = buildHarborlight(data, parent, { mesh, box, cylinder, mat, random });
  parent.updateMatrixWorld(true);
  return { input, data, parent, ...result };
}

test('actual conservatory-adjacent tree/roof collision is removed for both viewing directions', () => {
  const scene = model();
  const building = scene.footprints.find(item => item.id === 'building-verdant-quay-9');
  assert(circleBoxClearance({ x: 12, z: 5, radius: .36 }, building) < 0, 'The exact cycle-1 tree site intersects the generated building');
  assert(scene.stats.treeBuildingClearance >= TREE_CLEARANCE);
  const shells = [], canopies = [];
  scene.parent.traverse(item => {
    if (item.userData.building) shells.push(new THREE.Box3().setFromObject(item));
    if (item.userData.treeCanopy) canopies.push(new THREE.Box3().setFromObject(item));
  });
  assert.equal(shells.length, 30);
  for (const canopy of canopies) for (const shell of shells) assert(!canopy.intersectsBox(shell), 'Actual transformed canopy and shell bounding volumes must not intersect');
  assert.equal(scene.stats.trees, 18);
  assert.deepEqual(scene.trees, model().trees);
  for (const tree of scene.trees) assert(Math.hypot(tree.x - tree.original[0], tree.z - tree.original[1]) <= 2.000001);
  assert.deepEqual(scene.data.canonical, scene.input, 'No entity topology or source data changed');
});

test('warm window reveals are instanced and water has no high-energy clearcoat', () => {
  const scene = model(), panes = scene.parent.getObjectByName('warm-window-glazing');
  assert(panes.isInstancedMesh && panes.count > 100);
  assert(scene.parent.getObjectByName('window-reveals').isInstancedMesh);
  assert.equal(scene.parent.getObjectByName('window-sills-and-mullions').count, panes.count * 2);
  const texture = panes.material.map.image.data;
  assert(texture[0] < texture[(8 * 8 + 4) * 4], 'Light intensity varies within a recessed pane rather than a flat cream patch');
  const reveals = scene.parent.getObjectByName('window-reveals'), shells = [];
  scene.parent.traverse(item => { if (item.userData.building) shells.push(new THREE.Box3().setFromObject(item)); });
  const matrix = new THREE.Matrix4();
  reveals.geometry.computeBoundingBox();
  for (let i = 0; i < reveals.count; i++) {
    reveals.getMatrixAt(i, matrix);
    const frame = reveals.geometry.boundingBox.clone().applyMatrix4(matrix);
    assert(shells.some(shell => shell.intersectsBox(frame) && frame.min.y >= shell.min.y && frame.max.y <= shell.max.y),
      'Every actual window reveal must be supported by a facade and stay below its roof');
  }
  const water = scene.parent.getObjectByName('midnight-water');
  assert(water.material.roughness >= .8 && water.material.metalness < .1);
});

test('roof/glass finishing preserves the original sparse geometry', () => {
  const scene = model(), roofs = [];
  scene.parent.traverse(item => { if (item.name.startsWith('roof-')) roofs.push(item); });
  assert.equal(roofs.length, 30);
  for (const roof of roofs) {
    assert.equal(roof.material.roughness, .94);
    assert(['57677b', '617087', '53647a', '68758a'].includes(roof.material.color.getHexString()));
  }
  const glass = scene.parent.getObjectByName('conservatory-glass');
  assert(glass.material.flatShading && glass.material.transparent && !glass.material.depthWrite);
  assert.equal(glass.material.side, THREE.FrontSide);
  assert.equal(scene.stats.domes, 1);
  assert.equal(scene.stats.archedBridges, 1);
  assert.equal(scene.stats.beacons, 1);
});
