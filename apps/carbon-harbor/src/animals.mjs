/**
 * Ambient animals (assetFamily `animals-v1`): small procedural, skinned quadrupeds typical
 * of each Carbon Harbor port. Every body is sculpted from code: bone-attached signed-distance
 * primitives are smoothly blended, polygonised (surface nets), simplified (quadric edge
 * collapse) and skinned by primitive influence, so one seamless closed skin covers torso,
 * limbs, head, ears and tail. Coat patterns are vertex colour plus a procedural fur shader
 * (bind-space noise bump, curls, tabby stripes); no photographs, sprites or imported meshes.
 *
 * Units are metres with real proportions; origin on the ground at the centre of support;
 * the animal faces +Z with +Y up (+X is its left). `poseAnimal` drives a lateral-sequence
 * walk (camel: pace) with analytically planted feet, a species rest pose, head look-at and
 * deterministic micro-motion. Results are cached per species/detail; every `createAnimal`
 * owns fresh GPU resources that `disposeAnimal` releases.
 */

const FAMILY = 'animals-v1';
const TAU = Math.PI * 2, DEG = Math.PI / 180;

const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze); Object.freeze(value);
  }
  return value;
};

export const ANIMAL_SPECIES = deepFreeze({
  'portuguese-water-dog': { label: 'Portuguese Water Dog', port: 'port-sines', heightMetres: .52, lengthMetres: .87,
    strideMetres: .66, walkSpeed: 1.1, gait: 'lateral-walk', rest: 'sit' },
  'ginger-cat': { label: 'Ginger tabby cat', port: 'port-odesa', heightMetres: .25, lengthMetres: .46,
    strideMetres: .3, walkSpeed: .6, gait: 'lateral-walk', rest: 'sit' },
  'barbary-macaque': { label: 'Barbary macaque', port: 'port-tangier', heightMetres: .42, lengthMetres: .58,
    strideMetres: .5, walkSpeed: .75, gait: 'lateral-walk', rest: 'sit' },
  'brown-bear': { label: 'Young Pyrenean brown bear', port: 'port-barcelona', heightMetres: .75, lengthMetres: 1.33,
    strideMetres: 1, walkSpeed: 1.05, gait: 'lateral-walk', rest: 'sit' },
  'dromedary': { label: 'Dromedary camel', port: 'port-ain-sokhna', heightMetres: 1.85, lengthMetres: 2.6,
    strideMetres: 2, walkSpeed: 1.3, gait: 'pace', rest: 'stand' },
});

// ---------------------------------------------------------------------------------------------
// Small numeric helpers (plain arrays; no THREE needed for asset synthesis)
// ---------------------------------------------------------------------------------------------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const vadd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vsub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vscale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vlen = a => Math.hypot(a[0], a[1], a[2]);
const vnorm = a => { const l = vlen(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vlerp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

function hash3(x, y, z) {
  let h = (Math.imul(x | 0, 0x8da6b343) ^ Math.imul(y | 0, 0xd8163841) ^ Math.imul(z | 0, 0xcb1ab31f)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const n = (a, b, c) => hash3(ix + a, iy + b, iz + c);
  return mix(mix(mix(n(0, 0, 0), n(1, 0, 0), ux), mix(n(0, 1, 0), n(1, 1, 0), ux), uy),
    mix(mix(n(0, 0, 1), n(1, 0, 1), ux), mix(n(0, 1, 1), n(1, 1, 1), ux), uy), uz);
}
// Distance (in cell units) to the nearest jittered feature point: round clumps for curly coats.
function cellular(p, cell) {
  const x = p[0] / cell, y = p[1] / cell, z = p[2] / cell, ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let best = 9;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    const cx = ix + dx, cy = iy + dy, cz = iz + dz;
    const fx = cx + .1 + .8 * hash3(cx, cy, cz) - x, fy = cy + .1 + .8 * hash3(cy + 31, cz, cx) - y, fz = cz + .1 + .8 * hash3(cz + 57, cx, cy) - z;
    best = Math.min(best, fx * fx + fy * fy + fz * fz);
  }
  return Math.sqrt(best);
}
const fbm = (p, f) => .6 * noise3(p[0] * f, p[1] * f, p[2] * f) + .4 * noise3(p[0] * f * 2.13 + 5.1, p[1] * f * 2.13 + 1.7, p[2] * f * 2.13 + 9.3);

const srgbToLinear = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const HEX_CACHE = new Map();
const HEX = hex => {
  if (!HEX_CACHE.has(hex)) HEX_CACHE.set(hex, Object.freeze([0, 2, 4].map(i => srgbToLinear(parseInt(hex.slice(1 + i, 3 + i), 16) / 255))));
  return HEX_CACHE.get(hex);
};
const mixc = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// ---------------------------------------------------------------------------------------------
// Signed-distance primitives (bind pose, metres). Ellipsoids and round cones, smooth-unioned.
// ---------------------------------------------------------------------------------------------
function basis(dir, up = [0, 1, 0]) {
  const Z = vnorm(dir); let X = vcross(up, Z);
  if (vlen(X) < 1e-6) X = vcross([1, 0, 0], Z);
  X = vnorm(X); return [X, vcross(Z, X), Z];
}

function makeEllipsoid(c, r, o) {
  const [X, Y, Z] = o.dir ? basis(o.dir, o.up) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const e = Math.max(...r) + (o.k ?? 0);
  return { kind: 0, c, r, X, Y, Z, rmin: Math.min(...r), k: o.k ?? 0, bone: o.bone, tag: o.tag ?? 'body', sub: !!o.sub,
    tau: o.tau, aabb: [c[0] - e, c[1] - e, c[2] - e, c[0] + e, c[1] + e, c[2] + e] };
}

function makeCone(a, b, ra, rb, o) {
  const ba = vsub(b, a), l2 = vdot(ba, ba), rr = ra - rb;
  if (Math.sqrt(l2) <= Math.abs(rr) + 1e-6) throw new RangeError('Degenerate animal round cone');
  let fn = null, ff = 1;
  if (o.flat) {
    const axis = vnorm(ba), n = o.flat.slice(0, 3);
    fn = vnorm(vsub(n, vscale(axis, vdot(n, axis)))); ff = o.flat[3];
  }
  const e = Math.max(ra, rb) * Math.max(1, ff) + (o.k ?? 0);
  return { kind: 1, a, b, ba, l2, rr, a2: l2 - rr * rr, il2: 1 / l2, ra, rb, fn, ff, fscale: Math.min(1, ff),
    k: o.k ?? 0, bone: o.bone, tag: o.tag ?? 'body', sub: !!o.sub, tau: o.tau,
    aabb: [Math.min(a[0], b[0]) - e, Math.min(a[1], b[1]) - e, Math.min(a[2], b[2]) - e,
      Math.max(a[0], b[0]) + e, Math.max(a[1], b[1]) + e, Math.max(a[2], b[2]) + e] };
}

function primDistance(p, x, y, z) {
  if (p.kind === 0) {
    const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2];
    const lx = (dx * p.X[0] + dy * p.X[1] + dz * p.X[2]) / p.r[0];
    const ly = (dx * p.Y[0] + dy * p.Y[1] + dz * p.Y[2]) / p.r[1];
    const lz = (dx * p.Z[0] + dy * p.Z[1] + dz * p.Z[2]) / p.r[2];
    const k0 = Math.sqrt(lx * lx + ly * ly + lz * lz);
    const k1 = Math.sqrt((lx / p.r[0]) ** 2 + (ly / p.r[1]) ** 2 + (lz / p.r[2]) ** 2);
    return k1 < 1e-12 ? -p.rmin : k0 * (k0 - 1) / k1;
  }
  let px = x - p.a[0], py = y - p.a[1], pz = z - p.a[2];
  if (p.fn) {
    const s = (px * p.fn[0] + py * p.fn[1] + pz * p.fn[2]) * (1 / p.ff - 1);
    px += s * p.fn[0]; py += s * p.fn[1]; pz += s * p.fn[2];
  }
  const ba = p.ba, yy = px * ba[0] + py * ba[1] + pz * ba[2], zz = yy - p.l2;
  const qx = px * p.l2 - ba[0] * yy, qy = py * p.l2 - ba[1] * yy, qz = pz * p.l2 - ba[2] * yy;
  const x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * p.l2, z2 = zz * zz * p.l2;
  const k = Math.sign(p.rr) * p.rr * p.rr * x2;
  let d;
  if (Math.sign(zz) * p.a2 * z2 > k) d = Math.sqrt(x2 + z2) * p.il2 - p.rb;
  else if (Math.sign(yy) * p.a2 * y2 < k) d = Math.sqrt(x2 + y2) * p.il2 - p.ra;
  else d = (Math.sqrt(x2 * p.a2 * p.il2) + yy * p.rr) * p.il2 - p.ra;
  return d * p.fscale;
}

const smin = (a, b, k) => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25;
};

function fieldOf(list, x, y, z) {
  let d = 1e3;
  for (let i = 0; i < list.length; i++) { const p = list[i]; if (!p.sub) d = smin(d, primDistance(p, x, y, z), p.k); }
  for (let i = 0; i < list.length; i++) { const p = list[i]; if (p.sub) d = -smin(-d, primDistance(p, x, y, z), p.k); }
  return Math.max(d, -y);
}

const overlaps = (a, lo, hi) => a[0] <= hi[0] && a[3] >= lo[0] && a[1] <= hi[1] && a[4] >= lo[1] && a[2] <= hi[2] && a[5] >= lo[2];
const nearList = (prims, p, margin) => prims.filter(q => overlaps(q.aabb, vsub(p, [margin, margin, margin]), vadd(p, [margin, margin, margin])));

function gradient(list, p, eps) {
  const [x, y, z] = p;
  return vnorm([fieldOf(list, x + eps, y, z) - fieldOf(list, x - eps, y, z),
    fieldOf(list, x, y + eps, z) - fieldOf(list, x, y - eps, z), fieldOf(list, x, y, z + eps) - fieldOf(list, x, y, z - eps)]);
}

// ---------------------------------------------------------------------------------------------
// Surface nets on a block-culled grid; the ground (y = 0) clips soles flat.
// ---------------------------------------------------------------------------------------------
function polygonize(prims, h) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of prims) if (!p.sub) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.aabb[a]); hi[a] = Math.max(hi[a], p.aabb[a + 3]); }
  const x0 = lo[0] - 2 * h, y0 = -1.5 * h, z0 = lo[2] - 2 * h;
  const nx = Math.ceil((hi[0] + 2 * h - x0) / h), ny = Math.ceil((hi[1] + 2 * h - y0) / h), nz = Math.ceil((hi[2] + 2 * h - z0) / h);
  const sx = nx + 1, sy = ny + 1, sz = nz + 1, sxy = sx * sy;
  const values = new Float32Array(sx * sy * sz).fill(h * 4), B = 6;
  for (let bk = 0; bk < sz; bk += B) for (let bj = 0; bj < sy; bj += B) for (let bi = 0; bi < sx; bi += B) {
    const i1 = Math.min(bi + B, sx), j1 = Math.min(bj + B, sy), k1 = Math.min(bk + B, sz);
    const list = prims.filter(p => overlaps(p.aabb, [x0 + bi * h, y0 + bj * h, z0 + bk * h], [x0 + (i1 - 1) * h, y0 + (j1 - 1) * h, z0 + (k1 - 1) * h]));
    if (!list.some(p => !p.sub)) continue;
    for (let k = bk; k < k1; k++) for (let j = bj; j < j1; j++) for (let i = bi; i < i1; i++)
      values[i + j * sx + k * sxy] = fieldOf(list, x0 + i * h, y0 + j * h, z0 + k * h);
  }
  const cell = new Int32Array(nx * ny * nz).fill(-1), verts = [];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const vals = new Float64Array(8);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const v = values[(i + corner[c][0]) + (j + corner[c][1]) * sx + (k + corner[c][2]) * sxy];
      vals[c] = v; if (v < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (const [a, b] of edges) {
      if ((vals[a] < 0) === (vals[b] < 0)) continue;
      const t = vals[a] / (vals[a] - vals[b]);
      cx += mix(corner[a][0], corner[b][0], t); cy += mix(corner[a][1], corner[b][1], t); cz += mix(corner[a][2], corner[b][2], t); n++;
    }
    cell[i + j * nx + k * nx * ny] = verts.length / 3;
    verts.push(x0 + (i + cx / n) * h, y0 + (j + cy / n) * h, z0 + (k + cz / n) * h);
  }
  const tris = [], C = (i, j, k) => cell[i + j * nx + k * nx * ny];
  const P = v => [verts[v * 3], verts[v * 3 + 1], verts[v * 3 + 2]];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) [b, d] = [d, b];
    const ac = vlen(vsub(P(a), P(c))), bd = vlen(vsub(P(b), P(d)));
    if (ac <= bd) tris.push(a, b, c, a, c, d); else tris.push(a, b, d, b, c, d);
  };
  for (let k = 0; k < sz; k++) for (let j = 0; j < sy; j++) for (let i = 0; i < sx; i++) {
    const p = i + j * sx + k * sxy, inside = values[p] < 0;
    if (i < nx && j >= 1 && j < ny && k >= 1 && k < nz && (values[p + 1] < 0) !== inside)
      quad(C(i, j - 1, k - 1), C(i, j, k - 1), C(i, j, k), C(i, j - 1, k), !inside);
    if (j < ny && i >= 1 && i < nx && k >= 1 && k < nz && (values[p + sx] < 0) !== inside)
      quad(C(i - 1, j, k - 1), C(i - 1, j, k), C(i, j, k), C(i, j, k - 1), !inside);
    if (k < nz && i >= 1 && i < nx && j >= 1 && j < ny && (values[p + sxy] < 0) !== inside)
      quad(C(i - 1, j - 1, k), C(i, j - 1, k), C(i, j, k), C(i - 1, j, k), !inside);
  }
  return { positions: Float64Array.from(verts), triangles: Uint32Array.from(tris) };
}

function projectToSurface(prims, positions, h, iterations = 3) {
  for (let v = 0; v < positions.length / 3; v++) {
    let p = [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]];
    const list = nearList(prims, p, 2 * h);
    for (let it = 0; it < iterations; it++) {
      const d = fieldOf(list, ...p); if (Math.abs(d) < 1e-6 * h) break;
      const g = gradient(list, p, h * .05), step = clamp(d, -.5 * h, .5 * h);
      p = vsub(p, vscale(g, step));
    }
    if (p[1] < 1e-7) p[1] = 0;
    positions.set(p, v * 3);
  }
}

