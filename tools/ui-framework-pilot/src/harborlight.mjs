import * as THREE from 'three';
import { curveForRoute } from './routes.mjs';
import { circleBoxClearance, placeTrees } from './footprints.mjs';

export function buildHarborlight(data, parent, helpers) {
  const { mesh, box, cylinder, mat, random } = helpers;
  const anchors = new Map();
  const landY = data.platform.landHeight, waterY = data.platform.waterHeight;
  const stats = { buildings: 0, domes: 0, archedBridges: 0, beacons: 0, trees: 0 };
  const footprints = [], windowInstances = [], revealInstances = [], mullionInstances = [];
  const glowMaterial = new THREE.MeshStandardMaterial({ color: '#f3bc71', emissive: '#f3a84f', emissiveIntensity: .65, roughness: .65 });
  const glassMaterial = new THREE.MeshPhysicalMaterial({ color: '#5c94ab', metalness: .12, roughness: .22, clearcoat: .25, clearcoatRoughness: .35, flatShading: true, transparent: true, opacity: .43, side: THREE.FrontSide, depthWrite: false });
  function instanceBox(list, w, h, d, x, y, z, rotation = 0) {
    const transform = new THREE.Object3D();
    transform.position.set(x, y, z); transform.rotation.y = rotation; transform.scale.set(w, h, d); transform.updateMatrix();
    list.push(transform.matrix.clone());
  }
  function facadeWindow(x, y, z, rotation) {
    const forward = new THREE.Vector3(Math.sin(rotation), 0, Math.cos(rotation));
    instanceBox(revealInstances, .24, .35, .055, x, y, z, rotation);
    instanceBox(windowInstances, .16, .27, .015, x + forward.x * .03, y, z + forward.z * .03, rotation);
    instanceBox(mullionInstances, .018, .29, .02, x + forward.x * .045, y, z + forward.z * .045, rotation);
    instanceBox(mullionInstances, .25, .025, .085, x, y - .18, z, rotation);
  }
  function batch(list, material, name) {
    const instances = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, list.length);
    list.forEach((matrix, index) => instances.setMatrixAt(index, matrix));
    instances.name = name; instances.receiveShadow = false; parent.add(instances);
    return instances;
  }
  function glow(geometry, x, y, z, entityId = null) {
    const item = mesh(geometry, '#ffdb99', x, y, z, parent, entityId);
    item.material = glowMaterial; item.castShadow = false;
    return item;
  }
  function rounded(w, d, radius) {
    const shape = new THREE.Shape(), x = -w / 2, y = -d / 2;
    shape.moveTo(x + radius, y); shape.lineTo(x + w - radius, y);
    shape.quadraticCurveTo(x + w, y, x + w, y + radius); shape.lineTo(x + w, y + d - radius);
    shape.quadraticCurveTo(x + w, y + d, x + w - radius, y + d); shape.lineTo(x + radius, y + d);
    shape.quadraticCurveTo(x, y + d, x, y + d - radius); shape.lineTo(x, y + radius);
    shape.quadraticCurveTo(x, y, x + radius, y);
    return shape;
  }
  function slab(shape, height, elevation, color, id = null) {
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: .12, bevelThickness: .08, curveSegments: 16 });
    geometry.rotateX(-Math.PI / 2);
    return mesh(geometry, color, 0, elevation, 0, parent, id);
  }
  slab(rounded(31, 23, 3.5), .8, waterY - 1.05, '#132034');
  const water = slab(rounded(30.8, 22.8, 3.5), .08, waterY - .15, '#133e59');
  water.name = 'midnight-water';
  water.material = new THREE.MeshStandardMaterial({ color: '#102d46', roughness: .86, metalness: .02, emissive: '#071626', emissiveIntensity: .25 });
  const u = new THREE.Shape();
  // Shape's local Y is negative world Z after extrusion rotation.
  u.moveTo(-12, -10); u.quadraticCurveTo(-14, -10, -14, -8); u.lineTo(-14, 8);
  u.quadraticCurveTo(-14, 10, -12, 10); u.lineTo(12, 10);
  u.quadraticCurveTo(14, 10, 14, 8); u.lineTo(14, -8);
  u.quadraticCurveTo(14, -10, 12, -10); u.lineTo(5, -10);
  u.quadraticCurveTo(3.2, -10, 3.2, -8.2); u.lineTo(3.2, 5.8);
  u.quadraticCurveTo(3.2, 7.1, 1.9, 7.1); u.lineTo(-1.9, 7.1);
  u.quadraticCurveTo(-3.2, 7.1, -3.2, 5.8); u.lineTo(-3.2, -8.2);
  u.quadraticCurveTo(-3.2, -10, -5, -10); u.lineTo(-12, -10);
  const base = slab(u, landY - waterY + .1, waterY - .1, '#465469');
  base.userData.platform = true;
  const rimGeometry = new THREE.BufferGeometry().setFromPoints(u.getSpacedPoints(240).map(p => new THREE.Vector3(p.x, landY + .13, -p.y)));
  parent.add(new THREE.LineLoop(rimGeometry, new THREE.LineBasicMaterial({ color: '#738195', transparent: true, opacity: .65 })));
  const layouts = [
    [[-3.4,-2.9],[-1.8,-2.6],[1.7,-2.8],[3.3,-2.9],[-3.4,-.7],[1.8,-.5],[3.2,1.4],[1.7,2.9],[-.2,4.1],[-2,4.2]],
    [[-6,-2],[-4,-2],[-2,-2.3],[-6,-.1],[-4,-.1],[-1.6,-1],[10,-1.9],[12,-1.8],[15,-1.4],[17,-1]],
    [[-2.8,-3],[-1,-3.4],[1,-3.4],[3.4,-2.7],[-2.9,-.7],[-2.9,1.4],[-2.5,3.4],[-.9,4.2],[3.7,3.6],[4.1,.8]],
  ];
  data.cities.forEach((city, index) => {
    const [cx, cz] = city.position, id = city.id;
    const marker = cylinder(1.4, 1.4, .025, '#526379', cx, landY + .14, cz, id, 32);
    marker.userData.cityAnchor = true;
    anchors.set(id, [cx, landY + .16, cz]);
    const slots = layouts[index % layouts.length];
    for (let i = 0; i < city.buildingBudget; i++) {
      const offset = slots[i % slots.length], x = cx + offset[0], z = cz + offset[1];
      const w = .8 + random() * .35, d = .82 + random() * .45, h = 1.05 + random() * 1.6;
      const color = ['#647086', '#536177', '#7b8395', '#475971'][i % 4];
      box(w + .12, .1, d + .12, '#303d51', x, landY + .14, z, parent, id);
      const shell = box(w, h, d, color, x, landY + .22 + h / 2, z, parent, id);
      shell.name = `building-${id}-${i}`; shell.userData.building = true;
      const roofColor = ['#57677b', '#617087', '#53647a', '#68758a'][i % 4];
      const roof = box(w + .04, .08, d + .04, roofColor, x, landY + .26 + h, z, parent, id);
      roof.name = `roof-${id}-${i}`; roof.material = mat(roofColor, .94);
      footprints.push({ id: shell.name, minX: x - (w + .12) / 2, maxX: x + (w + .12) / 2, minZ: z - (d + .12) / 2, maxZ: z + (d + .12) / 2 });
      for (let level = .45; level + .2 < h; level += .6) {
        for (const dx of [-.23, .23]) {
          facadeWindow(x + dx, landY + .22 + level, z + d / 2 + .012, 0);
          facadeWindow(x + dx, landY + .22 + level, z - d / 2 - .012, Math.PI);
        }
        facadeWindow(x + w / 2 + .012, landY + .22 + level, z, Math.PI / 2);
        facadeWindow(x - w / 2 - .012, landY + .22 + level, z, -Math.PI / 2);
      }
      stats.buildings++;
    }
  });
  const textureBytes = new Uint8Array(8 * 16 * 4);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) {
    const edge = Math.min(x, 7 - x, y, 15 - y), strength = .3 + .7 * Math.min(1, edge / 2) * (.65 + .35 * y / 15), offset = (y * 8 + x) * 4;
    textureBytes.set([255 * strength, 190 * strength, 102 * strength, 255], offset);
  }
  const windowTexture = new THREE.DataTexture(textureBytes, 8, 16); windowTexture.colorSpace = THREE.SRGBColorSpace;
  windowTexture.magFilter = THREE.LinearFilter; windowTexture.needsUpdate = true;
  batch(windowInstances, new THREE.MeshStandardMaterial({ map: windowTexture, emissiveMap: windowTexture, color: '#ffe1ac', emissive: '#ffcb86', emissiveIntensity: .8, roughness: .55 }), 'warm-window-glazing');
  batch(revealInstances, mat('#243244'), 'window-reveals');
  batch(mullionInstances, mat('#7b7567'), 'window-sills-and-mullions');
  const trees = placeTrees(footprints, data.landmarks.filter(item => item.type !== 'bridge').map(item => ({ x: item.position[0], z: item.position[1], radius: item.type === 'dome' ? 2.05 : 1 })));
  for (const { x, z, radius } of trees) {
    cylinder(.06, .08, .45, '#625545', x, landY + .3, z, null, 6);
    if (stats.trees % 4) {
      cylinder(0, radius, 1.5, '#294e47', x, landY + 1, z, null, 7).userData.treeCanopy = true;
      cylinder(0, .28, 1.15, '#416253', x, landY + 1.5, z, null, 7).userData.treeCanopy = true;
    } else mesh(new THREE.IcosahedronGeometry(radius, 1), '#42645a', x, landY + .95, z).userData.treeCanopy = true;
    stats.trees++;
  }
  for (const item of data.landmarks) {
    const [x, z] = item.position, id = item.id, y = item.elevation ?? landY;
    if (item.type === 'lighthouse') {
      cylinder(.88, 1, .25, '#7b8290', x, y + .2, z, id, 32);
      cylinder(.48, .7, 2.9, '#d3c6aa', x, y + 1.77, z, id, 24);
      cylinder(.74, .74, .14, '#74777c', x, y + 3.25, z, id, 24);
      cylinder(.48, .48, .16, '#cbc3a8', x, y + 3.4, z, id, 24);
      glow(new THREE.CylinderGeometry(.37, .37, .63, 16), x, y + 3.75, z, id);
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) cylinder(.035, .035, .83, '#aca489', x + Math.cos(angle) * .46, y + 3.75, z + Math.sin(angle) * .46, id, 6);
      cylinder(0, .68, .43, '#d0bb8e', x, y + 4.27, z, id, 16);
      cylinder(.045, .045, .25, '#d3bb81', x, y + 4.55, z, id, 6);
      anchors.set(id, [x, y + 2.2, z]); stats.beacons++;
      box(3, .2, 1.6, '#556176', x, y - .05, z + 3.1, parent, id);
      for (const dx of [-1.3, 1.3]) cylinder(.08, .1, 1.1, '#647183', x + dx, waterY + .3, z + 3.5, id, 8);
    } else if (item.type === 'bridge') {
      const span = 4.5, deckY = y + 1.15;
      box(span * 2 + .5, .25, 1.45, '#75859a', x, deckY, z, parent, id);
      for (const dz of [-.67, .67]) {
        const shape = new THREE.Shape();
        for (let i = 0; i <= 32; i++) {
          const dx = -span + i * span * 2 / 32, yy = landY + .15 + 1.62 * Math.sqrt(Math.max(0, 1 - (dx / span) ** 2));
          if (!i) shape.moveTo(dx, yy); else shape.lineTo(dx, yy);
        }
        for (let i = 32; i >= 0; i--) {
          const dx = -span + i * span * 2 / 32, yy = landY + .15 + 1.62 * Math.sqrt(Math.max(0, 1 - (dx / span) ** 2));
          shape.lineTo(dx, yy - .18);
        }
        const arch = mesh(new THREE.ExtrudeGeometry(shape, { depth: .13, bevelEnabled: false }), '#c1b28f', x, 0, z + dz, parent, id);
        arch.name = 'single-span-arch';
        box(span * 2 + .7, .06, .06, '#a4b4c7', x, deckY + .35, z + dz, parent, id);
        for (let dx = -span; dx <= span; dx += .75) box(.045, .3, .045, '#6c8096', x + dx, deckY + .18, z + dz, parent, id);
      }
      for (const dx of [-4.4, 4.4]) {
        const height = deckY - landY - .12;
        box(.62, height, 1.7, '#68758b', x + dx, landY + height / 2, z, parent, id);
        box(.74, .15, 1.83, '#a3aabc', x + dx, deckY - .12, z, parent, id);
        cylinder(.045, .055, .45, '#9aadb9', x + dx, deckY + .25, z + 1, id, 8);
        glow(new THREE.SphereGeometry(.11, 12, 8), x + dx, deckY + .55, z + 1, id);
      }
      anchors.set(id, [x, deckY + .15, z]); stats.archedBridges++;
    } else if (item.type === 'dome') {
      const radius = 1.85;
      cylinder(radius + .12, radius + .2, .22, '#aaa99a', x, y + .15, z, id, 32);
      const dome = mesh(new THREE.SphereGeometry(radius, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#87b8c8', x, y + .3, z, parent, id);
      dome.scale.y = 1.2; dome.material = glassMaterial; dome.castShadow = false; dome.name = 'conservatory-glass';
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 6) {
        const points = Array.from({ length: 21 }, (_, i) => {
          const a = i / 20 * Math.PI / 2;
          return new THREE.Vector3(x + Math.cos(angle) * Math.sin(a) * radius, y + .3 + Math.cos(a) * radius * 1.2, z + Math.sin(angle) * Math.sin(a) * radius);
        });
        const rib = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 20, .024, 5, false), mat('#879c9f')); parent.add(rib);
      }
      for (const fraction of [.35, .67, .91]) {
        const a = fraction * Math.PI / 2, rr = radius * Math.sin(a);
        const ring = mesh(new THREE.TorusGeometry(rr, .022, 5, 40), '#879c9f', x, y + .3 + Math.cos(a) * radius * 1.2, z, parent, id);
        ring.rotation.x = Math.PI / 2;
      }
      cylinder(radius * .8, radius * .8, .07, '#536d66', x, y + .3, z, id, 24);
      for (const dx of [-.6, .6]) {
        box(.38, .12, .65, '#667266', x + dx, y + .395, z + .4, parent, id);
        cylinder(.045, .07, .42, '#8c8876', x + dx, y + .63, z + .4, id, 8);
        glow(new THREE.SphereGeometry(.075, 12, 8), x + dx, y + .86, z + .4, id);
      }
      cylinder(.035, .035, .24, '#a4a99e', x, y + .3 + radius * 1.2 - .12, z, id, 8);
      glow(new THREE.SphereGeometry(.075, 12, 8), x, y + .3 + radius * 1.2 - .24, z, id);
      anchors.set(id, [x, y + 1.25, z]); stats.domes++;
    } else throw new Error(`Unsupported midnight landmark ${item.type}`);
  }
  for (const route of data.routes.filter(route => route.kind === 'road')) {
    const curve = curveForRoute(route);
    const vertices = [], indices = [], steps = 100;
    for (let i = 0; i <= steps; i++) {
      const p = curve.getPoint(i / steps), tangent = curve.getTangent(i / steps);
      const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize().multiplyScalar(.37);
      vertices.push(p.x - side.x, p.y - .035, p.z - side.z, p.x + side.x, p.y - .035, p.z + side.z);
      if (i < steps) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geometry.setIndex(indices); geometry.computeVertexNormals();
    const road = mesh(geometry, '#273d54', 0, 0, 0);
    road.material = new THREE.MeshStandardMaterial({ color: '#273d54', roughness: .8, side: THREE.DoubleSide });
  }
  for (const [x, z] of [[-12,8],[-8,8],[-5,8],[-5,3],[-5,-2],[-11,-4],[-9,-8],[6,-8],[12,-5],[12,0],[12,8],[5,8]]) {
    cylinder(.035, .045, .65, '#8e918b', x, landY + .43, z, null, 6);
    glow(new THREE.SphereGeometry(.08, 10, 6), x, landY + .8, z);
  }
  stats.treeBuildingClearance = Math.min(...trees.flatMap(tree => footprints.map(building => circleBoxClearance(tree, building))));
  stats.windowInstances = windowInstances.length;
  return { anchors, stats, footprints, trees };
}
