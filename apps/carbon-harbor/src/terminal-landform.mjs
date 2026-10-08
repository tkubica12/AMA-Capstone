import { portSpatialProfile } from './port-profile-spatial.mjs';

export const TERMINAL_LANDFORM_VERSION = 'terminal-port-context-v4';

const WIDTH = 40, DEPTH = 30, COLUMNS = 120, ROWS = 90;
const smoothstep = (value, low, high) => {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

function optionsFor(THREE, options) {
  for (const name of ['PlaneGeometry', 'Float32BufferAttribute'])
    if (typeof THREE?.[name] !== 'function') throw new TypeError(`terminalLandform requires THREE.${name}.`);
  if (!options || typeof options !== 'object' || Array.isArray(options) ||
      Reflect.ownKeys(options).some(key => !['dry', 'noise', 'districtShore', 'districtGrade', 'portId'].includes(key)))
    throw new TypeError('terminalLandform requires only dry, noise, districtShore, districtGrade and optional portId.');
  const captured = {
    dry: options.dry, noise: options.noise,
    districtShore: options.districtShore, districtGrade: options.districtGrade,
    portId: options.portId,
  };
  if (captured.portId !== undefined) {
    portSpatialProfile(captured.portId);
    if (captured.dry !== (captured.portId === 'port-ain-sokhna'))
      throw new TypeError('terminalLandform dry must match the selected port climate.');
  }
  if (typeof captured.dry !== 'boolean') throw new TypeError('terminalLandform dry must be boolean.');
  for (const name of ['noise', 'districtShore', 'districtGrade'])
    if (typeof captured[name] !== 'function') throw new TypeError(`terminalLandform requires ${name}.`);
  return captured;
}

function unitNoise(noise, x, z) {
  const value = noise(x, z);
  if (!Number.isFinite(value) || value < 0 || value > 1)
    throw new RangeError('terminalLandform noise must return a finite value in [0, 1].');
  return value;
}

// x, crest z, relief. Saddles connect the summits; the two chains are staggered,
// not parallel full-width walls. At the fixed .32-elevation Story camera the
// rear chain and far edge, not the near foothills, determine most of the skyline.
const SPINES = [
  [[-20, -15.2, 1.2], [-15, -12.4, 1.58], [-10.5, -14.7, .78],
    [-5, -11.4, 1.64], [0, -13.6, .88], [5, -11.8, 1.59],
    [10, -15.2, .82], [15, -14.2, 1.61], [20, -17.2, 1.15]],
  [[-20, -26.5, .92], [-14, -29.1, 1.62], [-8, -25.2, .74],
    [-2, -28.8, 1.65], [4, -24.7, .83], [10, -28.9, 1.63],
    [15, -25.5, .78], [20, -28.5, 1.45]],
];

function spineAt(points, x) {
  let index = 0;
  while (index < points.length - 2 && x > points[index + 1][0]) index++;
  const a = points[index], b = points[index + 1];
  const t = smoothstep(x, a[0], b[0]);
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function flank(distance, frontWidth, backWidth) {
  const q = Math.min(1, Math.abs(distance) / (distance > 0 ? frontWidth : backWidth));
  return (1 - q * q) ** 2;
}

function inlandHeight(x, z) {
  const [crest, height] = spineAt(SPINES[0], x);
  const [rearCrest, rearHeight] = spineAt(SPINES[1], x);
  const main = height * flank(z - crest, 4.4, 6.8);
  const rear = rearHeight * flank(z - rearCrest, 5.8, 6.4);
  // Broad descending noses join the main chain, leaving drainage valleys between
  // them. Their summits are lower and closer than the primary ridge, not noise.
  let foothills = 0;
  for (const [center, reach, skew] of [[-15, 3.2, -.3], [-5, 3.3, .4], [5, 3.5, -.65], [15, 3.1, .3]]) {
    const summit = spineAt(SPINES[0], center);
    const across = x - center - (z - summit[0]) * skew;
    const nose = flank(across, 3.1, 3.1) * flank(z - summit[0] - reach, 3.4, 4.5);
    foothills = Math.max(foothills, nose * summit[1] * .58);
  }
  // Smooth union avoids artificial knife-edge joins and keeps outcrop sampling
  // bounded on the unchanged indexed grid; separated summits keep the height cap.
  const relief = Math.pow(main ** 8 + rear ** 8 + foothills ** 8, 1 / 8);
  const inland = smoothstep(-z, 4.3, 8.4);
  return .11 + inland * (.055 + relief);
}

const gaussian = (value, width) => Math.exp(-((value / width) ** 2));

function portHeight(portId, x, z) {
  const inland = smoothstep(-z, 4.3, 7.5);
  let relief;
  switch (portId) {
    case 'port-sines': {
      const headland = .70 * gaussian(x + 8, 12) * flank(z + 13 + x * .13, 6.5, 11);
      const lowEast = .25 * gaussian(x - 12, 9) * flank(z + 20, 9, 12);
      relief = .06 + headland + lowEast;
      break;
    }
    case 'port-barcelona': {
      const hills = 1.24 * gaussian(x + 13, 8) * flank(z + 16 - x * .17, 6, 12);
      const hinterland = .34 * smoothstep(-z, 13, 26) * (.5 + .5 * gaussian(x - 10, 12));
      relief = .035 + hills + hinterland;
      break;
    }
    case 'port-tangier': {
      const crest = -13 + x * .23 + 1.2 * Math.sin(x * .18);
      const saddle = 1 - .57 * gaussian(x - 1.5 + (z + 13) * .18, 3.2);
      const near = 1.60 * flank(z - crest, 4.7, 8.2) * saddle;
      const rear = 1.02 * flank(z + 26 - x * .1, 6, 8) * (.8 + .2 * gaussian(x - 9, 7));
      relief = .045 + Math.max(near, rear);
      break;
    }
    case 'port-odesa': {
      const bluff = .34 * smoothstep(-z, 5.1, 8.2);
      const drainage = .15 * gaussian(x - 5 - (z + 10) * .3, 3.5);
      relief = .03 + bluff + .08 * smoothstep(-z, 15, 29) - drainage * smoothstep(-z, 6, 10);
      const access = (1 - smoothstep(Math.abs(x), 1, 1.8)) * (1 - smoothstep(-z, 9.5, 11.5));
      relief *= 1 - access;
      break;
    }
    case 'port-ain-sokhna': {
      // Recover the connected, overlapping ranges visible in the reviewed
      // baseline, rather than a rising plateau with detached polygonal outcrops.
      // Actual district pad/corridor grading remains the final operation.
      return inlandHeight(x, z);
    }
    default: return inlandHeight(x, z);
  }
  return .11 + inland * relief;
}

function portShore(portId, x) {
  // Preserve every working-quay/apron connection; only the outer coast bends.
  const outside = smoothstep(Math.abs(x), 3.8, 6.5);
  let offset = 0;
  if (portId === 'port-sines') offset = .82 * gaussian(x + 8, 4.8) - .62 * gaussian(x + 17, 5.3);
  if (portId === 'port-barcelona') offset = .28 * gaussian(x + 9, 5) - .5 * smoothstep(x, 5, 17);
  if (portId === 'port-tangier') offset = .65 * gaussian(x + 8, 5) - 1.6 * gaussian(x - 11, 6);
  if (portId === 'port-odesa') offset = .14 * Math.sin(x * .14) - .26 * gaussian(x - 12, 6);
  return -.6 + outside * offset;
}

/**
 * One owned indexed plane for an illustrative local backdrop, not surveyed terrain.
 * Keep the consumer's Float32 grid and diagonals; optional portId selects a broad
 * local coast/relief composition. Omitted portId retains the earlier spine shape.
 * All industrial contact corridors stay flat. Authored relief precedes finish;
 * noise only colors it. No synthetic local relief enters regional geographic data.
 * The fixed Story camera looks down across the shallow local plane: foreground
 * noses and staggered rear summits must vary in both height and depth to overlap.
 * District callbacks are evaluated before allocating any THREE resources;
 * the exact caller's grading is the last height operation in the dry climate.
 * Feed this finalized geometry, never inlandHeight, to createTerminalGroundSampler.
 */
export function terminalLandform(THREE, options) {
  const { dry, noise, districtShore, districtGrade, portId } = optionsFor(THREE, options);
  const count = (COLUMNS + 1) * (ROWS + 1);
  const points = new Float32Array(count * 3), colors = new Float32Array(count * 3);
  for (let row = 0; row <= ROWS; row++) {
    const originalZ = Math.fround(row * (DEPTH / ROWS) - DEPTH / 2) - 15.6;
    for (let column = 0; column <= COLUMNS; column++) {
      const x = Math.fround(column * (WIDTH / COLUMNS) - WIDTH / 2);
      const shore = dry ? districtShore(x) : portId ? portShore(portId, x) : -.6;
      if (!Number.isFinite(shore)) throw new RangeError('terminalLandform districtShore must return a finite height.');
      const z = originalZ + (dry || portId ? (shore + .6) * smoothstep(originalZ, dry ? -3.1 : -5.5, -.6) : 0);
      const elevation = z >= -4.3 ? .11 : portHeight(portId, x, z);
      if (!Number.isFinite(elevation) || elevation < .11 || elevation > 1.85)
        throw new RangeError('terminalLandform elevation must stay within [.11, 1.85].');
      const y = dry ? districtGrade(x, z, elevation) : elevation;
      if (!Number.isFinite(y) || Math.fround(y) < Math.fround(.11) || Math.fround(y) > Math.fround(1.85))
        throw new RangeError('terminalLandform districtGrade must return a height within [.11, 1.85].');
      const tone = .88 + .19 * unitNoise(noise, x * .3, z * .3);
      const index = row * (COLUMNS + 1) + column, offset = index * 3;
      points.set([x, y, z], offset); colors.fill(tone, offset, offset + 3);
      if (!Number.isFinite(points[offset + 2]) ||
          (row && points[offset + 2] <= points[(index - COLUMNS - 1) * 3 + 2]))
        throw new RangeError('terminalLandform districtShore must preserve finite, ordered grid rows.');
    }
  }
  const geometry = new THREE.PlaneGeometry(WIDTH, DEPTH, COLUMNS, ROWS);
  try {
    geometry.rotateX(-Math.PI / 2);
    geometry.attributes.position.array.set(points);
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    geometry.userData.assetFamily = 'terminal-landform';
    geometry.userData.version = TERMINAL_LANDFORM_VERSION;
    geometry.userData.illustrative = true;
    if (portId) geometry.userData.localContext = {
      portId, terrain: portSpatialProfile(portId).terrain, qualification: 'Illustrative local backdrop, not surveyed terrain',
    };
    return geometry;
  } catch (error) {
    try { geometry.dispose(); } catch { /* Keep the original construction error. */ }
    throw error;
  }
}