// ---------------------------------------------------------------------------------------------
// Quadric edge-collapse simplification (Garland-Heckbert) with link, flip and sliver guards.
// `colours` (optional, 3 per vertex) discourages collapses across coat-pattern boundaries.
// ---------------------------------------------------------------------------------------------
function simplify(positions, triangles, target, colours = null, colourWeight = .5) {
  const nV = positions.length / 3, P = Float64Array.from(positions), F = Int32Array.from(triangles);
  let live = F.length / 3;
  const faceAlive = new Uint8Array(live).fill(1), vf = Array.from({ length: nV }, () => []);
  for (let f = 0; f < live; f++) for (let c = 0; c < 3; c++) vf[F[f * 3 + c]].push(f);
  const Q = new Float64Array(nV * 10), pos = v => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
  for (let f = 0; f < live; f++) {
    const a = pos(F[f * 3]), b = pos(F[f * 3 + 1]), c = pos(F[f * 3 + 2]);
    const n = vcross(vsub(b, a), vsub(c, a)), l = vlen(n); if (l < 1e-18) continue;
    const [nx, ny, nz] = vscale(n, 1 / l), d = -(nx * a[0] + ny * a[1] + nz * a[2]), w = l * .5;
    const q = [nx * nx, nx * ny, nx * nz, nx * d, ny * ny, ny * nz, ny * d, nz * nz, nz * d, d * d];
    for (let k = 0; k < 3; k++) { const v = F[f * 3 + k]; for (let i = 0; i < 10; i++) Q[v * 10 + i] += q[i] * w; }
  }
  const locked = new Uint8Array(nV), edgeCount = new Map();
  for (let f = 0; f < live; f++) for (let c = 0; c < 3; c++) {
    const a = F[f * 3 + c], b = F[f * 3 + (c + 1) % 3], key = Math.min(a, b) * nV + Math.max(a, b);
    edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1);
  }
  for (const [key, count] of edgeCount) if (count !== 2) { locked[Math.floor(key / nV)] = 1; locked[key % nV] = 1; }
  const version = new Uint32Array(nV), alive = new Uint8Array(nV).fill(1);
  const err = (q, x, y, z) => q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y +
    2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9];
  const q = new Float64Array(10);
  const cost = (a, b) => {
    for (let i = 0; i < 10; i++) q[i] = Q[a * 10 + i] + Q[b * 10 + i];
    const pa = pos(a), pb = pos(b), mid = vlerp(pa, pb, .5), L = vlen(vsub(pa, pb));
    const candidates = [pa, pb, mid];
    const det = q[0] * (q[4] * q[7] - q[5] * q[5]) - q[1] * (q[1] * q[7] - q[5] * q[2]) + q[2] * (q[1] * q[5] - q[4] * q[2]);
    const tr = (q[0] + q[4] + q[7]) / 3;
    if (Math.abs(det) > 1e-7 * tr * tr * tr) {
      const r0 = -q[3], r1 = -q[6], r2 = -q[8];
      const x = (r0 * (q[4] * q[7] - q[5] * q[5]) - q[1] * (r1 * q[7] - q[5] * r2) + q[2] * (r1 * q[5] - q[4] * r2)) / det;
      const y = (q[0] * (r1 * q[7] - r2 * q[5]) - r0 * (q[1] * q[7] - q[5] * q[2]) + q[2] * (q[1] * r2 - r1 * q[2])) / det;
      const z = (q[0] * (q[4] * r2 - q[5] * r1) - q[1] * (q[1] * r2 - r1 * q[2]) + r0 * (q[1] * q[5] - q[4] * q[2])) / det;
      if (vlen(vsub([x, y, z], mid)) < L) candidates.unshift([x, y, z]);
    }
    let best = null, bestErr = Infinity;
    for (const c of candidates) { const e = err(q, c[0], c[1], c[2]); if (e < bestErr - 1e-30) { bestErr = e; best = c; } }
    let extra = 0;
    if (colours) {
      const dc = (colours[a * 3] - colours[b * 3]) ** 2 + (colours[a * 3 + 1] - colours[b * 3 + 1]) ** 2 + (colours[a * 3 + 2] - colours[b * 3 + 2]) ** 2;
      extra = colourWeight * dc * L ** 4;
    }
    return { c: Math.max(0, bestErr) + extra, p: best };
  };
  // Binary heap of edge candidates with lazy invalidation by vertex versions.
  const heap = [];
  const push = e => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p].c <= e.c) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const pop = () => {
    const top = heap[0], last = heap.pop(); if (!heap.length) return top;
    let i = 0; const n = heap.length;
    for (;;) { let m = i * 2 + 1; if (m >= n) break; if (m + 1 < n && heap[m + 1].c < heap[m].c) m++; if (heap[m].c >= last.c) break; heap[i] = heap[m]; i = m; }
    heap[i] = last; return top;
  };
  const enqueue = (a, b) => { if (locked[a] || locked[b]) return; const { c, p } = cost(a, b); push({ c, a, b, va: version[a], vb: version[b], p }); };
  for (const key of edgeCount.keys()) enqueue(Math.floor(key / nV), key % nV);
  const facesOf = v => { const list = vf[v].filter(f => faceAlive[f]); vf[v] = list; return list; };
  const ring = (faces, v) => { const s = new Set(); for (const f of faces) for (let c = 0; c < 3; c++) { const u = F[f * 3 + c]; if (u !== v) s.add(u); } return s; };
  const has = (f, v) => F[f * 3] === v || F[f * 3 + 1] === v || F[f * 3 + 2] === v;
  const badMove = (faces, moving, other, np) => {
    for (const f of faces) {
      if (has(f, other)) continue;
      const vs = [0, 1, 2].map(c => F[f * 3 + c]), old = vs.map(pos), neu = vs.map(v => v === moving ? np : pos(v));
      const n0 = vcross(vsub(old[1], old[0]), vsub(old[2], old[0])), n1 = vcross(vsub(neu[1], neu[0]), vsub(neu[2], neu[0]));
      const l1 = vlen(n1); if (l1 < 1e-20) return true;
      if (vdot(n0, n1) < .25 * vlen(n0) * l1) return true;
      const e2 = vdot(vsub(neu[1], neu[0]), vsub(neu[1], neu[0])) + vdot(vsub(neu[2], neu[1]), vsub(neu[2], neu[1])) + vdot(vsub(neu[0], neu[2]), vsub(neu[0], neu[2]));
      if (2 * Math.sqrt(3) * l1 / e2 < .08) return true;
    }
    return false;
  };
  while (live > target && heap.length) {
    const e = pop(), { a, b } = e;
    if (!alive[a] || !alive[b] || version[a] !== e.va || version[b] !== e.vb) continue;
    const fa = facesOf(a), fb = facesOf(b), shared = fa.filter(f => has(f, b));
    if (shared.length !== 2) continue;
    const ra = ring(fa, a), rb = ring(fb, b); let common = 0;
    for (const v of ra) if (rb.has(v)) common++;
    if (common !== 2 || badMove(fa, a, b, e.p) || badMove(fb, b, a, e.p)) continue;
    for (const f of shared) { faceAlive[f] = 0; live--; }
    for (const f of fb) if (faceAlive[f]) { for (let c = 0; c < 3; c++) if (F[f * 3 + c] === b) F[f * 3 + c] = a; vf[a].push(f); }
    vf[b] = []; alive[b] = 0; P.set(e.p, a * 3);
    for (let i = 0; i < 10; i++) Q[a * 10 + i] += Q[b * 10 + i];
    if (colours) for (let i = 0; i < 3; i++) colours[a * 3 + i] = (colours[a * 3 + i] + colours[b * 3 + i]) * .5;
    version[a]++;
    for (const v of ring(facesOf(a), a)) enqueue(a, v);
  }
  const remap = new Int32Array(nV).fill(-1), out = [];
  const tris = [];
  for (let f = 0; f < faceAlive.length; f++) {
    if (!faceAlive[f]) continue;
    for (let c = 0; c < 3; c++) {
      const v = F[f * 3 + c];
      if (remap[v] < 0) { remap[v] = out.length / 3; out.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); }
      tris.push(remap[v]);
    }
  }
  return { positions: Float64Array.from(out), triangles: Uint32Array.from(tris) };
}

// ---------------------------------------------------------------------------------------------
// Model builder: bones (bind = standing pose, all bind rotations identity), primitives, extras.
// ---------------------------------------------------------------------------------------------
function modelBuilder() {
  const b = {
    bones: [], index: new Map(), ops: [], extras: [], legs: [], tails: [], tailDirs: [],
    bone(name, parent, pos) {
      b.index.set(name, b.bones.length);
      b.bones.push({ name, parent: parent === null ? -1 : b.index.get(parent), pos: [...pos] });
    },
    ell(bone, c, r, o = {}) { b.ops.push({ type: 'e', bone, c, r, o }); },
    cone(bone, p, q, ra, rb, o = {}) { b.ops.push({ type: 'c', bone, a: p, b: q, ra, rb, o }); },
    eye(bone, from, dir, r, o = {}) { b.extras.push({ type: 'eye', bone, from, dir, r, ...o }); },
    blob(bone, c, r, colour, o = {}) { b.extras.push({ type: 'blob', bone, c, r, colour, ...o }); },
    shell(bone, o) { b.extras.push({ type: 'ear', bone, ...o }); },
  };
  return b;
}
const mirror = (p, s) => p && [p[0] * s, p[1], p[2]];
const SIDES = [['L', 1], ['R', -1]];

function addLeg(b, kind, side, L) {
  const s = side === 'L' ? 1 : -1, X = p => mirror(p, s), pre = kind + side;
  const names = [0, 1, 2, 3].map(i => pre + i), joints = [L.S, L.E, L.W, L.M].map(X);
  b.bone(names[0], kind === 'fore' ? 'chest' : 'pelvis', joints[0]);
  for (let i = 1; i < 4; i++) b.bone(names[i], names[i - 1], joints[i]);
  const r = L.r, k = L.k, flat = f => f && [...X(f.slice(0, 3)), f[3]];
  b.cone(names[0], joints[0], joints[1], r[0], r[1], { k: k[0], tag: 'upperLeg', flat: flat(L.flat0), tau: L.tau0 });
  b.cone(names[1], joints[1], joints[2], r[2], r[3], { k: k[1], tag: 'lowerLeg', flat: flat(L.flat1), tau: L.tau1 });
  b.cone(names[2], joints[2], joints[3], r[4], r[5], { k: k[2], tag: L.tag2 ?? 'pastern', flat: flat(L.flat2) });
  b.ell(names[3], X(L.paw.c), L.paw.r, { k: k[3], tag: 'paw', dir: L.paw.dir && X(L.paw.dir) });
  for (const m of L.masses ?? [])
    b.ell(names[m.i], X(m.c), m.r, { k: m.k, tag: m.tag ?? 'upperLeg', dir: m.dir && X(m.dir), up: m.up && X(m.up), tau: m.tau });
  for (const m of L.cones ?? [])
    b.cone(names[m.i], X(m.a), X(m.b), m.ra, m.rb, { k: m.k, tag: m.tag ?? 'lowerLeg', flat: flat(m.flat), tau: m.tau });
  b.legs.push({ id: (s > 0 ? 'L' : 'R') + (kind === 'fore' ? 'F' : 'H'), kind, side: s, chain: names, toe: X([L.M[0], 0, L.toeZ]) });
}

function addTail(b, joints, radii, k, anchor, tipTag = 'tailTip') {
  let parent = 'pelvis';
  for (let i = 0; i < joints.length - 1; i++) {
    const name = 'tail' + i; b.bone(name, parent, joints[i]); b.tails.push(name); b.tailDirs.push(vnorm(vsub(joints[i + 1], joints[i]))); parent = name;
  }
  for (let i = 0; i < joints.length - 1; i++)
    b.cone('tail' + i, i === 0 && anchor ? anchor : joints[i], joints[i + 1], radii[i], radii[i + 1],
      { k, tag: i === joints.length - 2 ? tipTag : 'tail', tau: i > 0 ? radii[i] * .5 : undefined });
}

// Thin ear flap with a shallow inner bowl (a smooth subtraction along the facing normal).
function addEar(b, bone, base, tip, ra, rb, normal, f, o = {}) {
  const n = vnorm(normal), off = vscale(n, (o.depth ?? .45) * ra * f);
  b.cone(bone, base, tip, ra, rb, { k: o.k ?? ra * .4, tag: 'ear', flat: [...n, f] });
  if (o.bowl !== false)
    b.cone(bone, vadd(vadd(base, off), [0, ra * .35, 0]), vadd(tip, vscale(off, .6)), ra * (o.inner ?? .66), rb * .4,
      { k: ra * .15, sub: true, flat: [...n, f * .85] });
}

function axialBones(b, J) {
  b.bone('root', null, [0, 0, 0]);
  b.bone('pelvis', 'root', J.pelvis); b.bone('spine', 'pelvis', J.spine); b.bone('ribs', 'spine', J.ribs);
  b.bone('chest', 'spine', J.chest); b.bone('neck', 'chest', J.neck); b.bone('neck2', 'neck', J.neck2);
  b.bone('head', 'neck2', J.head); b.bone('jaw', 'head', J.jaw);
  for (const [s, x] of SIDES) b.bone('ear' + s, 'head', mirror(J.ear, x));
  for (const [s, x] of SIDES) b.bone('eye' + s, 'head', mirror(J.eye, x));
  if (J.tongue) b.bone('tongue', 'jaw', J.tongue);
}

// ---------------------------------------------------------------------------------------------
// Species: anatomy (bind standing pose), coat, gait and rest choreography.
// Angles in the specs are degrees. Fore metacarpal angle alpha / hind metatarsal angle are
// measured from vertical in the sagittal plane: positive = proximal joint behind the paw.
// ---------------------------------------------------------------------------------------------
const SPECS = {};

SPECS['ginger-cat'] = {
  build(b) {
    axialBones(b, { pelvis: [0, .2, -.13], spine: [0, .205, -.03], ribs: [0, .18, .04], chest: [0, .195, .085],
      neck: [0, .205, .12], neck2: [0, .235, .155], head: [0, .268, .182], jaw: [0, .268, .214],
      ear: [.025, .322, .196], eye: [.02, .303, .236] });
    addTail(b, [[0, .21, -.195], [0, .222, -.237], [0, .248, -.272], [0, .288, -.294], [0, .334, -.302], [0, .382, -.296]],
      [.0165, .0153, .014, .0125, .0108, .0086], .008, [0, .205, -.17]);
    for (const [side] of SIDES) {
      addLeg(b, 'fore', side, { S: [.036, .165, .1], E: [.034, .106, .074], W: [.031, .03, .087], M: [.03, .011, .099], toeZ: .1165,
        r: [.021, .0158, .0148, .0112, .0098, .0108], k: [.02, .008, .006, .006],
        paw: { c: [.03, .0115, .106], r: [.014, .0115, .018] },
        masses: [{ i: 0, c: [.036, .158, .093], r: [.025, .04, .03], k: .02 }] });
      addLeg(b, 'hind', side, { S: [.038, .185, -.135], E: [.042, .118, -.106], W: [.038, .058, -.158], M: [.035, .011, -.128], toeZ: -.109,
        r: [.027, .0175, .0165, .0098, .0092, .0108], k: [.025, .008, .006, .006],
        paw: { c: [.035, .0115, -.12], r: [.014, .0115, .0185] },
        masses: [{ i: 0, c: [.039, .164, -.132], r: [.028, .045, .038], k: .03, tau: .022 }], tau0: .018, tau1: .012 });
    }
    b.ell('pelvis', [0, .198, -.152], [.049, .054, .056], { k: .03, tag: 'torso' });
    for (const [, x] of SIDES) b.ell('pelvis', [.026 * x, .178, -.15], [.03, .042, .046], { k: .03, tag: 'torso' });
    b.ell('spine', [0, .194, -.075], [.043, .047, .08], { k: .03, tag: 'torso' });
    b.ell('ribs', [0, .184, .03], [.053, .066, .08], { k: .03, tag: 'torso' });
    b.ell('chest', [0, .193, .085], [.048, .054, .05], { k: .03, tag: 'torso' });
    b.ell('chest', [0, .165, .105], [.036, .042, .032], { k: .025, tag: 'brisket' });
    b.cone('neck', [0, .2, .115], [0, .235, .155], .042, .037, { k: .03, tag: 'neck' });
    b.cone('neck2', [0, .235, .155], [0, .266, .184], .037, .032, { k: .034, tag: 'neck' });
    b.ell('head', [0, .299, .199], [.045, .038, .043], { k: .022, tag: 'head' });
    b.ell('head', [0, .283, .208], [.047, .027, .033], { k: .02, tag: 'cheek' });
    b.ell('head', [0, .297, .233], [.012, .0105, .019], { k: .011, tag: 'head' });
    for (const [, x] of SIDES) b.ell('head', [.0105 * x, .2792, .2432], [.0124, .0088, .0095], { k: .009, tag: 'muzzle' });
    b.ell('jaw', [0, .2675, .2335], [.0092, .0078, .0105], { k: .008, tag: 'chin' });
    for (const [s, x] of SIDES) {
      b.ell('ear' + s, [.026 * x, .322, .194], [.017, .011, .009], { k: .012, tag: 'ear', dir: [.3 * x, 0, 1] });
      b.shell('ear' + s, { base: [.026 * x, .321, .195], up: [.36 * x, 1, -.12], facing: [.3 * x, 0, 1], height: .046, width: .02,
        thick: .009, cup: .007, bend: .004, shape: 'cat' });
      b.eye('eye' + s, [.014 * x, .302, .215], [.34 * x, .07, 1], .0106, { protrude: .28, iris: '#c9b04a', ring: '#7d6a22', pupil: 'slit',
        lid: { open: [.9, .48], tilt: 16, mound: [1.55, 1.35, 1], shift: .14, k: .5 } });
    }
    b.blob('head', [0, .2915, .2532], [.0072, .005, .0042], '#cf857c', { dir: [0, -.35, 1], roughness: .5 });
  },
  paint(p, n, T, E) {
    const ginger = HEX('#d9843d'), pale = HEX('#efb979'), white = HEX('#f5efe6'), pink = HEX('#e3a198'), deep = HEX('#b9601f'), rim = HEX('#6e3412');
    let c = mixc(ginger, pale, smooth(.15, -.8, n[1]) * .75);
    c = mixc(c, deep, smooth(.72, .97, n[1]) * (T('torso') + T('neck') + T('tail')) * .5);
    const under = smooth(-.2, -.7, n[1]);
    const whiteness = clamp(Math.max(
      T('paw') + (T('pastern') + T('lowerLeg')) * smooth(.034, .018, p[1]),
      T('brisket') * smooth(-.6, .2, n[1] + n[2] * .6) * 1.2,
      T('neck') * under * 1.3, T('torso') * under * smooth(-.05, .06, p[2]),
      T('muzzle') * smooth(.55, -.15, n[1]) * 1.15, T('chin') * 1.2,
      smooth(.016, .009, vlen(vsub(p, [0, .2805, .2475]))) * smooth(.1, .4, n[2])), 0, 1);
    c = mixc(c, white, whiteness);
    const inner = T('earIn');
    c = mixc(c, pink, inner * .9);
    c = mixc(c, rim, smooth(1.3, 1.08, E) * .75);
    // Mackerel tabby: flank/haunch bands follow the body axis (z), legs ring (y), tail rings by
    // distance from its root, forehead lines only on the crown; no pattern converges at a pole.
    const tail = T('tail') + T('tailTip'), root = vlen(vsub(p, [0, .21, -.195]));
    // Irregular spacing (+-25%), bands wobble with height and fork over the shoulders.
    const z = p[2] + .0075 * Math.sin(p[2] * 31 + 1) + .003 * Math.sin(p[2] * 97 + 1.3) + .006 * Math.sin(p[1] * 85 + p[2] * 17) +
      .006 * smooth(.03, .09, p[2]) * Math.sin(p[1] * 140 + p[0] * 60);
    const u = (T('torso') + T('brisket') + T('upperLeg')) * z + (T('lowerLeg') + T('pastern')) * p[1] * 1.3 + tail * root +
      (T('head') + T('lid')) * (Math.abs(p[0]) * 3.4 - (p[1] - .3) * 1.1) + T('cheek') * (p[1] * 2.2 + Math.abs(p[0]) * 1.2) + T('neck') * (p[1] * .6 + p[2]);
    const flank = (T('torso') + T('neck')) * smooth(-.3, .3, n[1]) * smooth(.8, .45, Math.abs(n[2]));
    const m = (1 - whiteness) * (1 - inner) * smooth(1.5, 2.1, E) * clamp(flank + T('upperLeg') * smooth(.2, .5, Math.abs(n[0])) * .8 +
      (T('lowerLeg') + T('pastern')) * .8 + tail * smooth(.025, .05, root) + T('head') * smooth(.2, .55, n[1] + n[2] * .25) * smooth(.62, .32, Math.abs(n[0])) * smooth(.303, .313, p[1]) +
      T('cheek') * smooth(.55, .85, Math.abs(n[0])) * smooth(.5, .2, n[2]) * .7, 0, 1);
    return { c, u, m, f: 1 - inner * .6 - smooth(1.8, 1.1, E) * .6 };
  },
  material: { roughness: .82, sheen: .5, sheenColor: '#ffd9ad', freq: 210, aniso: [1, .5, .3], bump: .7, albedo: .12, curl: 0,
    stripeFreq: TAU / .046, stripeColor: [.68, .52, .42], stripeWarp: 3.2 },
  gait: { duty: .62, offsets: { LH: 0, LF: .25, RH: .5, RF: .75 }, lift: { fore: .026, hind: .024 }, phi: { fore: 28, hind: 26 },
    alphaEnd: -30, alphaFlex: -100, alphaReach: 6, betaEnd: -11, betaFlex: 17, crouch: .006, bob: .004,
    pitch: 2, roll: 3.4, yaw: 4, nod: 3 },
  rest: { dy: -.085, dz: .02, pitch: 40, spine: 0, chest: -14, neckLift: 10, headPitch: 8, bodyContact: true,
    tailCurl: [[78, 10], [6, 56], [0, 100], [-2, 140], [-4, 170]],
    legs: { LF: { mode: 'under', dz: .012, dAlpha: 2, phi: 0 }, RF: { mode: 'under', dz: .012, dAlpha: 2, phi: 0 },
      LH: { mode: 'under', dz: .05, dx: .006, alpha: 84, phi: 0 }, RH: { mode: 'under', dz: .05, dx: -.006, alpha: 84, phi: 0 } } },
  look: { yaw: 85, up: 38, down: 25, neck: [.3, .3] },
  breath: { period: 1.7, amp: .022 },
  animate(A, x) {
    const { t, c, wv, r } = x;
    for (let i = 0; i < A.tail.length; i++) {
      const lag = i * .13, idle = (1 - wv) * (1 - r);
      const sway = 10 * Math.sin(TAU * (c - lag)) * wv + 7 * Math.sin(TAU * (t * .3 - lag)) * idle;
      const flick = r * (i >= 3 ? 14 * Math.sin(TAU * (t * .45 - lag)) ** 3 : 0);
      A.tail[i] = [mix([4, 6, 4, -8, -14][i] ?? 0, 0, r), sway * (1 - r) + flick];
    }
    const tw = twitch(t, 3.1, 1.7, .32);
    A.ear = [[-6 * r + tw.l * -28, tw.l * 18, 0], [-6 * r + tw.r * -28, tw.r * 18, 0]];
    const slow = r * .75 * smooth(.55, 1, Math.sin(TAU * t / 5.3) * .5 + .5);
    A.blink = Math.max(blink(t, 3.9, .4), slow);
  },
};

