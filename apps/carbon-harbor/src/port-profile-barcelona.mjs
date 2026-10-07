// Original illustrative composition, not a surveyed Barcelona terminal.
// Mirrored three-column banks leave a .39-wide central aisle. The wider outer
// pitches clear the paired crane feet; alternating 2/3 tiers restore freight
// silhouette without recoloring or moving the hall and auxiliary silos.
export const PORT_PROFILE = Object.freeze({
  schemaVersion: 2,
  portId: 'port-barcelona',
  kind: 'container',
  identity: 'Illustrative Barcelona twin-bank stepped transit yard',
  palette: Object.freeze({
    wall: '#b8b6aa',
    roof: '#6b7c82',
    metal: '#4e626c',
    accent: '#9b8064',
  }),
  container: Object.freeze({
    siloHeights: Object.freeze([.65, .65, .65]),
    stackHeights: Object.freeze([2, 3, 2, 3, 2, 3]),
    stackColors: Object.freeze(['#687c82', '#899592', '#687c82', '#899592', '#687c82', '#899592']),
    buildingId: 'port-barcelona',
    layout: Object.freeze({
      stacks: Object.freeze([
        Object.freeze([-1.08, .08]),
        Object.freeze([-.62, .08]),
        Object.freeze([-.31, .08]),
        Object.freeze([.31, .08]),
        Object.freeze([.62, .08]),
        Object.freeze([1.08, .08]),
      ]),
      craneXs: Object.freeze([-1.08, 1.08]),
    }),
  }),
});
