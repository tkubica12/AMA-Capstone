export const WATER_LEVEL = 0;
export const VESSEL_DRAFT = .14;
export const VESSEL_BEVEL = .055;
export const VESSEL_MODEL_SCALE = [.7, .78, 1];
export const VESSEL_MODEL_LIFT = VESSEL_DRAFT * (1 - VESSEL_MODEL_SCALE[1]);
export const VESSEL_BOOTSTRIPE_Y = .12;
// Shared ship-local working frame. Only the detailed model raises its dry deck; x/z positions are never changed.
export const VESSEL_DETAIL_DECK_RISE = .13;
const workingFrame = rise => Object.freeze({
  rise, deckY: .298 + rise, receivingHatch: Object.freeze([0, .364 + rise, -.03]), mooringY: .35 + rise
});
const COARSE_FRAME = workingFrame(0), DETAILED_FRAME = workingFrame(VESSEL_DETAIL_DECK_RISE);
export const vesselWorkingFrame = detail => detail ? DETAILED_FRAME : COARSE_FRAME;
export const VESSEL_RECEIVING_HATCH = [...COARSE_FRAME.receivingHatch];
export const VESSEL_BOUNDS = { left: -.43, right: .43, stern: -1, bow: 1.35 };

const freeze = value => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

// Dimensionless illustrations, not surveyed ships or tonnage/capacity estimates.
export const VESSEL_PROFILES = freeze({
  'geared-bulker': {
    id: 'geared-bulker', label: 'Geared bulk-carrier illustration', scale: [1, 1, 1], iconAzimuth: -.9,
    hatches: [{ z: -.27, length: .2 }, { z: -.03, length: .2 }, { z: .21, length: .2 }, { z: .45, length: .2 }],
    cranes: [[1, -.15], [-1, -.15], [1, .33], [-1, .33]],
    structure: { accommodationScale: [1, 1, 1], accommodationTiers: 3, funnels: 'single-oval',
      mast: 'fore-and-aft', bowRun: 1, bowBeam: 1, sternRun: 1 },
  },
  'twin-crane-trader': {
    id: 'twin-crane-trader', label: 'Twin-crane trader illustration', scale: [.86, .94, .79], iconAzimuth: .95,
    hatches: [{ z: -.27, length: .2 }, { z: -.03, length: .2 }, { z: .38, length: .36, coamingHeight: .115 }],
    cranes: [[1, -.15], [-1, .23]],
    structure: { accommodationScale: [.94, .72, 1.18], accommodationTiers: 3, funnels: 'twin-oval',
      mast: 'portal', bowRun: .8, bowBeam: .88, sternRun: .9 },
  },
  'short-sea-coaster': {
    id: 'short-sea-coaster', label: 'Gearless short-sea illustration', scale: [.7, .83, .6], iconAzimuth: -1.35,
    hatches: [{ z: -.03, length: .42 }, { z: .45, length: .36, coamingHeight: .135 }],
    cranes: [],
    structure: { accommodationScale: [1.04, .64, 1.15], accommodationTiers: 2, funnels: 'offset-box',
      mast: 'radar-stub', bowRun: .62, bowBeam: 1.06, sternRun: .96 },
  },
});
export const DEFAULT_VESSEL_PROFILE = 'geared-bulker';
export const SHIPMENT_VESSEL_PROFILES = Object.freeze({
  'shipment-026': 'geared-bulker',
  'shipment-031': 'twin-crane-trader',
  'shipment-034': 'short-sea-coaster',
});
// Sines uses a stable representative from one of its two links, never an inferred live occupant.
export const PORT_VESSEL_PROFILES = Object.freeze({
  'port-sines': 'twin-crane-trader',
  'port-barcelona': 'geared-bulker',
  'port-tangier': 'twin-crane-trader',
  'port-odesa': 'short-sea-coaster',
  'port-ain-sokhna': 'geared-bulker',
});
export const VESSEL_ILLUSTRATION_QUALIFICATION =
  'Illustrative vessel family; dimensions and deck arrangement do not establish a surveyed vessel, cargo capacity or live position.';

export function vesselProfile(id = DEFAULT_VESSEL_PROFILE) {
  if (!Object.hasOwn(VESSEL_PROFILES, id)) throw new RangeError(`Unknown vessel illustration profile ${id}`);
  return VESSEL_PROFILES[id];
}

export function vesselProfileForShipment(shipmentId) {
  if (!Object.hasOwn(SHIPMENT_VESSEL_PROFILES, shipmentId)) throw new RangeError(`Unmapped shipment illustration ${shipmentId}`);
  return vesselProfile(SHIPMENT_VESSEL_PROFILES[shipmentId]);
}
export function vesselProfileForPort(portId) {
  if (!Object.hasOwn(PORT_VESSEL_PROFILES, portId)) throw new RangeError(`Unmapped port illustration ${portId}`);
  return vesselProfile(PORT_VESSEL_PROFILES[portId]);
}