SPECS['portuguese-water-dog'] = {
  build(b) {
    axialBones(b, { pelvis: [0, .46, -.21], spine: [0, .47, -.05], ribs: [0, .41, .06], chest: [0, .43, .16],
      neck: [0, .46, .22], neck2: [0, .54, .27], head: [0, .6, .3], jaw: [0, .572, .365], ear: [.072, .65, .31],
      eye: [.04, .645, .39], tongue: [0, .562, .41] });
    addTail(b, [[0, .47, -.3], [0, .545, -.332], [0, .618, -.346], [0, .682, -.338], [0, .732, -.316], [0, .764, -.287]],
      [.037, .03, .025, .02, .016, .012], .026, [0, .46, -.27]);
    b.ell('tail4', [0, .757, -.294], [.012, .013, .024], { k: .018, tag: 'tailTip', dir: [0, .55, .85] });
    for (const [side] of SIDES) {
      addLeg(b, 'fore', side, { S: [.075, .4, .18], E: [.072, .27, .12], W: [.068, .075, .145], M: [.066, .03, .165], toeZ: .207,
        r: [.058, .047, .044, .038, .036, .035], k: [.045, .02, .014, .014],
        paw: { c: [.066, .03, .18], r: [.038, .03, .047] },
        masses: [{ i: 0, c: [.075, .38, .16], r: [.06, .09, .07], k: .04 }] });
      addLeg(b, 'hind', side, { S: [.078, .43, -.22], E: [.085, .29, -.14], W: [.08, .13, -.27], M: [.075, .03, -.22], toeZ: -.18,
        r: [.066, .049, .047, .037, .035, .035], k: [.045, .02, .014, .014],
        paw: { c: [.075, .03, -.205], r: [.038, .03, .045] },
        masses: [{ i: 0, c: [.08, .39, -.215], r: [.066, .092, .085], k: .07, tau: .055 }], tau0: .04 });
    }
    b.ell('pelvis', [0, .43, -.22], [.098, .1, .1], { k: .05, tag: 'torso' });
    b.ell('spine', [0, .43, -.09], [.093, .094, .12], { k: .05, tag: 'torso' });
    b.ell('ribs', [0, .405, .05], [.106, .122, .135], { k: .05, tag: 'torso' });
    b.ell('chest', [0, .425, .15], [.1, .1, .085], { k: .05, tag: 'torso' });
    b.ell('chest', [0, .36, .19], [.08, .085, .065], { k: .04, tag: 'brisket' });
    b.cone('neck', [0, .44, .18], [0, .53, .26], .09, .08, { k: .05, tag: 'neck' });
    b.cone('neck2', [0, .53, .26], [0, .6, .31], .08, .074, { k: .04, tag: 'neck' });
    b.ell('head', [0, .636, .338], [.084, .074, .08], { k: .03, tag: 'head' });
    b.ell('head', [0, .69, .33], [.075, .048, .07], { k: .03, tag: 'topknot' });
    b.ell('head', [0, .6, .37], [.094, .062, .068], { k: .035, tag: 'cheek' });
    b.ell('head', [0, .602, .432], [.07, .053, .06], { k: .03, tag: 'muzzle' });
    for (const [, x] of SIDES) b.ell('head', [.034 * x, .584, .438], [.036, .04, .046], { k: .022, tag: 'muzzle' });
    b.ell('jaw', [0, .555, .418], [.056, .04, .058], { k: .025, tag: 'beard' });
    for (const [, x] of SIDES) b.ell('head', [.032 * x, .668, .392], [.026, .014, .02], { k: .014, tag: 'brow' });
    for (const [s, x] of SIDES) {
      b.ell('ear' + s, [.09 * x, .6, .336], [.028, .076, .05], { k: .03, tag: 'ear', dir: [.15 * x, 0, 1], up: [-.22 * x, 1, 0] });
      b.eye('eye' + s, [.03 * x, .646, .37], [.3 * x, .06, 1], .0135, { protrude: .42, iris: '#4a2a17', ring: '#2a170c',
        lid: { open: [.95, .68], tilt: -4, mound: [1.5, 1.4, 1], shift: .12, k: .6 } });
    }
    b.blob('head', [0, .62, .487], [.026, .019, .015], '#141416', { dir: [0, -.2, 1], roughness: .45 });
    b.blob('tongue', [0, .548, .456], [.02, .006, .034], '#e17e8b', { dir: [0, -.55, 1], roughness: .3, seg: [14, 8] });
  },
  // Tight curls: cellular clumps raised from the sculpted coat (less on face, paws and eye rims).
  displace(p, n, T, E) {
    // Curl clusters vary in size by region and are sheared into loose waves, so the coat is not uniform pebbling.
    const w = [p[0] + .011 * Math.sin(p[1] * 61 + p[2] * 23), p[1] + .009 * Math.sin(p[2] * 47 + p[0] * 13), p[2] + .011 * Math.sin(p[0] * 53 + p[1] * 29)];
    const big = 1 - smooth(.12, .8, cellular(w, .03)), small = 1 - smooth(.12, .78, cellular(w, .02));
    const nose = vlen(vsub(p, [0, .62, .487])), clump = mix(small, big, smooth(.3, .7, fbm(p, 7))), fine = 1 - smooth(.1, .8, cellular(p, .01));
    const mask = (1 - .75 * T('paw')) * (1 - .25 * T('muzzle') + .2 * T('beard')) * (1 - .55 * (T('tail') + T('tailTip'))) * smooth(1.5, 2.6, E) * smooth(.035, .06, nose);
    return .0085 * mask * (clump * .75 + fine * .25 - .42);
  },
  paint(p, n, T) {
    const black = HEX('#1f1d21'), soot = HEX('#353238'), warm = HEX('#544841'), tip = HEX('#403b40'), ink = HEX('#171518');
    let c = mixc(black, soot, fbm(p, 14) * .55);
    c = mixc(c, tip, smooth(.25, .9, n[1]) * fbm(p, 5) * .7);
    c = mixc(c, ink, clamp(T('ear') * .6 + smooth(-.2, -.8, n[1]) * .4, 0, 1));
    c = mixc(c, warm, clamp((T('muzzle') + T('beard') * .75 + T('brow') * 1.2 + T('cheek') * .25) * .8 + T('lid') * .3, 0, 1));
    return { c, u: 0, m: 0, f: 1 - T('muzzle') * .25 };
  },
  material: { roughness: .9, sheen: .32, sheenColor: '#6e6a72', freq: 72, aniso: [1, 1, 1], bump: .55, albedo: .28, curl: 1,
    stripeFreq: 0, stripeColor: [1, 1, 1], stripeWarp: 0 },
  gait: { duty: .62, offsets: { LH: 0, LF: .25, RH: .5, RF: .75 }, lift: { fore: .06, hind: .055 }, phi: { fore: 30, hind: 30 },
    alphaEnd: -30, alphaFlex: -100, alphaReach: 8, betaEnd: -16, betaFlex: 28, crouch: .014, bob: .009,
    pitch: 1.2, roll: 2.2, yaw: 2.5, nod: 3.5 },
  rest: { dy: -.2, dz: -.02, pitch: 46, spine: 4, chest: 0, neckLift: 2, headPitch: 4, bodyContact: true,
    legs: { LF: { mode: 'under', dz: .03, dAlpha: 2, phi: 0 }, RF: { mode: 'under', dz: .03, dAlpha: 2, phi: 0 },
      LH: { mode: 'under', dz: .07, dx: .022, alpha: 86, phi: 0 }, RH: { mode: 'under', dz: .07, dx: -.022, alpha: 86, phi: 0 } } },
  look: { yaw: 75, up: 35, down: 25, neck: [.32, .3] },
  breath: { period: 1.3, amp: .018 },
  animate(A, x) {
    const { t, c, wv, r } = x;
    for (let i = 0; i < A.tail.length; i++) {
      const wag = 13 * Math.sin(TAU * (2 * c - i * .08)) * wv * (1 - r) + 24 * Math.sin(TAU * (t * 2.6 - i * .07)) * r +
        8 * Math.sin(TAU * (t * 1.1 - i * .1)) * (1 - wv) * (1 - r);
      A.tail[i] = [r * [-14, -6, 0, 0, 0][i], wag];
    }
    const flop = 5 * Math.sin(TAU * (2 * c - .2)) * wv;
    const tw = twitch(t, 4.3, .4, .3);
    A.ear = [[flop + tw.l * 10, -tw.l * 6, 0], [flop + tw.r * 10, -tw.r * 6, 0]];
    A.blink = blink(t, 3.6, 1.1);
    A.jaw = [mix(3, 9, r) + 2.5 * Math.sin(TAU * t * 2.9) * r, 0];
    A.tongue = [mix(-4, 8, r) + 4 * Math.sin(TAU * t * 2.9) * r, 1 + .25 * r];
    A.headTilt = r * 13 * smooth(-.3, .3, Math.sin(TAU * t / 4.2));
  },
};

