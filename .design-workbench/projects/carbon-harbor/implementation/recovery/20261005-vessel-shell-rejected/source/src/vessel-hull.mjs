export function vesselHull(detail = true) {
  const positions = [], sides = [], top = [], stations = detail ? 96 : 32;
  const section = [[-1, .31], [-1.002, .295], [-.99, .26], [-.94, .16], [-.88, .09], [-.8, .03],
    [-.74, -.018], [-.39, -.04], [0, -.045], [.39, -.04], [.74, -.018], [.8, .03],
    [.88, .09], [.94, .16], [.99, .26], [1.002, .295], [1, .31]];
  for (let station = 0; station <= stations; station++) {
    const z = -.94 + station / stations * 2.21;
    const bow = Math.max(0, (z - .55) / .72), aft = Math.min(1, (z + .94) / .65);
    const width = (.315 + .065 * Math.sin(aft * Math.PI / 2)) * Math.max(.009, Math.pow(Math.max(0, 1 - bow), .85) * (1 + .27 * bow));
    const sheer = .025 * Math.pow(Math.max(0, (z - .58) / .69), 1.3);
    for (const [x, y] of section) {
      const submerged = Math.max(0, Math.min(1, (.31 - y) / .355));
      positions.push(x * width * (1 - bow * .17 * submerged),
        y + sheer * Math.max(0, (y - .09) / .22),
        z - .14 * bow * submerged);
    }
  }
  const stride = section.length;
  for (let station = 0; station < stations; station++) {
    for (let i = 0; i < stride - 1; i++) {
      const a = station * stride + i, b = a + stride;
      sides.push(a, a + 1, b, a + 1, b + 1, b);
    }
    const left = station * stride, right = left + stride - 1;
    top.push(right, left, right + stride, left, left + stride, right + stride);
  }
  for (const station of [0, stations]) {
    const first = station * stride, center = positions.length / 3;
    positions.push(0, (positions[first * 3 + 1] + positions[(first + 8) * 3 + 1]) / 2, positions[first * 3 + 2]);
    for (let i = 0; i < stride; i++) {
      const a = first + i, b = first + (i + 1) % stride;
      sides.push(...(station === 0 ? [center, b, a] : [center, a, b]));
    }
  }
  // Coincident deck-edge vertices retain a distinct deck normal without opening the shell.
  const deckVertices = new Map();
  for (let index = 0; index < top.length; index++) {
    const original = top[index];
    if (!deckVertices.has(original)) {
      deckVertices.set(original, positions.length / 3); positions.push(...positions.slice(original * 3, original * 3 + 3));
    }
    top[index] = deckVertices.get(original);
  }
  return { positions, indices: [...sides, ...top], sideIndexCount: sides.length };
}
