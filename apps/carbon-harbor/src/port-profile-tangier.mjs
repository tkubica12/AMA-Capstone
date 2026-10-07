// Illustrative composition, not surveyed Tangier architecture. Four staggered
// western columns face an eastern pair across a clear operational aisle.
// Keep the outer freight below shed eaves; only the western gantry bay rises.
export const PORT_PROFILE = Object.freeze({
  schemaVersion: 2,
  portId: 'port-tangier',
  kind: 'container',
  identity: 'Illustrative stepped loading sheds behind asymmetric freight banks and closely paired cranes',
  palette: Object.freeze({
    wall: '#b5b2a4',
    roof: '#6b7b7c',
    metal: '#53686d',
    accent: '#957d60',
  }),
  container: Object.freeze({
    // The rear row descends toward the unchanged eastern lighthouse.
    siloHeights: Object.freeze([.84, .72, .66]),
    stackHeights: Object.freeze([2, 3, 2, 2, 2, 2]),
    stackColors: Object.freeze(['#426f7c', '#b07a49', '#426f7c', '#c3bba4', '#b07a49', '#c3bba4']),
    buildingId: 'port-tangier',
    layout: Object.freeze({
      stacks: Object.freeze([
        Object.freeze([-1.30, .14]),
        Object.freeze([-.80, .16]),
        Object.freeze([-.35, .14]),
        Object.freeze([-.02, .16]),
        Object.freeze([.65, .14]),
        Object.freeze([1.10, .16]),
      ]),
      // Columns clear the reused gantry feet, inclined legs and running strips.
      craneXs: Object.freeze([-.80, .65]),
    }),
  }),
});