SPECS['barbary-macaque'] = {
  build(b) {
    axialBones(b, { pelvis: [0, .37, -.15], spine: [0, .375, -.04], ribs: [0, .345, .04], chest: [0, .358, .11],
      neck: [0, .372, .158], neck2: [0, .392, .185], head: [0, .412, .205], jaw: [0, .393, .262], ear: [.06, .44, .243], eye: [.017, .436, .29] });
    addTail(b, [[0, .375, -.228], [0, .362, -.252]], [.015, .011], .012, [0, .372, -.214]);
    for (const [side] of SIDES) {
      addLeg(b, 'fore', side, { S: [.075, .34, .12], E: [.078, .2, .075], W: [.072, .042, .118], M: [.07, .017, .162], toeZ: .2,
        r: [.04, .033, .03, .02, .017, .016], k: [.026, .012, .008, .007], tag2: 'hand', flat2: [1, 0, 0, 1.5],
        paw: { c: [.07, .009, .186], r: [.022, .009, .033] },
        cones: [{ i: 1, a: [.078, .19, .08], b: [.073, .085, .108], ra: .027, rb: .019, k: .01, tag: 'lowerLeg' }] });
      addLeg(b, 'hind', side, { S: [.066, .352, -.15], E: [.075, .205, -.098], W: [.07, .047, -.158], M: [.068, .018, -.083], toeZ: -.03,
        r: [.06, .046, .042, .029, .024, .021], k: [.034, .014, .01, .008], tag2: 'foot', flat2: [1, 0, 0, 1.5],
        paw: { c: [.068, .009, -.05], r: [.024, .009, .046] },
        masses: [{ i: 0, c: [.068, .3, -.132], r: [.054, .078, .064], k: .032 }, { i: 1, c: [.073, .15, -.122], r: [.036, .056, .038], k: .02, tag: 'lowerLeg' }] });
    }
    for (const [s, x] of SIDES) {
      // Shallow digit divisions on hands and feet.
      for (const t of [-1, 0, 1]) {
        b.cone('fore' + s + '3', [(.07 + t * .0085) * x, .021, .176], [(.07 + t * .0085) * x, .02, .21], .0022, .0022, { k: .002, sub: true });
        b.cone('hind' + s + '3', [(.068 + t * .0085) * x, .021, -.046], [(.068 + t * .0085) * x, .02, -.018], .0022, .0022, { k: .002, sub: true });
      }
      // Opposable thumb and big toe, and a rounded heel, so hands and feet read differently.
      b.ell('fore' + s + '3', [.05 * x, .012, .174], [.0065, .0065, .014], { k: .006, tag: 'hand', dir: [-.55 * x, -.1, 1] });
      b.ell('hind' + s + '3', [.047 * x, .013, -.052], [.008, .0075, .019], { k: .007, tag: 'foot', dir: [-.5 * x, 0, 1] });
      b.ell('hind' + s + '2', [.069 * x, .016, -.128], [.019, .016, .024], { k: .012, tag: 'foot' });
    }
    b.ell('pelvis', [0, .365, -.16], [.07, .072, .08], { k: .04, tag: 'torso' });
    b.ell('spine', [0, .358, -.06], [.078, .086, .095], { k: .04, tag: 'torso' });
    b.ell('ribs', [0, .345, .035], [.088, .095, .09], { k: .04, tag: 'belly' });
    b.ell('chest', [0, .36, .11], [.088, .08, .07], { k: .04, tag: 'mantle' });
    b.ell('chest', [0, .392, .09], [.07, .042, .08], { k: .04, tag: 'mantle' });
    b.cone('neck', [0, .365, .13], [0, .398, .19], .06, .052, { k: .03, tag: 'mantle' });
    b.cone('neck2', [0, .398, .19], [0, .414, .218], .052, .048, { k: .025, tag: 'mantle' });
    // Round furred head: crown hood and cheek ruffs frame a recessed pink face with brow, bridge and muzzle.
    b.ell('head', [0, .438, .24], [.06, .058, .06], { k: .02, tag: 'head' });
    b.ell('head', [0, .468, .228], [.046, .03, .048], { k: .02, tag: 'crown' });
    for (const [, x] of SIDES) b.ell('head', [.045 * x, .41, .258], [.026, .042, .035], { k: .02, tag: 'ruff' });
    b.ell('head', [0, .385, .262], [.04, .026, .034], { k: .018, tag: 'ruff' });
    b.ell('head', [0, .425, .284], [.033, .038, .017], { k: .012, tag: 'face' });
    // Soft paired brows over the eyes, a nasal bridge running into one connected muzzle, small chin.
    for (const [, x] of SIDES) b.ell('head', [.0135 * x, .4448, .2955], [.017, .0085, .0125], { k: .014, tag: 'brow', dir: [.2 * x, 0, 1], up: [-.25 * x, 1, 0] });
    b.cone('head', [0, .432, .292], [0, .409, .316], .0085, .0135, { k: .014, tag: 'face' });
    b.ell('head', [0, .4, .306], [.025, .02, .023], { k: .022, tag: 'face' });
    b.ell('jaw', [0, .385, .29], [.019, .0125, .019], { k: .018, tag: 'face' });
    b.cone('jaw', [-.016, .3895, .329], [.016, .3895, .329], .0018, .0018, { k: .002, sub: true });
    for (const [s, x] of SIDES) {
      b.shell('ear' + s, { base: [.058 * x, .44, .246], up: [.2 * x, 1, -.1], facing: [x, 0, .35], height: .028, width: .016,
        thick: .006, cup: .005, bend: .003, shape: 'round' });
      b.eye('eye' + s, [.0132 * x, .4335, .28], [.12 * x, .02, 1], .0101, { protrude: .32, iris: '#a08549', ring: '#5d4320',
        lid: { open: [.92, .56], tilt: 4, lower: -.06, mound: [1.5, 1.35, 1], shift: .15, k: .6 } });
    }
  },
  paint(p, n, T, E) {
    const gold = HEX('#9a7a4b'), limb = HEX('#6f5c42'), cream = HEX('#c4b088'), crown = HEX('#a5763d'), face = HEX('#ae8072'),
      faceDark = HEX('#6f4f45'), skin = HEX('#4e4038'), earC = HEX('#b98c79'), lid = HEX('#86584d'), nostril = HEX('#4a2f2a');
    let c = mixc(gold, limb, clamp((T('upperLeg') * .5 + T('lowerLeg') + T('pastern') + T('hand') + T('foot')) * .8, 0, 1));
    c = mixc(c, cream, clamp(smooth(-.2, -.8, n[1]) * (T('belly') + T('torso') + T('mantle')) * .8 + T('ruff') * .45, 0, 1));
    c = mixc(c, crown, clamp((T('head') + T('crown')) * smooth(.2, .8, n[1]) * .8 + T('crown') * .3, 0, 1));
    // Bare facial skin: the muzzle prims plus an oval eye/brow field in front of the skull, framed by fur.
    const field = smooth(1.08, .82, Math.hypot(p[0] / .035, (p[1] - .421) / .037)) * smooth(.272, .29, p[2]);
    const faceW = clamp(Math.max((T('face') - .04) * 1.5, field) + T('brow') * .5, 0, 1) * smooth(.22, .58, n[2]), upper = HEX('#8e6a5d');
    const bridge = smooth(.008, .002, Math.abs(p[0])) * smooth(.405, .425, p[1]);
    c = mixc(c, mixc(mixc(upper, face, smooth(.425, .405, p[1])), faceDark, bridge * .4 + smooth(2.2, 1.2, E) * .55), faceW);
    c = mixc(c, lid, smooth(1.35, 1.05, E) * .8);
    const nose = Math.min(...[-1, 1].map(s => vlen(vsub(p, [.0056 * s, .4065, .3255]))));
    c = mixc(c, nostril, smooth(.0052, .0026, nose) * faceW + smooth(.0035, .0012, Math.abs(p[1] - .3895)) * smooth(.55, .9, n[2]) * faceW * .8);
    c = mixc(c, skin, clamp(T('paw') + (T('hand') + T('foot')) * smooth(.1, -.5, n[1]), 0, 1));
    c = mixc(c, earC, T('ear') * .75);
    return { c, u: 0, m: 0, f: clamp(1 - faceW * .95 - T('ear') * .5 - T('paw') * .6, 0, 1) };
  },
  material: { roughness: .86, sheen: .45, sheenColor: '#cdb688', freq: 140, aniso: [1, .5, .4], bump: 1.1, albedo: .2, curl: 0,
    stripeFreq: 0, stripeColor: [1, 1, 1], stripeWarp: 0 },
  gait: { duty: .64, offsets: { LH: 0, LF: .25, RH: .5, RF: .75 }, lift: { fore: .04, hind: .04 }, phi: { fore: 32, hind: 30 },
    alphaEnd: -30, alphaFlex: -85, alphaReach: 6, betaEnd: -14, betaFlex: 12, crouch: .005, bob: .007,
    pitch: 1.5, roll: 3, yaw: 3, nod: 3 },
  rest: { dy: -.25, dz: -.02, pitch: 62, spine: 6, chest: 4, neckLift: -22, headPitch: 10, bodyContact: true,
    legs: { LH: { mode: 'under', dz: .19, dx: .036, alpha: 84, phi: 0 }, RH: { mode: 'under', dz: .19, dx: -.036, alpha: 84, phi: 0 },
      LF: { mode: 'under', dz: .06, dx: -.024, dAlpha: -4, phi: 0 }, RF: { mode: 'under', dz: .06, dx: .024, dAlpha: -4, phi: 0 } } },
  look: { yaw: 80, up: 35, down: 25, neck: [.28, .28] },
  breath: { period: 2, amp: .02 },
  animate(A, x) {
    const { t, r } = x;
    A.tail = A.tail.map(() => [0, 0]);
    A.blink = blink(t, 3.3, 2.2);
    const tw = twitch(t, 3.7, 2.9, .25);
    A.ear = [[tw.l * -12, tw.l * 10, 0], [tw.r * -12, tw.r * 10, 0]];
    // Resting beat: a curious head tilt and quick lip-smacks while it studies the audience.
    A.headTilt = r * (-14 + 6 * Math.sin(TAU * t * .23));
    A.jaw = [r * 3 * Math.max(0, Math.sin(TAU * t * 2.6)) * smooth(.3, .7, Math.sin(TAU * t * .31) * .5 + .5), 0];
  },
};
SPECS['brown-bear'] = {
  build(b) {
    axialBones(b, { pelvis: [0, .6, -.34], spine: [0, .63, -.1], ribs: [0, .53, .05], chest: [0, .6, .23],
      neck: [0, .6, .33], neck2: [0, .6, .41], head: [0, .6, .47], jaw: [0, .55, .57], ear: [.09, .71, .47], eye: [.05, .65, .6] });
    addTail(b, [[0, .59, -.5], [0, .575, -.54]], [.04, .028], .03, [0, .59, -.48]);
    for (const [side] of SIDES) {
      addLeg(b, 'fore', side, { S: [.13, .5, .27], E: [.13, .33, .19], W: [.12, .08, .245], M: [.115, .04, .295], toeZ: .36,
        r: [.105, .085, .08, .066, .06, .062], k: [.06, .03, .02, .02], flat2: [1, 0, 0, 1.15],
        paw: { c: [.115, .036, .318], r: [.064, .036, .074] },
        masses: [{ i: 0, c: [.13, .46, .23], r: [.095, .14, .11], k: .06 }] });
      addLeg(b, 'hind', side, { S: [.13, .52, -.38], E: [.14, .31, -.26], W: [.13, .058, -.41], M: [.125, .04, -.29], toeZ: -.24,
        r: [.115, .085, .078, .062, .058, .062], k: [.06, .03, .02, .02], tag2: 'sole', flat2: [1, 0, 0, 1.25],
        paw: { c: [.125, .034, -.262], r: [.064, .034, .056] },
        masses: [{ i: 0, c: [.13, .47, -.36], r: [.1, .145, .125], k: .07 }, { i: 2, c: [.127, .036, -.36], r: [.064, .036, .1], k: .02, tag: 'sole' }] });
    }
    b.ell('pelvis', [0, .55, -.36], [.16, .155, .15], { k: .1, tag: 'torso' });
    b.ell('spine', [0, .555, -.16], [.17, .17, .17], { k: .1, tag: 'torso' });
    b.ell('ribs', [0, .52, .03], [.18, .19, .18], { k: .1, tag: 'torso' });
    b.ell('chest', [0, .65, .16], [.155, .13, .16], { k: .1, tag: 'hump' });
    b.ell('chest', [0, .5, .24], [.15, .15, .11], { k: .07, tag: 'brisket' });
    b.cone('neck', [0, .58, .29], [0, .605, .41], .15, .135, { k: .07, tag: 'neck' });
    b.cone('neck2', [0, .605, .41], [0, .615, .47], .135, .125, { k: .06, tag: 'neck' });
    b.ell('head', [0, .636, .5], [.132, .11, .112], { k: .05, tag: 'head' });
    b.ell('head', [0, .588, .51], [.136, .088, .098], { k: .05, tag: 'cheek' });
    b.cone('head', [0, .604, .53], [0, .578, .7], .08, .052, { k: .065, tag: 'muzzle' });
    b.ell('jaw', [0, .54, .6], [.054, .032, .075], { k: .035, tag: 'chin' });
    for (const [s, x] of SIDES) {
      b.ell('head', [.04 * x, .672, .565], [.03, .014, .022], { k: .02, tag: 'head' });
      b.ell('ear' + s, [.088 * x, .704, .466], [.042, .03, .028], { k: .03, tag: 'ear', dir: [.3 * x, 0, 1] });
      b.shell('ear' + s, { base: [.088 * x, .702, .468], up: [.4 * x, 1, -.12], facing: [.3 * x, 0, 1], height: .084, width: .054,
        thick: .034, taper: .25, cup: .012, bend: .004, shape: 'round', seg: [10, 12] });
      b.eye('eye' + s, [.037 * x, .646, .55], [.3 * x, .1, 1], .0135, { protrude: .4, iris: '#3b2414', ring: '#22140b',
        lid: { open: [.95, .72], tilt: 4, mound: [1.6, 1.5, 1.1], shift: .1, k: .9 } });
    }
    for (const [s, x] of SIDES) {
      // Hind soles: heel pad plus four toe pads (visible when the cub sits with its soles forward).
      const leg = 'hind' + s + '3';
      b.ell(leg, [.125 * x, .014, -.29], [.04, .016, .036], { k: .01, tag: 'pad' });
      for (const t of [-1.5, -.5, .5, 1.5]) b.ell(leg, [(.125 + t * .024) * x, .016, -.243 - Math.abs(t) * .006], [.0125, .014, .012], { k: .006, tag: 'pad' });
    }
    b.blob('head', [0, .588, .742], [.032, .025, .018], '#1a1716', { dir: [0, -.15, 1], roughness: .55 });
    for (const [s, x] of SIDES) for (const t of [-1.5, -.5, .5, 1.5])
      b.blob('fore' + s + '3', [(.115 + t * .023) * x, .02, .382], [.0055, .0055, .012], '#4a4038', { dir: [t * .1 * x, -.5, 1], roughness: .55, seg: [8, 5] });
  },
  paint(p, n, T, E) {
    const brown = HEX('#5c3a21'), dark = HEX('#3a261b'), tip = HEX('#8c6741'), muzzle = HEX('#9a7650'), earC = HEX('#3a2618'), pad = HEX('#6b5f58');
    let c = mixc(brown, dark, clamp(smooth(.4, .1, p[1]) * .7 + smooth(-.3, -.9, n[1]) * .4, 0, 1));
    const grizzle = smooth(.25, .95, n[1]) * (T('hump') + T('torso') + T('neck') + T('head')) * (.35 + .65 * fbm(p, 9));
    c = mixc(c, tip, clamp(grizzle * .6, 0, 1));
    c = mixc(c, muzzle, clamp(T('muzzle') * 1.1 + T('chin') * .7, 0, 1) * smooth(.66, .5, p[1] - p[2] * .2 + .1));
    c = mixc(c, earC, T('ear') * .15 + T('earIn') * .6);
    c = mixc(c, dark, smooth(1.3, 1.05, E) * .35);
    // Hind soles (seen when the cub sits): heel pad and four toe pads on the flat plantar surface.
    const sole = smooth(.012, .004, p[1]) * smooth(-.15, -.2, p[2]), hx = Math.abs(p[0]) - .125;
    const heel = 1 - smooth(.022, .03, Math.hypot(hx, (p[2] + .3) * .8));
    const toes = Math.max(...[-1.5, -.5, .5, 1.5].map(t => 1 - smooth(.007, .011, Math.hypot(hx - t * .024 * Math.sign(p[0] || 1), p[2] + .225 + Math.abs(t) * .006))));
    const pads = clamp(T('pad') + sole * Math.max(heel, toes), 0, 1);
    c = mixc(c, pad, pads);
    return { c, u: 0, m: 0, f: clamp(1 - pads - smooth(1.6, 1.1, E) * .5, 0, 1) };
  },
  material: { roughness: .88, sheen: .4, sheenColor: '#a68263', freq: 70, aniso: [1, .55, .45], bump: 1.3, albedo: .28, curl: 0,
    stripeFreq: 0, stripeColor: [1, 1, 1], stripeWarp: 0 },
  gait: { duty: .64, offsets: { LH: 0, LF: .25, RH: .5, RF: .75 }, lift: { fore: .07, hind: .048 }, phi: { fore: 32, hind: 21 },
    alphaEnd: -26, alphaFlex: -70, alphaReach: 5, betaEnd: -12, betaFlex: -6, crouch: .015, bob: .014,
    pitch: 1.4, roll: 3, yaw: 3.5, nod: 4.5 },
  rest: { dy: -.3, dz: -.02, pitch: 40, spine: 4, chest: -4, neckLift: 6, headPitch: 6, bodyContact: true,
    legs: { LH: { mode: 'under', dz: .3, dx: .05, alpha: 86, phi: 0 }, RH: { mode: 'under', dz: .3, dx: -.05, alpha: 86, phi: 0 },
      LF: { mode: 'under', dz: .08, dx: -.01, dAlpha: 0, phi: 0 }, RF: { mode: 'under', dz: .08, dx: .01, dAlpha: 0, phi: 0 } } },
  look: { yaw: 70, up: 35, down: 25, neck: [.3, .3] },
  breath: { period: 2.4, amp: .018 },
  animate(A, x) {
    const { t, r } = x;
    A.tail = A.tail.map(() => [0, 0]);
    A.blink = blink(t, 4.1, .7);
    const tw = twitch(t, 4.6, 3.3, .3);
    A.ear = [[tw.l * -14, tw.l * 8, 0], [tw.r * -14, tw.r * 8, 0]];
    A.headTilt = r * 15 * smooth(-.4, .4, Math.sin(TAU * t / 5));
    A.jaw = [r * 3, 0];
  },
};

