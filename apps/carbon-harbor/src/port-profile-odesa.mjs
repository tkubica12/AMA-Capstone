// Original illustrative massing; an open southeast corner separates the three-tower
// grain court from Sines' four-station chain without moving fixed transfer sockets.
export const PORT_PROFILE = Object.freeze({
  schemaVersion: 2,
  portId: 'port-odesa',
  kind: 'bulk',
  identity: 'Illustrative tall three-tower grain elbow in cool masonry and steel',
  palette: Object.freeze({
    wall: '#b2bcc0',
    roof: '#64747c',
    metal: '#75858d',
    accent: '#807d74',
  }),
  bulk: Object.freeze({
    // Front-west → rear-west → rear-east leaves the southeast forecourt open.
    siloHeights: Object.freeze([1.10, 1.18, 1.18]),
    // Highest cap is 1.845; the platform center retains .025 clearance.
    galleryY: 1.87,
    westOfficeHeight: .38,
    eastOfficeHeight: .28,
    layout: Object.freeze({
      silos: Object.freeze([
        Object.freeze([-.92, -.12]),
        Object.freeze([-.92, -.65]),
        // The wider east column clears the fixed rear road light and its arm.
        Object.freeze([-.18, -.65]),
      ]),
      // The full west eave clears the nearest .225-radius shell by over .05.
      officeZ: Object.freeze([.44, -.38]),
    }),
  }),
});
