export function vesselLoft(detail = true) {
  const positions = [], sides = [], top = [], stations = detail ? 96 : 32;
  const section = [[-1, .255], [-1.01, .23], [-1, .16], [-.97, .09], [-.9, .03],
    [-.72, -.018], [-.38, -.04], [0, -.045], [.38, -.04], [.72, -.018], [.9, .03],
    [.97, .09], [1, .16], [1.01, .23], [1, .255]];
  for (let station = 0; station <= stations; station++) {
    const z = -.9 + station / stations * 2.14;
    const bow = Math.max(0, (z - .42) / .82), aft = Math.min(1, (z + .9) / .6);
    const width = (.25 + .075 * Math.sin(aft * Math.PI / 2)) * Math.max(.008, Math.pow(Math.max(0, 1 - bow * bow), .72));
    const sheer = .018 * Math.pow(Math.abs((z - .1) / 1.15), 3);
    for (const [x, y] of section) positions.push(x * width, y + sheer, z);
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
    positions.push(0, (positions[first * 3 + 1] + positions[(first + 7) * 3 + 1]) / 2, positions[first * 3 + 2]);
    for (let i = 0; i < stride; i++) {
      const a = first + i, b = first + (i + 1) % stride;
      sides.push(...(station === 0 ? [center, b, a] : [center, a, b]));
    }
  }
  return { positions, indices: [...sides, ...top], sideIndexCount: sides.length, stations };
}