SPECS['dromedary'] = {
  build(b) {
    axialBones(b, { pelvis: [0, 1.64, -.66], spine: [0, 1.74, -.15], ribs: [0, 1.47, .1], chest: [0, 1.62, .42],
      neck: [0, 1.55, .58], neck2: [0, 1.36, .92], head: [0, 1.88, 1.22], jaw: [0, 1.8, 1.44], ear: [.07, 1.99, 1.2], eye: [.08, 1.95, 1.33] });
    addTail(b, [[0, 1.64, -.92], [0, 1.5, -.965], [0, 1.3, -.975], [0, 1.1, -.955], [0, 1.0, -.945]], [.05, .04, .035, .03, .028], .03, [0, 1.64, -.88], 'tuft');
    for (const [side] of SIDES) {
      addLeg(b, 'fore', side, { S: [.2, 1.4, .42], E: [.2, 1.12, .3], W: [.17, .56, .38], M: [.16, .1, .41], toeZ: .55,
        r: [.13, .09, .085, .055, .05, .048], k: [.1, .05, .04, .04],
        paw: { c: [.16, .042, .475], r: [.095, .042, .12] },
        masses: [{ i: 1, c: [.185, .93, .33], r: [.068, .16, .078], k: .05, tag: 'lowerLeg' }, { i: 1, c: [.17, .57, .395], r: [.055, .06, .055], k: .03, tag: 'callus' }] });
      addLeg(b, 'hind', side, { S: [.2, 1.5, -.68], E: [.22, 1.12, -.48], W: [.19, .62, -.74], M: [.17, .1, -.63], toeZ: -.5,
        r: [.15, .09, .08, .055, .05, .048], k: [.1, .05, .04, .04],
        paw: { c: [.17, .042, -.565], r: [.092, .042, .112] },
        masses: [{ i: 0, c: [.2, 1.33, -.6], r: [.12, .25, .18], k: .1 }, { i: 2, c: [.19, .62, -.755], r: [.05, .065, .055], k: .03, tag: 'hock' }] });
    }
    for (const [s, x] of SIDES) for (const [leg, cx, cz] of [['fore', .16, .475], ['hind', .17, -.565]]) {
      // Broad pads with a restrained two-toe split and two small nails.
      b.cone(leg + s + '3', [cx * x, .07, cz + .04], [cx * x, .05, cz + .14], .011, .016, { k: .012, sub: true });
      for (const t of [-1, 1]) b.blob(leg + s + '3', [(cx + t * .042) * x, .03, cz + .108], [.02, .014, .014], '#4a3c30', { dir: [0, -.2, 1], roughness: .5, seg: [8, 5] });
    }
    b.ell('pelvis', [0, 1.58, -.66], [.22, .25, .28], { k: .14, tag: 'torso' });
    b.ell('spine', [0, 1.46, -.3], [.25, .25, .38], { k: .14, tag: 'torso' });
    b.ell('ribs', [0, 1.48, .1], [.25, .27, .44], { k: .14, tag: 'torso' });
    b.ell('spine', [0, 1.86, -.12], [.175, .28, .37], { k: .2, tag: 'hump' });
    b.ell('spine', [0, 1.75, -.42], [.15, .16, .22], { k: .2, tag: 'hump' });
    b.ell('spine', [0, 1.79, .2], [.16, .13, .25], { k: .2, tag: 'hump' });
    b.ell('chest', [0, 1.55, .4], [.18, .2, .21], { k: .12, tag: 'torso' });
    b.ell('chest', [0, 1.2, .42], [.17, .15, .2], { k: .1, tag: 'brisket' });
    // Continuous S-curved neck: a cubic Bezier sampled into tapering round cones.
    const P = [[0, 1.55, .46], [0, 1.28, .78], [0, 1.36, 1.08], [0, 1.86, 1.2]], radius = t => mix(.2, .076, t ** .5);
    const at = t => [0, 1, 2].map(a => (1 - t) ** 3 * P[0][a] + 3 * (1 - t) ** 2 * t * P[1][a] + 3 * (1 - t) * t * t * P[2][a] + t ** 3 * P[3][a]);
    for (let i = 0; i < 8; i++) b.cone(i < 4 ? 'neck' : 'neck2', at(i / 8), at((i + 1) / 8), radius(i / 8), radius((i + 1) / 8), { k: .06, tag: 'neck' });
    b.ell('head', [0, 1.92, 1.26], [.09, .095, .11], { k: .05, tag: 'head' });
    b.cone('head', [0, 1.9, 1.3], [0, 1.835, 1.55], .085, .062, { k: .05, tag: 'face' });
    // Split, overhanging upper lip with slit nostrils above it; a separate pendulous lower lip.
    for (const [, x] of SIDES) b.ell('head', [.028 * x, 1.8, 1.605], [.036, .044, .05], { k: .025, tag: 'muzzle' });
    b.cone('head', [0, 1.86, 1.66], [0, 1.76, 1.652], .009, .012, { k: .007, sub: true });
    for (const [, x] of SIDES) b.ell('head', [.036 * x, 1.838, 1.628], [.008, .019, .011], { k: .005, sub: true, dir: [0, .55, 1], up: [-x, .35, 0] });
    b.ell('jaw', [0, 1.75, 1.52], [.044, .033, .09], { k: .05, tag: 'chin' });
    b.ell('jaw', [0, 1.742, 1.6], [.036, .024, .042], { k: .018, tag: 'chin' });
    b.cone('jaw', [-.042, 1.766, 1.625], [.042, 1.766, 1.625], .008, .008, { k: .006, sub: true });
    for (const [, x] of SIDES) b.cone('jaw', [.047 * x, 1.772, 1.5], [.033 * x, 1.768, 1.618], .006, .007, { k: .006, sub: true });
    for (const [s, x] of SIDES) {
      b.ell('head', [.065 * x, 1.97, 1.33], [.035, .025, .05], { k: .03, tag: 'head' });
      b.ell('ear' + s, [.062 * x, 1.99, 1.205], [.03, .02, .02], { k: .02, tag: 'ear', dir: [.6 * x, .1, 1] });
      b.shell('ear' + s, { base: [.062 * x, 1.988, 1.208], up: [.45 * x, 1, -.45], facing: [.6 * x, .1, 1], height: .068, width: .032,
        thick: .014, cup: .012, bend: .008, shape: 'round' });
      b.eye('eye' + s, [.04 * x, 1.94, 1.33], [.95 * x, .15, .45], .021, { protrude: .45, iris: '#2f1d12', ring: '#1d1209',
        lid: { open: [.95, .55], tilt: 0, mound: [1.5, 1.4, 1.05], shift: .12, k: .6, lower: -.1 } });
    }
  },
  paint(p, n, T, E) {
    const sand = HEX('#c49a66'), light = HEX('#d9bf95'), dark = HEX('#9c7444'), callus = HEX('#6d5945'), pad = HEX('#544638'), lip = HEX('#a88a6c');
    const legs = T('upperLeg') + T('lowerLeg') + T('pastern') + T('paw');
    let c = mixc(sand, light, clamp(smooth(.0, -.8, n[1]) * .6 + legs * smooth(1.1, .4, p[1]) * .6, 0, 1));
    c = mixc(c, dark, clamp(T('hump') * smooth(.2, .9, n[1]) * .75 + T('neck') * smooth(.3, .95, n[1]) * .35 + T('tuft') * .8, 0, 1));
    c = mixc(c, callus, clamp(T('callus') * smooth(.2, .7, n[2]) + T('hock') * .4 + T('brisket') * smooth(-.6, -.95, n[1]), 0, 1));
    c = mixc(c, pad, T('paw') * smooth(.03, .012, p[1]));
    c = mixc(c, light, T('earIn') * .3);
    c = mixc(c, lip, clamp(T('muzzle') + T('chin'), 0, 1) * smooth(1.56, 1.64, p[2]) * .8);
    const nostril = Math.min(...[-1, 1].map(s => vlen(vsub(p, [.036 * s, 1.838, 1.628]))));
    c = mixc(c, HEX('#4a3727'), smooth(.026, .012, nostril) * .85 + smooth(.012, .004, Math.abs(p[0])) * smooth(1.63, 1.66, p[2]) * .5);
    c = mixc(c, HEX('#5b4632'), smooth(1.3, 1.05, E) * .8);
    return { c, u: 0, m: 0, f: 1 - smooth(1.6, 1.1, E) * .5 };
  },
  material: { roughness: .88, sheen: .45, sheenColor: '#f2dcb4', freq: 95, aniso: [1, .5, .5], bump: .9, albedo: .12, curl: 0,
    stripeFreq: 0, stripeColor: [1, 1, 1], stripeWarp: 0 },
  gait: { duty: .6, offsets: { LH: 0, LF: .04, RH: .5, RF: .54 }, lift: { fore: .13, hind: .12 }, phi: { fore: 26, hind: 24 },
    alphaEnd: -24, alphaFlex: -72, alphaReach: 6, betaEnd: -14, betaFlex: 22, crouch: .03, bob: .028,
    pitch: 1, roll: 4.5, yaw: 2, nod: 5 },
  // Resting beat: stands four-square, nose lifted, chewing side to side with sleepy lids and a slow
  // swaying neck while it turns its head toward the audience.
  rest: { dy: 0, dz: 0, pitch: 0, spine: 0, chest: 0, neckLift: -4, headPitch: 14, bodyContact: false,
    legs: { LF: { mode: 'bind', d: [0, 0, 0] }, RF: { mode: 'bind', d: [0, 0, 0] }, LH: { mode: 'bind', d: [0, 0, 0] }, RH: { mode: 'bind', d: [0, 0, 0] } } },
  look: { yaw: 70, up: 30, down: 30, neck: [.34, .34] },
  breath: { period: 3.6, amp: .012 },
  animate(A, x) {
    const { t, c, wv, r } = x;
    for (let i = 0; i < A.tail.length; i++)
      A.tail[i] = [0, 6 * Math.sin(TAU * (c - i * .1)) * wv + 14 * Math.sin(TAU * (t * .4 - i * .12)) ** 3 * (1 - wv)];
    A.blink = Math.max(blink(t, 4.4, 1.9), .25 * r);
    const tw = twitch(t, 3.9, 4.4, .35);
    A.ear = [[tw.l * -16, tw.l * 10, 0], [tw.r * -16, tw.r * 10, 0]];
    const chew = (1 - wv) * (.5 + .5 * r);
    A.jaw = [chew * (3 + 2 * Math.sin(TAU * t * 1.25)), chew * 8 * Math.sin(TAU * t * 1.25)];
    A.neckSwing = 6 * Math.sin(TAU * (2 * c - .15)) * wv + r * 3 * Math.sin(TAU * t / 6.5);
    A.headTilt = r * 5 * Math.sin(TAU * t / 7.3);
  },
};

function blink(t, period, seed) {
  const ph = ((t + seed) % period + period) % period;
  return ph < .2 ? Math.sin(Math.PI * ph / .2) : 0;
}
function twitch(t, period, seed, dur) {
  const k = Math.floor((t + seed) / period), ph = (t + seed) - k * period;
  const pulse = ph < dur ? Math.sin(Math.PI * ph / dur) : 0, pick = hash3(k, 7, 3);
  return { l: pick < .5 ? pulse : 0, r: pick >= .5 ? pulse : 0 };
}

// ---------------------------------------------------------------------------------------------
// Asset synthesis: sculpt -> polygonise -> simplify -> skin -> paint -> extras -> calibrate.
// ---------------------------------------------------------------------------------------------
const CACHE = new Map();
const AXIAL = ['pelvis', 'spine', 'ribs', 'chest', 'neck', 'neck2', 'head', 'jaw', 'earL', 'earR', 'eyeL', 'eyeR', 'tongue'];

function influence(prims, p, tauMin) {
  const d = prims.map(q => primDistance(q, p[0], p[1], p[2])), dmin = Math.min(...d);
  const bones = new Map(), tags = new Map(); let total = 0;
  prims.forEach((q, i) => {
    const w = Math.exp(-(d[i] - dmin) / Math.max(q.tau ?? q.k * .45, tauMin)); if (w < 1e-4) return;
    bones.set(q.bone, (bones.get(q.bone) ?? 0) + w); tags.set(q.tag, (tags.get(q.tag) ?? 0) + w); total += w;
  });
  for (const [k, v] of tags) tags.set(k, v / total);
  return { bones, tags, total };
}

// Paint functions are authored in the unshifted build coordinates (before centring the support).
function paintVertices(spec, adds, positions, normals, tauMin, eyeDist, shift) {
  const n = positions.length / 3, colours = new Float32Array(n * 3), fur = new Float32Array(n * 3), inf = [];
  for (let v = 0; v < n; v++) {
    const p = [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]], nn = [normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]];
    const it = influence(adds, p, tauMin), T = tag => it.tags.get(tag) ?? 0, out = spec.paint([p[0], p[1], p[2] + shift], nn, T, eyeDist(p));
    colours.set(out.c, v * 3); fur.set([out.u, out.m, out.f], v * 3); inf.push(it);
  }
  return { colours, fur, inf };
}

// Thin ear flap: a cupped inner sheet and a convex outer sheet sharing a crisp rim; the open
// base is buried in the head. Painted with the species coat (tags ear / earIn).
function earShellMesh(e, detail) {
  const U = vnorm(e.up), F = vnorm(vsub(e.facing, vscale(U, vdot(e.facing, U)))), S = vcross(U, F);
  const nu = detail ? e.seg?.[0] ?? 7 : 4, nv = detail ? e.seg?.[1] ?? 8 : 5, pos = [], idx = [], inner = [], uv = [];
  const width = u => e.shape === 'round' ? e.width * Math.sqrt(Math.max(0, 1 - ((u - .3) / .7) ** 2))
    : e.shape === 'cat' ? e.width * (1 - u) ** .62 * (1 - .32 * u) : e.width * (1 - u) ** 1.05;
  for (const face of [0, 1]) for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu, v = -1 + 2 * j / nv, q = 1 - v * v, recess = e.cup * q * (1 - u * u) * (1 - .3 * u);
    const bulge = face ? e.thick * (1 - (e.taper ?? .7) * u) * Math.sqrt(q) : 0;
    pos.push(...vadd(vadd(vadd(e.base, vscale(U, u * e.height)), vscale(S, v * width(u))), vscale(F, -recess - bulge - (e.bend ?? 0) * u * u)));
    inner.push(face === 0); uv.push([u, v]);
  }
  const row = nv + 1, grid = (nu + 1) * row;
  for (const face of [0, 1]) for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = face * grid + i * row + j, b = a + row, c = b + 1, d = a + 1;
    if (face === 0) idx.push(a, d, b, d, c, b); else idx.push(a, b, d, d, b, c);
  }
  const acc = new Float64Array(pos.length);
  for (let f = 0; f < idx.length; f += 3) {
    const [a, b, c] = [idx[f], idx[f + 1], idx[f + 2]], pa = pos.slice(a * 3, a * 3 + 3);
    const nn = vcross(vsub(pos.slice(b * 3, b * 3 + 3), pa), vsub(pos.slice(c * 3, c * 3 + 3), pa));
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) acc[v * 3 + k] += nn[k];
  }
  const nor = [];
  for (let v = 0; v < pos.length / 3; v++) {
    const a = [acc[v * 3], acc[v * 3 + 1], acc[v * 3 + 2]];
    nor.push(...(vlen(a) > 1e-12 ? vnorm(a) : inner[v] ? F : vscale(F, -1)));
  }
  return { pos, nor, idx, inner, uv };
}

function surfaceNormals(prims, positions, triangles, h) {
  const n = positions.length / 3, mesh = new Float64Array(n * 3), out = new Float32Array(n * 3);
  for (let f = 0; f < triangles.length; f += 3) {
    const [a, b, c] = [triangles[f], triangles[f + 1], triangles[f + 2]];
    const pa = [positions[a * 3], positions[a * 3 + 1], positions[a * 3 + 2]];
    const nn = vcross(vsub([positions[b * 3], positions[b * 3 + 1], positions[b * 3 + 2]], pa), vsub([positions[c * 3], positions[c * 3 + 1], positions[c * 3 + 2]], pa));
    for (const v of [a, b, c]) for (let i = 0; i < 3; i++) mesh[v * 3 + i] += nn[i];
  }
  for (let v = 0; v < n; v++) {
    const p = [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]], m = vnorm([mesh[v * 3], mesh[v * 3 + 1], mesh[v * 3 + 2]]);
    const g = gradient(nearList(prims, p, 2 * h), p, h * .25);
    out.set(vdot(g, m) > .35 && p[1] > 1e-5 ? g : m, v * 3);
  }
  return out;
}

function meshNormals(positions, triangles) {
  const n = positions.length / 3, acc = new Float64Array(n * 3), out = new Float32Array(n * 3);
  for (let f = 0; f < triangles.length; f += 3) {
    const a = triangles[f], b = triangles[f + 1], c = triangles[f + 2];
    const ux = positions[b * 3] - positions[a * 3], uy = positions[b * 3 + 1] - positions[a * 3 + 1], uz = positions[b * 3 + 2] - positions[a * 3 + 2];
    const vx = positions[c * 3] - positions[a * 3], vy = positions[c * 3 + 1] - positions[a * 3 + 1], vz = positions[c * 3 + 2] - positions[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) { acc[v * 3] += nx; acc[v * 3 + 1] += ny; acc[v * 3 + 2] += nz; }
  }
  for (let v = 0; v < n; v++) out.set(vnorm([acc[v * 3], acc[v * 3 + 1], acc[v * 3 + 2]]), v * 3);
  return out;
}

function rayToSurface(prims, from, dir, h) {
  const list = prims.filter(p => !p.sub || true), f = t => fieldOf(list, ...vadd(from, vscale(dir, t)));
  let a = 0, b = h * .5;
  if (f(0) >= 0) throw new RangeError('Animal eye origin must start inside the head');
  while (f(b) < 0) { a = b; b += h * .5; if (b > 1) throw new RangeError('Animal eye ray escaped'); }
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (f(m) < 0) a = m; else b = m; }
  return vadd(from, vscale(dir, (a + b) / 2));
}

function ellipsoidMesh(c, r, axes, segW, segH, colourAt) {
  const [X, Y, Z] = axes, pos = [], nor = [], col = [], idx = [];
  for (let j = 0; j <= segH; j++) {
    const th = Math.PI * j / segH;
    for (let i = 0; i <= segW; i++) {
      const ph = TAU * i / segW, l = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
      const p = vadd(c, vadd(vadd(vscale(X, l[0] * r[0]), vscale(Y, l[1] * r[1])), vscale(Z, l[2] * r[2])));
      const nn = vnorm(vadd(vadd(vscale(X, l[0] / r[0]), vscale(Y, l[1] / r[1])), vscale(Z, l[2] / r[2])));
      pos.push(...p); nor.push(...nn); col.push(...colourAt(l));
    }
  }
  const row = segW + 1;
  for (let j = 0; j < segH; j++) for (let i = 0; i < segW; i++) {
    const a = j * row + i, b = a + row, cc = b + 1, d = a + 1;
    if (j !== 0) idx.push(a, b, d);
    if (j !== segH - 1) idx.push(b, cc, d);
  }
  return { pos, nor, col, idx };
}

function placeEyes(b, prims, h) {
  return b.extras.filter(e => e.type === 'eye').map(e => {
    const dir = vnorm(e.dir), surface = rayToSurface(prims, e.from, dir, h);
    e.center = vsub(surface, vscale(dir, e.r * (1 - e.protrude))); e.axis = dir;
    b.bones[b.index.get(e.bone)].pos = e.center;
    return { c: e.center, r: e.r };
  });
}

// Eyelids: a soft mound around the eyeball with an almond opening carved into it (lid.open =
// [half-width, half-height] in eye radii, lid.tilt = outer-corner lift in degrees).
function lidPrims(e, bone) {
  const L = e.lid, r = e.r, d = e.axis, [X, Y] = basis(d, [0, 1, 0]), side = Math.sign(e.center[0]) || 1;
  const t = (L.tilt ?? 0) * DEG * side, up = vnorm(vsub(vscale(Y, Math.cos(t)), vscale(X, Math.sin(t))));
  const mound = L.mound ?? [1.45, 1.3, 1], open = L.open ?? [1.02, .62];
  return [
    makeEllipsoid(vadd(e.center, vscale(d, (L.shift ?? .12) * r)), vscale(mound, r), { dir: d, up, k: (L.k ?? .6) * r, bone, tag: 'lid' }),
    makeEllipsoid(vadd(vadd(e.center, vscale(d, .95 * r)), vscale(up, (L.lower ?? 0) * r)), [open[0] * r, open[1] * r, .9 * r],
      { dir: d, up, k: .2 * r, bone, sub: true }),
  ];
}

