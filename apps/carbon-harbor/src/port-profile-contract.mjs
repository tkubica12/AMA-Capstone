const KINDS = Object.freeze({
  'port-sines': 'bulk', 'port-odesa': 'bulk', 'port-ain-sokhna': 'bulk',
  'port-barcelona': 'container', 'port-tangier': 'container',
});
function fields(value, expected, label) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype ||
      Reflect.ownKeys(value).length !== expected.length || !expected.every(key => {
        const property = Object.getOwnPropertyDescriptor(value, key);
        return property?.enumerable && Object.hasOwn(property, 'value');
      }))
    throw new TypeError(`${label} must contain exactly ${expected.join(', ')}`);
  if (!Object.isFrozen(value)) throw new TypeError(`${label} must be immutable`);
}
function range(value, min, max, label) {
  if (!Number.isFinite(value) || value < min || value > max)
    throw new RangeError(`${label} must be within [${min}, ${max}]`);
}
function values(array, length, check, label) {
  if (!Array.isArray(array) || Object.getPrototypeOf(array) !== Array.prototype ||
      array.length !== length || Reflect.ownKeys(array).length !== length + 1 || !Object.isFrozen(array))
    throw new TypeError(`${label} must be an immutable array of ${length} values`);
  for (let index = 0; index < length; index++) {
    const property = Object.getOwnPropertyDescriptor(array, index);
    if (!property?.enumerable || !Object.hasOwn(property, 'value'))
      throw new TypeError(`${label} must contain only dense plain values`);
    check(property.value, `${label}[${index}]`, index);
  }
}
function color(value, label) {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))
    throw new TypeError(`${label} must be a six-digit hex color`);
}
function positions(array, length, xBounds, zBounds, label) {
  values(array, length, (point, pointLabel) => {
    values(point, 2, (coordinate, coordinateLabel, axis) => {
      const [min, max] = axis === 0 ? xBounds : zBounds;
      range(coordinate, min, max, coordinateLabel);
    }, pointLabel);
  }, label);
}
function bulkLayout(layout, count) {
  fields(layout, ['silos', 'officeZ'], 'Bulk layout');
  positions(layout.silos, count, [-.95, .70], [-.65, -.12], 'Silo positions');
  for (let index = 0; index < count; index++) for (let other = 0; other < index; other++) {
    const [x, z] = layout.silos[index], [otherX, otherZ] = layout.silos[other];
    if ((x - otherX) ** 2 + (z - otherZ) ** 2 + 1e-12 < .50 ** 2)
      throw new RangeError('Silo centers require at least .50 separation');
  }
  values(layout.officeZ, 2, (value, label) => range(value, -.38, .46, label), 'Office Z');
  range(layout.officeZ[0], .26, .46, 'West office Z');
  range(layout.officeZ[1], -.38, -.25, 'East office Z');
}
function containerLayout(layout, count = 6, variable = false) {
  fields(layout, ['stacks', 'craneXs'], 'Container layout');
  positions(layout.stacks, count, [-1.30, 1.10], [-.32, .16], 'Stack positions');
  for (let index = 0; index < count; index++) for (let other = 0; other < index; other++) {
    const [x, z] = layout.stacks[index], [otherX, otherZ] = layout.stacks[other];
    if (Math.abs(x - otherX) + 1e-12 < .29 && Math.abs(z - otherZ) + 1e-12 < .42)
      throw new RangeError('Stack footprints require at least .06 clearance');
  }
  const cranes = variable && Array.isArray(layout.craneXs) ? layout.craneXs.length : 2;
  if (cranes !== 1 && cranes !== 2) throw new RangeError('Container layout requires one or two cranes');
  values(layout.craneXs, cranes, (value, label) => range(value, -1.10, 1.10, label), 'Crane X');
  if (cranes === 2 && layout.craneXs[1] - layout.craneXs[0] + 1e-12 < 1.35)
    throw new RangeError('Crane X positions must be ordered with at least 1.35 separation');
}
export function validatePortProfile(profile) {
  const portId = profile && Object.getOwnPropertyDescriptor(profile, 'portId');
  if (!portId || !Object.hasOwn(portId, 'value') || typeof portId.value !== 'string' ||
      !Object.hasOwn(KINDS, portId.value)) throw new TypeError('Unknown port profile');
  const kind = KINDS[portId.value];
  fields(profile, ['schemaVersion', 'portId', 'kind', 'identity', 'palette', kind], 'Port profile');
  if (![1, 2, 3].includes(profile.schemaVersion) || (profile.schemaVersion === 3 && kind !== 'container') ||
      profile.kind !== kind || typeof profile.identity !== 'string' || !profile.identity.trim())
    throw new TypeError('Invalid port profile version, kind or identity');
  fields(profile.palette, ['wall', 'roof', 'metal', 'accent'], 'Port palette');
  for (const [key, value] of Object.entries(profile.palette)) color(value, key);
  if (kind === 'bulk') {
    const bulk = profile.bulk;
    fields(bulk, ['siloHeights', 'galleryY', 'westOfficeHeight', 'eastOfficeHeight',
      ...(profile.schemaVersion === 2 ? ['layout'] : [])], 'Bulk profile');
    const count = profile.schemaVersion === 2 && Array.isArray(bulk.siloHeights) ? bulk.siloHeights.length : 4;
    if (count !== 3 && count !== 4) throw new RangeError('Bulk layout requires three or four silos');
    values(bulk.siloHeights, count, (value, label) => range(value, .65, 1.19, label), 'Silo heights');
    range(bulk.galleryY, 1.5, 1.87, 'Gallery height');
    if (bulk.galleryY + 1e-12 < .58 + Math.max(...bulk.siloHeights) + .085 + .015)
      throw new RangeError('Gallery must sit above the tallest silo cap');
    range(bulk.westOfficeHeight, .28, .4, 'West office height');
    range(bulk.eastOfficeHeight, .22, .29, 'East office height');
    if (profile.schemaVersion === 2) bulkLayout(bulk.layout, count);
  } else {
    const yard = profile.container;
    fields(yard, ['siloHeights', 'stackHeights', 'stackColors', 'buildingId',
      ...(profile.schemaVersion >= 2 ? ['layout'] : [])], 'Container profile');
    const variable = profile.schemaVersion === 3;
    const silos = variable && Array.isArray(yard.siloHeights) ? yard.siloHeights.length : 3;
    const stacks = variable && Array.isArray(yard.stackHeights) ? yard.stackHeights.length : 6;
    if (silos < 1 || silos > 3) throw new RangeError('Container layout requires one to three auxiliary silos');
    if (stacks < 4 || stacks > 6) throw new RangeError('Container layout requires four to six stack columns');
    values(yard.siloHeights, silos, (value, label) => range(value, .65, 1.085, label), 'Silo heights');
    values(yard.stackHeights, stacks, (value, label) => {
      range(value, 1, 3, label);
      if (!Number.isInteger(value)) throw new TypeError(`${label} must be an integer`);
    }, 'Stack heights');
    values(yard.stackColors, stacks, color, 'Stack colors');
    if (yard.buildingId !== profile.portId) throw new TypeError('Port buildings must retain their own identity');
    if (profile.schemaVersion >= 2) containerLayout(yard.layout, stacks, variable);
  }
  return profile;
}
