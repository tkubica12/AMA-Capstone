function validateGrid(grid) {
  if (grid?.schemaVersion !== 1 || grid.units !== 'metres' || grid.rowOrder !== 'south-to-north' ||
      !Array.isArray(grid.bounds) || grid.bounds.length !== 4 || !grid.bounds.every(Number.isFinite) ||
      !Number.isInteger(grid.width) || grid.width < 2 || !Number.isInteger(grid.height) || grid.height < 2 ||
      !Number.isFinite(grid.stepDegrees) || grid.stepDegrees <= 0 ||
      !Array.isArray(grid.values) || grid.values.length !== grid.width * grid.height ||
      !grid.values.every(value => Number.isFinite(value) && value >= -12000 && value <= 9000)) {
    throw new Error('Invalid retained elevation grid');
  }
  const [west, south, east, north] = grid.bounds, { width, height, stepDegrees } = grid;
  if (east <= west || north <= south ||
      Math.abs(east - west - (width - 1) * stepDegrees) > 1e-7 ||
      Math.abs(north - south - (height - 1) * stepDegrees) > 1e-7) {
    throw new Error('Elevation grid extent does not match its samples');
  }
  return grid.bounds.slice();
}

export function createElevationSampler(grid) {
  const [west, south, east, north] = validateGrid(grid), { width, height, stepDegrees } = grid;
  const values = Float32Array.from(grid.values);
  return (lon, lat) => {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) ||
        lon < west - 1e-7 || lon > east + 1e-7 || lat < south - 1e-7 || lat > north + 1e-7) {
      throw new Error('Relief coordinate outside retained elevation coverage');
    }
    const x = Math.max(0, Math.min(width - 1, (lon - west) / stepDegrees));
    const y = Math.max(0, Math.min(height - 1, (lat - south) / stepDegrees));
    const ix = Math.min(width - 2, Math.floor(x)), iy = Math.min(height - 2, Math.floor(y));
    const fx = x - ix, fy = y - iy, index = iy * width + ix;
    const lower = values[index] * (1 - fx) + values[index + 1] * fx;
    const upper = values[index + width] * (1 - fx) + values[index + width + 1] * fx;
    return lower * (1 - fy) + upper * fy;
  };
}

export function elevationHeight(metres) {
  if (!Number.isFinite(metres)) throw new TypeError('Elevation must be finite');
  return .035 + 1.965 * Math.tanh(Math.max(0, metres) * .00065 / 1.965);
}

export function createReliefNormalData(grid) {
  const bounds = validateGrid(grid), { width, height, stepDegrees } = grid;
  const data = new Uint8Array(width * height * 4);
  const at = (x, y) => elevationHeight(grid.values[y * width + x]);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const left = Math.max(0, x - 1), right = Math.min(width - 1, x + 1);
    const south = Math.max(0, y - 1), north = Math.min(height - 1, y + 1);
    const dx = (at(right, y) - at(left, y)) / ((right - left) * stepDegrees * 2);
    const dz = (at(x, north) - at(x, south)) / ((north - south) * stepDegrees * 2);
    const length = Math.hypot(dx, 1, dz), offset = (y * width + x) * 4;
    // Regional world Z points south; the retained raster rows point north.
    [-dx / length, 1 / length, dz / length].forEach((value, axis) => {
      data[offset + axis] = Math.round((value * .5 + .5) * 255);
    });
    data[offset + 3] = 255;
  }
  return { data, width, height, bounds };
}

/**
 * Cartographic scale-space, not added terrain: one positive 5-tap binomial pass
 * retains measured ridge/valley branches, plus 30% original sample detail.
 * Monotone Hermite reconstruction avoids bilinear cell-normal seams and overshoot.
 */
export function createGeneralizedElevationSampler(grid) {
  const [west, south, east, north] = validateGrid(grid);
  const { width, height, stepDegrees: step } = grid, kernel = [1, 4, 6, 4, 1];
  let values = Float64Array.from(grid.values);
  for (let pass = 0; pass < 1; pass++) {
    for (const horizontal of [true, false]) {
      const filtered = new Float64Array(values.length);
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        let sum = 0;
        for (let tap = -2; tap <= 2; tap++) {
          const sx = horizontal ? Math.max(0, Math.min(width - 1, x + tap)) : x;
          const sy = horizontal ? y : Math.max(0, Math.min(height - 1, y + tap));
          sum += values[sy * width + sx] * kernel[tap + 2];
        }
        filtered[y * width + x] = sum / 16;
      }
      values = filtered;
    }
  }
  for (let index = 0; index < values.length; index++) {
    values[index] = values[index] * .7 + grid.values[index] * .3;
  }
  const at = (x, y) => values[Math.max(0, Math.min(height - 1, y)) * width + Math.max(0, Math.min(width - 1, x))];
  const tangent = (a, b) => a * b <= 0 ? 0 : 2 * a * b / (a + b);
  const interpolate = (a, b, c, d, t) => {
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * b + (t3 - 2 * t2 + t) * tangent(b - a, c - b)
      + (-2 * t3 + 3 * t2) * c + (t3 - t2) * tangent(c - b, d - c);
  };
  return (lon, lat) => {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) ||
        lon < west - 1e-7 || lon > east + 1e-7 || lat < south - 1e-7 || lat > north + 1e-7) {
      throw new Error('Relief coordinate outside retained elevation coverage');
    }
    const x = Math.max(0, Math.min(width - 1, (lon - west) / step));
    const y = Math.max(0, Math.min(height - 1, (lat - south) / step));
    const ix = Math.min(width - 2, Math.floor(x)), iy = Math.min(height - 2, Math.floor(y));
    const row = offset => interpolate(at(ix - 1, iy + offset), at(ix, iy + offset),
      at(ix + 1, iy + offset), at(ix + 2, iy + offset), x - ix);
    return interpolate(row(-1), row(0), row(1), row(2), y - iy);
  };
}