function buildGloss(b, detail) {
  const parts = [];
  for (const e of b.extras) {
    if (e.type === 'eye') {
      const iris = HEX(e.iris), ring = HEX(e.ring), black = HEX('#050404');
      const irisCos = Math.cos((e.pupil === 'slit' ? 58 : 46) * DEG);
      const colourAt = l => {
        if (l[2] < irisCos) return ring;
        const pupil = e.pupil === 'slit' ? Math.abs(l[0]) < .13 * (1 - l[1] * l[1] * .6) && l[2] > .55 : l[2] > Math.cos(24 * DEG);
        if (pupil) return black;
        return mixc(iris, ring, smooth(irisCos + .25, irisCos, l[2]) * .8);
      };
      const seg = detail ? [18, 12] : [10, 7];
      parts.push({ bone: e.bone, rough: .08, ...ellipsoidMesh(e.center, [e.r, e.r, e.r], basis(e.axis, [0, 1, 0]), seg[0], seg[1], colourAt) });
    } else if (e.type === 'blob') {
      const colour = HEX(e.colour), seg = e.seg ?? [16, 10];
      parts.push({ bone: e.bone, rough: e.roughness ?? .4, ...ellipsoidMesh(e.c, e.r, e.dir ? basis(e.dir, [0, 1, 0]) : [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
        detail ? seg[0] : Math.max(6, seg[0] >> 1), detail ? seg[1] : Math.max(4, seg[1] >> 1), () => colour) });
    }
  }
  return parts;
}

function synthesize(species, detail) {
  const key = `${species}:${detail}`;
  if (CACHE.has(key)) return CACHE.get(key);
  const spec = SPECS[species], meta = ANIMAL_SPECIES[species], b = modelBuilder();
  spec.build(b);
  const toeZ = b.legs.map(l => l.toe[2]), shift = (Math.min(...toeZ) + Math.max(...toeZ)) / 2;
  const sh = p => [p[0], p[1], p[2] - shift];
  b.bones.forEach(bone => { bone.pos = sh(bone.pos); });
  b.legs.forEach(l => { l.toe = sh(l.toe); });
  b.extras.forEach(e => { for (const key of ['c', 'from', 'base']) if (e[key]) e[key] = sh(e[key]); });
  const prims = b.ops.map(op => {
    const o = { ...op.o, bone: b.index.get(op.bone) };
    if (o.bone === undefined) throw new Error(`Unknown animal bone ${op.bone}`);
    return op.type === 'e' ? makeEllipsoid(sh(op.c), op.r, o) : makeCone(sh(op.a), sh(op.b), op.ra, op.rb, o);
  });
  const scale = meta.heightMetres, tauMin = scale * .007;
  const eyes = placeEyes(b, prims, scale * .004), eyeDist = p => eyes.reduce((m, e) => Math.min(m, vlen(vsub(p, e.c)) / e.r), Infinity);
  for (const e of b.extras) if (e.type === 'eye' && e.lid) prims.push(...lidPrims(e, b.index.get('head')));
  const adds = prims.filter(p => !p.sub);
  const fineTarget = detail ? 80000 : 20000, target = detail ? 11600 : 4000, h0 = scale * .05;
  const coarse = polygonize(prims, h0), h = h0 * Math.sqrt(coarse.triangles.length / 3 / fineTarget);
  const fine = polygonize(prims, h);
  projectToSurface(prims, fine.positions, h);
  let fineNormals = surfaceNormals(prims, fine.positions, fine.triangles, h);
  let prepaint = paintVertices(spec, adds, fine.positions, fineNormals, tauMin, eyeDist, shift);
  if (spec.displace) {
    // Coat relief (e.g. curls) displaces the sculpted surface along its normal before simplification.
    for (let v = 0; v < fine.positions.length / 3; v++) {
      const p = [fine.positions[v * 3], fine.positions[v * 3 + 1], fine.positions[v * 3 + 2]], n = fineNormals.subarray(v * 3, v * 3 + 3);
      const tags = prepaint.inf[v].tags, offset = p[1] < 1e-5 ? 0 : spec.displace([p[0], p[1], p[2] + shift], n, tag => tags.get(tag) ?? 0, eyeDist(p));
      for (let a = 0; a < 3; a++) fine.positions[v * 3 + a] += n[a] * offset;
      if (fine.positions[v * 3 + 1] < 0) fine.positions[v * 3 + 1] = 0;
    }
    fineNormals = meshNormals(fine.positions, fine.triangles);
    prepaint = paintVertices(spec, adds, fine.positions, fineNormals, tauMin, eyeDist, shift);
  }
  const shells = b.extras.filter(e => e.type === 'ear').map(e => {
    const m = earShellMesh(e, detail), col = [], fur = [];
    for (let v = 0; v < m.pos.length / 3; v++) {
      const [eu, ev] = m.uv[v], centre = m.inner[v] ? smooth(.85, .4, Math.abs(ev)) * smooth(1, .6, eu) : 0;
      const p = m.pos.slice(v * 3, v * 3 + 3), T = tag => tag === 'ear' ? 1 : tag === 'earIn' ? centre : tag === 'earInner' ? +m.inner[v] : 0;
      const out = spec.paint([p[0], p[1], p[2] + shift], m.nor.slice(v * 3, v * 3 + 3), T, eyeDist(p)); col.push(...out.c); fur.push(out.u, out.m, out.f);
    }
    return { bone: e.bone, pos: m.pos, nor: m.nor, idx: m.idx, col, fur };
  });
  const gloss = buildGloss(b, detail), extras = [...shells, ...gloss];
  const extraTriangles = extras.reduce((s, e) => s + e.idx.length / 3, 0);
  const simple = simplify(fine.positions, fine.triangles, target - extraTriangles, prepaint.colours, .6);
  const positions = simple.positions, furTris = simple.triangles, nv = positions.length / 3;
  for (let v = 0; v < nv; v++) if (positions[v * 3 + 1] < 1e-5) positions[v * 3 + 1] = 0;
  const normals = spec.displace ? meshNormals(positions, furTris) : surfaceNormals(prims, positions, furTris, h);
  const painted = paintVertices(spec, adds, positions, normals, tauMin, eyeDist, shift);
  const ne = extras.reduce((s, e) => s + e.pos.length / 3, 0), total = nv + ne;
  const out = { position: new Float32Array(total * 3), normal: new Float32Array(total * 3), color: new Float32Array(total * 3),
    furData: new Float32Array(total * 3), skinIndex: new Uint16Array(total * 4), skinWeight: new Float32Array(total * 4) };
  out.position.set(positions); out.normal.set(normals); out.color.set(painted.colours); out.furData.set(painted.fur);
  painted.inf.forEach((it, v) => {
    const top = [...it.bones].sort((a, c) => c[1] - a[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0);
    top.forEach(([bone, w], i) => { out.skinIndex[v * 4 + i] = bone; out.skinWeight[v * 4 + i] = w / sum; });
  });
  const index = [...furTris];
  let base = nv, glossStart = 0;
  for (const e of extras) {
    if (e === gloss[0]) glossStart = index.length;
    out.position.set(e.pos, base * 3); out.normal.set(e.nor, base * 3); out.color.set(e.col, base * 3);
    if (e.fur) out.furData.set(e.fur, base * 3);
    else for (let v = 0; v < e.pos.length / 3; v++) out.furData[(base + v) * 3] = e.rough ?? .3;
    const bone = b.index.get(e.bone);
    for (let v = 0; v < e.pos.length / 3; v++) { out.skinIndex[(base + v) * 4] = bone; out.skinWeight[(base + v) * 4] = 1; }
    for (const i of e.idx) index.push(i + base);
    base += e.pos.length / 3;
  }
  if (!gloss.length) glossStart = index.length;
  canonicalise(out);
  const bones = b.bones.map(bone => ({ name: bone.name, parent: bone.parent, pos: bone.pos }));
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < total; v++) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], out.position[v * 3 + a]); hi[a] = Math.max(hi[a], out.position[v * 3 + a]); }
  const data = {
    species, detail, attributes: out, index: total < 65536 ? Uint16Array.from(index) : Uint32Array.from(index), groups: [[0, glossStart, 0], [glossStart, index.length - glossStart, 1]],
    bones, legs: b.legs.map(l => ({ ...l, chain: l.chain.map(name => b.index.get(name)) })), tails: b.tails.map(n => b.index.get(n)),
    tailElevation: b.tailDirs.map(d => Math.atan2(d[1], Math.hypot(d[0], d[2])) / DEG),
    bounds: { min: lo, max: hi }, furVertices: nv, h, sculptedTriangles: furTris.length / 3,
  };
  data.rig = rigInfo(data, spec);
  data.rest = calibrateRest(data, spec);
  CACHE.set(key, data);
  return data;
}

function rigInfo(data, spec) {
  const index = new Map(data.bones.map((b, i) => [b.name, i])), named = {};
  for (const name of [...AXIAL, 'root']) named[name] = index.get(name) ?? -1;
  const offsets = data.bones.map(b => b.parent < 0 ? [...b.pos] : vsub(b.pos, data.bones[b.parent].pos));
  const legs = data.legs.map(l => {
    const J = l.chain.map(i => data.bones[i].pos), [S, E, W, M] = J;
    const mw = vnorm(vsub(W, M)), plane = vnorm(vcross(vsub(W, S), vsub(E, S)));
    const sw = vnorm(vsub(W, S)), poleRaw = vsub(vsub(E, S), vscale(sw, vdot(vsub(E, S), sw)));
    const frames = [0, 1, 2].map(j => { const y = vnorm(vsub(J[j + 1], J[j])), x = vnorm(vsub(plane, vscale(y, vdot(plane, y)))); return [x, y, vcross(x, y)]; });
    return { id: l.id, kind: l.kind, side: l.side, chain: l.chain, parent: data.bones[l.chain[0]].parent,
      lengths: [vlen(vsub(E, S)), vlen(vsub(W, E)), vlen(vsub(M, W))], M0: M, T0: l.toe, lat: mw[0], a0: Math.atan2(-mw[2], mw[1]),
      pole: vnorm(poleRaw), plane, frames, phase: spec.gait.offsets[l.id] };
  });
  const groups = new Int8Array(data.attributes.position.length / 3), legOf = new Map();
  legs.forEach((leg, li) => { leg.chain.forEach((bone, j) => legOf.set(bone, j === 0 ? -1 : li)); });
  const tails = new Set(data.tails);
  for (let v = 0; v < groups.length; v++) {
    const bone = data.attributes.skinIndex[v * 4];
    groups[v] = tails.has(bone) ? -2 : legOf.has(bone) && legOf.get(bone) >= 0 ? legOf.get(bone) : -1;
  }
  const deferred = new Uint8Array(data.bones.length), legBones = new Set(legs.flatMap(l => l.chain));
  const under = (i, ancestor) => { for (; i >= 0; i = data.bones[i].parent) if (i === ancestor) return true; return false; };
  data.bones.forEach((b, i) => { if (under(i, named.neck) || legBones.has(i)) deferred[i] = 1; });
  const headChildren = data.bones.map((b, i) => i).filter(i => i !== named.head && !legBones.has(i) && under(i, named.head));
  const eyeMid = vlerp(data.bones[named.eyeL].pos, data.bones[named.eyeR].pos, .5);
  return { named, offsets, legs, groups, deferred, headChildren, gaze: vsub(eyeMid, data.bones[named.head].pos) };
}

