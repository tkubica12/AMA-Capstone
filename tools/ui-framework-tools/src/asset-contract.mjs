const isId = value => typeof value === 'string' && /^[a-z][a-z0-9-]*$/.test(value);
const isVector = value => Array.isArray(value) && value.length === 3 &&
  [0, 1, 2].every(axis => Number.isFinite(value[axis]));
const isCap = value => Number.isSafeInteger(value) && value >= 0;

function requireValue(condition, path, message) {
  if (!condition) throw new Error(`${path}: ${message}`);
}

function shape(value, keys, path) {
  requireValue(value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)),
  path, `expected fields ${keys.join(', ')}`);
}

// Declarative validity only: does not measure geometry, rendered cost or visual quality.
export function validateAssetContract(input) {
  shape(input, ['schemaVersion', 'nodes'], 'contract');
  requireValue(input.schemaVersion === 1, 'contract.schemaVersion', 'expected 1');
  requireValue(Array.isArray(input.nodes) && input.nodes.length > 0, 'contract.nodes', 'expected nonempty array');
  const nodes = new Map();
  for (const [index, node] of input.nodes.entries()) {
    const path = `nodes[${index}]`;
    shape(node, ['id', 'version', 'kind', 'dependencies', 'bounds', 'attachments', 'lods'], path);
    requireValue(isId(node.id), `${path}.id`, 'expected lowercase hyphenated ID');
    requireValue(!nodes.has(node.id), `${path}.id`, `duplicate ID ${node.id}`);
    requireValue(Number.isSafeInteger(node.version) && node.version > 0, `${path}.version`, 'expected positive safe integer');
    requireValue(['asset', 'assembly', 'site'].includes(node.kind), `${path}.kind`, 'expected asset, assembly or site');
    requireValue(Array.isArray(node.dependencies), `${path}.dependencies`, 'expected array');
    requireValue(new Set(node.dependencies).size === node.dependencies.length, `${path}.dependencies`, 'duplicate dependency');
    for (const id of node.dependencies) requireValue(isId(id), `${path}.dependencies`, 'expected IDs');
    shape(node.bounds, ['min', 'max'], `${path}.bounds`);
    const { min, max } = node.bounds;
    requireValue(isVector(min) && isVector(max) && min.every((value, axis) => value < max[axis]),
      `${path}.bounds`, 'expected finite xyz min < max on every axis');
    requireValue(Array.isArray(node.attachments), `${path}.attachments`, 'expected array');
    const names = new Set();
    for (const attachment of node.attachments) {
      shape(attachment, ['name', 'position'], `${path}.attachments`);
      requireValue(isId(attachment.name) && !names.has(attachment.name),
        `${path}.attachments`, 'expected unique attachment names');
      requireValue(isVector(attachment.position) &&
        attachment.position.every((value, axis) => value >= min[axis] && value <= max[axis]),
      `${path}.attachments.${attachment.name}`, 'expected finite xyz position within inclusive local bounds');
      names.add(attachment.name);
    }
    requireValue(Array.isArray(node.lods) && node.lods.length > 0, `${path}.lods`, 'expected nonempty array');
    const lodIds = new Set();
    let end = 0;
    for (const lod of node.lods) {
      shape(lod, ['id', 'minPixels', 'maxPixels', 'caps'], `${path}.lods`);
      requireValue(isId(lod.id) && !lodIds.has(lod.id), `${path}.lods`, 'expected unique LOD IDs');
      requireValue(Number.isFinite(lod.minPixels) && Number.isFinite(lod.maxPixels) &&
        lod.minPixels === end && lod.maxPixels > lod.minPixels,
      `${path}.lods.${lod.id}`, 'expected finite contiguous [minPixels, maxPixels) bands starting at zero');
      shape(lod.caps, ['triangles', 'drawCalls'], `${path}.lods.${lod.id}.caps`);
      requireValue(isCap(lod.caps.triangles) && isCap(lod.caps.drawCalls),
        `${path}.lods.${lod.id}.caps`, 'expected nonnegative safe integer caps');
      lodIds.add(lod.id);
      end = lod.maxPixels;
    }
    nodes.set(node.id, node);
  }
  const pending = new Map(), dependents = new Map();
  for (const node of nodes.values()) {
    pending.set(node.id, node.dependencies.length);
    for (const dependency of node.dependencies) {
      requireValue(nodes.has(dependency), `nodes.${node.id}.dependencies`, `missing ID ${dependency}`);
      if (!dependents.has(dependency)) dependents.set(dependency, []);
      dependents.get(dependency).push(node.id);
    }
  }
  const order = [...nodes.keys()].filter(id => pending.get(id) === 0);
  for (let index = 0; index < order.length; index++) {
    for (const id of dependents.get(order[index]) ?? []) {
      pending.set(id, pending.get(id) - 1);
      if (pending.get(id) === 0) order.push(id);
    }
  }
  requireValue(order.length === nodes.size, 'contract.dependencies', 'cycle detected');
  return order;
}
