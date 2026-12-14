import * as THREE from 'three';
import { vessel, portModel, ocean } from './world.mjs';
import { studioEnvironment } from './maritime-light.mjs';
import { WATER_LEVEL, VESSEL_DRAFT, VESSEL_PREVIEW_ENVELOPE, vesselProfileForShipment } from './vessel-contract.mjs';
import { terminalGround } from './terminal-ground.mjs';
import { packPreviewTiles } from './preview-layout.mjs';
import { waterReflection } from './water-reflection.mjs';
import { previewCameraMotion, portPreviewMotion, smoothOrbitFit } from './motion.mjs';
import { portPreviewEnvelope } from './preview-envelope.mjs';
import { portSpatialProfile } from './port-profiles.mjs';
import { animatePort, animalVisit, ANIMAL_VISITS, sampleRoute } from './ambient.mjs';
import { createAnimal, poseAnimal, disposeAnimal, ANIMAL_SPECIES } from './animals.mjs';
import { dressAnimal, contactShadow, contactShadowTexture } from './animal-dress.mjs';

const PREVIEW_SUN = new THREE.Vector3(-5, 4.8, -2.3), PREVIEW_FILL = new THREE.Vector3(5, 4, 4);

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
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.environment = studioEnvironment(this.renderer, PREVIEW_SUN, PREVIEW_FILL);
    const gl = this.renderer.getContext(), viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    const maximum = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), gl.getParameter(gl.MAX_TEXTURE_SIZE));
    this.limits = { width: Math.min(maximum, viewport[0]), height: Math.min(maximum, viewport[1]) };
    this.metrics.contexts = 1;
  }
  sceneFor(kind, id) {
    const key = `${kind}:${id}`;
    if (this.scenes.has(key)) return this.scenes.get(key);
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#092b40');
    if (kind === 'port') scene.fog = new THREE.Fog('#839ea7', 14, 36);
    scene.environment = this.environment.texture; scene.environmentIntensity = .62;
    scene.add(new THREE.HemisphereLight('#dcecf7', '#566968', .74));
    const fill = new THREE.DirectionalLight('#8ec3e6', .42); fill.position.copy(PREVIEW_FILL); scene.add(fill);
    const sun = new THREE.DirectionalLight('#ffe5bf', 3.55); sun.position.copy(PREVIEW_SUN); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    if (kind === 'vessel') {
      Object.assign(sun.shadow.camera, { left: -2.2, right: 2.2, top: 2.2, bottom: -2.2, near: .1, far: 20 });
    } else {
      Object.assign(sun.shadow.camera, { left: -4.4, right: 4.4, top: 4.4, bottom: -4.4, near: .1, far: 22 });
    }
    if (kind === 'port' && id === 'port-ain-sokhna') {
      sun.shadow.mapSize.set(4096, 4096);
      Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: .1, far: 45 });
    }
    sun.shadow.normalBias = kind === 'vessel' ? .004 : .006; sun.shadow.bias = -.00015; scene.add(sun);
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
      // Preview shadows are baked once: parts that move with harbour life (gantry trolleys and spreaders,
      // carried boxes, the slewing crane, radar scanners) receive but do not cast, so no stale shadow lingers.
      model.traverse(object => {
        if (!object.isMesh) return;
        if (object.name === 'crane-box-steel' || object.name.startsWith('harbour-crane-') && object.name !== 'harbour-crane-taper-paint' ||
            object.parent?.name === 'container-crane-loads' || object.parent?.name === 'radar-rotor') object.castShadow = false;
      });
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
    if (kind === 'port') { entry.portId = id; entry.fits = new Map(); if (this.baked) this.addAnimal(entry); }
    this.scenes.set(key, entry); return entry;
  }
  /** Build-baked animal data (decodeAnimals); each port preview then gets its local animal on the quay walk. */
  setAnimals(baked) {
    if (this.disposed || this.baked || !baked) return;
    this.baked = baked;
    for (const rig of this.scenes.values()) if (rig.portId) this.addAnimal(rig);
  }
  addAnimal(rig) {
    const speciesId = Object.keys(ANIMAL_SPECIES).find(id => ANIMAL_SPECIES[id].port === rig.portId);
    if (!speciesId || rig.animal) return;
    const holder = new THREE.Group(), animal = createAnimal(THREE, speciesId, { baked: this.baked });
    holder.position.copy(rig.model.position); holder.quaternion.copy(rig.model.quaternion); holder.scale.copy(rig.model.scale);
    const { fade } = dressAnimal(animal, speciesId), blob = contactShadow(THREE, this.contactTexture ??= contactShadowTexture(THREE));
    // Previews ground the animal with its contact shadow only: no skinned shadow pass, no shadow refresh per step.
    animal.traverse(object => { if (object.isMesh) object.castShadow = false; });
    animal.visible = false; holder.add(animal, blob);
    rig.animal = { speciesId, holder, animal, blob, fade, opacity: 1, route: null, ready: false, visible: false };
    // Shaders compile and the quay walk is checked against this model off the frame path; until then no visit.
    const prepare = async () => {
      const route = await this.quayRoute(rig, speciesId, () => this.disposed || rig.animal?.animal !== animal);
      if (!route || this.disposed || rig.animal?.animal !== animal) return;
      this.initialize();
      // Compile what the first visit will draw (compilation skips hidden objects), before joining the scene.
      animal.visible = blob.visible = true;
      await this.compileQuietly(holder, rig.camera, rig.scene);
      if (this.disposed || !this.available || rig.animal?.animal !== animal) return;
      // One tiny draw now: the driver finishes the skinned program on first use, at load rather than mid-walk.
      if (!this.animalWarm) {
        const hidden = rig.scene.children.filter(child => child.visible && !child.isLight);
        for (const child of hidden) child.visible = false;
        rig.scene.add(holder);
        const viewport = this.renderer.getViewport(new THREE.Vector4()), scissor = this.renderer.getScissor(new THREE.Vector4()), test = this.renderer.getScissorTest();
        const shadows = this.renderer.shadowMap.autoUpdate;
        this.renderer.shadowMap.autoUpdate = false; this.renderer.shadowMap.needsUpdate = false;
        this.renderer.setScissorTest(true); this.renderer.setViewport(0, 0, 1, 1); this.renderer.setScissor(0, 0, 1, 1);
        try {
          this.renderer.render(rig.scene, rig.camera);
          // The water reflection draws into a linear half-float target: a second program variant.
          const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
          try { this.renderer.setRenderTarget(target); this.renderer.render(rig.scene, rig.camera); } finally { this.renderer.setRenderTarget(null); target.dispose(); }
        } finally {
          this.renderer.shadowMap.autoUpdate = shadows;
          this.renderer.setViewport(viewport); this.renderer.setScissor(scissor); this.renderer.setScissorTest(test);
          rig.scene.remove(holder); for (const child of hidden) child.visible = true;
        }
        this.animalWarm = true;
      }
      animal.visible = blob.visible = false;
      if (this.disposed || rig.animal?.animal !== animal) return;
      rig.scene.add(holder); rig.animal.route = route;
      rig.animal.ready = true; this.metrics.animalsReady = (this.metrics.animalsReady ?? 0) + 1;
      for (const entry of this.entries.values()) entry.dirty = true;
      this.wake();
    };
    setTimeout(() => prepare().catch(error => console.warn(`Preview animal unavailable: ${error.message}`)), 0);
  }
  // compileAsync, but abandoned quietly if the renderer is disposed or its context lost while programs link.
  async compileQuietly(object, camera, scene) {
    const materials = this.renderer.compile(object, camera, scene);
    await new Promise(resolve => {
      const check = () => {
        if (this.disposed || !this.available) { resolve(); return; }
        for (const material of materials) if (this.renderer.properties.get(material).currentProgram?.isReady() === false) { setTimeout(check, 10); return; }
        resolve();
      };
      check();
    });
  }
  // The authored quay walk, if nothing on this model stands in the animal's way (feet, body and head height).
  // Checked in short slices between frames.
  async quayRoute(rig, speciesId, cancelled) {
    const display = ANIMAL_VISITS.display[speciesId], ray = new THREE.Raycaster(), model = rig.model;
    const samples = sampleRoute(ANIMAL_VISITS.path, .1), point = local => model.localToWorld(new THREE.Vector3(...local));
    for (let index = 1; index < samples.length; index++) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (cancelled()) return null;
      const started = performance.now();
      model.updateMatrixWorld(true);
      const [ax, az] = samples[index - 1].point, [bx, bz] = samples[index].point;
      const direction = new THREE.Vector3(bx - ax, 0, bz - az); direction.normalize();
      const side = [direction.z * .12, -direction.x * .12];
      for (const lift of [.05, display * .55, display * 1.05]) for (const offset of [-1, 0, 1]) {
        const from = point([ax + side[0] * offset, ANIMAL_VISITS.deck + lift, az + side[1] * offset]);
        const to = point([bx + side[0] * offset, ANIMAL_VISITS.deck + lift, bz + side[1] * offset]);
        ray.set(from, to.clone().sub(from).normalize()); ray.far = from.distanceTo(to);
        if (ray.intersectObject(model, true).length) return null;
      }
      this.metrics.longestAnimalSliceMs = Math.max(this.metrics.longestAnimalSliceMs ?? 0, Math.round(performance.now() - started));
    }
    return ANIMAL_VISITS.path;
  }
  // Pure function of the preview clock: the port's animal strolls the quay now and then, greeting the camera.
  placeAnimal(rig, clock = this.time) {
    const state = rig.animal;
    if (!state?.ready) return false;
    const { animal, blob, holder, speciesId } = state, species = ANIMAL_SPECIES[speciesId];
    const visit = animalVisit(clock, rig.portId, speciesId, species, state.route);
    const visible = Boolean(visit && visit.opacity > .001), was = state.visible;
    animal.visible = blob.visible = state.visible = visible;
    if (!visible) return was;
    animal.position.set(visit.position[0], ANIMAL_VISITS.deck, visit.position[1]); animal.scale.setScalar(visit.scale);
    holder.updateMatrixWorld(); const camera = holder.worldToLocal(rig.camera.position.clone());
    const toCamera = Math.atan2(camera.x - visit.position[0], camera.z - visit.position[1]);
    animal.rotation.y = visit.heading + Math.atan2(Math.sin(toCamera - visit.heading), Math.cos(toCamera - visit.heading)) * .5 * visit.lookWeight;
    animal.updateMatrixWorld(true);
    poseAnimal(animal, { walk: visit.walk, cycle: visit.cycle, rest: visit.rest, look: rig.camera.position, lookWeight: visit.lookWeight, time: clock });
    const opacity = Math.min(1, visit.opacity);
    blob.position.set(visit.position[0], ANIMAL_VISITS.deck + .004, visit.position[1]); blob.rotation.y = animal.rotation.y;
    blob.scale.set(species.heightMetres * .62 * visit.scale, 1, species.lengthMetres * (1.05 - .3 * visit.rest) * visit.scale);
    blob.material.opacity = .42 * opacity;
    if (state.opacity !== opacity) { state.fade.value = opacity; state.opacity = opacity; }
    return true;
  }
  // A rotation-invariant-in-spirit fit for the endless orbit: the whole-model fit around the turn, smoothed.
  orbitFit(rig, harbor) {
    const key = `${harbor}|${rig.camera.aspect.toFixed(5)}`;
    if (rig.fits.has(key)) return rig.fits.get(key);
    if (rig.fits.size > 8) rig.fits.clear();
    const camera = rig.camera.clone(), fov = THREE.MathUtils.degToRad(camera.fov), point = new THREE.Vector3();
    camera.zoom = 1; camera.clearViewOffset(); camera.updateProjectionMatrix();
    const distance = rig.radius / Math.sin(Math.atan(Math.tan(fov / 2) * Math.min(1, camera.aspect))) * 1.04;
    const elevation = harbor ? .32 : .54, horizontal = harbor ? Math.sqrt(1 - elevation ** 2) : .84;
    const fit = smoothOrbitFit(theta => {
      camera.position.copy(rig.target).add(new THREE.Vector3(Math.sin(theta) * distance * horizontal, distance * elevation, Math.cos(theta) * distance * horizontal));
      camera.lookAt(rig.target); camera.updateMatrixWorld();
      let x = 0, y = 0;
      for (const corner of rig.corners) { point.copy(corner).project(camera); x = Math.max(x, Math.abs(point.x)); y = Math.max(y, Math.abs(point.y)); }
      return harbor ? Math.min(2.4, .55 / x, .82 / y) : Math.min(2, .87 / Math.max(x, y));
    });
    rig.fits.set(key, fit);
    return fit;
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
      const renderCount = this.metrics.renders, started = performance.now();
      const dpr = Math.min(devicePixelRatio, 2);
      if (!moving && !entries.some(entry => entry.dirty)) return;
      const sizes = entries.map(entry => { const box = entry.canvas.getBoundingClientRect(); return { entry, width: Math.max(1, Math.round(box.width * dpr)), height: Math.max(1, Math.round(box.height * dpr)) }; });
      const batches = packPreviewTiles(sizes, this.limits);
      const lively = new Set(entries.filter(entry => entry.canvas.dataset.modelKind === 'port' && !entry.figure.classList.contains('compact'))
        .map(entry => entry.canvas.dataset.modelId));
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
          const port = canvas.dataset.modelKind === 'port';
          const { theta, zoomFactor } = port ? portPreviewMotion(this.time, baseTheta) : previewCameraMotion(this.time, harbor, baseTheta);
          const orbitFit = port ? this.orbitFit(rig, harbor) : null;
          const elevation = harbor ? .32 : .54, horizontal = harbor ? Math.sqrt(1 - elevation ** 2) : .84;
          rig.camera.position.copy(rig.target).add(new THREE.Vector3(Math.sin(theta) * distance * horizontal, distance * elevation, Math.cos(theta) * distance * horizontal));
          rig.camera.lookAt(rig.target); rig.camera.updateMatrixWorld();
          let fitZoom;
          if (orbitFit) fitZoom = orbitFit(theta);
          else {
            const projected = rig.corners.map(corner => corner.clone().project(rig.camera));
            const xExtent = Math.max(...projected.map(point => Math.abs(point.x))), yExtent = Math.max(...projected.map(point => Math.abs(point.y)));
            fitZoom = harbor ? Math.min(2.4, .55 / xExtent, .82 / yExtent) : Math.min(2, .87 / Math.max(xExtent, yExtent));
          }
          rig.camera.zoom = fitZoom * zoomFactor;
          if (harbor) rig.camera.setViewOffset(width, height, -width * .19, -height * .05, width, height);
          else rig.camera.updateProjectionMatrix();
          entry.camera = { kind: canvas.dataset.modelKind, id: canvas.dataset.modelId, framing: harbor ? 'harbor' : icon ? 'icon' : 'inset', baseTheta,
            motion: port ? 'orbit' : 'sway', position: rig.camera.position.toArray(), target: rig.target.toArray(), zoom: rig.camera.zoom, fitZoom, zoomFactor, fov: rig.camera.fov,
            aspect: rig.camera.aspect, view: rig.camera.view?.enabled ? { ...rig.camera.view } : null, time: this.time };
          rig.water.userData.time.value = this.time;
          if (port) {
            // Harbour life (cranes, swell, radars, the local animal) on the preview's own clock, only where it can be
            // seen: thumbnails keep the resting diorama. The baked shadow map is never re-rendered for it.
            const clock = lively.has(canvas.dataset.modelId) ? this.time : 0;
            animatePort(THREE, rig.model, clock);
            this.placeAnimal(rig, clock);
          }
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
      this.metrics.frames.push({ at: now, time: this.time, count: this.metrics.renders - renderCount, ms: +(performance.now() - started).toFixed(2) });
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
      models: [...this.scenes.keys()],
      animals: [...this.scenes.values()].filter(rig => rig.animal).map(rig => ({ portId: rig.portId, speciesId: rig.animal.speciesId,
        ready: rig.animal.ready, route: Boolean(rig.animal.route), visible: rig.animal.visible })) };
  }
  dispose() {
    if (this.disposed) return;
    this.stop(); this.observer.disconnect(); this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.visibility);
    if (this.renderer && this.contextLost) this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLost);
    for (const rig of this.scenes.values()) {
      if (rig.animal) {
        rig.animal.holder.removeFromParent(); disposeAnimal(rig.animal.animal);
        rig.animal.blob.geometry.dispose(); rig.animal.blob.material.dispose(); rig.animal = null;
      }
      release(rig.scene); rig.sun.shadow.dispose(); rig.reflection.dispose();
    }
    this.contactTexture?.dispose();
    this.scenes.clear(); this.entries.clear(); this.environment?.dispose(); this.renderer?.dispose();
    this.disposed = true; this.metrics.disposed = true; this.metrics.contexts = 0;
  }
}