// ---------------------------------------------------------------------------------------------
// Pose solver (THREE-free quaternion math). Bind rotations are identity, so a bone's root-frame
// transform is (gp, gq) and skinning is v' = gp + gq * (scale * (v - bindPos)).
// ---------------------------------------------------------------------------------------------
const qid = () => [0, 0, 0, 1];
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qconj = q => [-q[0], -q[1], -q[2], q[3]];
const qaxis = (axis, angle) => { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; };
const qrot = (q, v) => {
  const x = q[0], y = q[1], z = q[2], w = q[3], ix = w * v[0] + y * v[2] - z * v[1], iy = w * v[1] + z * v[0] - x * v[2], iz = w * v[2] + x * v[1] - y * v[0], iw = -x * v[0] - y * v[1] - z * v[2];
  return [ix * w - iw * x - iy * z + iz * y, iy * w - iw * y - iz * x + ix * z, iz * w - iw * z - ix * y + iy * x];
};
const qnorm = q => { const l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
function qpow(q, t) {
  const n = qnorm(q); let x = n[0], y = n[1], z = n[2], w = n[3]; if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const s = Math.sqrt(x * x + y * y + z * z); if (s < 1e-9) return qid();
  return qaxis([x / s, y / s, z / s], 2 * Math.atan2(s, w) * t);
}
const qslerp = (a, b, t) => qmul(a, qpow(qmul(qconj(a), b), t));
// Yaw (about +Y), then pitch (about -X: nose up), then roll (about +Z), in closed form.
function qe(pitchUp, yawLeft, rollLeftUp) {
  const sy = Math.sin(yawLeft / 2), cy = Math.cos(yawLeft / 2), sp = Math.sin(-pitchUp / 2), cp = Math.cos(-pitchUp / 2);
  const sr = Math.sin(rollLeftUp / 2), cr = Math.cos(rollLeftUp / 2);
  const x = cy * sp, y = sy * cp, z = -sy * sp, w = cy * cp;
  return [x * cr + y * sr, y * cr - x * sr, z * cr + w * sr, w * cr - z * sr];
}
function qframe(F1, F0) {
  const a = F1[0], b = F1[1], c = F1[2], d = F0[0], e = F0[1], f = F0[2];
  const m11 = a[0] * d[0] + b[0] * e[0] + c[0] * f[0], m12 = a[0] * d[1] + b[0] * e[1] + c[0] * f[1], m13 = a[0] * d[2] + b[0] * e[2] + c[0] * f[2];
  const m21 = a[1] * d[0] + b[1] * e[0] + c[1] * f[0], m22 = a[1] * d[1] + b[1] * e[1] + c[1] * f[1], m23 = a[1] * d[2] + b[1] * e[2] + c[1] * f[2];
  const m31 = a[2] * d[0] + b[2] * e[0] + c[2] * f[0], m32 = a[2] * d[1] + b[2] * e[1] + c[2] * f[1], m33 = a[2] * d[2] + b[2] * e[2] + c[2] * f[2];
  const tr = m11 + m22 + m33;
  if (tr > 0) { const s = .5 / Math.sqrt(tr + 1); return [(m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, .25 / s]; }
  if (m11 > m22 && m11 > m33) { const s = 2 * Math.sqrt(1 + m11 - m22 - m33); return [.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s]; }
  if (m22 > m33) { const s = 2 * Math.sqrt(1 + m22 - m11 - m33); return [(m12 + m21) / s, .25 * s, (m23 + m32) / s, (m13 - m31) / s]; }
  const s = 2 * Math.sqrt(1 + m33 - m11 - m22); return [(m13 + m31) / s, (m23 + m32) / s, .25 * s, (m21 - m12) / s];
}
const dirFrom = (lat, a) => { const s = Math.sqrt(Math.max(0, 1 - lat * lat)); return [lat, Math.cos(a) * s, -Math.sin(a) * s]; };

function keyed(keys, x) {
  for (let i = 1; i < keys.length; i++) if (x <= keys[i][0]) return mix(keys[i - 1][1], keys[i][1], smooth(keys[i - 1][0], keys[i][0], x));
  return keys[keys.length - 1][1];
}

function walkTarget(leg, cycle, g, stride) {
  const fore = leg.kind === 'fore', duty = g.duty, u = ((cycle - leg.phase) % 1 + 1) % 1;
  const phiMax = (fore ? g.phi.fore : g.phi.hind) * DEG, lift = fore ? g.lift.fore : g.lift.hind;
  const end = fore ? g.alphaEnd : g.betaEnd, flex = fore ? g.alphaFlex : g.betaFlex, reach = fore ? g.alphaReach : 0;
  let tz, ty = 0, phi, da;
  if (u < duty) {
    const s = u / duty;
    tz = stride * duty * (.5 - s); phi = phiMax * smooth(.6, 1, s) ** 1.4; da = end * smooth(.2, 1, s);
  } else {
    const w = (u - duty) / (1 - duty), e = w * w * w * (w * (6 * w - 15) + 10);
    tz = -stride * duty / 2 + stride * e - stride * (1 - duty) * w;
    ty = lift * Math.sin(Math.PI * w ** .85) ** 1.3;
    phi = phiMax * (1 - smooth(0, .5, w)) + (fore ? 12 : 6) * DEG * Math.sin(Math.PI * w);
    da = keyed([[0, end], [.38, flex], [.8, reach], [1, 0]], w);
  }
  const T = [leg.T0[0], ty, leg.T0[2] + tz], paw = qaxis([1, 0, 0], phi);
  return { M: vadd(T, qrot(paw, vsub(leg.M0, leg.T0))), dir: dirFrom(leg.lat, leg.a0 + da * DEG), paw };
}

const blendTarget = (a, b, t) => ({ M: vlerp(a.M, b.M, t), dir: vnorm(vlerp(a.dir, b.dir, t)), paw: qslerp(a.paw, b.paw, t) });

function solveLeg(leg, S0, target, parentQ) {
  const [l1, l2, l3] = leg.lengths, maxR = (l1 + l2) * .985, M = target.M;
  let dir = target.dir, W = vadd(M, vscale(dir, l3)), clamped = false, S = S0;
  const ratio = vlen(vsub(W, S)) / (l1 + l2);
  if (vlen(vsub(W, S)) > maxR) {
    const toS = vnorm(vsub(S, M)), at = s => vnorm(vlerp(dir, toS, s)), far = s => vlen(vsub(vadd(M, vscale(at(s), l3)), S)) > maxR;
    if (far(.75)) {
      // Girdle slide: the scapula/pelvis rolls the proximal joint toward an outreaching foot.
      dir = at(.75); W = vadd(M, vscale(dir, l3));
      const deficit = vlen(vsub(W, S)) - maxR, slide = Math.min(deficit, (l1 + l2) * .2);
      S = vadd(S, vscale(vnorm(vsub(W, S)), slide)); clamped = deficit > slide;
    } else {
      let lo = 0, hi = .75; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (far(m)) lo = m; else hi = m; }
      dir = at(hi);
    }
    W = vadd(M, vscale(dir, l3));
  }
  const SW = vsub(W, S), u = vnorm(SW), d = clamp(vlen(SW), Math.abs(l1 - l2) + 1e-5, maxR), Wr = vadd(S, vscale(u, d));
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  let bend = qrot(parentQ, leg.pole); bend = vsub(bend, vscale(u, vdot(bend, u)));
  if (vlen(bend) < 1e-6) { const f = qrot(parentQ, [0, 0, leg.kind === 'fore' ? -1 : 1]); bend = vsub(f, vscale(u, vdot(f, u))); }
  bend = vnorm(bend);
  const K = vadd(vadd(S, vscale(u, a)), vscale(bend, hh));
  const Mr = vlen(vsub(Wr, W)) < 1e-9 ? M : vadd(Wr, vscale(vnorm(vsub(M, Wr)), l3));
  let plane = vcross(vsub(Wr, S), vsub(K, S));
  plane = vlen(plane) < 1e-10 ? qrot(parentQ, leg.plane) : vnorm(plane);
  const J = [S, K, Wr, Mr], rot = [0, 1, 2].map(j => {
    const y = vnorm(vsub(J[j + 1], J[j])), x = vnorm(vsub(plane, vscale(y, vdot(plane, y))));
    return qframe([x, y, vcross(x, y)], leg.frames[j]);
  });
  return { J, rot, paw: target.paw, ratio, clamped };
}

function restTarget(leg, L, lift, S, chestP, chestQ, hand) {
  if (L.mode === 'reach') {
    // A resting limb placed relative to its own girdle joint (e.g. forepaws on the knees), not on the ground.
    return { M: vadd(S, L.d), dir: dirFrom(0, L.alpha * DEG), paw: qaxis([1, 0, 0], (L.phi ?? 0) * DEG) };
  }
  if (L.mode === 'chest') {
    return { M: vadd(chestP, qrot(chestQ, vadd(L.offset, hand))), dir: qrot(chestQ, dirFrom(0, L.alpha * DEG)),
      paw: qmul(chestQ, qaxis([1, 0, 0], (L.phi ?? 0) * DEG)) };
  }
  const base = L.mode === 'under' ? [leg.M0[0] + (L.dx ?? 0), leg.M0[1] + (L.y ?? 0), S[2] + L.dz] : vadd(leg.M0, L.d);
  const a = L.alpha !== undefined ? L.alpha * DEG : leg.a0 + (L.dAlpha ?? 0) * DEG;
  return { M: vadd(base, [0, lift, 0]), dir: dirFrom(L.alpha !== undefined ? 0 : leg.lat, a), paw: qaxis([1, 0, 0], (L.phi ?? 0) * DEG) };
}

function solvePose(data, spec, R, st, lookLocal = null) {
  const rig = data.rig, N = rig.named, g = spec.gait, n = data.bones.length, meta = ANIMAL_SPECIES[data.species];
  const num = (x, d = 0) => Number.isFinite(+x) ? +x : d;
  const walk = clamp(num(st.walk), 0, 1), rest = smooth(0, 1, clamp(num(st.rest), 0, 1));
  const cyc = ((num(st.cycle) % 1) + 1) % 1, t = num(st.time), lw = clamp(num(st.lookWeight), 0, 1);
  const ws = smooth(0, 1, walk), wv = ws * (1 - rest);
  const lq = Array.from({ length: n }, qid), sc = Array.from({ length: n }, () => [1, 1, 1]);
  const off = rig.offsets.map(o => [o[0], o[1], o[2]]), gp = Array.from({ length: n }, () => [0, 0, 0]), gq = Array.from({ length: n }, qid);
  const parents = rig.parents ?? data.bones.map(b => b.parent);
  const A = { tail: data.tails.map(() => [0, 0]), ear: [[0, 0, 0], [0, 0, 0]], blink: 0, jaw: [0, 0], tongue: [0, 1], headTilt: 0, hand: [0, 0, 0], neckSwing: 0 };
  spec.animate(A, { t, c: cyc, wv, r: rest });
  const fk = i => {
    const p = parents[i], q = gq[i], o = off[i], l = lq[i];
    if (p < 0) { q[0] = l[0]; q[1] = l[1]; q[2] = l[2]; q[3] = l[3]; gp[i][0] = o[0]; gp[i][1] = o[1]; gp[i][2] = o[2]; return; }
    const a = gq[p], ax = a[0], ay = a[1], az = a[2], aw = a[3];
    q[0] = aw * l[0] + ax * l[3] + ay * l[2] - az * l[1]; q[1] = aw * l[1] - ax * l[2] + ay * l[3] + az * l[0];
    q[2] = aw * l[2] + ax * l[1] - ay * l[0] + az * l[3]; q[3] = aw * l[3] - ax * l[0] - ay * l[1] - az * l[2];
    const ix = aw * o[0] + ay * o[2] - az * o[1], iy = aw * o[1] + az * o[0] - ax * o[2], iz = aw * o[2] + ax * o[1] - ay * o[0], iw = -ax * o[0] - ay * o[1] - az * o[2];
    const g = gp[i], b = gp[p];
    g[0] = b[0] + ix * aw - iw * ax - iy * az + iz * ay; g[1] = b[1] + iy * aw - iw * ay - iz * ax + ix * az; g[2] = b[2] + iz * aw - iw * az - ix * ay + iy * ax;
  };
  off[N.pelvis][1] += (-g.crouch + g.bob * Math.cos(2 * TAU * (cyc - .12))) * wv + R.dy * rest;
  const restRaw = clamp(num(st.rest), 0, 1), transit = R.transit && restRaw > 0 && restRaw < 1 ? transitLift(R.transit, restRaw) : null;
  if (transit) off[N.pelvis][1] += transit.body;
  off[N.pelvis][2] += (R.dz ?? 0) * rest;
  const pitch = (g.pitch * Math.sin(2 * TAU * (cyc - .05)) * wv + R.pitch * rest) * DEG;
  const roll = -g.roll * Math.sin(TAU * (cyc - .05)) * wv * DEG, yaw = g.yaw * Math.sin(TAU * (cyc - .1)) * wv * DEG;
  lq[N.pelvis] = qe(pitch, yaw, roll);
  lq[N.spine] = qe((R.spine ?? 0) * rest * DEG, -yaw * .45, -roll * .4);
  lq[N.chest] = qe(((R.chest ?? 0) - (R.chestFlex ?? 0)) * rest * DEG, -yaw * .45, -roll * .4);
  const br = Math.sin(TAU * t / spec.breath.period) * spec.breath.amp;
  sc[N.ribs] = [1 + br, 1 + br * .8, 1 + br * .3];
  data.tails.forEach((ti, i) => { lq[ti] = qe((A.tail[i][0] + (i === 0 ? (R.tailLift ?? 0) * rest : 0)) * DEG, A.tail[i][1] * DEG, 0); });
  for (let i = 0; i < n; i++) if (!rig.deferred[i]) fk(i);
  if (R.tailCurl && rest > 0) data.tails.forEach((ti, i) => {
    const [pitchDown, yawRight] = R.tailCurl[i] ?? R.tailCurl[R.tailCurl.length - 1], p = data.bones[ti].parent;
    const goal = qmul(qconj(gq[p]), qe((pitchDown + data.tailElevation[i]) * DEG + (i === 0 ? (R.tailLift ?? 0) * DEG : 0), yawRight * DEG, 0));
    lq[ti] = qslerp(lq[ti], qmul(goal, qe(A.tail[i][0] * DEG * .3, A.tail[i][1] * DEG * .3, 0)), rest); fk(ti);
  });

  const neckLift = qe(((R.neckLift ?? 0) * rest + A.neckSwing) * DEG, 0, 0);
  lq[N.neck] = neckLift; fk(N.neck); fk(N.neck2); fk(N.head);
  let lookYaw = 0, lookPitch = 0;
  if (lookLocal && lw > 0) {
    const d = vsub(lookLocal, vadd(gp[N.head], qrot(gq[N.head], rig.gaze)));
    lookYaw = clamp(Math.atan2(d[0], d[2]), -spec.look.yaw * DEG, spec.look.yaw * DEG);
    lookPitch = clamp(Math.atan2(d[1], Math.hypot(d[0], d[2])), -spec.look.down * DEG, spec.look.up * DEG);
  }
  const basePitch = ((R.headPitch ?? 0) * rest + g.nod * Math.sin(2 * TAU * (cyc - .2)) * wv) * DEG;
  const H = qe(mix(basePitch, lookPitch, lw), lookYaw * lw, A.headTilt * DEG);
  lq[N.neck] = qmul(qpow(qmul(qconj(gq[N.chest]), H), spec.look.neck[0]), neckLift); fk(N.neck);
  lq[N.neck2] = qpow(qmul(qconj(gq[N.neck]), H), spec.look.neck[1]); fk(N.neck2);
  lq[N.head] = qmul(qconj(gq[N.neck2]), H); fk(N.head);
  lq[N.jaw] = qe(-A.jaw[0] * DEG, A.jaw[1] * DEG, 0);
  lq[N.earL] = qe(A.ear[0][0] * DEG, A.ear[0][1] * DEG, A.ear[0][2] * DEG);
  lq[N.earR] = qe(A.ear[1][0] * DEG, -A.ear[1][1] * DEG, -A.ear[1][2] * DEG);
  const lid = 1 - .88 * clamp(A.blink, 0, 1); sc[N.eyeL] = [1, lid, 1]; sc[N.eyeR] = [1, lid, 1];
  if (N.tongue >= 0) { lq[N.tongue] = qe(-A.tongue[0] * DEG, 0, 0); sc[N.tongue] = [1, 1, A.tongue[1]]; }
  for (const i of rig.headChildren) fk(i);

  const info = { ratio: [], clamped: [], toes: [] };
  rig.legs.forEach((leg, li) => {
    const [c0, c1, c2, c3] = leg.chain; fk(c0);
    const S = gp[c0], stand = { M: leg.M0, dir: dirFrom(leg.lat, leg.a0), paw: qid() };
    let target = ws > 0 ? blendTarget(stand, walkTarget(leg, cyc, g, meta.strideMetres), ws) : stand;
    if (rest > 0) {
      const L = R.legs[leg.id], lift = R.legLift?.[leg.id] ?? 0;
      target = blendTarget(target, restTarget(leg, L, lift, S, gp[N.chest], gq[N.chest], L.mode === 'chest' ? A.hand : [0, 0, 0]), rest);
      if (transit) target.M = vadd(target.M, [0, transit.legs[leg.id] ?? 0, 0]);
    }
    const sol = solveLeg(leg, S, target, gq[leg.parent]);
    [c0, c1, c2].forEach((c, j) => { gq[c] = sol.rot[j]; gp[c] = sol.J[j]; });
    off[c0] = qrot(qconj(gq[leg.parent]), vsub(sol.J[0], gp[leg.parent]));
    gq[c3] = sol.paw; gp[c3] = sol.J[3];
    lq[c0] = qmul(qconj(gq[leg.parent]), gq[c0]); lq[c1] = qmul(qconj(gq[c0]), gq[c1]);
    lq[c2] = qmul(qconj(gq[c1]), gq[c2]); lq[c3] = qmul(qconj(gq[c2]), gq[c3]);
    info.ratio.push(sol.ratio); info.clamped.push(sol.clamped); info.toes.push(vadd(gp[c3], qrot(gq[c3], vsub(leg.T0, leg.M0))));
  });
  return { lq, sc, off, gp, gq, info };
}

function skinPose(data, pose) {
  const { position, skinIndex, skinWeight } = data.attributes, n = position.length / 3, out = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 4; k++) {
      const w = skinWeight[v * 4 + k]; if (!w) continue;
      const j = skinIndex[v * 4 + k], b = data.bones[j].pos, s = pose.sc[j];
      const r = qrot(pose.gq[j], [(position[v * 3] - b[0]) * s[0], (position[v * 3 + 1] - b[1]) * s[1], (position[v * 3 + 2] - b[2]) * s[2]]);
      x += w * (pose.gp[j][0] + r[0]); y += w * (pose.gp[j][1] + r[1]); z += w * (pose.gp[j][2] + r[2]);
    }
    out[v * 3] = x; out[v * 3 + 1] = y; out[v * 3 + 2] = z;
  }
  return out;
}

// Rest choreography is fitted once per species: rump/sternum on the ground, supporting feet
// planted, unreachable front supports resolved by flexing the chest, tail kept above ground.
function calibrateRest(data, spec) {
  const R = structuredClone(spec.rest); R.legLift = {}; R.tailLift = 0; R.chestFlex = 0;
  const { groups, legs } = data.rig, scale = ANIMAL_SPECIES[data.species].heightMetres;
  for (let iter = 0; iter < 12; iter++) {
    const pose = solvePose(data, spec, R, { rest: 1 }), pos = skinPose(data, pose);
    const grounded = leg => R.legs[leg.id].ground !== false && !['chest', 'reach'].includes(R.legs[leg.id].mode);
    if (iter < 8 && legs.some((leg, li) => grounded(leg) && pose.info.clamped[li])) R.chestFlex += 3;
    let body = Infinity, tail = Infinity; const legMin = legs.map(() => Infinity);
    for (let v = 0; v < groups.length; v++) {
      const y = pos[v * 3 + 1], gI = groups[v];
      if (gI === -1) body = Math.min(body, y); else if (gI === -2) tail = Math.min(tail, y); else legMin[gI] = Math.min(legMin[gI], y);
    }
    if (R.bodyContact) R.dy -= body;
    legs.forEach((leg, li) => {
      if (grounded(leg) && Number.isFinite(legMin[li]))
        R.legLift[leg.id] = (R.legLift[leg.id] ?? 0) - legMin[li];
    });
    if (tail < -.002 * scale) R.tailLift -= 4;
  }
  for (let k = 0; k < 30 && data.tails.length; k++) {
    const pos = skinPose(data, solvePose(data, spec, R, { rest: 1 }));
    let tail = Infinity; for (let v = 0; v < groups.length; v++) if (groups[v] === -2) tail = Math.min(tail, pos[v * 3 + 1]);
    if (tail >= -.002 * scale) break;
    R.tailLift -= 3;
  }
  // Transition support: lift only what would sink while blending stand <-> rest.
  const transit = [];
  for (let k = 0; k <= 8; k++) {
    const entry = { body: 0, legs: Object.fromEntries(legs.map(leg => [leg.id, 0])) };
    for (let pass = 0; k > 0 && k < 8 && pass < 3; pass++) {
      R.transit = [entry, entry];
      const pos = skinPose(data, solvePose(data, spec, R, { rest: k / 8 }));
      let body = Infinity; const legMin = legs.map(() => Infinity);
      for (let v = 0; v < groups.length; v++) {
        const y = pos[v * 3 + 1], gI = groups[v];
        if (gI < 0) body = Math.min(body, y); else legMin[gI] = Math.min(legMin[gI], y);
      }
      entry.body += Math.max(0, -body);
      legs.forEach((leg, li) => { if (R.legs[leg.id].ground !== false && R.legs[leg.id].mode !== 'reach') entry.legs[leg.id] += Math.max(0, -legMin[li]); });
    }
    transit.push(entry);
  }
  R.transit = transit;
  return R;
}

function transitLift(samples, r) {
  const x = r * (samples.length - 1), i = Math.min(samples.length - 2, Math.floor(x)), f = x - i, a = samples[i], b = samples[i + 1];
  const legs = {}; for (const id of Object.keys(a.legs)) legs[id] = mix(a.legs[id], b.legs[id], f);
  return { body: mix(a.body, b.body, f), legs };
}

