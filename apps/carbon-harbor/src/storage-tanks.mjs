const CAP_TOP_RADIUS = .15;

function placement(fixture, fixtureIndex, detail) {
  const { radius: r, height: h } = fixture;
  const margin = Math.min(.025, r * .06);
  const joint = Math.min(.006, h * .012, r * .016);
  const base = Math.min(.055, h * .09, r * .14);
  const shellRadius = r - margin * .5, shellBottom = base * .65;
  const roofBottom = h - joint * .3;
  const roofRise = Math.min(.085, r * .18, h * .11);
  const roofTop = roofBottom + roofRise, roofRadius = r + margin * .06;
  const neckHeight = Math.min(.032, r * .075, h * .06);
  const neckBottom = roofTop - joint * .4, neckTop = neckBottom + neckHeight;
  const lidHeight = Math.min(.009, r * .024, h * .016);
  const parts = [];
  const contact = (supportRole, point) => ({ supportRole, point });
  const add = (role, geometry, material, position, scale, contacts, rotation = [0, 0, 0]) =>
    parts.push({ fixtureIndex, role, geometry, material, position, scale, rotation, contacts });
  const cylinder = (role, material, radius, bottom, top, contacts) =>
    add(role, 'cylinder', material, [0, (bottom + top) / 2, 0], [radius, top - bottom, radius], contacts);

  cylinder('footing', 'ground', r + margin * 1.2, 0, base, [contact('ground', [0, 0, 0])]);
  cylinder('shell', 'paint', shellRadius, shellBottom, h, [contact('footing', [0, base * .8, 0])]);
  cylinder('base-chime', 'slate', r + margin * .18, base * .58, base * 1.16,
    [contact('footing', [0, base * .75, 0]), contact('shell', [0, base * .9, 0])]);
  cylinder('roof-rim', 'slate', r + margin * .12, h - joint * 1.75, h + joint * .45,
    [contact('shell', [0, h - joint, 0])]);
  add('roof-cap', 'cap', 'slate', [0, (roofBottom + roofTop) / 2, 0], [roofRadius, roofRise, roofRadius],
    [contact('roof-rim', [0, h, 0])]);
  cylinder('hatch-neck', 'slate', roofRadius * .12, neckBottom, neckTop,
    [contact('roof-cap', [0, roofTop - joint * .2, 0])]);
  cylinder('hatch-lid', 'slate', roofRadius * .155, neckTop - joint * .25, neckTop + lidHeight,
    [contact('hatch-neck', [0, neckTop - joint * .1, 0])]);

  const rail = Math.min(.012, r * .035, h * .02);
  const halfWidth = Math.min(.085, r * .20);
  // The ladder stays over the footing, including the outer corners of its rails.
  const ladderZ = Math.sqrt((r + margin * .52) ** 2 - (halfWidth + rail / 2) ** 2) - rail / 2;
  const ladderBottom = base - joint * .4;
  const ladderTop = h + Math.min(.045, h * .06, r * .11);
  for (const [side, x] of [['left', -halfWidth], ['right', halfWidth]]) {
    add(`ladder-rail-${side}`, 'box', 'slate', [x, (ladderBottom + ladderTop) / 2, ladderZ],
      [rail, ladderTop - ladderBottom, rail], [contact('footing', [x, base - joint * .2, ladderZ])]);
    // Seat the bracket inside the coarse shell's planar facet, not its ideal circle.
    const startZ = shellRadius - (halfWidth + rail / 2) * Math.tan(Math.PI / 12) - rail * .5;
    const endZ = ladderZ + rail * .3;
    for (const [level, fraction] of [['low', .18], ['high', .83]]) {
      const y = base + (h - base) * fraction;
      add(`ladder-bracket-${side}-${level}`, 'box', 'slate', [x, y, (startZ + endZ) / 2],
        [rail, rail, endZ - startZ],
        [contact('shell', [x, y, startZ + rail * .1]),
          contact(`ladder-rail-${side}`, [x, y, ladderZ])]);
    }
  }
  const rungCount = detail ? 9 : 5;
  for (let rung = 0; rung < rungCount; rung++) {
    const y = base + (h - base) * (.10 + .82 * rung / (rungCount - 1));
    add(`ladder-rung-${rung}`, 'box', 'slate', [0, y, ladderZ],
      [halfWidth * 2 + rail, rail * .72, rail * .72],
      ['left', 'right'].map((side, index) => contact(`ladder-rail-${side}`, [(index ? 1 : -1) * halfWidth, y, ladderZ])));
  }

  const pipeRadius = Math.min(.018, r * .05, h * .04);
  const pipeDistance = r + margin * .5 - pipeRadius;
  const pipeY = base + (h - base) * .24;
  const pipeStart = shellRadius - pipeRadius * .4, pipeEnd = pipeDistance + pipeRadius * .2;
  add('pipe-spigot', 'cylinder', 'slate', [0, pipeY, -(pipeStart + pipeEnd) / 2],
    [pipeRadius, pipeEnd - pipeStart, pipeRadius],
    [contact('shell', [0, pipeY, -shellRadius + pipeRadius * .2])], [Math.PI / 2, 0, 0]);
  const flangeThickness = Math.min(.009, margin * .4, h * .025);
  const flangeZ = -(shellRadius + flangeThickness * .3);
  add('pipe-flange', 'cylinder', 'slate', [0, pipeY, flangeZ],
    [pipeRadius * 1.45, flangeThickness, pipeRadius * 1.45],
    [contact('pipe-spigot', [0, pipeY, flangeZ])], [Math.PI / 2, 0, 0]);
  add('pipe-support', 'box', 'slate', [0, base * .75, -pipeDistance],
    [pipeRadius * 2.1, base * .5, pipeRadius * 2.1],
    [contact('footing', [0, base * .75, -pipeDistance])]);
  const dropBottom = base * .88, dropTop = pipeY + pipeRadius * .3;
  add('pipe-drop', 'cylinder', 'slate', [0, (dropBottom + dropTop) / 2, -pipeDistance],
    [pipeRadius * .7, dropTop - dropBottom, pipeRadius * .7],
    [contact('pipe-support', [0, base * .94, -pipeDistance]), contact('pipe-spigot', [0, pipeY, -pipeDistance])]);

  return {
    parts,
    localAttachments: {
      ground: [0, 0, 0], shellBase: [0, shellBottom, 0], shellTop: [0, h, 0],
      capSeat: [0, roofBottom, 0], capCrown: [0, roofTop, 0],
      roofAccess: [0, h, ladderZ], pipeConnection: [0, pipeY, -shellRadius],
      pipeFoot: [0, base, -pipeDistance],
    },
  };
}

