export function vesselShell(detail = true) {
  const positions = [], sides = [], top = [], stations = detail ? 96 : 32;
  const section = [[-1, .31], [-1.006, .295], [-1.01, .26], [-1, .16], [-.98, .09], [-.92, .03],
    [-.74, -.018], [-.39, -.04], [0, -.045], [.39, -.04], [.74, -.018], [.92, .03],
    [.98, .09], [1, .16], [1.01, .26], [1.006, .295], [1, .31]];
  for (let station = 0; station <= stations; station++) {
    const z = -.94 + station / stations * 2.21;
    const bow = Math.max(0, (z - .55) / .72), aft = Math.min(1, (z + .94) / .65);
    const width = (.315 + .065 * Math.sin(aft * Math.PI / 2)) * Math.max(.012, Math.pow(Math.max(0, 1 - bow * bow), .55));
    const sheer = .025 * Math.pow(Math.max(0, (z - .58) / .69), 1.3);
    for (const [x, y] of section) positions.push(x * width, y + sheer * Math.max(0, (y - .09) / .22), z);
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
  return { positions, indices: [...sides, ...top], sideIndexCount: sides.length, stations };
}
