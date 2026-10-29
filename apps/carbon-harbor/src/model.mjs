export const WORKSPACES = ['World', 'Shipments', 'Installations', 'Documents', 'Trade', 'Evidence', 'Finance', 'Alerts', 'Insights', 'Declarations', 'Growth', 'Commercial'];
export const CHAPTERS = ['stakes', 'evidence', 'value', 'control', 'decision'];
export const ROLES = ['Supplier Data', 'Emissions Calculation', 'Customs Reconciliation', 'Certificate Strategy', 'Declaration Filing'];
const fields = {
  'workspace.open': ['workspaceId'], 'entity.select': ['entityId', 'source'],
  'camera.preset': ['presetId'], 'layer.select': ['layerId'],
  'document.open': ['documentId', 'version', 'page'],
  'scenario.compare': ['baselineId', 'scenarioId'], 'review.request': ['artifactId', 'revision', 'role'],
  'timeline.mode': ['mode', 'time'], 'story.chapter': ['chapterId'], 'trace.open': ['processId'],
};
export function validateIntent(name, payload) {
  if (!Object.hasOwn(fields, name) || !payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Unknown intent or invalid payload');
  if (Object.keys(payload).length !== fields[name].length || fields[name].some(key => !Object.hasOwn(payload, key))) throw new Error(`Invalid ${name} payload fields`);
  for (const [key, value] of Object.entries(payload)) {
    if (['version', 'page', 'revision', 'time'].includes(key)) {
      if (!Number.isFinite(value) || value < 0 || (key !== 'time' && (!Number.isInteger(value) || value < 1))) throw new Error(`Invalid ${key}`);
    } else if (typeof value !== 'string' || !value.trim() || value.length > 120) throw new Error(`Invalid ${key}`);
  }
  if (name === 'workspace.open' && !WORKSPACES.includes(payload.workspaceId)) throw new Error('Invalid workspaceId');
  if (name === 'layer.select' && !['trade', 'evidence', 'finance'].includes(payload.layerId)) throw new Error('Invalid layerId');
  if (name === 'timeline.mode' && !['current', 'history', 'simulation'].includes(payload.mode)) throw new Error('Invalid timeline mode');
  if (name === 'story.chapter' && ![...CHAPTERS, 'exposure', 'cause', 'repair', 'trust'].includes(payload.chapterId)) throw new Error('Invalid chapterId');
  if (name === 'entity.select' && !['control', 'keyboard', 'raycast'].includes(payload.source)) throw new Error('Invalid selection source');
  return { name, payload: structuredClone(payload), boundary: 'view-only-intent-no-business-execution' };
}
export function validateScene(value) {
  if (!value || value.schemaVersion !== 1 || !Array.isArray(value.ports) || value.ports.length < 1 ||
      !value.syntheticFixtures || !Array.isArray(value.syntheticFixtures.shipments) ||
      !value.cameraConventions?.presets || !Array.isArray(value.routes) || !Array.isArray(value.routeWaypoints)) throw new Error('Invalid scene schema');
  const ids = new Set();
  for (const port of value.ports) {
    if (typeof port.id !== 'string' || ids.has(port.id) || typeof port.name !== 'string' ||
        !Array.isArray(port.position) || port.position.length !== 3 || !port.position.every(Number.isFinite)) throw new Error('Invalid or duplicate port');
    ids.add(port.id);
  }
  for (const preset of Object.values(value.cameraConventions.presets)) {
    if (!Array.isArray(preset.position) || !Array.isArray(preset.target) || preset.position.length !== 3 || preset.target.length !== 3 ||
        ![...preset.position, ...preset.target, preset.zoom].every(Number.isFinite) || preset.zoom <= 0) throw new Error('Invalid camera preset');
  }
  for (const route of value.routes) {
    if (!ids.has(route.from) || !ids.has(route.to) || !Array.isArray(route.via) ||
        route.via.some(id => !value.routeWaypoints.some(point => point.id === id))) throw new Error('Invalid route endpoints');
  }
  return structuredClone(value);
}
export function initialState(scene, scenarios) {
  return {
    viewId: 'world-approved-overview', workspace: 'World', selectedId: 'shipment-026', layer: 'trade',
    mode: 'work', chapter: 'stakes', timeline: 'current', time: 0, paused: true, reducedMotion: false, registerFilter: 'all',
    camera: structuredClone(scene.cameraConventions.presets.overview), focus: false,
    availableViews: scenarios.map(item => item.id), businessExecutions: 0,
  };
}
export const formatMass = value => `${new Intl.NumberFormat('en-GB').format(value)} t`;
export const money = value => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(value);
export function entityContext(scene, id) {
  const fixtures = scene.syntheticFixtures;
  const shipment = fixtures.shipments.find(item => item.id === id || item.installationId === id || item.vesselId === id) ??
    (id === 'document-demo-026' || fixtures.evidencePath.nodes.some(item => item.id === id) ? fixtures.shipments[0] : null);
  const port = scene.ports.find(item => item.id === id);
  const linkedShipments = port ? fixtures.shipments.filter(ship => scene.routes.some(route => route.id === ship.routeId && [route.from, route.to].includes(port.id))) : [];
  return { shipment, port, linkedShipments };
}
export function scenarioForWorkspace(scenarios, workspace) {
  return scenarios.find(item => item.workspace === workspace && !['presentation', 'story', 'accessible'].includes(item.kind));
}