/**
 * Original coastal tank family. Positions are bottom centers; rotation is about +Y.
 * Returns a Group of five shared-resource instance batches in either LOD.
 * userData.parts and batch.userData.parts identify every instance and its local
 * solid-contact points. Attachments include local and world-space positions.
 * dispose() releases this call's resources exactly once; no resources are global.
 */
export function storageTanks(THREE, fixtures, { detail = true } = {}) {
  if (typeof detail !== 'boolean' || !Array.isArray(fixtures) || fixtures.length === 0)
    throw new TypeError('Storage tanks need fixtures and a boolean detail option');
  const placements = [];
  for (const fixture of fixtures) {
    if (!fixture || !Number.isFinite(fixture.radius) || fixture.radius <= 0 ||
        !Number.isFinite(fixture.height) || fixture.height <= 0 ||
        !Array.isArray(fixture.position) || fixture.position.length !== 3 ||
        ![0, 1, 2].every(index => Number.isFinite(fixture.position[index])) ||
        (fixture.rotation !== undefined && !Number.isFinite(fixture.rotation)))
      throw new TypeError('Invalid storage tank fixture');
    placements.push({ position: [...fixture.position], radius: fixture.radius, height: fixture.height, rotation: fixture.rotation ?? 0 });
  }
  // Validate every placement and derived part before allocating any Three resource.
  const plans = placements.map((fixture, index) => placement(fixture, index, detail));
  for (let index = 0; index < plans.length; index++) {
    const fixture = placements[index];
    const extent = fixture.radius + fixture.height + .23;
    if (!fixture.position.every(value => Number.isFinite(Math.fround(Math.abs(value) + extent))) ||
        plans[index].parts.some(part =>
          !part.position.every(value => Number.isFinite(Math.fround(value))) ||
          !part.scale.every(value => Number.isFinite(Math.fround(value)) && Math.fround(value) > 0)))
      throw new TypeError('Storage tank fixture exceeds representable geometry dimensions');
  }

  const segments = detail ? 32 : 12;
  const geometries = {
    cylinder: new THREE.CylinderGeometry(1, 1, 1, segments, 1, false, 0, Math.PI * 2),
    // A truncated crown avoids coincident cone-pole triangles; the hatch seats here.
    cap: new THREE.CylinderGeometry(CAP_TOP_RADIUS, 1, 1, segments, 1, false, 0, Math.PI * 2),
    box: new THREE.BoxGeometry(1, 1, 1, 1, 1, 1),
  };
  const materials = {
    paint: new THREE.MeshStandardMaterial({ color: '#aaa89b', roughness: .79, metalness: .16 }),
    slate: new THREE.MeshStandardMaterial({ color: '#576a70', roughness: .65, metalness: .42 }),
    ground: new THREE.MeshStandardMaterial({ color: '#737972', roughness: .94, metalness: 0 }),
  };
  const group = new THREE.Group(); group.name = 'coastal-storage-tanks';
  const root = new THREE.Object3D(), transform = new THREE.Object3D();
  const batches = new Map(), parts = [], attachments = [];
  placements.forEach((fixture, fixtureIndex) => {
    root.position.fromArray(fixture.position); root.rotation.set(0, fixture.rotation, 0); root.updateMatrix();
    const worldPoint = point => new THREE.Vector3(...point).applyMatrix4(root.matrix).toArray();
    const plan = plans[fixtureIndex];
    attachments.push({
      fixtureIndex, local: plan.localAttachments,
      ...Object.fromEntries(Object.entries(plan.localAttachments).map(([name, point]) => [name, worldPoint(point)])),
    });
    for (const part of plan.parts) {
      const key = `${part.geometry}-${part.material}`;
      if (!batches.has(key)) batches.set(key, []);
      const instances = batches.get(key);
      transform.position.fromArray(part.position); transform.rotation.set(...part.rotation);
      transform.scale.fromArray(part.scale); transform.updateMatrix();
      const record = {
        ...part, meshName: `storage-tanks-${key}`, instanceIndex: instances.length,
        contacts: part.contacts.map(contact => ({ ...contact, worldPoint: worldPoint(contact.point) })),
      };
      instances.push({ matrix: new THREE.Matrix4().multiplyMatrices(root.matrix, transform.matrix), record });
      parts.push(record);
    }
  });
  for (const instances of batches.values()) {
    const first = instances[0].record;
    const mesh = new THREE.InstancedMesh(geometries[first.geometry], materials[first.material], instances.length);
    mesh.name = first.meshName; mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = instances.map(({ record }) => record);
    instances.forEach(({ matrix }, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingBox(); mesh.computeBoundingSphere();
    group.add(mesh);
  }
  group.userData = {
    assetFamily: 'storage-tanks-v1', detail, fixtures: placements, attachments, parts,
    limits: { radialOverhang: .03, extraHeight: .23, drawObjects: 8, trianglesPerFixture: detail ? 2200 : 700 },
    disposed: false,
  };
  group.dispose = () => {
    if (group.userData.disposed) return;
    group.userData.disposed = true;
    group.children.forEach(mesh => mesh.dispose());
    Object.values(geometries).forEach(geometry => geometry.dispose());
    Object.values(materials).forEach(material => material.dispose());
  };
  return group;
}
