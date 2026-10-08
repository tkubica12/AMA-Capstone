// Illustrative compact terminal, not surveyed Tangier architecture. One western
// gantry and four freight columns leave an open eastern apron by the lighthouse.
// The second high column occupies the old eastern gantry bay, now without a crane.
export const PORT_PROFILE = Object.freeze({
  schemaVersion: 3,
  portId: 'port-tangier',
  kind: 'container',
  identity: 'Illustrative compact stepped loading sheds, one western gantry and an open eastern apron',
  palette: Object.freeze({
    wall: '#b5b2a4',
    roof: '#6b7b7c',
    metal: '#53686d',
    accent: '#957d60',
  }),
  container: Object.freeze({
    siloHeights: Object.freeze([.84, .66]),
    stackHeights: Object.freeze([2, 3, 2, 3]),
    stackColors: Object.freeze(['#426f7c', '#b07a49', '#426f7c', '#c3bba4']),
    buildingId: 'port-tangier',
    layout: Object.freeze({
      stacks: Object.freeze([
        Object.freeze([-1.30, .14]),
        Object.freeze([-.80, .16]),
        Object.freeze([-.35, .14]),
        Object.freeze([.65, .14]),
      ]),
      // Columns clear the reused gantry feet, inclined legs and running strips.
      craneXs: Object.freeze([-.80]),
    }),
  }),
});
