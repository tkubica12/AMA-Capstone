/**
 * Illustrative composition, not a surveyed Sines terminal.
 * Four separate west-to-east stations alternate rear/front in one long chain,
 * descending toward the low eastern castle context, not a compact paired group.
 * The .22–.24 stagger opens hopper views; .53 X gaps leave direct collector
 * feeders clear of neighboring supports. Front centers stop at Z -.35 so
 * their ladders stay behind the fixed collector's rear chord.
 * Shells start at Y .58; their .085 caps peak at 1.705. The gallery center
 * leaves .045 above that peak (.0275 below its existing .035-thick deck).
 * All dimensions are port-local. Layout moves existing assemblies only;
 * geometry, berth and fixed transfer interfaces remain consumer-owned.
 * These data establish design intent, not rendered visual success.
 */
export const PORT_PROFILE = Object.freeze({
  schemaVersion: 2,
  portId: 'port-sines',
  kind: 'bulk',
  identity: 'Illustrative Atlantic stepped works',
  palette: Object.freeze({
    wall: '#c6c7bd',
    roof: '#263f4a',
    metal: '#536b76',
    accent: '#b18046',
  }),
  bulk: Object.freeze({
    siloHeights: Object.freeze([1.04, .96, .88, .80]),
    galleryY: 1.75,
    westOfficeHeight: .34,
    eastOfficeHeight: .25,
    layout: Object.freeze({
      silos: Object.freeze([
        Object.freeze([-.92, -.59]),
        Object.freeze([-.39, -.35]),
        Object.freeze([.14, -.57]),
        Object.freeze([.67, -.35]),
      ]),
      officeZ: Object.freeze([.35, -.30]),
    }),
  }),
});
