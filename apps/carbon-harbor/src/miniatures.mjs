import * as THREE from 'three';
import { vessel, portModel, ocean, studioEnvironment } from './world.mjs';
import { WATER_LEVEL, VESSEL_DRAFT, VESSEL_PREVIEW_ENVELOPE, vesselProfileForShipment } from './vessel-contract.mjs';
import { terminalGround } from './terminal-ground.mjs';
import { packPreviewTiles } from './preview-layout.mjs';
import { waterReflection } from './water-reflection.mjs';
import { previewCameraMotion } from './motion.mjs';
import { portPreviewEnvelope } from './preview-envelope.mjs';
import { portSpatialProfile } from './port-profiles.mjs';

function release(scene) {
  const geometries = new Set(), materials = new Set();
  scene.traverse(object => {
    if (object.isInstancedMesh) object.dispose();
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
    if (kind === 'port' && id === 'port-ain-sokhna') {
      sun.shadow.mapSize.set(4096, 4096);
      Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: .1, far: 45 });
    }
    sun.shadow.normalBias = .008; sun.shadow.bias = -.0002; scene.add(sun);
    if (kind === 'port' && id === 'port-ain-sokhna') sun.shadow.bias *= 19.9 / 44.9;
    sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true;
    let model;
    if (kind === 'vessel') {
      const ship = this.source.syntheticFixtures.shipments.find(ship => ship.id === id);
      if (!ship) throw new Error(`Unknown miniature shipment ${id}`);
      model = vessel(ship.id === 'shipment-031' ? '#465d60' : '#244452', { detail: true, profile: vesselProfileForShipment(ship.id).id });
      model.position.y = WATER_LEVEL - VESSEL_DRAFT;
    } else if (kind === 'port') {
      const index = this.source.ports.findIndex(port => port.id === id);
      if (index < 0) throw new Error(`Unknown miniature port ${id}`);
      if (!this.placements[index]) throw new Error(`Missing miniature berth placement ${id}`);
      model = portModel({ ...this.source.ports[index], position: [0, 0, 0] }, { ...this.placements[index], scale: 1, rotation: 0 });
      model.userData.ring.visible = false;
      const ground = terminalGround(id), scale = portSpatialProfile(id).localScale;
      ground.scale.setScalar(scale); ground.position.y = .055 * (1 - scale);
      scene.add(ground);
    } else throw new Error(`Unknown miniature kind ${kind}`);
    const water = ocean(); scene.add(model, water); scene.updateMatrixWorld(true);
    const actualBounds = new THREE.Box3().setFromObject(model);
    const bounds = kind === 'port' ? portPreviewEnvelope(THREE, id, actualBounds)
      : new THREE.Box3(new THREE.Vector3(...VESSEL_PREVIEW_ENVELOPE.min), new THREE.Vector3(...VESSEL_PREVIEW_ENVELOPE.max));
    if (kind === 'vessel' && !bounds.clone().expandByScalar(1e-6).containsBox(actualBounds)) {
      throw new Error(`Vessel illustration ${id} exceeds its shared preview envelope`);
    }
    const sphere = bounds.getBoundingSphere(new THREE.Sphere());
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
      if (!this.available) { status.textContent = this.metrics.errors.length ? '3D preview failed / text context retained' : '3D unavailable / text context retained'; continue; }
      if (this.entries.has(canvas)) continue;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Miniature canvas could not create its display context');
      this.entries.set(canvas, { canvas, context, figure, status, visible: false, dirty: true });
      this.observer.observe(canvas); this.resizeObserver.observe(canvas);
    }
    for (const entry of this.entries.values()) {
      entry.status.textContent = !this.available ? '3D preview failed / text context retained' : this.reduced ? 'Motion reduced / real 3D' : this.motionPaused ? 'Camera paused / real 3D' : 'Orbiting camera / real 3D';
      entry.dirty = true;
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
      const renderCount = this.metrics.renders;
      const dpr = Math.min(devicePixelRatio, 2);
      if (!moving && !entries.some(entry => entry.dirty)) return;
      const sizes = entries.map(entry => { const box = entry.canvas.getBoundingClientRect(); return { entry, width: Math.max(1, Math.round(box.width * dpr)), height: Math.max(1, Math.round(box.height * dpr)) }; });
      const batches = packPreviewTiles(sizes, this.limits);
      if (!batches.length) return;
      const width = Math.max(...batches.map(batch => batch.width)), height = Math.max(...batches.map(batch => batch.height));
      if (this.renderer.domElement.width !== width || this.renderer.domElement.height !== height) this.renderer.setSize(width, height, false);
      this.metrics.backingSize = [width, height]; this.metrics.batches = batches.length;
      this.renderer.setScissorTest(true);
      for (const batch of batches) {
        for (const { entry, width, height, y } of batch.tiles) {
          if (!moving && !entry.dirty) continue;
          const { canvas } = entry, rig = this.sceneFor(canvas.dataset.modelKind, canvas.dataset.modelId);
          const harbor = canvas.dataset.modelKind === 'port' && canvas.dataset.modelFraming === 'harbor';
          const icon = canvas.dataset.modelKind === 'vessel' && canvas.dataset.modelFraming === 'icon';
          const baseTheta = harbor ? -.55 : icon ? vesselProfileForShipment(canvas.dataset.modelId).iconAzimuth : -.9;
          if (rig.camera.view?.enabled) rig.camera.clearViewOffset();
          rig.camera.aspect = width / height; rig.camera.zoom = 1; rig.camera.updateProjectionMatrix();
          const fov = THREE.MathUtils.degToRad(rig.camera.fov);
          const halfAngle = Math.atan(Math.tan(fov / 2) * Math.min(1, rig.camera.aspect));
          const distance = rig.radius / Math.sin(halfAngle) * 1.04;
          if (icon && !Number.isFinite(baseTheta)) throw new Error(`Missing vessel icon angle for ${canvas.dataset.modelId}`);
          const { theta, zoomFactor } = previewCameraMotion(this.time, harbor, baseTheta);
          const elevation = harbor ? .32 : .54, horizontal = harbor ? Math.sqrt(1 - elevation ** 2) : .84;
          rig.camera.position.copy(rig.target).add(new THREE.Vector3(Math.sin(theta) * distance * horizontal, distance * elevation, Math.cos(theta) * distance * horizontal));
          rig.camera.lookAt(rig.target); rig.camera.updateMatrixWorld();
          const projected = rig.corners.map(corner => corner.clone().project(rig.camera));
          const xExtent = Math.max(...projected.map(point => Math.abs(point.x))), yExtent = Math.max(...projected.map(point => Math.abs(point.y)));
          const fitZoom = harbor ? Math.min(2.4, .55 / xExtent, .82 / yExtent) : Math.min(2, .87 / Math.max(xExtent, yExtent));
          rig.camera.zoom = fitZoom * zoomFactor;
          if (harbor) rig.camera.setViewOffset(width, height, -width * .19, -height * .05, width, height);
          else rig.camera.updateProjectionMatrix();
          entry.camera = { kind: canvas.dataset.modelKind, id: canvas.dataset.modelId, framing: harbor ? 'harbor' : icon ? 'icon' : 'inset', baseTheta,
            position: rig.camera.position.toArray(), target: rig.target.toArray(), zoom: rig.camera.zoom, fitZoom, zoomFactor, fov: rig.camera.fov,
            aspect: rig.camera.aspect, view: rig.camera.view?.enabled ? { ...rig.camera.view } : null, time: this.time };
          rig.water.userData.time.value = this.time;
          this.renderer.setViewport(0, y, width, height); this.renderer.setScissor(0, y, width, height);
          if (rig.reflection.update(this.renderer, rig.scene, rig.camera, width, height)) this.metrics.reflectionRenders++;
          this.renderer.render(rig.scene, rig.camera);
          this.metrics.triangles = this.renderer.info.render.triangles;
        }
        // Submit every tile before copying, avoiding a GPU/2D synchronization per inset.
        for (const { entry, width, height, y } of batch.tiles) {
          if (!moving && !entry.dirty) continue;
          const { canvas, context } = entry;
          if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
          context.clearRect(0, 0, width, height);
          context.drawImage(this.renderer.domElement, 0, this.renderer.domElement.height - y - height, width, height, 0, 0, width, height);
          entry.dirty = false; this.metrics.renders++;
        }
      }
      this.metrics.frames.push({ at: now, time: this.time, count: this.metrics.renders - renderCount });
      if (this.metrics.frames.length > 600) this.metrics.frames.shift();
    } catch (error) {
      this.fail(error); return;
    }
    if (moving) this.wake();
  }
  state() {
    return { ...this.metrics, available: this.available, time: this.time, paused: this.motionPaused, reduced: this.reduced, rafActive: Boolean(this.raf),
      visible: [...this.entries.values()].filter(entry => entry.visible && entry.canvas.getClientRects().length).length,
      cameras: [...this.entries.values()].filter(entry => entry.visible && entry.canvas.getClientRects().length && entry.camera).map(entry => entry.camera),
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