// ---------------------------------------------------------------------------------------------
// Materials: fur = physical sheen + bind-space procedural bump/albedo noise, curls and stripes;
// gloss = clear-coated eyes, noses, tongue and claws. One program is shared by all species.
// ---------------------------------------------------------------------------------------------
const FUR_PARS = /* glsl */`
uniform float uFurFreq; uniform float uFurBump; uniform vec3 uFurAniso; uniform float uFurAlbedo; uniform float uFurCurl;
uniform float uStripeFreq; uniform vec3 uStripeColor; uniform float uStripeWarp;
varying vec3 vFurPos; varying vec3 vFurData;
float furH; float furFade;
float furHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float furNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(furHash(i), furHash(i + vec3(1., 0., 0.)), f.x), mix(furHash(i + vec3(0., 1., 0.)), furHash(i + vec3(1., 1., 0.)), f.x), f.y),
    mix(mix(furHash(i + vec3(0., 0., 1.)), furHash(i + vec3(1., 0., 1.)), f.x), mix(furHash(i + vec3(0., 1., 1.)), furHash(i + vec3(1.)), f.x), f.y), f.z);
}
vec3 furCell(vec3 c) {
  return fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
}
float furWorley(vec3 p) {
  vec3 i = floor(p), f = fract(p); float d = 8.;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 g = vec3(float(x), float(y), float(z)), r = g + furCell(i + g) * .8 + .1 - f; d = min(d, dot(r, r));
  }
  return sqrt(d);
}
vec3 furPerturb(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
  vec3 sx = normalize(dFdx(surfPos)), sy = normalize(dFdy(surfPos));
  vec3 r1 = cross(sy, surfNorm), r2 = cross(surfNorm, sx);
  float det = dot(sx, r1) * faceDir;
  return normalize(abs(det) * surfNorm - sign(det) * (dHdxy.x * r1 + dHdxy.y * r2));
}`;
const FUR_COLOR = /* glsl */`
vec3 furP = vFurPos * uFurFreq * uFurAniso;
float furA = furNoise(furP), furB = furNoise(furP * 2.17 + 7.31);
float furCurl = 0.;
if (uFurCurl > .5) {
  float curlMix = smoothstep(.3, .7, furNoise(vFurPos * 6.5 + 2.3));
  furCurl = 1. - smoothstep(.05, .8, mix(furWorley(furP * .85), furWorley(furP.zxy * vec3(.5, .62, .5) + 3.7), curlMix));
}
furH = mix(furA * .62 + furB * .38, furCurl * .8 + furB * .2, uFurCurl) * vFurData.z;
furFade = 1. - smoothstep(.3, 1.05, length(fwidth(furP)));
diffuseColor.rgb *= 1. + uFurAlbedo * (furH - .5) * 2. * mix(.4, 1., furFade) * vFurData.z;
float furStripe = sin(vFurData.x * uStripeFreq + (furNoise(vFurPos * 9.) - .5) * uStripeWarp + (furNoise(vFurPos * 23. + 4.7) - .5) * 1.2);
float furBreak = mix(.2, 1., smoothstep(.28, .62, furNoise(vFurPos * 19. + 3.1)));
float furWidth = (furNoise(vFurPos * 7. + 11.3) - .5) * .7;
diffuseColor.rgb *= mix(vec3(1.), uStripeColor, smoothstep(-.15 + (furA - .5) * .6 + furWidth, .5 + furWidth * .5, furStripe) * vFurData.y * furBreak);`;
const FUR_NORMAL = /* glsl */`
normal = furPerturb(-vViewPosition, normal, vec2(dFdx(furH), dFdy(furH)) * uFurBump * furFade, faceDirection);`;

function furMaterial(THREE, m) {
  const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: m.roughness, metalness: 0,
    sheen: m.sheen, sheenRoughness: .72, sheenColor: new THREE.Color(m.sheenColor) });
  material.name = 'animal-fur';
  const uniforms = {
    uFurFreq: { value: m.freq }, uFurBump: { value: m.bump }, uFurAniso: { value: new THREE.Vector3(...m.aniso) },
    uFurAlbedo: { value: m.albedo }, uFurCurl: { value: m.curl }, uStripeFreq: { value: m.stripeFreq },
    uStripeColor: { value: new THREE.Vector3(...m.stripeColor) }, uStripeWarp: { value: m.stripeWarp },
  };
  material.userData.furUniforms = uniforms;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 furData;\nvarying vec3 vFurPos;\nvarying vec3 vFurData;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFurPos = position;\nvFurData = furData;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FUR_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FUR_COLOR}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FUR_NORMAL}`);
  };
  material.customProgramCacheKey = () => 'animals-v1-fur';
  return material;
}

function glossMaterial(THREE) {
  const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .05, metalness: 0, clearcoat: 1, clearcoatRoughness: .06 });
  material.name = 'animal-gloss';
  // Per-part finish (eyes wet, noses leathery) comes from furData.x on the gloss vertices.
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 furData;\nvarying float vGlossRough;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlossRough = furData.x;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlossRough;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = max(roughnessFactor, vGlossRough);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - smoothstep(.2, .6, vGlossRough);');
  };
  material.customProgramCacheKey = () => 'animals-v1-gloss';
  return material;
}

// ---------------------------------------------------------------------------------------------
// Build-time bake: the browser only assembles meshes from `data/animals.bin`.
// Layout: 'ANML' | u32 version | u32 JSON byte length | JSON (UTF-8, padded to 4) | binary sections.
// Attributes are canonicalised at synthesis (snorm16 normals, unorm16 colours/weights, fixed-point
// fur coordinates), so decode(encode()) reproduces the generated arrays bit for bit.
// ---------------------------------------------------------------------------------------------
const BAKE_MAGIC = 0x4c4d4e41, BAKE_VERSION = 1, FUR_U_SCALE = 2048;
const quantiseInto = (array, encode, decode) => { for (let i = 0; i < array.length; i++) array[i] = decode(encode(array[i])); };
// `+ 0` folds -0 to +0 so the generated arrays match the decoded ones byte for byte.
const snorm16 = x => Math.round(clamp(x, -1, 1) * 32767) + 0, unorm16 = x => Math.round(clamp(x, 0, 1) * 65535) + 0;
const furU16 = x => Math.round(clamp(x, -15.99, 15.99) * FUR_U_SCALE) + 0;

function canonicalise(out) {
  quantiseInto(out.normal, snorm16, q => q / 32767);
  quantiseInto(out.color, unorm16, q => q / 65535);
  for (let v = 0; v < out.furData.length; v += 3) {
    out.furData[v] = furU16(out.furData[v]) / FUR_U_SCALE;
    out.furData[v + 1] = unorm16(out.furData[v + 1]) / 65535; out.furData[v + 2] = unorm16(out.furData[v + 2]) / 65535;
  }
  for (let v = 0; v < out.skinWeight.length; v += 4) {
    const q = [0, 1, 2, 3].map(k => unorm16(out.skinWeight[v + k]));
    const largest = q.indexOf(Math.max(...q)); q[largest] += 65535 - q.reduce((s, x) => s + x, 0);
    for (let k = 0; k < 4; k++) out.skinWeight[v + k] = q[k] / 65535;
  }
}

const BAKED_FIELDS = ['species', 'detail', 'groups', 'bones', 'tails', 'tailElevation', 'bounds', 'furVertices', 'sculptedTriangles', 'rest'];

export function encodeAnimals(THREE, { detail = true, species = Object.keys(ANIMAL_SPECIES) } = {}) {
  if (!THREE || typeof THREE.SkinnedMesh !== 'function') throw new TypeError('Animals require THREE');
  if (typeof detail !== 'boolean') throw new TypeError('Animal detail must be boolean');
  const chunks = [], header = { family: FAMILY, version: BAKE_VERSION, detail, species: {} };
  let offset = 0;
  const section = (typed, kind) => {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength), padded = Math.ceil(bytes.length / 4) * 4;
    const entry = [offset, typed.length, kind]; chunks.push(bytes); if (padded > bytes.length) chunks.push(new Uint8Array(padded - bytes.length));
    offset += padded; return entry;
  };
  for (const id of species) {
    if (!Object.hasOwn(ANIMAL_SPECIES, id)) throw new RangeError(`Unknown animal species: ${id}`);
    const data = synthesize(id, detail), at = data.attributes, entry = {};
    for (const key of BAKED_FIELDS) entry[key] = data[key];
    const { groups, ...rig } = data.rig;
    entry.rig = { ...rig, deferred: Array.from(rig.deferred) };
    const pack = (array, Type, encode) => { const out = new Type(array.length); for (let i = 0; i < array.length; i++) out[i] = encode(array[i]); return out; };
    const fur = new Int16Array(at.furData.length / 3), furUnit = new Uint16Array(at.furData.length / 3 * 2);
    for (let v = 0; v < at.furData.length / 3; v++) {
      fur[v] = furU16(at.furData[v * 3]); furUnit[v * 2] = unorm16(at.furData[v * 3 + 1]); furUnit[v * 2 + 1] = unorm16(at.furData[v * 3 + 2]);
    }
    entry.sections = {
      position: section(at.position, 'f32'),
      normal: section(pack(at.normal, Int16Array, snorm16), 'snorm16'),
      color: section(pack(at.color, Uint16Array, unorm16), 'unorm16'),
      furU: section(fur, 'fur16'),
      furMF: section(furUnit, 'unorm16'),
      skinIndex: section(pack(at.skinIndex, Uint8Array, x => x), 'u8'),
      skinWeight: section(pack(at.skinWeight, Uint16Array, unorm16), 'unorm16'),
      index: section(data.index, data.index instanceof Uint16Array ? 'u16' : 'u32'),
    };
    header.species[id] = entry;
  }
  const json = new TextEncoder().encode(JSON.stringify(header)), jsonPadded = Math.ceil(json.length / 4) * 4;
  const bytes = new Uint8Array(12 + jsonPadded + offset), view = new DataView(bytes.buffer);
  view.setUint32(0, BAKE_MAGIC, true); view.setUint32(4, BAKE_VERSION, true); view.setUint32(8, json.length, true);
  bytes.set(json, 12); bytes.fill(32, 12 + json.length, 12 + jsonPadded);
  let cursor = 12 + jsonPadded;
  for (const chunk of chunks) { bytes.set(chunk, cursor); cursor += chunk.length; }
  return bytes;
}

function freezeBaked(value) {
  if (value && typeof value === 'object' && !ArrayBuffer.isView(value) && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeBaked); Object.freeze(value);
  }
  return value;
}

export function decodeAnimals(bytes) {
  const source = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : null;
  if (!source || source.length < 12) throw new TypeError('Animal bake must be an ArrayBuffer or Uint8Array');
  const view = new DataView(source.buffer, source.byteOffset, source.byteLength);
  if (view.getUint32(0, true) !== BAKE_MAGIC) throw new RangeError('Not an animal bake');
  if (view.getUint32(4, true) !== BAKE_VERSION) throw new RangeError(`Unsupported animal bake version ${view.getUint32(4, true)}`);
  const jsonLength = view.getUint32(8, true), base = 12 + Math.ceil(jsonLength / 4) * 4;
  const header = JSON.parse(new TextDecoder().decode(source.subarray(12, 12 + jsonLength)));
  if (header.family !== FAMILY) throw new RangeError(`Unexpected animal family ${header.family}`);
  const TYPES = { f32: [Float32Array, 4], snorm16: [Int16Array, 2], unorm16: [Uint16Array, 2], fur16: [Int16Array, 2], u8: [Uint8Array, 1], u16: [Uint16Array, 2], u32: [Uint32Array, 4] };
  const read = ([offset, count, kind]) => {
    const [Type, size] = TYPES[kind], start = source.byteOffset + base + offset;
    if (base + offset + count * size > source.length) throw new RangeError('Truncated animal bake');
    return new Type(source.buffer.slice(start, start + count * size));
  };
  const species = {};
  for (const [id, entry] of Object.entries(header.species)) {
    if (!Object.hasOwn(ANIMAL_SPECIES, id)) continue;
    const s = entry.sections, n = s.position[1] / 3;
    const unit = (array, scale) => { const out = new Float32Array(array.length); for (let i = 0; i < array.length; i++) out[i] = array[i] / scale; return out; };
    const furU = read(s.furU), furMF = read(s.furMF), furData = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) { furData[v * 3] = furU[v] / FUR_U_SCALE; furData[v * 3 + 1] = furMF[v * 2] / 65535; furData[v * 3 + 2] = furMF[v * 2 + 1] / 65535; }
    const attributes = { position: read(s.position), normal: unit(read(s.normal), 32767), color: unit(read(s.color), 65535), furData,
      skinIndex: Uint16Array.from(read(s.skinIndex)), skinWeight: unit(read(s.skinWeight), 65535) };
    const data = { attributes, index: read(s.index) };
    for (const key of BAKED_FIELDS) data[key] = entry[key];
    data.rig = entry.rig;
    species[id] = data;
  }
  return freezeBaked({ family: header.family, version: header.version, detail: header.detail, species });
}

// ---------------------------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------------------------
const RIGS = new WeakMap();

/**
 * With `baked` (from decodeAnimals) holding this species at the same detail, only assembles the
 * mesh (no sculpting); otherwise synthesises (and caches) the species procedurally.
 */
export function createAnimal(THREE, species, { detail = true, baked = null } = {}) {
  if (!THREE || typeof THREE.SkinnedMesh !== 'function' || typeof THREE.Bone !== 'function') throw new TypeError('Animals require THREE');
  if (!Object.hasOwn(ANIMAL_SPECIES, species)) throw new RangeError(`Unknown animal species: ${species}`);
  if (typeof detail !== 'boolean') throw new TypeError('Animal detail must be boolean');
  const prebaked = baked && baked.detail === detail ? baked.species?.[species] : null;
  const data = prebaked ?? synthesize(species, detail), spec = SPECS[species], meta = ANIMAL_SPECIES[species], at = data.attributes;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(at.position.slice(), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(at.normal.slice(), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(at.color.slice(), 3));
  geometry.setAttribute('furData', new THREE.BufferAttribute(at.furData.slice(), 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(at.skinIndex.slice(), 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(at.skinWeight.slice(), 4));
  geometry.setIndex(new THREE.BufferAttribute(data.index.slice(), 1));
  for (const [start, count, material] of data.groups) geometry.addGroup(start, count, material);
  geometry.userData.sculptedTriangles = data.sculptedTriangles;
  const materials = [furMaterial(THREE, spec.material), glossMaterial(THREE)];
  const bones = data.bones.map(b => { const bone = new THREE.Bone(); bone.name = `${species}:${b.name}`; return bone; });
  // Bones are driven through their local matrices (poseAnimal composes them directly; no Euler sync).
  data.bones.forEach((b, i) => {
    bones[i].position.fromArray(data.rig.offsets[i]); bones[i].updateMatrix(); bones[i].matrixAutoUpdate = false;
    if (b.parent >= 0) bones[b.parent].add(bones[i]);
  });
  const group = new THREE.Group(); group.name = `animal-${species}`;
  const mesh = new THREE.SkinnedMesh(geometry, materials);
  mesh.name = `animal-${species}-skin`; mesh.castShadow = true; mesh.receiveShadow = true;
  group.add(bones[0], mesh); group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones); mesh.bind(skeleton);
  const lo = new THREE.Vector3(...data.bounds.min), hi = new THREE.Vector3(...data.bounds.max);
  const sphere = new THREE.Sphere(lo.clone().add(hi).multiplyScalar(.5), lo.distanceTo(hi) * .75);
  geometry.boundingSphere = sphere.clone(); geometry.boundingBox = new THREE.Box3(lo.clone(), hi.clone());
  mesh.boundingSphere = sphere.clone(); mesh.boundingBox = new THREE.Box3().setFromCenterAndSize(sphere.center, new THREE.Vector3().setScalar(sphere.radius * 2));
  const triangles = data.index.length / 3;
  group.userData.animal = Object.freeze({ species, assetFamily: FAMILY, heightMetres: meta.heightMetres, lengthMetres: meta.lengthMetres,
    strideMetres: meta.strideMetres, walkSpeed: meta.walkSpeed, gait: meta.gait, rest: meta.rest, triangles, drawCalls: data.groups.length,
    bounds: Object.freeze({ min: Object.freeze([...data.bounds.min]), max: Object.freeze([...data.bounds.max]) }) });
  group.userData.animalFeet = data.rig.legs.map(leg => ({ id: leg.id, bone: bones[leg.chain[3]].name, toe: [...leg.T0], phase: leg.phase }));
  RIGS.set(group, { data, spec, bones, mesh, skeleton, materials, geometry, inverse: new THREE.Matrix4(), target: new THREE.Vector3(), last: null });
  poseAnimal(group, {});
  return group;
}

export function poseAnimal(animal, { walk = 0, cycle = 0, rest = 0, look = null, lookWeight = 0, time = 0 } = {}) {
  const rig = RIGS.get(animal);
  if (!rig) throw new TypeError('poseAnimal requires a live group from createAnimal');
  let lookLocal = null;
  if (look && lookWeight > 0) {
    animal.updateWorldMatrix(true, false);
    rig.inverse.copy(animal.matrixWorld).invert();
    const target = Array.isArray(look) ? rig.target.fromArray(look) : rig.target.set(look.x, look.y, look.z);
    if ([target.x, target.y, target.z].every(Number.isFinite)) { target.applyMatrix4(rig.inverse); lookLocal = [target.x, target.y, target.z]; }
  }
  const pose = solvePose(rig.data, rig.spec, rig.data.rest, { walk, cycle, rest, lookWeight, time }, lookLocal);
  for (let i = 0; i < rig.bones.length; i++) {
    composeInto(rig.bones[i].matrix.elements, pose.off[i], pose.lq[i], pose.sc[i]); rig.bones[i].matrixWorldNeedsUpdate = true;
  }
  animal.updateWorldMatrix(true, true);
  rig.last = pose;
}

function composeInto(e, p, q, s) {
  const x = q[0], y = q[1], z = q[2], w = q[3], x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  e[0] = (1 - (yy + zz)) * s[0]; e[1] = (xy + wz) * s[0]; e[2] = (xz - wy) * s[0]; e[3] = 0;
  e[4] = (xy - wz) * s[1]; e[5] = (1 - (xx + zz)) * s[1]; e[6] = (yz + wx) * s[1]; e[7] = 0;
  e[8] = (xz + wy) * s[2]; e[9] = (yz - wx) * s[2]; e[10] = (1 - (xx + yy)) * s[2]; e[11] = 0;
  e[12] = p[0]; e[13] = p[1]; e[14] = p[2]; e[15] = 1;
}

export function disposeAnimal(animal) {
  const rig = RIGS.get(animal);
  if (!rig) return;
  rig.geometry.dispose(); rig.materials.forEach(material => material.dispose()); rig.skeleton.dispose();
  RIGS.delete(animal);
}
