export function createElevationSampler(grid) {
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
