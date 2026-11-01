// "Carbon made visible": one stack of CBAM-cost blocks per import at its destination port.
// Height = persisted exposure (STACK.blockEUR per block); colour/material = evidence status; a translucent
// frame keeps the default-value cost visible above a verified stack; a missing value is an open frame with
// a question mark and no blocks. Procedural geometry only; Three.js is passed in.
import { STACK, EVIDENCE_COLOURS, blockSegments, stackHeight, transitionProgress, lerp, STORY_TIMING, portTotals, portTag } from './story-data.mjs';

const SPACING = .46, FOOT = .3, MAX_BLOCKS = 64;
// Cluster offsets around the port in cluster units (x: screen right, y: up, z: toward the camera).
// Clearance above the port's highest structure (silos, cranes), in cluster units.
const LIFT = .55;
export const PLACEMENTS = Object.freeze([[0, 0, 0], [1.25, 0, 0], [-1.25, 0, 0], [1.3, -.5, .6], [-1.3, -.5, .6], [0, -.3, 1.4]]);

function blockGeometry(THREE) {
  // A chamfered unit block (1 x 1 x 1, base at y = 0), so stacked blocks read as countable units.
  const r = .07, shape = new THREE.Shape();
  shape.moveTo(-.5 + r, -.5); shape.lineTo(.5 - r, -.5); shape.quadraticCurveTo(.5, -.5, .5, -.5 + r);
  shape.lineTo(.5, .5 - r); shape.quadraticCurveTo(.5, .5, .5 - r, .5); shape.lineTo(-.5 + r, .5);
  shape.quadraticCurveTo(-.5, .5, -.5, .5 - r); shape.lineTo(-.5, -.5 + r); shape.quadraticCurveTo(-.5, -.5, -.5 + r, -.5);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .9, bevelEnabled: true, bevelThickness: .05, bevelSize: .05, bevelSegments: 2, curveSegments: 3 });
  geometry.rotateX(-Math.PI / 2); geometry.translate(0, .05, 0); geometry.computeVertexNormals();
  return geometry;
}
// Diagonal hatching marks an estimate on default values; it fades out as verified evidence replaces it.
function stackMaterial(THREE, colour) {
  const material = new THREE.MeshStandardMaterial({ color: colour, roughness: .38, metalness: .08, emissive: colour, emissiveIntensity: .2 });
  const uniforms = { stripes: { value: 1 }, pulse: { value: 0 } };
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { uStripes: uniforms.stripes, uPulse: uniforms.pulse });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vStoryLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStoryLocal = (instanceMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vStoryLocal;\nuniform float uStripes;\nuniform float uPulse;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float storyBand = fract((vStoryLocal.x + vStoryLocal.y * 1.4 - vStoryLocal.z) * 9.0);
        float storyHatch = smoothstep(.46, .5, storyBand) - smoothstep(.96, 1.0, storyBand);
        diffuseColor.rgb *= 1.0 - .34 * uStripes * storyHatch;
        diffuseColor.rgb *= 1.0 + .35 * uPulse;`);
  };
  material.customProgramCacheKey = () => 'carbon-harbor-evidence-stack';
  return material;
}

export class EvidenceLayer {
  constructor(THREE) {
    this.THREE = THREE;
    this.group = new THREE.Group(); this.group.name = 'evidence-stacks';
    this.block = blockGeometry(THREE);
    this.unit = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
    this.glyphGeometry = this.questionMark(THREE);
    this.plateMaterial = new THREE.MeshStandardMaterial({ color: '#0d2633', roughness: .45, metalness: .3, emissive: '#0b2230', emissiveIntensity: .4 });
    this.rimMaterial = new THREE.MeshBasicMaterial({ color: '#d99858' });
    this.tetherMaterial = new THREE.MeshBasicMaterial({ color: '#d99858', transparent: true, opacity: .55, depthWrite: false });
    this.clusters = new Map(); this.stacks = new Map(); this.anchors = new Map(); this.names = new Map();
    this.elapsed = 0; this.covered = new Set(); this.placement = new Map();
  }
  questionMark(THREE) {
    const parts = [new THREE.TorusGeometry(.17, .045, 10, 28, Math.PI * 1.35).rotateZ(-Math.PI * .35).translate(0, .62, 0),
      new THREE.CylinderGeometry(.045, .045, .2, 10).translate(0, .38, 0), new THREE.SphereGeometry(.058, 14, 10).translate(0, .15, 0)];
    const positions = [], normals = [], indices = [];
    for (const part of parts) {
      const base = positions.length / 3, index = part.index.array;
      positions.push(...part.attributes.position.array); normals.push(...part.attributes.normal.array);
      for (const value of index) indices.push(value + base);
      part.dispose();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)); geometry.setIndex(indices);
    return geometry;
  }
  /** Port anchors: world position on the port (top of the terminal) and the port's world scale. */
  setAnchors(anchors) { for (const [id, value] of Object.entries(anchors)) { this.anchors.set(id, value); this.names.set(id, value.name ?? id); } }
  cluster(port) {
    let cluster = this.clusters.get(port);
    if (cluster) return cluster;
    const THREE = this.THREE, root = new THREE.Group(), plate = new THREE.Mesh(this.unit, this.plateMaterial), rim = new THREE.Mesh(this.unit, this.rimMaterial);
    const tether = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, 1, 6).translate(0, -.5, 0), this.tetherMaterial);
    root.name = `evidence-${port}`; root.add(plate, rim, tether);
    cluster = { port, root, plate, rim, tether, stacks: [] };
    this.group.add(root); this.clusters.set(port, cluster);
    return cluster;
  }
  makeStack(id) {
    const THREE = this.THREE, material = stackMaterial(THREE, EVIDENCE_COLOURS.default);
    const blocks = new THREE.InstancedMesh(this.block, material, MAX_BLOCKS); blocks.count = 0; blocks.castShadow = true;
    blocks.frustumCulled = false;
    const frameMaterial = new THREE.MeshBasicMaterial({ color: EVIDENCE_COLOURS.default, transparent: true, opacity: .9 });
    const frame = new THREE.InstancedMesh(this.unit, frameMaterial, 12); frame.frustumCulled = false;
    const glyph = new THREE.Mesh(this.glyphGeometry, new THREE.MeshStandardMaterial({ color: EVIDENCE_COLOURS.missing, emissive: EVIDENCE_COLOURS.missing, emissiveIntensity: .55, roughness: .4 }));
    const root = new THREE.Group(); root.name = `evidence-stack-${id}`; root.add(blocks, frame, glyph);
    return { id, root, blocks, material, ghost: { visible: false }, frame, glyph, shown: null, from: null, to: null, change: 0, appear: 0 };
  }
  /** New stacks from evidenceStacks(); a changed exposure starts an eased, staggered transition. */
  setStacks(stacks) {
    const seen = new Set();
    const order = new Map(); let changing = 0;
    for (const stack of stacks) {
      seen.add(stack.id);
      let view = this.stacks.get(stack.id);
      if (!view) { view = this.makeStack(stack.id); this.stacks.set(stack.id, view); }
      const target = { status: stack.status, exposureEUR: stack.exposureEUR, defaultEUR: stack.defaultEUR, recalculating: stack.recalculating };
      const previous = view.to;
      if (!previous) { view.shown = { ...target }; view.from = { ...target }; view.appear = 0; view.change = Infinity; }
      else if (previous.exposureEUR !== target.exposureEUR || previous.status !== target.status) {
        view.from = { ...view.shown }; view.change = 0; order.set(stack.id, changing++);
      }
      view.to = target; view.port = stack.port; view.order = order.get(stack.id) ?? view.order ?? 0;
    }
    for (const [id, view] of this.stacks) if (!seen.has(id)) { view.root.parent?.remove(view.root); this.disposeStack(view); this.stacks.delete(id); }
    for (const cluster of this.clusters.values()) cluster.stacks = [];
    for (const stack of stacks) {
      const view = this.stacks.get(stack.id), cluster = this.cluster(stack.port);
      if (view.root.parent !== cluster.root) cluster.root.add(view.root);
      cluster.stacks.push(view);
    }
    for (const [port, cluster] of this.clusters) if (!cluster.stacks.length) { cluster.root.visible = false; } else cluster.root.visible = true;
    this.totals = portTotals(stacks);
    this.group.visible = stacks.length > 0;
  }
  /** Replays the evidence effect: verified stacks start at their default-value height and shrink after a delay. */
  replay(delay = 0) {
    for (const view of this.stacks.values()) {
      if (view.to?.status !== 'verified' || view.to.defaultEUR == null) continue;
      view.from = { status: 'default', exposureEUR: view.to.defaultEUR, defaultEUR: view.to.defaultEUR };
      view.shown = { ...view.from }; view.change = -delay;
    }
    let order = 0;
    for (const cluster of this.clusters.values()) for (const view of cluster.stacks) if (view.change <= 0 && view.from.status === 'default' && view.to.status === 'verified') view.order = order++;
  }
  /** Advances transitions; without animation every stack shows its final state. Returns true while moving. */
  update({ camera, target, dt = 0, animate = false, clock = 0 }) {
    const THREE = this.THREE;
    let moving = false;
    const distance = camera.position.distanceTo(target) / (camera.zoom || 1);
    // Symbol scale follows the camera distance (about 14 px per block at 1080p), so stacks read the same from
    // a port close-up to the Iberian view; all stacks in one frame share the scale.
    const scale = THREE.MathUtils.clamp(distance * .1, .1, 8);
    const toCamera = new THREE.Vector3().subVectors(camera.position, target).setY(0).normalize();
    const yaw = Math.atan2(toCamera.x, toCamera.z);
    for (const cluster of this.clusters.values()) {
      if (!cluster.stacks.length) continue;
      const anchor = this.anchors.get(cluster.port);
      if (!anchor) { cluster.root.visible = false; continue; }
      // A cluster mostly hidden behind product panels moves to the next free side of its port (above, right,
      // left, in front); if every side is covered it is not drawn half-cut: the panels carry the data there.
      cluster.root.visible = !this.covered.has(cluster.port);
      const lift = LIFT * scale, [ox, oy, oz] = PLACEMENTS[this.placement.get(cluster.port) ?? 0], cos = Math.cos(yaw), sin = Math.sin(yaw);
      cluster.root.position.set(anchor.position[0] + (ox * cos + oz * sin) * scale, anchor.position[1] + lift + oy * scale, anchor.position[2] + (oz * cos - ox * sin) * scale);
      cluster.root.rotation.y = yaw; cluster.root.scale.setScalar(scale);
      const count = cluster.stacks.length, width = (count - 1) * SPACING + FOOT + .2;
      cluster.plate.scale.set(width, .035, FOOT + .22); cluster.plate.position.set(0, -.035, 0);
      cluster.rim.scale.set(width + .02, .012, FOOT + .24); cluster.rim.position.set(0, -.045, 0);
      cluster.tether.position.set(0, -.035, 0);
      // The tether leads from the plate back to the port, wherever the cluster sits.
      const toAnchor = new THREE.Vector3(anchor.position[0], anchor.position[1], anchor.position[2]).sub(cluster.root.position)
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw).divideScalar(scale);
      toAnchor.y += .035;
      const length = Math.max(.05, toAnchor.length());
      cluster.tether.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), toAnchor.normalize());
      cluster.tether.scale.set(1, length, 1);
      cluster.stacks.forEach((view, index) => {
        view.root.position.set((index - (count - 1) / 2) * SPACING, 0, 0);
        if (this.drawStack(view, { dt, animate, clock })) moving = true;
      });
    }
    return moving;
  }
  drawStack(view, { dt, animate, clock }) {
    const THREE = this.THREE, { from, to } = view, matrix = new THREE.Matrix4();
    if (animate) { view.change += dt; view.appear = Math.min(1, view.appear + dt / STORY_TIMING.appear); }
    else { view.change = Infinity; view.appear = 1; }
    const t = view.from === view.to ? 1 : transitionProgress(view.change, view.order);
    const fromEUR = from?.exposureEUR ?? to.exposureEUR, toEUR = to.exposureEUR;
    const value = toEUR == null ? (to.status === 'missing' ? 0 : fromEUR) : lerp(fromEUR ?? toEUR, toEUR, t);
    const verifiedShare = to.status === 'verified' ? (from?.status === 'verified' ? 1 : t) : 0;
    view.shown = { ...to, exposureEUR: t >= 1 ? toEUR : value };
    const grow = 1 - (1 - view.appear) ** 3;
    // Blocks.
    const segments = to.status === 'missing' || value == null ? [] : blockSegments(value);
    view.blocks.count = Math.min(MAX_BLOCKS, segments.length);
    segments.slice(0, MAX_BLOCKS).forEach((segment, index) => {
      matrix.makeScale(FOOT, segment.height * grow, FOOT).setPosition(0, segment.bottom * grow, 0);
      view.blocks.setMatrixAt(index, matrix);
    });
    view.blocks.instanceMatrix.needsUpdate = true;
    const colour = new THREE.Color(EVIDENCE_COLOURS.default).lerp(new THREE.Color(EVIDENCE_COLOURS.verified), verifiedShare);
    if (to.status === 'pending' && toEUR == null && !to.recalculating) colour.set(EVIDENCE_COLOURS.pending);
    view.material.color.copy(colour); view.material.emissive.copy(colour);
    view.material.userData.uniforms.stripes.value = 1 - verifiedShare;
    view.material.userData.uniforms.pulse.value = to.recalculating && animate ? .5 + .5 * Math.sin(clock * 5) : to.recalculating ? .25 : 0;
    // Default-value frame: an outline at what the same import costs without verified evidence (no fill: a dark
    // translucent fill read as an extra block).
    const defaultHeight = stackHeight(to.status === 'verified' ? to.defaultEUR : null), top = stackHeight(value) * grow;
    const ghostShare = to.status === 'verified' ? verifiedShare : 0, showGhost = defaultHeight > top + .01 && ghostShare > 0;
    view.ghost.visible = false; view.frame.visible = showGhost || to.status === 'missing';
    if (showGhost) {
      this.frameBars(view.frame, defaultHeight, top, EVIDENCE_COLOURS.default, ghostShare);
    }
    // Missing evidence: an open frame one block high and a question mark; no guessed size.
    view.glyph.visible = to.status === 'missing';
    if (to.status === 'missing') {
      this.frameBars(view.frame, STACK.blockHeight * 1.6, 0, EVIDENCE_COLOURS.missing, 1);
      const bob = animate ? Math.sin(clock * 2.2) * .02 : 0;
      view.glyph.position.set(0, STACK.blockHeight * 1.75 + bob, 0); view.glyph.scale.setScalar(.42);
      view.glyph.rotation.y = animate ? Math.sin(clock * .9) * .5 : 0;
    }
    return animate && (t < 1 || view.appear < 1 || to.recalculating || to.status === 'missing');
  }
  frameBars(frame, height, bottom, colour, share) {
    const THREE = this.THREE, matrix = new THREE.Matrix4(), h = FOOT / 2, bar = .018, span = height - bottom;
    const bars = [];
    for (const x of [-h, h]) for (const z of [-h, h]) bars.push([[bar, span, bar], [x, bottom, z]]);
    for (const y of [height]) {
      for (const z of [-h, h]) bars.push([[FOOT + bar, bar, bar], [0, y - bar / 2, z]]);
      for (const x of [-h, h]) bars.push([[bar, bar, FOOT + bar], [x, y - bar / 2, 0]]);
    }
    if (bottom === 0) { for (const z of [-h, h]) bars.push([[FOOT + bar, bar, bar], [0, 0, z]]); for (const x of [-h, h]) bars.push([[bar, bar, FOOT + bar], [x, 0, 0]]); }
    frame.count = bars.length;
    bars.forEach(([size, position], index) => { matrix.makeScale(...size).setPosition(...position); frame.setMatrixAt(index, matrix); });
    frame.instanceMatrix.needsUpdate = true;
    frame.material.color.set(colour); frame.material.opacity = .9 * share;
  }
  /** World-space bounds of each cluster at a placement (analytic: plate width and tallest stack), for the panel-coverage check. */
  clusterBounds(index = null) {
    const THREE = this.THREE;
    return [...this.clusters.values()].filter(cluster => cluster.stacks.length && this.anchors.has(cluster.port)).map(cluster => {
      const scale = cluster.root.scale.x, half = ((cluster.stacks.length - 1) * SPACING + FOOT + .2) / 2 * scale, yaw = cluster.root.rotation.y;
      const tallest = Math.max(STACK.blockHeight * 2.2, ...cluster.stacks.map(view => Math.max(stackHeight(view.shown?.exposureEUR), stackHeight(view.to?.defaultEUR)))) * scale;
      const anchor = this.anchors.get(cluster.port).position, [ox, oy, oz] = PLACEMENTS[index ?? this.placement.get(cluster.port) ?? 0];
      const p = new THREE.Vector3(anchor[0] + (ox * Math.cos(yaw) + oz * Math.sin(yaw)) * scale, anchor[1] + (LIFT + oy) * scale, anchor[2] + (oz * Math.cos(yaw) - ox * Math.sin(yaw)) * scale);
      return { port: cluster.port, box: new THREE.Box3(new THREE.Vector3(p.x - half, p.y - .05 * scale, p.z - half), new THREE.Vector3(p.x + half, p.y + tallest, p.z + half)) };
    });
  }
  /** Short map tags: one per destination port, anchored above its tallest stack (world positions). */
  tags() {
    const THREE = this.THREE, tags = [];
    for (const total of this.totals ?? []) {
      const cluster = this.clusters.get(total.port);
      if (!cluster?.root.visible || !cluster.stacks.length) continue;
      const tallest = Math.max(STACK.blockHeight * 2.2, ...cluster.stacks.map(view => Math.max(stackHeight(view.shown?.exposureEUR), stackHeight(view.to?.status === 'verified' ? view.to.defaultEUR : null))));
      const point = new THREE.Vector3(0, tallest + .08, 0); cluster.root.updateMatrixWorld(); cluster.root.localToWorld(point);
      tags.push({ id: `evidence-${total.port}`, kind: total.missing ? 'missing' : total.verified ? 'verified' : 'default', position: point.toArray(), text: portTag(total, this.names.get(total.port) ?? total.port) });
    }
    return tags;
  }
  disposeStack(view) { view.material.dispose(); view.frame.material.dispose(); view.glyph.material.dispose(); view.blocks.dispose(); view.frame.dispose(); }
  dispose() {
    for (const view of this.stacks.values()) this.disposeStack(view);
    for (const cluster of this.clusters.values()) cluster.tether.geometry.dispose();
    for (const resource of [this.block, this.unit, this.glyphGeometry, this.plateMaterial, this.rimMaterial, this.tetherMaterial]) resource.dispose();
    this.stacks.clear(); this.clusters.clear(); this.group.clear();
  }
}
