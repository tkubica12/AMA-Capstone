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
