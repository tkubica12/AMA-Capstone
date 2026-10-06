import * as THREE from 'three';
import { vessel, portModel, ocean, studioEnvironment, weatheredMaterial } from './world.mjs';
import { WATER_LEVEL, VESSEL_DRAFT } from './vessel-contract.mjs';
import { noise } from './motion.mjs';
import { packPreviewTiles } from './preview-layout.mjs';
import { waterReflection } from './water-reflection.mjs';

function backland(portId) {
  const geometry = new THREE.PlaneGeometry(40, 30, 120, 90); geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position;
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index), z = positions.getZ(index) - 15.6;
    const inland = THREE.MathUtils.smoothstep(-z, 1.4, 6);
    const yard = Math.max(1 - THREE.MathUtils.smoothstep(Math.abs(z + 3.6), .4, .9),
      (1 - THREE.MathUtils.smoothstep(Math.abs(x), 2.9, 4.5)) * (1 - THREE.MathUtils.smoothstep(Math.abs(z + 2), 2.2, 3.7)));
    positions.setXYZ(index, x, .018 + inland * (.1 + noise(x * .45, z * .45) * .24) * (1 - yard), z);
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, weatheredMaterial('#8d795d', { scale: 9.4, strength: .12, roughness: .94 }));
  mesh.receiveShadow = true;
  const group = new THREE.Group(); group.add(mesh);
  const pavement = weatheredMaterial('#444f51', { scale: 24, roughness: .9 });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(40, .55), pavement);
  road.rotation.x = -Math.PI / 2; road.position.set(0, .038, -3.6); road.receiveShadow = true; group.add(road);
  const paint = new THREE.MeshStandardMaterial({ color: '#b5b5a4', roughness: .9 });
  for (let index = 0; index < 55; index++) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(.28, .025), paint);
    dash.rotation.x = -Math.PI / 2; dash.position.set(-19.8 + index * .73, .041, -3.6); group.add(dash);
  }
  const access = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.6), pavement);
  access.rotation.x = -Math.PI / 2; access.position.set(0, .043, -2.15); access.receiveShadow = true; group.add(access);
  const wall = weatheredMaterial('#8e948b', { scale: 24, strength: .1, roughness: .82 });
  const roof = weatheredMaterial('#536976', { scale: 20, strength: .12, metalness: .2, roughness: .56 });
  const dark = new THREE.MeshStandardMaterial({ color: '#213b48', roughness: .65 });
  const addBox = (size, position, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    mesh.position.set(...position); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
  };
  const warehouses = ['port-sines', 'port-barcelona'].includes(portId) ? [-1.75] : [-1.75, 1.6];
  for (const x of warehouses) {
    addBox([1.35, .36, .9], [x, .222, -2.35], wall);
    addBox([1.4, .04, .96], [x, .421, -2.35], roof);
    for (let door = 0; door < 3; door++) addBox([.23, .21, .008], [x - .44 + door * .44, .17, -1.895], dark);
    for (const dz of [-.24, .24]) addBox([.18, .04, .13], [x, .466, -2.35 + dz], wall);
  }
  for (let i = 0; i < 11; i++) addBox([.16, .003, .014], [-2.4 + i * .47, .049, -1.39], paint);
  for (const x of [-2.7, 2.7]) {
    addBox([.028, .64, .028], [x, .37, -2.75], roof);
    addBox([.18, .025, .09], [x, .703, -2.75], wall);
  }
  return group;
}

function release(scene) {
  const geometries = new Set(), materials = new Set();
  scene.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) for (const item of Array.isArray(object.material) ? object.material : [object.material]) materials.add(item);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
}

