// Opportunity radar choreography: market-signal beacons whose state follows the agent's recorded tool calls.
// A small procedural probe visits each signal the agent touches (read, evaluate against a supply origin,
// record a missing fact); flagged source text gets an "instruction ignored" shield; the conclusion colours
// every beacon. Three.js is passed in; the layer only reads persisted run state.
import { RADAR_COLOURS, STORY_TIMING, newEvents, enqueueTouches, easeInOutCubic } from './story-data.mjs';

const HOVER = .9, CHECK_COLOURS = { feasible: '#3fd0a8', infeasible: '#7b8a93', missing: '#f2c14a', rejected: '#ff4f6d' };

export class RadarLayer {
  constructor(THREE, ground) {
    this.THREE = THREE; this.ground = ground;
    this.group = new THREE.Group(); this.group.name = 'growth-overlay';
    this.geometry = {
      beam: new THREE.CylinderGeometry(.07, .11, 1, 14, 1, true).translate(0, .5, 0),
      cap: new THREE.SphereGeometry(1, 18, 12), ring: new THREE.RingGeometry(.28, .42, 40).rotateX(-Math.PI / 2),
      halo: new THREE.TorusGeometry(.5, .03, 6, 40).rotateX(Math.PI / 2), dot: new THREE.SphereGeometry(.11, 12, 8),
      burst: new THREE.RingGeometry(.4, .5, 48).rotateX(-Math.PI / 2),
      shield: new THREE.CylinderGeometry(.3, .3, .06, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8),
      bar: new THREE.BoxGeometry(.36, .08, .08),
      cone: new THREE.ConeGeometry(.5, 1, 24, 1, true).translate(0, -.5, 0),
      core: new THREE.IcosahedronGeometry(.22, 0), orbit: new THREE.TorusGeometry(.38, .03, 8, 40),
    };
    this.probe = this.makeProbe(); this.group.add(this.probe); this.probeAt = new THREE.Vector3();
    this.beacons = new Map(); this.arcs = new Map(); this.played = new Set(); this.queue = []; this.touch = null;
    this.key = null; this.first = true; this.recent = []; this.symbol = 1; this.hidden = new Set();
  }
  makeProbe() {
    const THREE = this.THREE, probe = new THREE.Group(); probe.name = 'radar-agent-probe';
    const core = new THREE.Mesh(this.geometry.core, new THREE.MeshStandardMaterial({ color: '#bff6ea', emissive: '#2fc4a0', emissiveIntensity: 1.2, roughness: .25, metalness: .2, flatShading: true }));
    const orbit = new THREE.Mesh(this.geometry.orbit, new THREE.MeshStandardMaterial({ color: '#e7f3f6', roughness: .3, metalness: .7 }));
    orbit.rotation.x = Math.PI / 2.4;
    const cone = new THREE.Mesh(this.geometry.cone, new THREE.MeshBasicMaterial({ color: '#7ff0d4', transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
    cone.position.y = -.1;
    probe.add(core, orbit, cone); probe.userData = { core, orbit, cone }; probe.visible = false;
    return probe;
  }
  beacon(marker) {
    const THREE = this.THREE, g = this.geometry, base = this.ground(marker.lon, marker.lat);
    base.x += marker.offset?.[0] ?? 0; base.z += marker.offset?.[1] ?? 0;
    const height = .9 + Math.min(2.2, Math.sqrt(marker.tonnes / 1000) * .55);
    const basic = options => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...options });
    const root = new THREE.Group(); root.position.copy(base); root.userData.signalId = marker.id;
    const beam = new THREE.Mesh(g.beam, basic({ opacity: .82 })); beam.scale.y = height;
    const cap = new THREE.Mesh(g.cap, new THREE.MeshBasicMaterial({ transparent: true })); cap.position.y = height;
    const ring = new THREE.Mesh(g.ring, basic({ opacity: .7, side: THREE.DoubleSide })); ring.position.y = .03;
    const halo = new THREE.Mesh(g.halo, basic({ color: '#e8f6ff', opacity: .85 })); halo.position.y = .05;
    const burst = new THREE.Mesh(g.burst, basic({ opacity: 0, side: THREE.DoubleSide })); burst.position.y = .06;
    const shield = new THREE.Group(), plate = new THREE.Mesh(g.shield, new THREE.MeshStandardMaterial({ color: RADAR_COLOURS.hostile, emissive: RADAR_COLOURS.hostile, emissiveIntensity: .7, roughness: .4 }));
    const bar = new THREE.Mesh(g.bar, new THREE.MeshBasicMaterial({ color: '#ffffff' })); bar.position.z = .04;
    shield.add(plate, bar); shield.position.set(.52, height * .62, 0); shield.visible = false;
    const dots = new THREE.Group();
    root.add(beam, cap, ring, halo, burst, shield, dots);
    this.group.add(root);
    return { marker, root, beam, cap, ring, halo, burst, shield, dots, height, display: marker.status, flash: 0, shieldIn: 0 };
  }
  arc(from, to) {
    const key = `${from.join()}>${to.join()}`;
    let arc = this.arcs.get(key);
    if (arc) return arc;
    const THREE = this.THREE, start = this.ground(...from), end = this.ground(...to), distance = start.distanceTo(end);
    const middle = start.clone().lerp(end, .5).setY(Math.max(start.y, end.y) + 1.2 + distance * .22);
    const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, .06, 8, false), new THREE.MeshBasicMaterial({ color: '#d99858', transparent: true, opacity: 0, depthWrite: false }));
    const pulse = new THREE.Mesh(this.geometry.dot, new THREE.MeshBasicMaterial({ color: '#ffd9a8' })); pulse.scale.setScalar(1.6); pulse.visible = false;
    this.group.add(mesh, pulse);
    arc = { key, curve, mesh, pulse, final: false, recent: 0 }; this.arcs.set(key, arc);
    return arc;
  }
  /** Beacons (radarBeacons + separateMarkers), recorded tool events, supply origins and the running flag. */
  setData({ beacons, events, running, origins }) {
    const key = JSON.stringify(beacons.map(marker => [marker.id, marker.lon, marker.lat, marker.tonnes, marker.offset]));
    if (key !== this.key) {
      for (const view of this.beacons.values()) { view.root.removeFromParent(); this.disposeBeacon(view); }
      this.beacons.clear(); this.key = key;
      for (const marker of beacons) this.beacons.set(marker.id, this.beacon(marker));
    }
    this.origins = origins; this.running = running;
    const fresh = newEvents(events, this.played, this.first); this.first = false;
    this.queue = enqueueTouches(this.queue, fresh);
    const queued = new Set(this.queue.map(event => event.signalId));
    for (const marker of beacons) {
      const view = this.beacons.get(marker.id);
      view.marker = marker;
      if (!queued.has(marker.id)) view.display = marker.status;
      if (!queued.has(marker.id)) view.shieldShown = marker.hostile;
    }
    // At rest, the latest evaluations show their supply arcs faintly; concluded opportunities keep theirs.
    this.recent = events.filter(event => event.name === 'evaluate_match' && event.supplyId && origins[event.supplyId]).slice(-4);
    this.lastSignal = [...events].reverse().find(event => event.signalId)?.signalId ?? null;
    for (const arc of this.arcs.values()) { arc.final = false; arc.recent = 0; }
    for (const marker of beacons) if (marker.status === 'opportunity' && origins[marker.supplyId]) {
      const arc = this.arc(origins[marker.supplyId], [marker.lon, marker.lat]); arc.final = true; arc.signalId = marker.id;
    }
    if (running) for (const [index, event] of this.recent.entries()) {
      const marker = beacons.find(item => item.id === event.signalId);
      if (marker) { const arc = this.arc(origins[event.supplyId], [marker.lon, marker.lat]); arc.recent = (index + 1) / this.recent.length; arc.signalId = marker.id; }
    }
  }
  top(view) { return view.root.position.clone().setY(view.root.position.y + (view.height + HOVER) * this.symbol); }
  /** Advances the choreography; without animation the final recorded state is shown. Returns true while moving. */
  update({ dt = 0, animate = false, clock = 0, camera = null, target = null }) {
    const THREE = this.THREE;
    // Beacons and probe are map symbols designed for a 22-unit view; farther views scale them up uniformly.
    this.symbol = camera && target ? THREE.MathUtils.clamp(camera.position.distanceTo(target) / (camera.zoom || 1) / 22, 1, 3) : 1;
    // A beacon mostly behind product panels is not drawn half-cut; the panels list that signal.
    for (const [id, view] of this.beacons) { view.root.scale.setScalar(this.symbol); view.root.visible = !this.hidden.has(id); }
    this.probe.scale.setScalar(this.symbol);
    if (!animate) { this.queue = []; this.touch = null; }
    if (animate && !this.touch && this.queue.length) {
      const event = this.queue.shift(), view = this.beacons.get(event.signalId);
      if (view) this.touch = { event, view, t: 0, from: this.probe.visible ? this.probeAt.clone() : this.top(view) };
    }
    if (this.touch) {
      const touch = this.touch, fast = this.queue.length > 6, flagged = touch.event.status === 'hostile-text-flagged';
      const travel = STORY_TIMING.probeTravel * (fast && !flagged ? .5 : 1), total = travel + STORY_TIMING.touch * (flagged ? 1.6 : fast ? .6 : 1);
      touch.t += dt; touch.travel = travel;
      const arrive = easeInOutCubic(Math.min(1, touch.t / travel)), destination = this.top(touch.view);
      this.probeAt.copy(touch.from).lerp(destination, arrive);
      this.probeAt.y += Math.sin(arrive * Math.PI) * .6;
      if (touch.t >= travel && !touch.landed) {
        touch.landed = true; touch.view.flash = 1;
        touch.view.display = touch.view.marker.status;
        if (touch.view.marker.hostile && !touch.view.shieldShown) { touch.view.shieldShown = true; touch.view.shieldIn = 0; }
        if (touch.event.name === 'evaluate_match' && this.origins[touch.event.supplyId]) touch.arc = this.arc(this.origins[touch.event.supplyId], [touch.view.marker.lon, touch.view.marker.lat]);
      }
      if (touch.arc) {
        const share = Math.min(1, (touch.t - travel) / (total - travel));
        touch.arc.pulse.visible = share < 1; touch.arc.pulse.position.copy(touch.arc.curve.getPoint(share));
        touch.arc.mesh.material.opacity = Math.max(touch.arc.mesh.material.opacity, .5 * Math.sin(share * Math.PI));
      }
      if (touch.t >= total) { if (touch.arc) touch.arc.pulse.visible = false; this.touch = null; }
    }
    // Probe: visible while the scan runs, hovering over the signal the agent touched last.
    const resting = this.beacons.get(this.lastSignal);
    this.probe.visible = Boolean(this.running && (this.touch || resting));
    if (this.probe.visible && !this.touch && resting) {
      const goal = this.top(resting);
      if (animate) this.probeAt.lerp(goal, 1 - Math.exp(-dt * 4)); else this.probeAt.copy(goal);
    }
    if (this.probe.visible) {
      const { core, orbit, cone } = this.probe.userData, hostileTouch = this.touch?.landed && this.touch.event.status === 'hostile-text-flagged';
      core.rotation.y = animate ? clock * 1.6 : .4; orbit.rotation.z = animate ? clock * .9 : .3;
      this.probe.position.copy(this.probeAt); this.probe.position.y += animate ? Math.sin(clock * 2.4) * .04 : 0;
      cone.material.color.set(hostileTouch ? RADAR_COLOURS.hostile : '#7ff0d4');
      cone.scale.set(1, HOVER, 1);
      cone.material.opacity = this.touch?.landed ? .3 : .16;
      // A small "nope": the probe shakes its head at an instruction hidden in source text, then carries on.
      const since = hostileTouch ? this.touch.t - this.touch.travel : 0;
      this.probe.rotation.set(0, hostileTouch ? Math.sin(since * 16) * .55 * Math.max(0, 1 - since / (STORY_TIMING.touch * 1.6)) : 0, hostileTouch ? Math.sin(since * 16) * .12 : 0);
    }
    let moving = Boolean(this.touch || this.queue.length);
    const phase = clock * .7 % 1;
    for (const view of this.beacons.values()) {
      const status = view.display, colour = RADAR_COLOURS[status] ?? RADAR_COLOURS.signal, dim = status === 'declined';
      view.beam.material.color.set(colour); view.cap.material.color.set(colour); view.ring.material.color.set(colour);
      view.beam.material.opacity = dim ? .35 : status === 'opportunity' ? .92 : .8;
      view.cap.material.opacity = dim ? .55 : 1;
      view.cap.scale.setScalar((dim ? .13 : status === 'opportunity' ? .24 : .2) * (1 + .5 * view.flash));
      view.halo.visible = ['read', 'checking'].includes(status);
      const pulse = ['checking', 'opportunity'].includes(status) && animate;
      view.ring.scale.setScalar(pulse ? 1 + phase * .6 : 1); view.ring.material.opacity = dim ? .25 : pulse ? .75 * (1 - phase) : .6;
      // Touch burst.
      if (animate && view.flash > 0) { view.flash = Math.max(0, view.flash - dt * 1.6); moving = true; }
      else if (!animate) view.flash = 0;
      view.burst.material.color.set(view.shieldShown && view.flash > 0 ? RADAR_COLOURS.hostile : '#e8fbff');
      view.burst.scale.setScalar(1 + (1 - view.flash) * 1.8); view.burst.material.opacity = .8 * view.flash;
      // Evaluated supply options: one dot per option around the base (feasible / infeasible / missing).
      const checks = view.marker.checks ?? [];
      while (view.dots.children.length < checks.length) view.dots.add(new THREE.Mesh(this.geometry.dot, new THREE.MeshBasicMaterial()));
      view.dots.children.forEach((dot, index) => {
        dot.visible = index < checks.length && status !== 'signal';
        if (!dot.visible) return;
        const angle = -Math.PI / 2 + (index - (checks.length - 1) / 2) * .55;
        dot.position.set(Math.cos(angle) * .62, .08, Math.sin(angle) * .62);
        dot.material.color.set(CHECK_COLOURS[checks[index].result] ?? CHECK_COLOURS.infeasible);
      });
      // Flagged source text: the agent read it and ignored the embedded instruction.
      view.shield.visible = Boolean(view.shieldShown);
      if (view.shield.visible) {
        if (animate && view.shieldIn < 1) { view.shieldIn = Math.min(1, view.shieldIn + dt * 2.2); moving = true; } else if (!animate) view.shieldIn = 1;
        const s = view.shieldIn, overshoot = 1 + Math.sin(s * Math.PI) * .25;
        view.shield.scale.setScalar(Math.max(.001, s * overshoot));
      }
    }
    for (const arc of this.arcs.values()) {
      const target = arc.final ? .85 : this.running ? .18 * arc.recent : 0, touching = this.touch?.arc === arc;
      if (!touching) arc.mesh.material.opacity = animate ? arc.mesh.material.opacity + (target - arc.mesh.material.opacity) * Math.min(1, dt * 3) : target;
      if (Math.abs(arc.mesh.material.opacity - target) > .01) moving = moving || animate;
      arc.mesh.material.color.set(arc.final ? '#d99858' : '#ffd9a8');
      arc.mesh.visible = arc.mesh.material.opacity > .005 && !this.hidden.has(arc.signalId);
    }
    return moving;
  }
  /** World bounds of each beacon (base ring to cap), for the panel-coverage check. */
  beaconBounds() {
    const THREE = this.THREE;
    return [...this.beacons.values()].map(view => {
      const p = view.root.position, r = .42 * this.symbol;
      return { id: view.marker.id, box: new THREE.Box3(new THREE.Vector3(p.x - r, p.y, p.z - r), new THREE.Vector3(p.x + r, p.y + (view.height + .25) * this.symbol, p.z + r)) };
    });
  }
  /** Billboard yaw for the shields so they face the audience. */
  face(camera) {
    for (const view of this.beacons.values()) if (view.shield.visible) view.shield.lookAt(camera.position.x, view.shield.getWorldPosition(new this.THREE.Vector3()).y, camera.position.z);
  }
  /** Short tags: decline reasons, needed facts and ignored instructions (world positions). */
  tags() {
    const tags = [];
    for (const view of this.beacons.values()) {
      if (this.hidden.has(view.marker.id)) continue;
      const point = view.root.position.clone(); point.y += (view.height + .25) * (this.symbol ?? 1);
      // Text-free anchor: lets the app show the radar key only while a beacon is actually on screen.
      tags.push({ id: `radar-anchor-${view.marker.id}`, kind: 'anchor', position: point.toArray(), text: '' });
      if (view.shieldShown && view.shield.visible) tags.push({ id: `radar-hostile-${view.marker.id}`, kind: 'hostile', position: point.toArray(), text: `${view.marker.city}: hidden instruction ignored` });
      if (['declined', 'needs'].includes(view.display) && view.marker.tag) tags.push({ id: `radar-${view.marker.id}`, kind: view.display, position: point.toArray(), text: `${view.marker.city}: ${view.marker.tag}` });
    }
    return tags;
  }
  disposeBeacon(view) {
    view.root.traverse(object => { if (object.material) object.material.dispose(); });
  }
  dispose() {
    for (const view of this.beacons.values()) this.disposeBeacon(view);
    for (const arc of this.arcs.values()) { arc.mesh.geometry.dispose(); arc.mesh.material.dispose(); arc.pulse.material.dispose(); }
    this.probe.traverse(object => { if (object.material) object.material.dispose(); });
    for (const geometry of Object.values(this.geometry)) geometry.dispose();
    this.beacons.clear(); this.arcs.clear(); this.group.clear();
  }
}
