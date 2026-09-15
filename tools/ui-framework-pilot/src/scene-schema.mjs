const canonicalTypes = Object.freeze({ 'harbor-beacon': 'lighthouse', 'arched-bridge': 'bridge', 'glass-conservatory': 'dome' });
export function normalizeScene(input) {
  if (!input || typeof input !== 'object') throw new Error('Scene must be an object');
  if (!Array.isArray(input.entities)) return structuredClone(input);
  if (input.schemaVersion !== 1 || input.upAxis !== 'Y' || !Number.isInteger(input.seed)) throw new Error('Unsupported canonical scene schema');
  if (!input.platform?.bounds?.x || !input.platform?.bounds?.z || !Number.isFinite(input.platform.landHeight) || !Number.isFinite(input.platform.waterHeight)) throw new Error('Canonical platform bounds/heights required');
  for (const axis of ['x', 'z']) {
    const bounds = input.platform.bounds[axis];
    if (bounds.length !== 2 || !bounds.every(Number.isFinite) || bounds[0] >= bounds[1] || bounds[1] - bounds[0] > 100) throw new Error('Invalid canonical platform bounds');
  }
  if (!['x', 'z'].every(axis => input.platform.bounds[axis].every((n, i) => n === { x: [-14, 14], z: [-10, 10] }[axis][i]))) throw new Error('The midnight-model profile currently requires bounds x[-14,14], z[-10,10]; choose another explicit geometry adapter for other bounds');
  if (!input.entities.every(entity => ['city', 'landmark'].includes(entity.kind) && entity.position?.length === 3 && entity.position.every(Number.isFinite))) throw new Error('Invalid canonical entity');
  const cities = input.entities.filter(entity => entity.kind === 'city').map(entity => {
    if (!Number.isInteger(entity.buildingBudget) || entity.buildingBudget < 0 || entity.buildingBudget > 10) throw new Error('The midnight profile has 0-10 distinct building slots per city; expand the geometry adapter before raising its budget');
    return { ...entity, position: [entity.position[0], entity.position[2]], elevation: entity.position[1], palette: 'midnight', size: [9, 8], description: 'City' };
  });
  const landmarks = input.entities.filter(entity => entity.kind === 'landmark').map(entity => {
    const type = entity.geometryType ?? canonicalTypes[entity.id];
    if (!['lighthouse', 'bridge', 'dome'].includes(type)) throw new Error(`Declare a supported geometryType for landmark ${entity.id}`);
    return { ...entity, position: [entity.position[0], entity.position[2]], elevation: entity.position[1], type, description: { lighthouse: 'Harbor beacon', bridge: 'Arched bridge', dome: 'Glass conservatory' }[type] };
  });
  if (cities.length !== 3 || landmarks.length !== 3 || !['lighthouse', 'bridge', 'dome'].every(type => landmarks.filter(item => item.type === type).length === 1)) throw new Error('The midnight profile requires three cities and exactly one beacon, bridge and dome');
  const overview = input.cameraConventions?.overviewPosition;
  if (overview?.length !== 3 || !overview.every(Number.isFinite)) throw new Error('Canonical overview camera is required');
  if (!Array.isArray(input.routes) || !input.routes.every(route => ['road', 'water'].includes(route.kind) && route.points?.length >= 2 && route.points.every(point => point.length === 3 && point.every(Number.isFinite)))) throw new Error('Invalid canonical routes');
  const beacon = landmarks.find(landmark => landmark.type === 'lighthouse');
  const bridge = landmarks.find(landmark => landmark.type === 'bridge');
  const cameraPresets = input.cameraPresets ?? {
    overview: { position: overview, target: input.cameraConventions.target ?? [0, 0, 0], zoom: 1 },
    angle: { position: [-26, 22, -28], target: [0, 0, 0], zoom: 1 },
    detail: { position: [-17, 10, 17], target: [beacon?.position[0] ?? -9, 1, beacon?.position[1] ?? 5], zoom: 1.8 },
  };
  const routes = input.routes.map((route, index) => {
    let points3 = structuredClone(route.points);
    // Presentation adapter: retain canonical X/Z path, lift only its bridge approach/deck.
    if (route.kind === 'road' && bridge) {
      const z = bridge.position[1], deckY = bridge.elevation + 1.32, span = 4.5;
      points3 = points3.flatMap((point, i) => {
        const next = points3[i + 1];
        if (next && Math.abs(point[2] - z) < .01 && Math.abs(next[2] - z) < .01 && point[0] < -span && next[0] > span) {
          return [point, [-span, deckY, z], [span, deckY, z]];
        }
        return [point];
      });
    }
    return { ...route, points3, points: points3.map(point => [point[0], point[2]]), color: '#59cfff', markerColor: '#ffbc61', duration: route.duration ?? 18 + index * 5, from: cities[0]?.id, to: cities.at(-1)?.id };
  });
  return { schemaVersion: 1, id: input.id ?? 'harborlight', title: input.title ?? 'Harborlight', seed: input.seed, presentation: 'midnight-model', platform: structuredClone(input.platform), cities, landmarks, routes, cameraPresets, canonical: structuredClone(input) };
}

export function normalizeScenarios(input) {
  let result;
  if (Array.isArray(input)) {
    const picking = input.filter(item => item?.kind === 'picking');
    if (picking.length !== 1) throw new Error('Canonical scenarios require exactly one explicit kind:picking entry; camera-only arrays are not interaction evidence');
    result = {
      schemaVersion: 1,
      pickEntityIds: structuredClone(picking[0].entityIds),
      heldOut: input.filter(item => item?.kind === 'held-out').map(item => ({ id: item.id, steps: structuredClone(item.steps) })),
      frames: input.filter(item => item?.camera && item.kind !== 'held-out'),
    };
  } else result = structuredClone(input);
  if (result?.schemaVersion !== 1 || !Array.isArray(result.pickEntityIds) || result.pickEntityIds.length < 3 ||
    !result.pickEntityIds.every(id => typeof id === 'string' && /^[a-z0-9-]+$/.test(id)) ||
    new Set(result.pickEntityIds).size !== result.pickEntityIds.length) throw new Error('Scenarios require at least three distinct explicit pointer-selection entity IDs');
  if (!Array.isArray(result.heldOut) || !result.heldOut.length || new Set(result.heldOut.map(item => item.id)).size !== result.heldOut.length) throw new Error('Scenarios require uniquely identified explicit held-out paths');
  for (const scenario of result.heldOut) {
    if (!/^[a-z0-9-]+$/.test(scenario.id) || !Array.isArray(scenario.steps) || !scenario.steps.length ||
      !scenario.steps.every(step => ['camera', 'orbit', 'pan', 'zoom', 'pick'].includes(step.action))) throw new Error('Held-out paths accept only fixed declarative camera/orbit/pan/zoom/pick actions');
  }
  return result;
}
