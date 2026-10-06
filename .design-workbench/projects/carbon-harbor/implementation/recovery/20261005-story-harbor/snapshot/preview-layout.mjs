export function packPreviewTiles(sizes, { width: maximumWidth, height: maximumHeight }) {
  if (![maximumWidth, maximumHeight].every(value => Number.isInteger(value) && value > 0)) throw new Error('Invalid preview renderbuffer limits');
  const batches = [];
  for (const size of sizes) {
    if (![size.width, size.height].every(value => Number.isInteger(value) && value > 0)) throw new Error('Invalid preview pixel dimensions');
    if (size.width > maximumWidth || size.height > maximumHeight) throw new Error(`Preview ${size.width}x${size.height} exceeds renderer limit ${maximumWidth}x${maximumHeight}`);
    let batch = batches.at(-1);
    if (!batch || batch.height + size.height > maximumHeight) {
      batch = { width: 0, height: 0, tiles: [] }; batches.push(batch);
    }
    batch.tiles.push({ ...size, y: batch.height });
    batch.width = Math.max(batch.width, size.width); batch.height += size.height;
  }
  return batches;
}
