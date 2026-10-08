const freeze = value => {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
};

/**
 * Original diagrammatic size/context, never surveyed port footprints or capacity.
 * localScale multiplies the existing port placement scale about its geographic
 * anchor. Scale the complete quay/berth/loader assembly together, not equipment
 * subgroups: all attachment sockets and waterline calculations remain coherent.
 * Consumer integration: replace portModel's local placement with
 * {...placement, scale: placement.scale * portSpatialProfile(port.id).localScale}
 * before any geometry/waterline work, including bulkLoader's hatch calculation.
 * Transform terminalGround's returned Group with scale=localScale and
 * position.y=.055*(1-localScale), matching the retained port origin Y=.055.
 * Keep source coordinates, placement anchors, rotations, routes and scene data.
 * The retained preview envelopes deliberately do not auto-fit these smaller sites.
 */
export const PORT_SPATIAL_PROFILES = freeze({
  'port-sines': {
    schemaVersion: 1, portId: 'port-sines', localScale: .90,
    terrain: 'atlantic-headland', groundColor: '#727463',
    identity: 'Illustrative long Atlantic works behind a low, asymmetric coastal headland',
    warehouses: [{ x: -1.95, z: -2.35, width: 1.10, depth: .82, height: .34 }],
  },
  'port-barcelona': {
    schemaVersion: 1, portId: 'port-barcelona', localScale: 1,
    terrain: 'coastal-plain-and-western-hills', groundColor: '#7d8069',
    identity: 'Illustrative extended transit campus on a broad coastal plain below western hills',
    warehouses: [{ x: -1.70, z: -2.35, width: 2.12, depth: 1.02, height: .44 }],
  },
  'port-tangier': {
    schemaVersion: 1, portId: 'port-tangier', localScale: .78,
    terrain: 'strait-ridge-and-cove', groundColor: '#827c67',
    identity: 'Illustrative compact one-gantry terminal below a steep, divided strait ridge',
    warehouses: [{ x: -1.65, z: -2.32, width: 1.25, depth: .84, height: .30 }],
  },
  'port-odesa': {
    schemaVersion: 1, portId: 'port-odesa', localScale: .94,
    terrain: 'low-coastal-bluff', groundColor: '#818577',
    identity: 'Illustrative three-tower grain elbow with an eastern warehouse wing and perpendicular inland access',
    warehouses: [
      { x: 2.52, z: -1.88, width: 1.46, depth: .70, height: .34 },
      { x: 1.19, z: -2.60, width: 1.04, depth: .56, height: .25 },
    ],
  },
  'port-ain-sokhna': {
    schemaVersion: 1, portId: 'port-ain-sokhna', localScale: .96,
    terrain: 'arid-escarpment-and-wadis', groundColor: '#978167',
    identity: 'Illustrative broad mineral campus below an arid escarpment cut by broad wadis',
    warehouses: [
      { x: -1.65, z: -2.35, width: 1.74, depth: .98, height: .30 },
      { x: 1.60, z: -2.35, width: 2.02, depth: .98, height: .26 },
    ],
  },
});

export function portSpatialProfile(portId) {
  if (typeof portId !== 'string' || !Object.hasOwn(PORT_SPATIAL_PROFILES, portId))
    throw new TypeError('Unknown port spatial profile');
  return PORT_SPATIAL_PROFILES[portId];
}
