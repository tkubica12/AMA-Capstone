import { WORKSPACES, CHAPTERS, validateIntent, validateScene, initialState, scenarioForWorkspace, entityContext } from './model.mjs';
import { SpatialViewport } from './world.mjs';
import { decodeAnimals } from './animals.mjs';
import { UnavailableSpatialViewport } from './unavailable-world.mjs';
import { decodeTerrain } from './terrain-data.mjs';
import { escape, renderRegister, renderInspector, renderWorkspace, renderStory, renderStoryInstallation, renderContext, sourcePage, assumptions, RECOVERY_STATES } from './views.mjs';
import { placeBadge } from './vendor/labels.mjs';
import { MiniatureViews } from './miniatures.mjs';
import terrainDetailSource from './terrain-detail.json' with { type: 'json' };
import { Business } from './business.mjs';
import { PresentationSession, presentationReport, renderPresentationScene, renderPresentationGuide, renderPresentationControls, presentationBackdrop, slideScale } from './presentation.mjs';
import { walkthroughBusiness } from './presentation-walkthrough.mjs';
import { evidenceStacks, EVIDENCE_SCENES, EVIDENCE_LABELS, STACK } from './story-data.mjs';

// Optional illustrative terrain detail; the atlas keeps its legacy surface if it is unavailable.
async function loadTerrainDetail() {
  try {
    const response = await fetch(`./${terrainDetailSource.file}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = await response.arrayBuffer();
    const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    if (digest !== terrainDetailSource.sha256) throw new Error('terrain detail hash mismatch');
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    if (image.width !== terrainDetailSource.width || image.height !== terrainDetailSource.height) throw new Error('unexpected terrain detail size');
    return { image, bounds: terrainDetailSource.bounds };
  } catch (error) {
    console.warn(`Terrain detail unavailable: ${error.message}`);
    return null;
  }
}

const $ = selector => document.querySelector(selector);
const app = $('#app'), main = $('#main'), dialog = $('#detail');
const icons = {
  World: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 3c-5 4-5 14 0 18 5-4 5-14 0-18ZM3 12h18',
  Shipments: 'M5 17l-2-5 9-3 9 3-2 5M6 11V6h12v5M10 6V3h4v3M12 9v7M2 20q2.5 1.5 5 0t5 0 5 0 5 0',
  Installations: 'M3 20V10l6-4v5l6-4v5l3-1V3h3v17ZM7 16h1m3 0h1m3 0h1',
  Documents: 'M6 3h8l5 5v13H6ZM14 3v6h5M9 13h7m-7 4h5',
  Trade: 'M3 7h17l-4-4m4 4-4 4M21 17H4l4-4m-4 4 4 4',
  Evidence: 'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2 6 5 5M7 10l2.5 2.5L14 8',
  Finance: 'M19 5a8 9 0 1 0 0 14M3 10h12M3 14h10',
  Alerts: 'M12 3 2 20h20ZM12 9v5m0 3v.1',
  Insights: 'M3 20h18M5 16v-3m6 3V9m6 7V6M4 9l6-5 4 1 5-3',
  Declarations: 'M8 5H5v16h14V5h-3M8 3h8v4H8ZM8 13l3 3 5-5',
  Growth: 'M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 8-8m-4 0h4v4',
  Commercial: 'M3 7h18v13H3ZM8 7V4h8v3M3 11q9 5 18 0M12 12v3',
  Settings: 'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 4h4v4H8ZM14 10h4v4h-4ZM6 16h4v4H6Z',
  Help: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM9 9a3 3 0 1 1 4 2.83q-1 .35-1 2.17m0 3v.1',
};
const navIcon = name => `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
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
const renderedMarkup = new WeakMap();
let state, scene, scenarios, world, miniatures, savedWork = null, savedStory = null, notificationTimer, disposed = false;
let business, presentation, presentationTarget, presentationMotionPaused = false, presentationWalkthrough = true, lastPresentationTarget = null, lastPresentationElement = null, restartGuide = false;
let evidence = [], spatialCallbacks;
const preference = matchMedia('(prefers-reduced-motion: reduce)');
const storyDesktop = matchMedia('(min-width:1200px)');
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
  clearTimeout(notificationTimer);
  $('#notification').textContent = text; $('#notification').hidden = !text;
  if (text) notificationTimer = setTimeout(() => { $('#notification').hidden = true; }, 6500);
}
function showDetail(title, content) {
  $('#detail-content').innerHTML = `<div class="eyebrow">View-only demo preview</div><h2>${title}</h2>${content}`;
  if (!dialog.open) dialog.showModal();
}
function select(id, source = 'control') {
  const known = scene.ports.some(item => item.id === id) || scene.syntheticFixtures.shipments.some(item => item.id === id || item.installationId === id || item.vesselId === id) ||
    scene.syntheticFixtures.evidencePath.nodes.some(item => item.id === id) || id === 'document-demo-026';
  if (!known) throw new Error(`Unknown selectable entity ${id}`);
  emit('entity.select', { entityId: id, source }); state.selectedId = id;
  if (business && state.mode === 'work') business.selected = entityContext(scene, id).shipment?.displayId ?? null;
  const stopSimulation = world.available && state.timeline === 'simulation' && !world.canSimulate(id);
  if (stopSimulation) {
    state.timeline = 'current'; state.paused = true; state.time = 0;
    emit('timeline.mode', { mode: 'current', time: 0 });
    announce('Simulation stopped: no complete illustrative route is supplied for the selected context. Actual position remains unknown.');
  }
  world.setSelection(id); render({ resetTime: stopSimulation });
}
function spatialFor(scenario) { return Boolean(scenario.camera) && !['financial', 'exceptions', 'analysis', 'document', 'calculation', 'declaration', 'trace', 'state-board', 'accessible'].includes(scenario.kind); }
function markup(selector, html) {
  const element = $(selector);
  if (renderedMarkup.get(element) === html) return;
  element.innerHTML = html; renderedMarkup.set(element, html);
}
function clearPresentationTarget() {
  if (!presentationTarget) return;
  const { element, description, tabindex } = presentationTarget;
  element.classList.remove('presentation-target');
  if (description === null) element.removeAttribute('aria-describedby');
  else element.setAttribute('aria-describedby', description);
  if (tabindex === null) element.removeAttribute('tabindex');
  else element.setAttribute('tabindex', tabindex);
  presentationTarget = null;
}
// Fully visible in the window and in every scrolling ancestor (workspace, inspector, guide).
function fullyVisible(element) {
  const box = element.getBoundingClientRect();
  if (box.top < 0 || box.left < 0 || box.bottom > innerHeight || box.right > innerWidth) return false;
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY;
    if (!['auto', 'scroll'].includes(overflow)) continue;
    const frame = parent.getBoundingClientRect();
    if (box.top < frame.top - 1 || box.bottom > frame.bottom + 1) return false;
  }
  return true;
}
function presentationResult() { return presentationReport(presentation.scene, business, state, WORKSPACES); }
// Compact key for the data layers, appended to the 3D caption only when a layer is on screen (classes, not inline styles: CSP).
const RADAR_LEGEND = { signal: 'market signal', read: 'read by agent', checking: 'being evaluated', opportunity: 'opportunity', declined: 'declined', needs: 'needs facts' };
function storyLegend(evidenceShown, radar, stacks = []) {
  const swatch = (key, label) => `<span><i class="swatch-${key}"></i>${escape(label)}</span>`;
  if (evidenceShown) {
    // Only the encodings actually on the map.
    const statuses = new Set(stacks.map(stack => stack.status)), outline = stacks.some(stack => stack.status === 'verified' && stack.defaultEUR > stack.exposureEUR);
    return `<span class="story-legend evidence">${statuses.has('default') ? swatch('default', EVIDENCE_LABELS.default) : ''}${statuses.has('verified') ? swatch('verified', EVIDENCE_LABELS.verified) : ''}${outline ? swatch('outline', 'outline = before verification') : ''}${statuses.has('missing') ? swatch('missing', `? ${EVIDENCE_LABELS.missing}`) : ''}<strong>1 block = EUR ${STACK.blockEUR / 1000}k CBAM</strong></span>`;
  }
  if (!radar?.beacons?.length) return '';
  const states = new Set(radar.beacons.map(beacon => beacon.status));
  if (radar.running) for (const key of ['signal', 'read', 'checking']) states.add(key);
  return `<span class="story-legend radar">${radar.running ? swatch('agent', 'AI agent') : ''}${Object.keys(RADAR_LEGEND).filter(key => states.has(key)).map(key => swatch(key, RADAR_LEGEND[key])).join('')}${radar.beacons.some(beacon => beacon.hostile) ? swatch('hostile', 'hidden instruction ignored') : ''}<strong>taller = more tonnes</strong></span>`;
}
// Places the short data tags of the 3D storytelling layers beside their anchors, never over panels or slides.
function placeStoryTags(tags) {
  const container = $('#story-tags'), rect = container?.getBoundingClientRect();
  if (!container || !rect.width || !rect.height) return;
  const leaders = $('#story-tag-leaders'); leaders.replaceChildren();
  const local = box => ({ left: box.left - rect.left, right: box.right - rect.left, top: box.top - rect.top, bottom: box.bottom - rect.top });
  const covers = spatialCallbacks.coverRects().map(local);
  // Narrative slides keep only the evidence totals; radar reason tags belong to the live growth scenes.
  if (document.body.classList.contains('presentation-mode')) tags = tags.filter(tag => !tag.id.startsWith('radar-') || tag.kind === 'anchor');
  const obstacles = [...covers, ...[...document.querySelectorAll('#map-labels .port-label:not([hidden])')].filter(item => item.getClientRects().length).map(item => local(item.getBoundingClientRect()))];
  const existing = new Map([...container.querySelectorAll('.story-tag')].map(item => [item.dataset.tag, item]));
  const viewport = { width: rect.width, height: rect.height }, used = new Set();
  let evidenceShown = false, radarShown = false;
  for (const tag of tags) {
    const anchor = { x: tag.x - rect.left, y: tag.y - rect.top };
    // Tags need open 3D around their anchor: none squeezed into a thin strip between product panels.
    const free = (axis, sign) => {
      const [along, across, low, high, size] = axis === 'y' ? ['y', 'x', 'top', 'bottom', rect.height] : ['x', 'y', 'left', 'right', rect.width];
      const [acrossLow, acrossHigh] = axis === 'y' ? ['left', 'right'] : ['top', 'bottom'];
      let distance = sign < 0 ? anchor[along] : size - anchor[along];
      for (const cover of covers) if (anchor[across] >= cover[acrossLow] && anchor[across] <= cover[acrossHigh]) {
        if (sign < 0 && cover[high] <= anchor[along]) distance = Math.min(distance, anchor[along] - cover[high]);
        if (sign > 0 && cover[low] >= anchor[along]) distance = Math.min(distance, cover[low] - anchor[along]);
      }
      return distance;
    };
    const open = free('y', -1) + free('y', 1) >= 150 && free('x', -1) + free('x', 1) >= 220;
    const inside = tag.visible && open && anchor.x > 8 && anchor.y > 8 && anchor.x < rect.width - 8 && anchor.y < rect.height - 8
      && !covers.some(cover => anchor.x >= cover.left - 8 && anchor.x <= cover.right + 8 && anchor.y >= cover.top - 8 && anchor.y <= cover.bottom + 8);
    if (tag.kind === 'anchor') { radarShown ||= tag.visible && !covers.some(cover => anchor.x >= cover.left && anchor.x <= cover.right && anchor.y >= cover.top && anchor.y <= cover.bottom) && anchor.x > 0 && anchor.x < rect.width; continue; }
    if (inside && tag.id.startsWith('evidence-')) evidenceShown = true;
    let item = existing.get(tag.id);
    if (!inside) { if (item) item.hidden = true; continue; }
    if (!item) { item = document.createElement('span'); item.className = 'story-tag'; item.dataset.tag = tag.id; container.append(item); }
    if (item.textContent !== tag.text) item.textContent = tag.text;
    item.dataset.kind = tag.kind; item.hidden = false;
    const placement = placeBadge([anchor], { width: item.offsetWidth, height: item.offsetHeight }, obstacles, viewport, 110);
    if (!placement) { item.hidden = true; continue; }
    used.add(tag.id); obstacles.push(placement);
    item.style.left = `${placement.left}px`; item.style.top = `${placement.top}px`;
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', anchor.x); line.setAttribute('y1', anchor.y); line.setAttribute('x2', placement.end.x); line.setAttribute('y2', placement.end.y);
    line.dataset.kind = tag.kind; leaders.append(line);
  }
  for (const [id, item] of existing) if (!used.has(id)) { if (tags.some(tag => tag.id === id)) item.hidden = true; else item.remove(); }
  // Each key is shown only while its layer is actually on screen.
  $('#presentation-backdrop-caption').classList.toggle('evidence-off', !evidenceShown);
  $('#presentation-backdrop-caption').classList.toggle('radar-off', !radarShown);
}
function markPresentationTarget() {
  clearPresentationTarget();
  if (!presentation?.active || presentation.scene.kind !== 'live' || presentationWalkthrough && business?.snapshot) { lastPresentationTarget = null; return; }
  const selector = presentationResult().target;
  const element = selector && $(selector);
  if (!element || element.disabled || !element.getClientRects().length) return;
  presentationTarget = { element, description: element.getAttribute('aria-describedby'), tabindex: element.getAttribute('tabindex') };
  element.classList.add('presentation-target');
  element.setAttribute('aria-describedby', [presentationTarget.description, 'presentation-cue'].filter(Boolean).join(' '));
  // Bring the suggested control into view whenever it changes or is re-rendered out of view.
  const key = `${presentation.scene.id}|${selector}`;
  if ((lastPresentationTarget !== key || lastPresentationElement !== element) && matchMedia('(min-width:701px)').matches && !fullyVisible(element))
    element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  lastPresentationTarget = key; lastPresentationElement = element;
}
function openWorkspace(workspace) {
  const scenario = scenarioForWorkspace(scenarios, workspace);
  if (scenario) applyView(scenario.id);
  else if (workspace === 'Trade' || ['Commercial', 'Growth'].includes(workspace) && WORKSPACES.includes(workspace)) {
    applyView('world-approved-overview'); state.workspace = workspace;
    emit('workspace.open', { workspaceId: workspace }); render();
  } else throw new Error(`No configured view for workspace ${workspace}`);
}
function formatVideoTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
function stopPresentationVideo() {
  const video = $('#presentation-video');
  if (video) { try { video.pause(); } catch {} }
  const story = $('#story');
  if (story) delete story.dataset.videoScene;
}
function videoControl(name) {
  const video = $('#presentation-video');
  if (name === 'fullscreen') {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
    return;
  }
  if (!video) return;
  if (name === 'toggle') {
    if (video.ended) { video.currentTime = 0; video.play().catch(() => {}); }
    else if (video.paused) video.play().catch(() => {});
    else video.pause();
  } else if (name === 'replay') {
    video.currentTime = 0;
    video.play().catch(() => {});
  }
}
function mountPresentationVideo() {
  const video = $('#presentation-video');
  if (!video) return;
  const fill = $('[data-video-fill]'), scrub = $('[data-video-scrub]'), timeEl = $('[data-video-time]');
  const toggleBtn = $('[data-video="toggle"]'), endedEl = $('[data-video-ended]'), errorEl = $('[data-video-error]');
  const update = () => {
    const dur = video.duration || 0, cur = video.currentTime || 0;
    if (timeEl) timeEl.textContent = `${formatVideoTime(cur)} / ${formatVideoTime(dur)}`;
    if (fill) fill.style.width = dur > 0 ? `${Math.min(100, (cur / dur) * 100)}%` : '0%';
  };
  video.addEventListener('loadedmetadata', update);
  video.addEventListener('timeupdate', update);
  video.addEventListener('play', () => { if (toggleBtn) toggleBtn.textContent = 'Pause'; if (endedEl) endedEl.hidden = true; });
  video.addEventListener('pause', () => { if (toggleBtn) toggleBtn.textContent = 'Play'; });
  video.addEventListener('ended', () => { if (toggleBtn) toggleBtn.textContent = 'Replay'; if (endedEl) endedEl.hidden = false; });
  video.addEventListener('error', () => { if (errorEl) errorEl.hidden = false; });
  video.addEventListener('click', () => videoControl('toggle'));
  if (scrub) {
    scrub.addEventListener('click', event => {
      const rect = scrub.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      if (Number.isFinite(video.duration)) video.currentTime = ratio * video.duration;
    });
  }
  video.play().catch(() => {});
}
function closeProofLightbox() {
  const box = document.getElementById('proof-lightbox');
  if (!box) return false;
  box.remove();
  return true;
}
function openProofLightbox(src, title) {
  closeProofLightbox();
  const box = document.createElement('div');
  box.id = 'proof-lightbox';
  box.className = 'proof-lightbox';
  box.innerHTML = `<img src="${escape(src)}" alt="${escape(title)}"><p>${escape(title)}</p><small>Click anywhere or press Esc to close</small>`;
  box.addEventListener('click', closeProofLightbox);
  document.body.appendChild(box);
}
function showPresentationScene(step) {
  closeProofLightbox();
  if (business?.feedback && business.feedback.kind !== 'error') business.feedback = null;
  const selected = step.shipment ?? business?.selected;
  if (step.kind === 'live') {
    openWorkspace(WORKSPACES.includes(step.workspace) ? step.workspace : 'World');
    state.mode = 'work'; state.focus = false;
    if (business && selected) {
      business.selected = selected;
      state.selectedId = scene.syntheticFixtures.shipments.find(item => item.displayId === selected)?.id ?? null;
      world.setSelection(state.selectedId);
    }
  } else {
    state.mode = 'story'; state.focus = false; state.paused = true;
  }
  render();
  for (const selector of ['#story', '#workspace', '#inspector', '#presentation-guide']) $(selector).scrollTop = 0;
  if (step.kind === 'live' && matchMedia('(min-width:701px)').matches)
    presentationTarget?.element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  $('#presentation-heading')?.focus({ preventScroll: true });
}
function presentationAction(name) {
  switch (name) {
    case 'next': presentation.step(1); break;
    case 'skip': presentation.step(1, true); break;
    case 'back': presentation.step(-1); break;
    case 'return': presentation.go(presentation.scene.id); break;
    case 'exit': presentation.exit(); break;
    case 'reset': business?.command('demo-reset').catch(error => business.fail(error, true)); break;
    case 'walkthrough':
      presentationWalkthrough = !presentationWalkthrough;
      render(); break;
    case 'motion':
      presentationMotionPaused = !presentationMotionPaused;
      world.pause(); render(); break;
    case 'focus': {
      markPresentationTarget();
      const target = presentationTarget?.element;
      if (!target) { announce('The suggested control is not available in this view. Review the recorded state or return to the guided view.'); break; }
      if (!target.matches('button,input,select,textarea,a,[tabindex]')) target.setAttribute('tabindex', '-1');
      target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      target.focus({ preventScroll: true });
      break;
    }
    default: throw new Error(`Unknown presentation control ${name}`);
  }
}
function render({ resetTime = false } = {}) {
  if (!resetTime) state.time = world.time;
  const focused = document.activeElement;
  const focusRegion = focused?.closest('[id]')?.id;
  const focusAttributes = focused?.matches('button') ? focused.getAttributeNames().filter(name => name.startsWith('data-')).map(name => [name, focused.getAttribute(name)]) : [];
  const presenting = Boolean(presentation?.active), live = presenting && presentation.scene.kind === 'live';
  const videoMode = presenting && presentation.scene.kind === 'video';
  const walkthrough = live && presentationWalkthrough && Boolean(business?.snapshot);
  const viewBusiness = walkthrough ? walkthroughBusiness(presentation.scene, business) : business;
  if (business) business.guided = live;
  if (restartGuide && presenting && !business?.busy) {
    restartGuide = false; presentation.skipped.clear(); lastPresentationTarget = null;
    if (presentation.scene.id !== 'cast') { presentation.go('cast'); return; }
  }
  const result = presenting ? (walkthrough ? { status: 'recorded', label: 'Walkthrough', text: 'Guided walkthrough step.', target: null } : presentationResult()) : null;
  const scenario = scenarios.find(item => item.id === state.viewId), spatial = presenting || (business && state.mode === 'work' && state.workspace === 'Trade' ? false : spatialFor(scenario));
  const backdrop = presenting && world.available ? presentationBackdrop(presentation.scene, scene, id => world.portViewAnchor(id)) : null;
  world.setPresentationFlight?.(backdrop);
  const growthMap = state.workspace === 'Growth' && (!presenting || live);
  const growthOverlay = growthMap ? viewBusiness?.growth?.overlay() ?? null : null;
  world.setGrowthOverlay?.(growthOverlay);
  // Evidence stacks read the persisted portfolio only; the last persisted value is held while an import recalculates.
  evidence = evidenceStacks(viewBusiness?.snapshot, evidence);
  const evidenceMap = presenting && EVIDENCE_SCENES.includes(presentation.scene.id) && evidence.length > 0;
  world.setEvidenceStacks?.(evidenceMap ? evidence : null, { replay: evidenceMap && presentation.scene.id === 'results' ? 'results' : null });
  document.body.classList.toggle('story-mode', state.mode === 'story');
  document.body.classList.toggle('presentation-mode', presenting && !live);
  document.body.classList.toggle('presentation-video', videoMode);
  document.body.classList.toggle('presentation-walkthrough', walkthrough);
  document.body.classList.toggle('guided-live', live);
  document.body.classList.toggle('presentation-unavailable', live && !walkthrough && result.status === 'unavailable');
  document.body.classList.toggle('presentation-technical', presenting && Boolean(presentation.scene.technical));
  document.body.classList.toggle('precise', !spatial);
  main.classList.toggle('focus', state.focus);
  Object.assign(app.dataset, { workspace: state.workspace, viewId: state.viewId, mode: state.mode, selected: state.selectedId ?? '', layer: state.layer });
  app.dataset.presentationScene = presenting ? presentation.scene.id : '';
  $('#navigation').inert = $('#map-labels').inert = presenting && !live;
  $('#presentation-backdrop-caption').hidden = !presenting;
  markup('#presentation-backdrop-caption', `${escape(backdrop ? backdrop.label : '3D unavailable')}${backdrop ? storyLegend(evidenceMap, growthOverlay, evidence) : ''}`);
  $('#header [data-action="work"]').setAttribute('aria-pressed', !presenting && state.mode === 'work');
  $('#header [data-action="story"]').setAttribute('aria-pressed', presenting || state.mode === 'story');
  $('#story').hidden = state.mode !== 'story';
  $('#story-spatial-context').hidden = $('#story-link-leader').hidden = presenting || state.mode !== 'story' || state.chapter !== 'evidence' || !world.available;
  markup('#navigation', WORKSPACES.map(workspace => `<button data-workspace="${workspace}" aria-pressed="${state.workspace === workspace}">${navIcon(workspace)}${workspace}</button>`).join('') +
    `<button class="secondary" data-action="settings">${navIcon('Settings')}Settings</button><button data-action="help">${navIcon('Help')}Help</button>`);
  markup('#register', viewBusiness?.register(state) ?? renderRegister(scene, state));
  markup('#inspector', viewBusiness?.inspector(state) ?? renderInspector(scene, state));
  $('#inspector').dataset.entityId = state.selectedId ?? '';
  markup('#workspace', live && !walkthrough && result.status === 'unavailable'
    ? `<section class="presentation-guide-unavailable"><div class="eyebrow">Not demonstrated / no fallback result</div><h1>${escape(result.label)}</h1><p>${escape(result.text)}</p><p class="qualifier">Use the normal account control or explicitly skip this scene. Navigation does not seed data, run a model or approve anything.</p></section>`
    : viewBusiness?.workspace(state) ?? (['Commercial', 'Growth'].includes(state.workspace)
      ? `<section class="card"><h1>${state.workspace} backend unavailable</h1><p>Connect the Python backend to inspect actual signals, offers and investigations. No result is supplied by the view-only framework.</p></section>`
      : renderWorkspace(scene, state, scenario)));
  markup('#layers', ['trade', 'evidence', 'finance'].map(layer => `<button data-layer="${layer}" aria-pressed="${state.layer === layer}">${layer[0].toUpperCase() + layer.slice(1)}</button>`).join(''));
  markup('#context', presenting ? renderPresentationControls(presentation, result, Boolean(business?.busy || business?.commercial?.busy),
    { available: world.available, reduced: state.reducedMotion, paused: presentationMotionPaused }, { reset: Boolean(business?.principal), walkthrough: presentationWalkthrough, hasBackend: Boolean(business?.snapshot) })
    : business?.context(state) ?? renderContext(scene, state, spatial));
  $('#presentation-guide').hidden = !live;
  markup('#presentation-guide', live ? renderPresentationGuide(presentation.scene, result, viewBusiness) : '');
  const connectedAccount = business && state.mode === 'work';
  markup('[data-action="account"]', connectedAccount ? business.accountButton() : 'Demo account');
  $('[data-action="account"]').classList.toggle('account-trigger', Boolean(connectedAccount && (business.config?.mode === 'local' || business.isReviewer?.()) && business.principal));
  business?.renderAccount();
  if (state.mode === 'story') {
    if (videoMode) {
      if ($('#story').dataset.videoScene !== presentation.scene.id) {
        stopPresentationVideo();
        markup('#story', renderPresentationScene(presentation.scene, business));
        $('#story').dataset.videoScene = presentation.scene.id;
        mountPresentationVideo();
      }
    } else {
      stopPresentationVideo();
      markup('#story', presenting ? renderPresentationScene(presentation.scene, business) : renderStory(state));
    }
  } else {
    stopPresentationVideo();
    if (presenting) markup('#story', '');
  }
  markup('#story-spatial-context', presenting ? '' : renderStoryInstallation(scene, state));
  const storyCanvas = $('#story-spatial-context canvas');
  const harbor = !presenting && state.mode === 'story' && state.chapter === 'evidence' && storyDesktop.matches && world.available && Boolean(storyCanvas);
  app.dataset.storyHarbor = String(harbor);
  if (storyCanvas) storyCanvas.dataset.modelFraming = harbor ? 'harbor' : '';
  if (harbor) {
    $('#story-spatial-context').hidden = false;
    $('#story-link-leader').hidden = true;
  }
  $('#view-select').value = state.viewId;
  const preset = Object.entries(scene.cameraConventions.presets).find(([, pose]) => JSON.stringify(pose) === JSON.stringify(world.transition?.to ?? world.pose()));
  $('#camera-select').value = preset?.[0] ?? '';
  $('[data-action=focus]').textContent = state.focus ? 'Restore panels' : 'Expand atlas';
  $('[data-action=focus]').setAttribute('aria-pressed', state.focus);
  $('[data-action=motion]').setAttribute('aria-pressed', state.reducedMotion);
  world.setVisible(spatial && !harbor && !videoMode);
  world.setContext(state);
  if (spatial && !harbor && !videoMode) world.resize();
  miniatures?.sync(app, state.reducedMotion, state.mode === 'story' ? state.paused : null);
  if (focusRegion && focusAttributes.length && !focused.isConnected) {
    const replacement = [...document.getElementById(focusRegion).querySelectorAll('button')].find(button => focusAttributes.every(([name, value]) => button.getAttribute(name) === value));
    if (replacement?.getClientRects().length) replacement.focus({ preventScroll: true });
  }
  markPresentationTarget();
}
function applyView(id, animate = true) {
  const scenario = scenarios.find(item => item.id === id);
  if (!scenario) throw new Error(`Unknown canonical view ${id}`);
  const previousMode = state.mode;
  if (!presentation?.active && scenario.kind === 'presentation' && previousMode === 'work' && !savedWork) savedWork = structuredClone({ ...state, time: world.time, camera: world.pose() });
  const workspace = scenario.workspace ?? (scenario.kind === 'animation' ? 'Shipments' : null);
  if (!workspace) throw new Error(`Canonical view ${id} has no supported workspace capability`);
  state.viewId = id; state.workspace = workspace; state.selectedId = scenario.selectedId ?? null; state.registerFilter = 'all';
  state.layer = scenario.layer ?? 'evidence'; state.time = scenario.time; state.focus = false;
  state.mode = scenario.kind === 'presentation' ? 'story' : 'work';
  state.chapter = scenario.presentation?.chapterId ?? state.chapter;
  state.timeline = scenario.mode ?? 'current'; state.paused = true;
  miniatures?.setPaused(false);
  emit('workspace.open', { workspaceId: state.workspace });
  if (state.mode === 'story') emit('story.chapter', { chapterId: state.chapter });
  world.setSelection(state.selectedId);
  if (scenario.camera) world.setPose(scenario.camera, animate);
  render({ resetTime: true });
  if (state.mode === 'story' && animate && !state.reducedMotion) {
    $('#story .story-content').animate([{ transform: 'translateY(8px)' }, { transform: 'translateY(0)' }], { duration: 340, easing: 'cubic-bezier(.2,.7,.3,1)' });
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
  world.setPose(restore.camera, false); world.setSelection(state.selectedId); render({ resetTime: true });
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
    case 'work': if (presentation?.active) presentation.exit(); else if (state.mode === 'story' || savedStory) exitStory(); break;
    case 'story': if (savedStory && !presentation?.active) enterStory(); else presentation.start(); break;
    case 'exit-story': exitStory(); break;
    case 'next': if (CHAPTERS.indexOf(state.chapter) < 4) chapter(CHAPTERS[CHAPTERS.indexOf(state.chapter) + 1]); break;
    case 'back': if (CHAPTERS.indexOf(state.chapter) > 0) chapter(CHAPTERS[CHAPTERS.indexOf(state.chapter) - 1]); break;
    case 'chapter': chapter(element.dataset.chapter); break;
    case 'inspect-story': inspectStory(); break;
    case 'focus': state.focus = !state.focus; render(); break;
    case 'register-mode': select(state.selectedId?.startsWith('installation-') ? entityContext(scene, state.selectedId).shipment.id : state.selectedId?.startsWith('port-') ? 'shipment-026' : 'port-sines'); break;
    case 'linked-shipment': {
      const linked = entityContext(scene, state.selectedId).linkedShipments;
      if (linked.length === 1) select(linked[0].id);
      else showDetail('Linked shipments / choose explicit context', linked.length ? linked.map(ship => `<p><button data-select="${ship.id}">${ship.displayId} / ${escape(ship.product)}</button></p>`).join('') : '<p>No linked shipment is supplied for this entity.</p>');
      break;
    }
    case 'show-atlas': applyView('world-approved-overview'); break;
    case 'motion':
      {
      const pose = world.transition?.to ?? world.pose();
      state.reducedMotion = !state.reducedMotion; world.pause(); state.paused = true;
      miniatures?.setPaused(false);
      world.setPose(pose, false); render(); break;
      }
    case 'pause': state.paused = !state.paused; world.lastRAF = null; render(); break;
    case 'current': case 'history':
      state.timeline = name; state.paused = true; state.time = 0;
      emit('timeline.mode', { mode: name, time: state.time }); render({ resetTime: true });
      if (name === 'history') announce('History shows the retained synthetic snapshot only. No historical tracking source is supplied.');
      break;
    case 'simulation':
      if (!world.available) { announce('Simulation cannot render: the 3D capability is unavailable. No vessel movement is being shown.'); break; }
      if (!world.canSimulate(state.selectedId)) { showDetail('Illustrative route unavailable', '<p>No complete illustrative maritime path is supplied for this selected context. No track or position is invented. Select a supported route or inspect the non-spatial shipment register.</p>'); break; }
      if (state.timeline === 'simulation') { state.paused = !state.paused; state.time = world.time; }
      else { state.timeline = 'simulation'; state.time = 0; state.paused = false; }
      clearTimeout(notificationTimer); $('#notification').hidden = true;
      world.lastRAF = null; emit('timeline.mode', { mode: 'simulation', time: state.time }); render({ resetTime: true }); break;
    case 'source':
      if (entityContext(scene, state.selectedId).shipment?.id !== 'shipment-026') {
        showDetail('Source unavailable / no document is invented', '<p>No retained supplier source or source revision is supplied for this selected entity. The SHP-026 exhibit is not proof for another shipment.</p>'); break;
      }
      emit('document.open', { documentId: 'document-demo-026', version: 1, page: 2 });
      if (element.dataset.sourceField && !['supplier', 'product', 'mass', 'origin', 'verifier'].includes(element.dataset.sourceField)) throw new Error('Unknown retained source field');
      showDetail('Retained source / version 1 / page 2', sourcePage(element.dataset.sourceField)); break;
    case 'trace':
      if (entityContext(scene, state.selectedId).shipment?.id !== 'shipment-026') {
        showDetail('Trace unavailable / no linked process is invented', '<p>The supplied DEMO-TRACE-026 belongs to SHP-026. No process trace is supplied for the selected shipment.</p>'); break;
      }
      emit('trace.open', { processId: 'DEMO-TRACE-026' }); applyView('technical-process-trace'); break;
    case 'compare':
      emit('scenario.compare', { baselineId: 'annual-baseline-hypothesis', scenarioId: 'scenario-finance-hypothesis' });
      showDetail('Same annual portfolio / comparison assumptions', assumptions() + '<p>No recalculation, purchase or approval is executed.</p>'); break;
    case 'finance-review':
      emit('review.request', { artifactId: 'scenario-finance-hypothesis', revision: 3, role: 'finance-reviewer' });
      showDetail('Finance review / preview not sent', '<p>Review requested as a typed UI intention only. No backend acknowledgment or approval is fabricated.</p><p>Finance review is not authorised declarant sign-off.</p>'); break;
    case 'evidence-request':
      if (entityContext(scene, state.selectedId).shipment?.id !== 'shipment-026') {
        showDetail('Review preview blocked / source revision unknown', '<p>A supplied versioned source is required for this review contract. No retained source revision is supplied for the selected shipment. No document identity, revision or successful request is fabricated.</p>'); break;
      }
      emit('review.request', { artifactId: 'document-demo-026', revision: 1, role: 'supplier-evidence-team' });
      showDetail('Evidence request / preview not sent', '<p>Owner: importer supplier-evidence team.</p><p>Request eligible verifier evidence for SHP-026. The actual route stays blocked; the default route needs domain review.</p>'); break;
    case 'filing-gate':
      emit('review.request', { artifactId: 'declaration-demo-2026', revision: 3, role: 'authorised-declarant' });
      showDetail('Filing denied / sign-off missing', '<p>Annual declaration 2026, exact draft revision 3. Sign-off is not granted.</p><p>Simulated connector. No submission executed. Receipt absent.</p>'); break;
    case 'tool-contract':
      emit('trace.open', { processId: 'DEMO-TRACE-026' });
      showDetail('Typed intent / not an executable tool command', '<pre class="trace-code">review.request\n{ artifactId: "declaration-demo-2026",\n  revision: 3,\n  role: "authorised-declarant" }\n\nBoundary: authorised sign-off on exact revision.\nOutcome: preview only / no receipt.</pre><p>Correlation: DEMO-TRACE-026 / retained source v1 / p.2.</p><p>Execution timestamp, retry key and backend acknowledgment: not supplied. This recorded UI intention is not a production tool execution.</p><p>Recovery: require exact-revision authority before filing; reconcile the receipt/idempotency state before any retry after an unknown outcome.</p>'); break;
    case 'recovery': {
      const recovery = RECOVERY_STATES.find(item => item.id === element.dataset.recovery);
      if (!recovery) throw new Error('Unknown recovery state');
      showDetail(`${escape(recovery.title)} / recovery boundary`, `<p><strong>${escape(recovery.text)}</strong></p><p>${escape(recovery.next)}</p><p>Illustrative state component, not a live backend result. Assigned reviewer, execution time and acknowledgment are not supplied.</p><p>No retry, source replacement, approval or receipt is executed by opening this plan.</p>`);
      break;
    }
    case 'customs-review':
      emit('review.request', { artifactId: 'declaration-demo-2026', revision: 3, role: 'customs-reconciler' });
      showDetail('Reconciliation review / preview not sent', '<p>Compare the preserved supplier and customs records before proposing a correction. Customs line values, source revision, discrepancy amount and assigned reviewer are not supplied.</p><p>No customs record is changed and no mismatch is cleared. A versioned source and domain review are required.</p>'); break;
    case 'correction': case 'impact-review':
      emit('review.request', { artifactId: 'document-demo-026', revision: 1, role: 'domain-reviewer' });
      showDetail('Audited change / preview only', '<p>Retain original v1 / page 2. Proposed correction requires review and a new immutable source revision. Nothing is overwritten.</p>'); break;
    case 'select-alert': select(element.dataset.entity); break;
    case 'close-dialog': dialog.close(); break;
    case 'legacy-chapter': emit('story.chapter', { chapterId: element.dataset.chapter }); $('#legacy-claim').textContent = ({ exposure: 'Annual hypothesis, not payable liability.', cause: 'Verifier evidence is missing.', repair: 'Preview evidence request; not sent.', value: 'EUR 6m / 15% conditional annual potential.', control: 'Finance review is not declarant sign-off.', trust: 'Source to version to calculation to approval to receipt.' })[element.dataset.chapter]; break;
    case 'inspector-overview': break;
    case 'help': showDetail('Explore Carbon Harbor', '<p>Drag or use Arrow keys on the atlas to orbit. Right-drag or Shift+Arrows to pan. Scroll or press + / - to zoom. Every map selection has a keyboard-accessible register equivalent.</p><p>Story uses Arrow keys, Space to pause and Escape to exit. Inspect context returns to the same fixtures.</p><p>All business actions are explicit view-only previews.</p>'); break;
    case 'account':
      if (business && state.mode === 'work') business.showAccount();
      else showDetail('Demo account / no production authority', '<p>Demo Iberia Imports / synthetic Lisbon importer.</p><p>The framework Story is view-only, not a business approval.</p>');
      break;
    case 'fx-level': {
      if (world.available) {
        world.requestFx(element.dataset.fx);
        action('settings');
        dialog.querySelector('[data-action="fx-level"][aria-pressed="true"]').focus();
      }
      break;
    }
    case 'settings': {
      const fx = world?.fx;
      const fxControl = world?.available && fx
        ? `<div class="settings-group"><p>3D graphics quality (active: <strong>${escape(fx.level)}</strong>${fx.pinned ? ' / pinned' : ' / auto'}).</p><div class="segmented">${[['auto', 'Auto'], ['high', 'High (AO + DOF)'], ['low', 'Low (AO)'], ['off', 'Direct (Off)']].map(([id, label]) => `<button data-action="fx-level" data-fx="${id}" aria-pressed="${fx.requested === id}">${label}</button>`).join('')}</div>${world.backend ? `<p class="qualifier">Renderer: ${escape(world.backend)}</p>` : ''}</div>`
        : '';
      showDetail('Presentation and accessibility', `<p>Motion ${state.reducedMotion ? 'reduced' : 'enabled'}.</p><button data-action="motion" aria-pressed="${state.reducedMotion}">${state.reducedMotion ? 'Enable illustrative motion' : 'Reduce motion'}</button>${fxControl}<p>Preferences apply only to this running demo. They do not change source data, approvals or the frozen evaluation contract.</p>`);
      break;
    }
    default: throw new Error(`Unknown control ${name}`);
  }
}
async function start() {
  const terrainDetail = loadTerrainDetail();
  const responses = await Promise.all(['scene.json', 'scenarios.json', 'land.json', 'terrain.bin', 'waterways.json'].map(async file => {
    const response = await fetch(`./data/${file}`);
    if (!response.ok) throw new Error(`Cannot load ${file}: HTTP ${response.status}`);
    return file === 'terrain.bin' ? response.arrayBuffer() : response.json();
  }));
  scene = validateScene(responses[0]); scenarios = responses[1];
  if (!Array.isArray(scenarios) || scenarios.length !== 20) throw new Error('Twenty canonical views are required');
  state = initialState(scene, scenarios); state.reducedMotion = preference.matches;
  spatialCallbacks = {
    select, reducedMotion: () => state.reducedMotion,
    presentationPaused: () => presentationMotionPaused,
    slideReveal: opacity => { $('#story').style.setProperty('--port-reveal', opacity); },
    storyTagsChanged: tags => placeStoryTags(tags),
    // Opaque UI over the 3D view; ambient animals only perform where the audience can see them.
    coverRects: () => {
      const opaque = (element, depth) => {
        if (!element.getClientRects().length || getComputedStyle(element).visibility === 'hidden') return [];
        const alpha = Number(getComputedStyle(element).backgroundColor.match(/[\d.]+/g)?.[3] ?? 1);
        const { left, top, right, bottom } = element.getBoundingClientRect();
        if (right - left < 2 || bottom - top < 2) return [];
        if (getComputedStyle(element).backgroundColor !== 'rgba(0, 0, 0, 0)' && alpha >= .5) return [{ left, top, right, bottom }];
        return depth ? [...element.children].flatMap(child => opaque(child, depth - 1)) : [];
      };
      // Slide cards nest deeper than product panels (chart scenes: content > visual > layout > column > card).
      return [['#workspace', 3], ['#inspector', 3], ['#register', 3], ['#story .presentation-content', 6], ['#presentation-backdrop-caption', 3]]
        .flatMap(([selector, depth]) => { const element = document.querySelector(selector); return element ? opaque(element, depth) : []; });
    },
    cameraChanged: pose => {
      state.camera = pose;
      if (!world?.transition) $('#camera-select').value = Object.entries(scene.cameraConventions.presets).find(([, expected]) => JSON.stringify(expected) === JSON.stringify(pose))?.[0] ?? '';
    },
    labelsChanged: (labels, simulation) => {
      const progress = $('#simulation-progress');
      progress.hidden = !simulation;
      const restarting = simulation && simulation.loopIndex > 0 && simulation.elapsed < 1.2;
      progress.classList.toggle('loop-restart', Boolean(restarting));
      if (simulation) {
        const text = `${restarting ? 'Restarted / ' : ''}Illustrative route: ${Math.round(simulation.progress * 100)}%`;
        if (progress.textContent !== text) progress.textContent = text;
      }
      const context = entityContext(scene, state.selectedId);
      const shipment = context.shipment ?? (context.linkedShipments.length === 1 ? context.linkedShipments[0] : null);
      const route = scene.routes.find(route => route.id === shipment?.routeId);
      const caption = $('#story-spatial-context'), storyLeader = $('#story-link-leader');
      const supplierPoint = labels.find(point => point.id === route?.from);
      const hasStoryContext = !presentation?.active && state.mode === 'story' && state.chapter === 'evidence' && supplierPoint?.visible && supplierPoint.bounds && shipment?.id === 'shipment-026';
      const harbor = app.dataset.storyHarbor === 'true';
      caption.hidden = harbor ? false : !hasStoryContext;
      storyLeader.hidden = harbor || !hasStoryContext;
      if (hasStoryContext && !harbor) {
        const rect = main.getBoundingClientRect();
        const large = rect.width >= 1200;
        const left = large ? rect.width * .56 : Math.min(rect.width - 284, Math.max(rect.width * .56, supplierPoint.bounds.right - rect.left + 20));
        const top = large ? Math.max(24, Math.min(rect.height * .43, rect.height - caption.offsetHeight - 24)) : Math.max(24, Math.min(rect.height - 160, supplierPoint.y - rect.top - 26));
        caption.style.left = `${left}px`; caption.style.top = `${top}px`;
        const line = storyLeader.querySelector('line');
        line.setAttribute('x1', supplierPoint.x - rect.left); line.setAttribute('y1', supplierPoint.y - rect.top);
        line.setAttribute('x2', left); line.setAttribute('y2', top + 26);
      }
      const container = $('#map-labels'), rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const leaders = $('#label-leaders'); leaders.replaceChildren();
      if (state.mode === 'work' && state.workspace === 'Installations' && !state.focus) {
        for (const item of container.querySelectorAll('button')) item.hidden = true;
        return;
      }
      const localRect = box => ({ left: box.left - rect.left, right: box.right - rect.left, top: box.top - rect.top, bottom: box.bottom - rect.top });
      const obstacles = ['#register', '#inspector', '#atlas-controls', '.floating-summary', '.installation-showcase', '#simulation-progress', '.presentation-content'].flatMap(selector =>
        [...document.querySelectorAll(selector)].filter(item => item.getClientRects().length).map(item => localRect(item.getBoundingClientRect())));
      obstacles.push(...labels.filter(point => point.visible && point.bounds).map(point => localRect(point.bounds)));
      if (simulation?.marker.bounds) obstacles.push(localRect(simulation.marker.bounds));
      const left = Math.max(18, $('#register').getClientRects().length ? $('#register').getBoundingClientRect().right - rect.left + 18 : 18);
      const right = Math.min(rect.width - 18, $('#inspector').getClientRects().length ? $('#inspector').getBoundingClientRect().left - rect.left - 18 : rect.width - 18);
      const labelById = new Map([...container.querySelectorAll('button')].map(item => [item.dataset.select, item]));
      const viewport = { width: rect.width, height: rect.height };
      const ordered = [...labels].sort((a, b) => Number([route?.from, route?.to].includes(b.id)) - Number([route?.from, route?.to].includes(a.id)));
      for (const point of ordered) {
        let item = labelById.get(point.id);
        if (!item) { item = document.createElement('button'); item.className = 'port-label'; item.dataset.select = point.id; item.textContent = point.name; container.append(item); }
        const anchor = { x: point.x - rect.left, y: point.y - rect.top };
        const outside = anchor.x < 0 || anchor.x > rect.width || anchor.y < 0 || anchor.y > rect.height || !point.visible;
        const endpoint = state.mode === 'work' && [route?.from, route?.to].includes(point.id);
        const text = `${endpoint ? point.id === route.from ? 'Origin / ' : 'Destination / ' : ''}${point.name}${endpoint && outside ? ' / off screen' : ''}`;
        if (item.textContent !== text) item.textContent = text;
        item.hidden = false;
        const size = { width: item.offsetWidth, height: item.offsetHeight };
        const edgeAnchor = { x: Math.max(left + size.width / 2, Math.min(right - size.width / 2, anchor.x)), y: Math.max(size.height + 36, Math.min(rect.height - 38, anchor.y)) };
        const anchors = endpoint ? [outside ? edgeAnchor : anchor, edgeAnchor,
          { x: (left + right) / 2, y: rect.height * .25 }, { x: (left + right) / 2, y: rect.height * .7 }] : [anchor];
        const placement = placeBadge(anchors, size, obstacles, viewport, 240);
        item.hidden = !placement || outside && !endpoint;
        if (item.hidden) continue;
        item.style.left = `${placement.left}px`; item.style.top = `${placement.top}px`;
        obstacles.push(placement);
        item.classList.toggle('edge-label', endpoint && outside);
        item.title = endpoint && outside ? `${point.name}: endpoint outside this camera. Its direction is shown without moving the geographic anchor. No live position is inferred.` : point.name;
        item.classList.toggle('selected', state.selectedId === point.id);
        item.setAttribute('aria-label', `Select ${point.name}`);
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', endpoint && outside ? edgeAnchor.x : anchor.x); line.setAttribute('y1', endpoint && outside ? edgeAnchor.y : anchor.y);
        const leaderAnchor = endpoint && outside ? edgeAnchor : anchor;
        line.setAttribute('x2', Math.max(placement.left, Math.min(placement.right, leaderAnchor.x)));
        line.setAttribute('y2', Math.max(placement.top, Math.min(placement.bottom, leaderAnchor.y)));
        line.classList.toggle('endpoint-leader', endpoint); leaders.append(line);
      }
    },
  };
  try {
    world = new SpatialViewport($('#world'), scene, responses[2], decodeTerrain(responses[3]), spatialCallbacks, responses[4], await terrainDetail);
  } catch (error) {
    if (!['THREE.WebGLRenderer: Error creating WebGL context.', 'THREE.WebGLRenderer: Error creating WebGL context with your selected attributes.'].includes(error.message)) throw error;
    console.warn(`Spatial capability unavailable: ${error.message}`);
    world = new UnavailableSpatialViewport($('#world'), scene, error.message);
    $('#camera-select').disabled = true; $('[data-action=focus]').disabled = true;
  }
  miniatures = new MiniatureViews(scene, world.metrics.portModels ?? [], world.available, error => {
    announce(`3D preview failed: ${error.message}`); console.error(error);
  }, () => world.visible && Boolean(world.transition || (!world.paused && !state.reducedMotion)));
  // Ambient animals are optional and load after start-up; a missing file only means no animals.
  if (world.available) fetch('./data/animals.bin').then(response => response.ok ? response.arrayBuffer() : null)
    .then(buffer => { if (!buffer) return; const baked = decodeAnimals(buffer); miniatures.setAnimals(baked); return world.setAnimals(baked); })
    .catch(error => console.warn(`Ambient animals unavailable: ${error.message}`));
  presentation = new PresentationSession({
    capture: () => ({ state: structuredClone({ ...state, time: world.time, camera: world.pose() }), selected: business?.selected ?? null }),
    restore: context => {
      clearPresentationTarget(); state = structuredClone(context.state);
      if (business) business.selected = context.selected;
      world.setPresentationFlight?.(null);
      world.setPose(state.camera, false); world.setSelection(state.selectedId); render({ resetTime: true });
    },
    navigate: showPresentationScene, isBusy: () => Boolean(business?.busy || business?.commercial?.busy),
  });
  listen(storyDesktop, 'change', () => render());
  listen(dialog, 'close', () => { if (business) business.dialogKind = null; render(); });
  $('#view-select').innerHTML = scenarios.map(item => `<option value="${item.id}">${escape(shortNames[item.id])}</option>`).join('');
  $('#camera-select').innerHTML = '<option value="" disabled>Custom camera</option>' + Object.keys(scene.cameraConventions.presets).map(id => `<option value="${id}">${id.replaceAll('-', ' ')}</option>`).join('');
  listen($('#entity-search'), 'submit', event => {
    event.preventDefault();
    const query = $('#search-input').value.trim().toLowerCase();
    if (business && state.mode === 'work') { business.search(query); return; }
    if (!query) { announce('Enter a shipment, supplier or port name.'); return; }
    const candidates = [...scene.ports.map(port => ({ id: port.id, label: `${port.name} / ${port.country}` })),
      ...scene.syntheticFixtures.shipments.map(ship => ({ id: ship.id, label: `${ship.displayId} / ${ship.product} / ${ship.supplier}` }))];
    const matches = candidates.filter(item => item.label.toLowerCase().includes(query));
    showDetail(`Search / ${matches.length} matches`, matches.length
      ? matches.map(item => `<p><button data-search-select="${escape(item.id)}">${escape(item.label)}</button></p>`).join('')
      : '<p>No match.</p>');
  });
  listen(app, 'click', event => {
    const element = event.target.closest('button,a.brand');
    if (!element || element.disabled) return;
    const start = performance.now();
    try {
      if (element.matches('a.brand')) { event.preventDefault(); if (presentation.active) presentation.exit(); applyView('world-approved-overview'); }
      else if (element.dataset.proofZoom) openProofLightbox(element.dataset.proofZoom, element.dataset.proofTitle ?? '');
      else if (element.dataset.presentation) presentationAction(element.dataset.presentation);
      else if (element.dataset.video) videoControl(element.dataset.video);
      else if (element.dataset.searchSelect) {
        dialog.close(); applyView('world-approved-overview'); select(element.dataset.searchSelect);
      }
      else if (element.dataset.select) { if (dialog.contains(element)) dialog.close(); select(element.dataset.select, event.detail === 0 ? 'keyboard' : 'control'); }
      else if (element.dataset.workspace) {
        openWorkspace(element.dataset.workspace);
      }
      else if (element.dataset.layer) { state.layer = element.dataset.layer; emit('layer.select', { layerId: state.layer }); render(); }
      else if (element.dataset.action) action(element.dataset.action, element);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const visibleAt = performance.now();
        inputLog.push({ type: 'click', action: element.dataset.action ?? element.dataset.select ?? element.dataset.workspace ?? element.dataset.layer, source: event.detail === 0 ? 'keyboard' : 'pointer', at: start, visibleAt, latency: visibleAt - start });
      }));
    } catch (error) { announce(`Control failed: ${error.message}`); console.error(error); }
  });
  listen($('#view-select'), 'change', event => applyView(event.target.value));
  listen(app, 'change', event => {
    if (event.target.matches('[data-presentation-picker]')) {
      try { presentation.go(event.target.value); }
      catch (error) { announce(`Presentation navigation failed: ${error.message}`); render(); }
      return;
    }
    if (!event.target.matches('[data-register-filter]')) return;
    if (!['all', 'planned', 'departed'].includes(event.target.value)) throw new Error('Unknown transport filter');
    state.registerFilter = event.target.value; render();
    app.querySelector('[data-register-filter]')?.focus({ preventScroll: true });
  });
  listen($('#camera-select'), 'change', event => {
    emit('camera.preset', { presetId: event.target.value });
    world.setPose(scene.cameraConventions.presets[event.target.value], true);
  });
  listen(document, 'keydown', event => {
    if (presentation.active) {
      if (dialog.open || event.altKey || event.ctrlKey || event.metaKey || event.target.closest('input,select,textarea,[contenteditable="true"]')) return;
      if (event.key === 'Escape' && closeProofLightbox()) { event.preventDefault(); return; }
      if (presentation.scene.kind === 'video') {
        if (event.code === 'Space') { event.preventDefault(); videoControl('toggle'); return; }
        if (event.key === 'r' || event.key === 'R') { event.preventDefault(); videoControl('replay'); return; }
        if (event.key === 'f' || event.key === 'F') { event.preventDefault(); videoControl('fullscreen'); return; }
      }
      const walkthroughLive = presentation.scene.kind === 'live' && presentationWalkthrough && Boolean(business?.snapshot);
      const direction = event.key === 'PageDown' || (presentation.scene.kind !== 'live' || walkthroughLive) && event.key === 'ArrowRight' ? 1
        : event.key === 'PageUp' || (presentation.scene.kind !== 'live' || walkthroughLive) && event.key === 'ArrowLeft' ? -1 : null;
      if (event.key !== 'Escape' && direction === null) return;
      event.preventDefault();
      try {
        if (event.key === 'Escape') presentation.exit();
        else if (direction === 1 && !walkthroughLive && ['unavailable', 'attention', 'pending', 'handoff'].includes(presentationResult().status)) {
          announce('This live step is not demonstrated. Use the explicit Skip live step control to continue without claiming success.');
        } else presentation.step(direction);
      } catch (error) { announce(`Presentation navigation failed: ${error.message}`); }
      return;
    }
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
  const updateSlideScale = () => document.documentElement.style.setProperty('--slide-scale', slideScale(innerWidth, innerHeight).toFixed(4));
  updateSlideScale(); listen(window, 'resize', updateSlideScale);
  window.cityFramework = {
    ready: true,
    getState: () => structuredClone({ ...state, time: world.time, camera: world.available ? world.pose() : null, renderer: world.backend,
      spatialAvailable: world.available, spatialFailure: world.reason ?? null,
      cameraTransition: world.transition ? { started: world.transition.started, target: world.transition.to } : null,
      simulationShipId: world.ship?.userData.entityId ?? null, ambientTime: world.ambient ?? null, ambientHeld: world.ambientHeld ?? null,
      presentationFlight: world.flight ? { id: world.flight.id, elapsed: world.flight.elapsed, settled: world.flight.settled, ambient: world.flight.ambient,
        base: world.flight.pose, paused: state.reducedMotion || spatialCallbacks.presentationPaused(), label: world.flight.label } : null,
      visibleRouteIds: world.visible && world.routes?.visible ? world.routes.children.filter(route => route.visible).map(route => route.userData.routeId) : [],
      rendererPixelRatio: world.renderer?.getPixelRatio() ?? null, renderCount: world.metrics.renderCount, rafActive: world.metrics.rafActive,
      listenerCount: world.metrics.listeners + listeners.length, rendererDisposed: world.metrics.rendererDisposed,
      geometryDisposed: world.metrics.geometryDisposed, materialDisposed: world.metrics.materialDisposed,
      disposed, triangles: world.renderer?.info.render.triangles ?? 0, intents, inputLog, worldMetrics: world.metrics, miniatures: miniatures.state() }),
    pause: () => { state.paused = true; world.pause(); world.holdAmbient?.(true); miniatures.setPaused(true); render(); },
    // Automation: jump the ambient clock (vessel voyages, animals) to inspect a moment deterministically.
    setAmbientTime: seconds => { if (!Number.isFinite(seconds) || seconds < 0) throw new Error('Ambient time must be a finite non-negative number'); world.ambient = seconds; world.resetAnimalChoices?.(); world.lastRAF = null; world.invalidate?.(); },
    dispose: () => { if (disposed) return; clearTimeout(notificationTimer); clearPresentationTarget(); business?.dispose(); for (const remove of listeners.splice(0)) remove(); miniatures.dispose(); world.dispose(); disposed = true; },
    validateIntent,
    loadScene: value => {
      const candidate = validateScene(value);
      if (JSON.stringify(candidate) !== JSON.stringify(scene)) throw new Error('This bound demo accepts only its canonical scene; a different scene requires a new application instance');
      world.setPose(candidate.cameraConventions.presets.overview, false); return { loaded: true, ports: candidate.ports.length };
    },
    projectEntity: id => {
      const port = scene.ports.find(item => item.id === id);
      if (!port) throw new Error('Entity has no spatial anchor');
      return world.project(world.portAnchor(id));
    },
    marker: () => world.project(world.ship.position.toArray()),
    capture: frame => {
      if (typeof frame.time !== 'number' || frame.time < 0 || !Number.isFinite(frame.time)) throw new Error('Capture needs deterministic simulation time');
      if (frame.scenarioId) applyView(frame.scenarioId, false);
      else applyView('world-approved-overview', false);
      // Deterministic frames show the resting harbour: ambient life is held at its zero pose.
      world.holdAmbient?.(true, true);
      state.selectedId = frame.selectedId ?? null; state.time = frame.time; state.paused = true;
      if (frame.kind === 'animation' || frame.scenarioId === 'route-simulation-keyframes') state.timeline = 'simulation';
      if (frame.camera) world.setPose(frame.camera, false);
      miniatures.capture(frame.time);
      world.setSelection(state.selectedId); render({ resetTime: true });
      world.updatePortDetail?.(true);
      for (const selector of ['#register', '#inspector', '#workspace', '#story']) $(selector).scrollTop = 0;
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    },
  };
  render(); app.setAttribute('aria-busy', 'false'); $('#loading').hidden = true;
  const requested = new URLSearchParams(location.search).get('view');
  if (requested) applyView(requested, false);
  if (document.querySelector('meta[name="cbam-api"]')) {
    business = new Business({ render, notify: announce, detail: (title, content) => {
      $('#detail-content').innerHTML = `<div class="eyebrow">Retained state</div><h2>${title}</h2>${content}`;
      dialog.showModal();
    }, state: () => state, select: id => {
      const linked = scene.syntheticFixtures.shipments.find(item => item.displayId === id);
      state.selectedId = linked?.id ?? null; world.setSelection(state.selectedId); render();
    } });
    window.carbonHarborBusiness = { snapshot: () => structuredClone(business.snapshot), growth: () => structuredClone(business.growth?.snapshot ?? null),
      role: () => business.role, busy: () => business.busy, feedback: () => structuredClone(business.feedback ?? null), refresh: () => business.refresh(),
      guide: () => presentation?.active && presentation.scene.kind === 'live' ? structuredClone(presentationResult()) : null };
    business.onReset = () => { restartGuide = Boolean(presentation?.active); };
    try { await business.init(); } catch (error) { business.fail(error); }
  }
}
start().catch(error => {
  $('#failure').hidden = false; $('#failure').textContent = `Carbon Harbor could not start: ${error.message}. No successful fallback is shown.`;
  app.hidden = true; console.error(error);
});