const PROFILE_CONTRACTS = new Map();
export function vesselProfileContract(id = DEFAULT_VESSEL_PROFILE) {
  const profile = vesselProfile(id);
  if (!PROFILE_CONTRACTS.has(id)) {
    const scale = VESSEL_MODEL_SCALE.map((value, axis) => value * profile.scale[axis]);
    const lift = VESSEL_DRAFT * (1 - scale[1]);
    const localToModel = ([x, y, z]) => [x * scale[0], y * scale[1] + lift, z * scale[2]];
    const frame = vesselWorkingFrame(true);
    const receivingHatchIndex = profile.hatches.findIndex(hatch => hatch.z === frame.receivingHatch[2]);
    const receivingLengthScale = profile.hatches[receivingHatchIndex].length / .2;
    PROFILE_CONTRACTS.set(id, freeze({
      profileId: id, illustrative: true, qualification: VESSEL_ILLUSTRATION_QUALIFICATION,
      detail: true, modelScale: scale, modelLift: lift,
      // Placement offset stays compatible; actual submerged keel depth varies with profile height.
      placementDraft: VESSEL_DRAFT, waterlineLocalY: VESSEL_DRAFT,
      submergedDepth: (.045 + VESSEL_DRAFT) * scale[1],
      bounds: {
        left: VESSEL_BOUNDS.left * profile.scale[0], right: VESSEL_BOUNDS.right * profile.scale[0],
        stern: VESSEL_BOUNDS.stern * profile.scale[2], bow: VESSEL_BOUNDS.bow * profile.scale[2],
      },
      // Conservative detailed-model bounds, before the outer model is placed at -placementDraft.
      modelBounds: {
        min: [-.28 * profile.scale[0], VESSEL_DRAFT - (.045 + VESSEL_DRAFT) * scale[1], -.96 * profile.scale[2]],
        max: [.28 * profile.scale[0], VESSEL_DRAFT + (.89 - VESSEL_DRAFT) * profile.scale[1], 1.32 * profile.scale[2]],
      },
      attachments: {
        receivingHatchLocal: frame.receivingHatch,
        receivingHatchModel: localToModel(frame.receivingHatch),
        moorings: [-1, 1].flatMap(side => [['forward', .83], ['aft', -.76]].map(([end, z]) => {
          const local = [side * .255, frame.mooringY, z];
          return { id: `${side < 0 ? 'port' : 'starboard'}-${end}`, local, model: localToModel(local) };
        })),
      },
      loading: {
        receivingHatchIndex, receivingLengthScale,
        closedHatchCount: profile.hatches.length - 1,
        // Hold center and vertical discharge ray stay fixed; a longer hatch extends its true deck opening.
        clearApertureLocal: {
          x: [-.19, .19],
          z: [frame.receivingHatch[2] - .077 * receivingLengthScale, frame.receivingHatch[2] + .077 * receivingLengthScale],
        },
      },
    }));
  }
  return PROFILE_CONTRACTS.get(id);
}

// Same water-level-relative box for all shipment previews: do not independently normalize their sizes.
export const VESSEL_PREVIEW_ENVELOPE = freeze({ min: [-.28, -.145, -.96], max: [.28, .75, 1.32] });

export function vesselOutline() {
  const points = [[-.26, -.9], [.26, -.9], [.34, .58]];
  const quadratic = (a, b, c) => {
    for (let step = 1; step <= 16; step++) {
      const t = step / 16, u = 1 - t;
      points.push([u * u * a[0] + 2 * u * t * b[0] + t * t * c[0],
        u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]);
    }
  };
  quadratic([.34, .58], [.25, 1.1], [0, 1.25]);
  quadratic([0, 1.25], [-.25, 1.1], [-.34, .58]);
  return points;
}

export function vesselFootprint(rotation, berth) {
  const { left, right, stern, bow } = VESSEL_BOUNDS, points = [];
  for (let row = 0; row <= 12; row++) for (let column = 0; column <= 6; column++) {
    const x = left + (right - left) * column / 6, z = stern + (bow - stern) * row / 12;
    points.push([berth[0] + Math.cos(rotation) * x + Math.sin(rotation) * z,
      berth[1] - Math.sin(rotation) * x + Math.cos(rotation) * z]);
  }
  return points;
}

export function clearsQuays(rotation, berth) {
  const { left, right, stern, bow } = VESSEL_BOUNDS;
  const hull = [[left, stern], [right, stern], [right, bow], [left, bow]].map(([x, z]) =>
    [berth[0] + Math.cos(rotation) * x + Math.sin(rotation) * z,
      berth[1] - Math.sin(rotation) * x + Math.cos(rotation) * z]);
  const quays = [[-1.8, 1.8, -.925, .925], [-1.55, 1.55, .92, 1.5]];
  const axes = [[1, 0], [0, 1], [Math.cos(rotation), -Math.sin(rotation)], [Math.sin(rotation), Math.cos(rotation)]];
  return quays.every(([x0, x1, z0, z1]) => {
    const quay = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    return axes.some(([x, z]) => {
      const a = hull.map(point => point[0] * x + point[1] * z), b = quay.map(point => point[0] * x + point[1] * z);
      return Math.max(...a) + .05 < Math.min(...b) || Math.max(...b) + .05 < Math.min(...a);
    });
  });
}
