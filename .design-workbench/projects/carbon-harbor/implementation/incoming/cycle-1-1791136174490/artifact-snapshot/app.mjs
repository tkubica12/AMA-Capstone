import { WORKSPACES, CHAPTERS, validateIntent, validateScene, initialState, scenarioForWorkspace } from './model.mjs';
import { SpatialViewport } from './world.mjs';
import { escape, renderRegister, renderInspector, renderWorkspace, renderStory, renderContext, sourcePage, assumptions } from './views.mjs';

const $ = selector => document.querySelector(selector);
const app = $('#app'), main = $('#main'), dialog = $('#detail');
const icons = ['◎', '≋', '▥', '▤', '◇', '⌘', '€', '!', '↗', '▦'];
const shortNames = {
  'world-port-angle': '01 / Western ports', 'shipment-tracking-declaration': '02 / Shipment & declaration',
  'finance-same-portfolio': '03 / CFO comparison', 'alerts-financial-priority': '04 / Exception priority',
  'insights-source-and-rule-impact': '05 / Source & rule impact', 'world-approved-overview': '06 / Regional atlas',
  'world-reverse-installation': '07 / Supplier installation', 'document-provenance-review': '08 / Document provenance',
  'calculation-customs-comparison': '09 / Calculation & customs', 'declaration-audit-gate': '10 / Declaration gate',
  'story-exposure-to-control': '11 / Work narrative', 'technical-process-trace': '12 / Process trace',
  'states-and-recovery': '13 / Recovery states', 'accessible-table-reduced-motion': '14 / Accessible register',
  'route-simulation-keyframes': '15 / Route simulation', 'presentation-business-stakes': '16 / Stakes',
  'presentation-evidence-journey': '17 / Evidence', 'presentation-cfo-value': '18 / Value',
  'presentation-cto-control': '19 / Control', 'presentation-executive-decision': '20 / Decision',
};
const inputLog = [], intents = [];
let state, scene, scenarios, world, savedWork = null, savedStory = null, notificationTimer, disposed = false;
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const listeners = [];
function listen(target, name, callback, options) {
  target.addEventListener(name, callback, options); listeners.push(() => target.removeEventListener(name, callback, options));
}
function emit(name, payload) {
  const intent = { ...validateIntent(name, payload), at: performance.now() };
  intents.push(intent); window.dispatchEvent(new CustomEvent('carbon-harbor:intent', { detail: intent }));
  return intent;
}
function announce(text) {
  $('#notification').textContent = text; $('#notification').hidden = false;
  clearTimeout(notificationTimer); notificationTimer = setTimeout(() => { $('#notification').hidden = true; }, 6500);
}
function showDetail(title, content) {
  $('#detail-content').innerHTML = `<div class="eyebrow">View-only demo preview</div><h2>${title}</h2>${content}`;
  dialog.showModal();
}
function select(id, source = 'control') {
  emit('entity.select', { entityId: id, source }); state.selectedId = id; world.setSelection(id); render();
}
function spatialFor(scenario) { return Boolean(scenario.camera) && !['financial', 'exceptions', 'analysis', 'document', 'calculation', 'declaration', 'trace', 'state-board', 'accessible'].includes(scenario.kind); }
function render() {
  const scenario = scenarios.find(item => item.id === state.viewId), spatial = spatialFor(scenario);
  document.body.classList.toggle('story-mode', state.mode === 'story');
  document.body.classList.toggle('precise', !spatial);
  main.classList.toggle('focus', state.focus);
  Object.assign(app.dataset, { workspace: state.workspace, viewId: state.viewId, mode: state.mode, selected: state.selectedId ?? '', layer: state.layer });
  $('#story').hidden = state.mode !== 'story';
  $('#navigation').innerHTML = WORKSPACES.map((workspace, index) => `<button data-workspace="${workspace}" aria-pressed="${state.workspace === workspace}"><span class="glyph" aria-hidden="true">${icons[index]}</span>${workspace}</button>`).join('') +
    `<button class="secondary" data-action="help"><span class="glyph" aria-hidden="true">?</span>Help</button>`;
  $('#register').innerHTML = renderRegister(scene, state);
  $('#inspector').innerHTML = renderInspector(scene, state);
  $('#workspace').innerHTML = renderWorkspace(scene, state, scenario);
  $('#layers').innerHTML = ['trade', 'evidence', 'finance'].map(layer => `<button data-layer="${layer}" aria-pressed="${state.layer === layer}">${layer[0].toUpperCase() + layer.slice(1)}</button>`).join('');
  $('#context').innerHTML = renderContext(scene, state, spatial);
  if (state.mode === 'story') $('#story').innerHTML = renderStory(state);
  $('#view-select').value = state.viewId;
  $('[data-action=focus]').textContent = state.focus ? 'Restore panels' : 'Expand atlas';
  $('[data-action=focus]').setAttribute('aria-pressed', state.focus);
  $('[data-action=motion]').setAttribute('aria-pressed', state.reducedMotion);
  world.setVisible(spatial);
  world.setContext(state);
  if (spatial) world.resize();
}
function applyView(id, animate = true) {
  const scenario = scenarios.find(item => item.id === id);
  if (!scenario) throw new Error(`Unknown canonical view ${id}`);
  const previousMode = state.mode;
  if (scenario.kind === 'presentation' && previousMode === 'work' && !savedWork) savedWork = structuredClone({ ...state, time: world.time, camera: world.pose() });
  const workspace = scenario.workspace ?? (scenario.kind === 'animation' ? 'Shipments' : null);
  if (!workspace) throw new Error(`Canonical view ${id} has no supported workspace capability`);
  state.viewId = id; state.workspace = workspace; state.selectedId = scenario.selectedId ?? null;
  state.layer = scenario.layer ?? 'evidence'; state.time = scenario.time; state.focus = false;
  state.mode = scenario.kind === 'presentation' ? 'story' : 'work';
  state.chapter = scenario.presentation?.chapterId ?? state.chapter;
  state.timeline = scenario.mode ?? 'current'; state.paused = true;
  emit('workspace.open', { workspaceId: state.workspace });
  if (state.mode === 'story') emit('story.chapter', { chapterId: state.chapter });
  world.setSelection(state.selectedId);
  if (scenario.camera) world.setPose(scenario.camera, animate);
  render();
  if (state.mode === 'story' && animate && !state.reducedMotion) {
    $('#story .story-content').animate([{ opacity: 0, transform: 'translateY(22px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 460, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }
}
function enterStory() {
  if (savedStory) {
    const story = savedStory; savedStory = null;
    applyView(story.viewId); state.paused = story.paused; render(); return;
  }
  if (state.mode !== 'story') savedWork = structuredClone({ ...state, time: world.time, camera: world.pose() });
  applyView(scenarios.find(item => item.presentation?.chapterId === 'stakes').id);
}
function exitStory() {
  if (!savedWork) { applyView('world-approved-overview'); return; }
  const restore = savedWork; savedWork = null; savedStory = null;
  state = structuredClone(restore); emit('workspace.open', { workspaceId: state.workspace });
  world.setPose(restore.camera, false); world.setSelection(state.selectedId); render();
}
function chapter(id) { applyView(scenarios.find(item => item.presentation?.chapterId === id).id); }
function inspectStory() {
  savedStory = structuredClone(state);
  const target = { stakes: 'world-approved-overview', evidence: 'document-provenance-review', value: 'finance-same-portfolio', control: 'technical-process-trace', decision: 'declaration-audit-gate' }[state.chapter];
  applyView(target);
  announce('Inspecting the same fixtures. Use Story to return to the chapter; no business action occurred.');
}
function action(name, element) {
  switch (name) {
    case 'work': if (state.mode === 'story' || savedStory) exitStory(); break;
    case 'story': enterStory(); break;
    case 'exit-story': exitStory(); break;
    case 'next': if (CHAPTERS.indexOf(state.chapter) < 4) chapter(CHAPTERS[CHAPTERS.indexOf(state.chapter) + 1]); break;
    case 'back': if (CHAPTERS.indexOf(state.chapter) > 0) chapter(CHAPTERS[CHAPTERS.indexOf(state.chapter) - 1]); break;
    case 'chapter': chapter(element.dataset.chapter); break;
    case 'inspect-story': inspectStory(); break;
    case 'focus': state.focus = !state.focus; render(); break;
    case 'register-mode': select(state.selectedId?.startsWith('port-') ? 'shipment-026' : 'port-sines'); break;
    case 'linked-shipment': select(state.selectedId === 'port-tangier' || state.selectedId === 'port-sines' ? 'shipment-031' : state.selectedId === 'port-odesa' ? 'shipment-034' : 'shipment-026'); break;
    case 'show-atlas': applyView('world-approved-overview'); break;
    case 'motion':
      {
      const pose = world.transition?.to ?? world.pose();
      state.reducedMotion = !state.reducedMotion; world.pause(); state.paused = true;
      world.setPose(pose, false); render(); break;
      }
    case 'pause': state.paused = !state.paused; world.lastRAF = null; render(); break;
    case 'current': case 'history':
      state.timeline = name; state.paused = true; state.time = 0;
      emit('timeline.mode', { mode: name, time: state.time }); render();
      if (name === 'history') announce('History shows the retained synthetic snapshot only. No historical tracking source is supplied.');
      break;
    case 'simulation':
      if (state.timeline === 'simulation') state.paused = !state.paused;
      else { state.timeline = 'simulation'; state.time = 0; state.paused = false; }
      world.lastRAF = null; emit('timeline.mode', { mode: 'simulation', time: state.time }); render(); break;
    case 'source':
      emit('document.open', { documentId: 'document-demo-026', version: 1, page: 2 });
      showDetail('Retained source / version 1 / page 2', sourcePage()); break;
    case 'trace':
      emit('trace.open', { processId: 'DEMO-TRACE-026' }); applyView('technical-process-trace'); break;
    case 'compare':
      emit('scenario.compare', { baselineId: 'annual-baseline-hypothesis', scenarioId: 'scenario-finance-hypothesis' });
      showDetail('Same annual portfolio / comparison assumptions', assumptions() + '<p>No recalculation, purchase or approval is executed.</p>'); break;
    case 'finance-review':
      emit('review.request', { artifactId: 'scenario-finance-hypothesis', revision: 3, role: 'finance-reviewer' });
      showDetail('Finance review / preview not sent', '<p>Review requested as a typed UI intention only. No backend acknowledgment or approval is fabricated.</p><p>Finance review is not authorised declarant sign-off.</p>'); break;
    case 'evidence-request':
      emit('review.request', { artifactId: 'document-demo-026', revision: 1, role: 'supplier-evidence-team' });
      showDetail('Evidence request / preview not sent', '<p>Owner: importer supplier-evidence team.</p><p>Request eligible verifier evidence for SHP-026. The actual route stays blocked; the default route needs domain review.</p>'); break;
    case 'filing-gate':
      emit('review.request', { artifactId: 'declaration-demo-2026', revision: 3, role: 'authorised-declarant' });
      showDetail('Filing denied / sign-off missing', '<p>Annual declaration 2026, exact draft revision 3. Sign-off is not granted.</p><p>Simulated connector. No submission executed. Receipt absent.</p>'); break;
    case 'tool-contract':
      emit('trace.open', { processId: 'DEMO-TRACE-026' });
      showDetail('Typed intent / not an executable tool command', '<pre class="trace-code">review.request\n{ artifactId: "declaration-demo-2026",\n  revision: 3,\n  role: "authorised-declarant" }\n\nBoundary: authorised sign-off on exact revision.\nOutcome: preview only / no receipt.</pre>'); break;
    case 'correction': case 'impact-review':
      emit('review.request', { artifactId: 'document-demo-026', revision: 1, role: 'domain-reviewer' });
      showDetail('Audited change / preview only', '<p>Retain original v1 / page 2. Proposed correction requires review and a new immutable source revision. Nothing is overwritten.</p>'); break;
    case 'select-alert': select(element.dataset.entity); break;
    case 'close-dialog': dialog.close(); break;
    case 'legacy-chapter': emit('story.chapter', { chapterId: element.dataset.chapter }); $('#legacy-claim').textContent = ({ exposure: 'Annual hypothesis, not payable liability.', cause: 'Verifier evidence is missing.', repair: 'Preview evidence request; not sent.', value: 'EUR 6m / 15% conditional annual potential.', control: 'Finance review is not declarant sign-off.', trust: 'Source to version to calculation to approval to receipt.' })[element.dataset.chapter]; break;
    case 'inspector-overview': break;
    case 'help': showDetail('Explore Carbon Harbor', '<p>Drag the atlas to orbit. Right-drag to pan. Scroll to zoom. Every map selection has a keyboard-accessible register equivalent.</p><p>Story uses Arrow keys, Space to pause and Escape to exit. Inspect context returns to the same fixtures.</p><p>All business actions are explicit view-only previews.</p>'); break;
    default: throw new Error(`Unknown control ${name}`);
  }
}
async function start() {
  const responses = await Promise.all(['scene', 'scenarios', 'land'].map(async file => {
    const response = await fetch(`./data/${file}.json`);
    if (!response.ok) throw new Error(`Cannot load ${file}: HTTP ${response.status}`);
    return response.json();
  }));
  scene = validateScene(responses[0]); scenarios = responses[1];
  if (!Array.isArray(scenarios) || scenarios.length !== 20) throw new Error('Twenty canonical views are required');
  state = initialState(scene, scenarios); state.reducedMotion = preference.matches;
  world = new SpatialViewport($('#world'), scene, responses[2], {
    select, reducedMotion: () => state.reducedMotion,
    cameraChanged: pose => { state.camera = pose; },
    labelsChanged: labels => {
      const container = $('#map-labels'), rect = container.getBoundingClientRect();
      const labelById = new Map([...container.children].map(item => [item.dataset.select, item]));
      for (const point of labels) {
        let item = labelById.get(point.id);
        if (!item) { item = document.createElement('button'); item.className = 'port-label'; item.dataset.select = point.id; item.textContent = point.name; container.append(item); }
        item.style.left = `${point.x - rect.left}px`; item.style.top = `${point.y - rect.top}px`;
        item.hidden = !point.visible || point.x < rect.left || point.x > rect.right || point.y < rect.top || point.y > rect.bottom;
        item.classList.toggle('selected', state.selectedId === point.id);
        item.setAttribute('aria-label', `Select ${point.name}`);
      }
    },
  });
  $('#view-select').innerHTML = scenarios.map(item => `<option value="${item.id}">${escape(shortNames[item.id])}</option>`).join('');
  $('#camera-select').innerHTML = Object.keys(scene.cameraConventions.presets).map(id => `<option value="${id}">${id.replaceAll('-', ' ')}</option>`).join('');
  listen(app, 'click', event => {
    const element = event.target.closest('button,a.brand');
    if (!element || element.disabled) return;
    const start = performance.now();
    try {
      if (element.matches('a.brand')) { event.preventDefault(); applyView('world-approved-overview'); }
      else if (element.dataset.select) select(element.dataset.select, event.detail === 0 ? 'keyboard' : 'control');
      else if (element.dataset.workspace) {
        const workspace = element.dataset.workspace;
        const scenario = scenarioForWorkspace(scenarios, workspace);
        if (scenario) applyView(scenario.id);
        else if (workspace === 'Trade') { applyView('world-approved-overview'); state.workspace = 'Trade'; emit('workspace.open', { workspaceId: 'Trade' }); render(); }
        else throw new Error(`No configured view for workspace ${workspace}`);
      }
      else if (element.dataset.layer) { state.layer = element.dataset.layer; emit('layer.select', { layerId: state.layer }); render(); }
      else if (element.dataset.action) action(element.dataset.action, element);
      requestAnimationFrame(now => inputLog.push({ type: 'click', action: element.dataset.action ?? element.dataset.select ?? element.dataset.workspace ?? element.dataset.layer, source: event.detail === 0 ? 'keyboard' : 'pointer', at: start, visibleAt: now, latency: now - start }));
    } catch (error) { announce(`Control failed: ${error.message}`); console.error(error); }
  });
  listen($('#view-select'), 'change', event => applyView(event.target.value));
  listen($('#camera-select'), 'change', event => {
    emit('camera.preset', { presetId: event.target.value });
    world.setPose(scene.cameraConventions.presets[event.target.value], true);
  });
  listen(document, 'keydown', event => {
    if (dialog.open || ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName) || state.mode !== 'story') return;
    if (event.key === 'Escape') { event.preventDefault(); exitStory(); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); action('next'); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); action('back'); }
    else if (event.code === 'Space') { event.preventDefault(); action('pause'); }
  });
  listen(preference, 'change', event => {
    state.reducedMotion = event.matches; state.paused = true;
    const pose = world.transition?.to ?? world.pose(); world.pause(); world.setPose(pose, false); render();
  });
  window.cityFramework = {
    ready: true,
    getState: () => structuredClone({ ...state, time: world.time, camera: world.pose(), renderer: world.backend,
      rendererPixelRatio: world.renderer.getPixelRatio(), renderCount: world.metrics.renderCount, rafActive: world.metrics.rafActive,
      listenerCount: world.metrics.listeners + listeners.length, rendererDisposed: world.metrics.rendererDisposed,
      geometryDisposed: world.metrics.geometryDisposed, materialDisposed: world.metrics.materialDisposed,
      disposed, triangles: world.renderer.info.render.triangles, intents, inputLog, worldMetrics: world.metrics }),
    pause: () => { state.paused = true; world.pause(); render(); },
    dispose: () => { if (disposed) return; clearTimeout(notificationTimer); for (const remove of listeners.splice(0)) remove(); world.dispose(); disposed = true; },
    validateIntent,
    loadScene: value => {
      const candidate = validateScene(value);
      if (JSON.stringify(candidate) !== JSON.stringify(scene)) throw new Error('This bound demo accepts only its canonical scene; a different scene requires a new application instance');
      world.setPose(candidate.cameraConventions.presets.overview, false); return { loaded: true, ports: candidate.ports.length };
    },
    projectEntity: id => {
      const port = scene.ports.find(item => item.id === id);
      if (!port) throw new Error('Entity has no spatial anchor');
      return world.project([port.position[0], .55, port.position[2]]);
    },
    marker: () => world.project(world.ship.position.toArray()),
    capture: frame => {
      if (typeof frame.time !== 'number' || frame.time < 0 || !Number.isFinite(frame.time)) throw new Error('Capture needs deterministic simulation time');
      if (frame.scenarioId) applyView(frame.scenarioId, false);
      else applyView('world-approved-overview', false);
      state.selectedId = frame.selectedId ?? null; state.time = frame.time; state.paused = true;
      if (frame.kind === 'animation' || frame.scenarioId === 'route-simulation-keyframes') state.timeline = 'simulation';
      if (frame.camera) world.setPose(frame.camera, false);
      world.setSelection(state.selectedId); render();
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    },
  };
  render(); app.setAttribute('aria-busy', 'false');
  const requested = new URLSearchParams(location.search).get('view');
  if (requested) applyView(requested, false);
}
start().catch(error => {
  $('#failure').hidden = false; $('#failure').textContent = `Carbon Harbor could not start: ${error.message}. No successful fallback is shown.`;
  app.hidden = true; console.error(error);
});
