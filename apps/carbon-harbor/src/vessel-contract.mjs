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