export class MiniatureViews {
  constructor(source, placements, available, onError, primaryMotion = () => false) {
    this.source = source; this.placements = placements; this.available = available; this.onError = onError;
    this.primaryMotion = primaryMotion;
    this.entries = new Map(); this.scenes = new Map(); this.time = 0; this.paused = false; this.reduced = false; this.disposed = false;
    this.metrics = { renders: 0, reflectionRenders: 0, contexts: 0, triangles: 0, disposed: false, frames: [], errors: [] };
    this.observer = new IntersectionObserver(entries => {
      for (const change of entries) {
        const entry = this.entries.get(change.target);
        if (entry) { entry.visible = change.isIntersecting; entry.dirty = true; }
      }
      this.wake();
    });
    this.resizeObserver = new ResizeObserver(() => { for (const entry of this.entries.values()) entry.dirty = true; this.wake(); });
    this.visibility = () => { this.last = null; if (document.hidden) this.stop(); else this.wake(); };
    document.addEventListener('visibilitychange', this.visibility);
  }
  initialize() {
    if (this.renderer) return;
    this.renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: true, alpha: true });
    this.contextLost = event => {
      event.preventDefault();
      if (!this.disposed) this.fail(new Error('3D preview graphics context was lost; reload to restore its models'));
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.contextLost);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.environment = studioEnvironment(this.renderer);
    const gl = this.renderer.getContext(), viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    const maximum = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_TEXTURE_SIZE));
    this.limits = { width: Math.min(maximum, viewport[0]), height: Math.min(maximum, viewport[1]) };
    this.metrics.contexts = 1;
  }
  sceneFor(kind, id) {
    const key = `${kind}:${id}`;
    if (this.scenes.has(key)) return this.scenes.get(key);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#092b40');
    scene.environment = this.environment.texture; scene.environmentIntensity = .4;
    scene.add(new THREE.HemisphereLight('#dceaf1', '#566b6a', .8));
    const sun = new THREE.DirectionalLight('#fff0d8', 3.1); sun.position.set(-5, 7, -3); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: .1, far: 20 });
    sun.shadow.normalBias = .008; sun.shadow.bias = -.0002; scene.add(sun);
    sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true;
    let model;
    if (kind === 'vessel') {
      const ship = this.source.syntheticFixtures.shipments.find(ship => ship.id === id);
      if (!ship) throw new Error(`Unknown miniature shipment ${id}`);
      model = vessel(ship.id === 'shipment-031' ? '#465d60' : '#244452');
      model.position.y = WATER_LEVEL - VESSEL_DRAFT;
    } else if (kind === 'port') {
      const index = this.source.ports.findIndex(port => port.id === id);
      if (index < 0) throw new Error(`Unknown miniature port ${id}`);
      if (!this.placements[index]) throw new Error(`Missing miniature berth placement ${id}`);
      model = portModel({ ...this.source.ports[index], position: [0, 0, 0] }, { ...this.placements[index], scale: 1, rotation: 0 });
      model.userData.ring.visible = false;
      scene.add(backland(id));
    } else throw new Error(`Unknown miniature kind ${kind}`);
    const water = ocean(); 
    const compileWater = water.material.onBeforeCompile, cacheWater = water.material.customProgramCacheKey;
    water.material.onBeforeCompile = shader => {
      compileWater.call(water.material, shader);
      const lighting = THREE.ShaderChunk.lights_fragment_begin;
      const anchor = 'directionalLightShadow.shadowIntensity,';
      if (lighting.split(anchor).length !== 2) throw new Error('Pinned directional shadow shader changed');
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>',
        lighting.replace(anchor, 'directionalLightShadow.shadowIntensity * .25,'));
    };
    water.material.customProgramCacheKey = () => cacheWater.call(water.material) + '-water-shadow-quarter';
 scene.add(model, water); scene.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model), sphere = bounds.getBoundingSphere(new THREE.Sphere());
    const corners = [];
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) corners.push(new THREE.Vector3(x, y, z));
    const entry = { scene, model, water, sun, target: sphere.center, radius: sphere.radius, corners, camera: new THREE.PerspectiveCamera(34, 1, .05, 500) };
    entry.reflection = waterReflection(water);
    this.scenes.set(key, entry); return entry;
  }
  sync(root, reduced, presentationPaused = null) {
    if (this.disposed) return;
    this.reduced = reduced; this.presentationPaused = presentationPaused;
    const canvases = new Set(root.querySelectorAll('canvas[data-model-kind]'));
    for (const [canvas] of this.entries) if (!canvases.has(canvas)) {
      this.observer.unobserve(canvas); this.resizeObserver.unobserve(canvas); this.entries.delete(canvas);
    }
    for (const canvas of canvases) {
      const figure = canvas.closest('[data-model-preview]'), status = figure.querySelector('[data-preview-status]');
      if (!this.available) { status.textContent = this.metrics.errors.length ? '3D preview failed / text context retained' : '3D unavailable / text context retained'; figure.querySelector('button')?.setAttribute('disabled', ''); continue; }
      if (this.entries.has(canvas)) continue;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Miniature canvas could not create its display context');
      this.entries.set(canvas, { canvas, context, figure, status, visible: false, dirty: true });
      this.observer.observe(canvas); this.resizeObserver.observe(canvas);
    }
    for (const entry of this.entries.values()) {
      entry.status.textContent = !this.available ? '3D preview failed / text context retained' : this.reduced ? 'Motion reduced / real 3D' : this.motionPaused ? 'Camera paused / real 3D' : 'Slow camera / real 3D';
      entry.dirty = true;
    }
    for (const button of root.querySelectorAll('[data-action=preview-motion]')) {
      button.textContent = this.paused ? 'Play camera' : 'Pause camera'; button.setAttribute('aria-pressed', String(this.paused)); button.disabled = this.reduced || !this.available;
    }
    this.last = null; this.wake();
  }
  get motionPaused() { return this.presentationPaused ?? this.paused; }
  setPaused(paused) { this.paused = paused; this.last = null; for (const entry of this.entries.values()) entry.dirty = true; this.wake(); }
  capture(time) { this.time = time; this.paused = true; this.last = null; for (const entry of this.entries.values()) entry.dirty = true; this.wake(); }
  wake() {
    if (this.disposed || !this.available || document.hidden || this.raf) return;
    this.raf = requestAnimationFrame(now => this.render(now));
  }
  stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = null; }
  fail(error) {
    this.available = false; this.stop(); this.metrics.errors.push(error.message);
    for (const entry of this.entries.values()) {
      entry.status.textContent = '3D preview failed / text context retained';
      entry.figure.querySelector('button')?.setAttribute('disabled', '');
    }
    this.onError(error);
  }
  render(now) {
    this.raf = null;
    if (this.disposed || document.hidden) return;
    const entries = [...this.entries.values()].filter(entry => entry.visible && entry.canvas.getClientRects().length);
    if (!entries.length) { this.last = null; return; }
    const moving = !this.motionPaused && !this.reduced;
    this.metrics.targetFps = this.primaryMotion() ? 15 : 30;
    if (moving && this.last != null && now - this.last < 1000 / this.metrics.targetFps - 1) { this.wake(); return; }
    if (moving && this.last != null) this.time += Math.min((now - this.last) / 1000, .1);
    this.last = now;
    try {
      this.initialize();
      const dpr = Math.min(devicePixelRatio, 2);
      const sizes = entries.filter(entry => moving || entry.dirty).map(entry => { const box = entry.canvas.getBoundingClientRect(); return { entry, width: Math.max(1, Math.round(box.width * dpr)), height: Math.max(1, Math.round(box.height * dpr)) }; });
      const batches = packPreviewTiles(sizes, this.limits);
      if (!batches.length) return;
      const width = Math.max(...batches.map(batch => batch.width)), height = Math.max(...batches.map(batch => batch.height));
      if (this.renderer.domElement.width !== width || this.renderer.domElement.height !== height) this.renderer.setSize(width, height, false);
      this.metrics.backingSize = [width, height]; this.metrics.batches = batches.length;
      this.renderer.setScissorTest(true);
      for (const batch of batches) {
        for (const { entry, width, height, y } of batch.tiles) {
          const { canvas } = entry, rig = this.sceneFor(canvas.dataset.modelKind, canvas.dataset.modelId);
          rig.camera.aspect = width / height; rig.camera.zoom = 1; rig.camera.updateProjectionMatrix();
          const fov = THREE.MathUtils.degToRad(rig.camera.fov);
          const halfAngle = Math.atan(Math.tan(fov / 2) * Math.min(1, rig.camera.aspect));
          const distance = rig.radius / Math.sin(halfAngle) * 1.04;
          const theta = -.9 + Math.sin(this.time * .14) * .28;
          rig.camera.position.copy(rig.target).add(new THREE.Vector3(Math.sin(theta) * distance * .84, distance * .54, Math.cos(theta) * distance * .84));
          rig.camera.lookAt(rig.target); rig.camera.updateMatrixWorld();
          const extent = Math.max(...rig.corners.flatMap(corner => {
            const point = corner.clone().project(rig.camera); return [Math.abs(point.x), Math.abs(point.y)];
          }));
          rig.camera.zoom = Math.min(2, .87 / extent); rig.camera.updateProjectionMatrix();
          rig.water.userData.time.value = this.time;
          this.renderer.setViewport(0, y, width, height); this.renderer.setScissor(0, y, width, height);
          if (rig.reflection.update(this.renderer, rig.scene, rig.camera, width, height)) this.metrics.reflectionRenders++;
          this.renderer.render(rig.scene, rig.camera);
          this.metrics.triangles = this.renderer.info.render.triangles;
        }
        // Submit every tile before copying, avoiding a GPU/2D synchronization per inset.
        for (const { entry, width, height, y } of batch.tiles) {
          const { canvas, context } = entry;
          if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
          context.clearRect(0, 0, width, height);
          context.drawImage(this.renderer.domElement, 0, this.renderer.domElement.height - y - height, width, height, 0, 0, width, height);
          entry.dirty = false; this.metrics.renders++;
        }
      }
      this.metrics.frames.push({ at: now, time: this.time, count: sizes.length });
      if (this.metrics.frames.length > 600) this.metrics.frames.shift();
    } catch (error) {
      this.fail(error); return;
    }
    if (moving) this.wake();
  }
  state() {
    return { ...this.metrics, available: this.available, time: this.time, paused: this.motionPaused, reduced: this.reduced, rafActive: Boolean(this.raf),
      visible: [...this.entries.values()].filter(entry => entry.visible && entry.canvas.getClientRects().length).length,
      models: [...this.scenes.keys()] };
  }
  dispose() {
    if (this.disposed) return;
    this.stop(); this.observer.disconnect(); this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.visibility);
    if (this.renderer && this.contextLost) this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLost);
    for (const rig of this.scenes.values()) { release(rig.scene); rig.sun.shadow.dispose(); rig.reflection.dispose(); }
    this.scenes.clear(); this.entries.clear(); this.environment?.dispose(); this.renderer?.dispose();
    this.disposed = true; this.metrics.disposed = true; this.metrics.contexts = 0;
  }
}
