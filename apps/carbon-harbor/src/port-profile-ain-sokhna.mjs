// Illustrative local massing only; quay, loader and collector interfaces remain fixed.
export const PORT_PROFILE = Object.freeze({
  schemaVersion: 2,
  portId: 'port-ain-sokhna',
  kind: 'bulk',
  identity: 'Illustrative pale dry-climate bulk court: three linked silos in a compact shallow chevron, mineral roofs and light steel.',
  palette: Object.freeze({
    wall: '#ddd8c9',
    roof: '#a9a69b',
    metal: '#9b9e98',
    accent: '#a98c67',
  }),
  bulk: Object.freeze({
    siloHeights: Object.freeze([.99, 1.04, .99]),
    galleryY: 1.755,
    westOfficeHeight: .30,
    eastOfficeHeight: .23,
    layout: Object.freeze({
      silos: Object.freeze([
        Object.freeze([-.70, -.52]),
        Object.freeze([-.15, -.48]),
        Object.freeze([.40, -.52]),
      ]),
      officeZ: Object.freeze([.38, -.30]),
    }),
  }),
});
