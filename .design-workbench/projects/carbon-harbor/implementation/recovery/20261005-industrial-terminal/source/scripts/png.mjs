import { inflateSync } from 'node:zlib';

export function decodePng(bytes) {
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw new Error('Expected PNG evidence');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20), depth = bytes[24], color = bytes[25];
  if (depth !== 8 || ![2, 6].includes(color) || bytes[28] !== 0) throw new Error('Only non-interlaced RGB/RGBA PNG evidence is supported');
  const chunks = [];
  for (let at = 8; at < bytes.length;) {
    const length = bytes.readUInt32BE(at), type = bytes.toString('ascii', at + 4, at + 8);
    if (type === 'IDAT') chunks.push(bytes.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks)), channels = color === 6 ? 4 : 3, stride = width * channels;
  if (raw.length !== (stride + 1) * height) throw new Error('Unexpected PNG data size');
  const pixels = Buffer.alloc(stride * height);
  const paeth = (a, b, c) => {
    const p = a + b - c, da = Math.abs(p - a), db = Math.abs(p - b), dc = Math.abs(p - c);
    return da <= db && da <= dc ? a : db <= dc ? b : c;
  };
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw new Error('Unexpected PNG filter');
    for (let x = 0; x < stride; x++) {
      const at = y * stride + x, a = x >= channels ? pixels[at - channels] : 0, b = y ? pixels[at - stride] : 0, c = y && x >= channels ? pixels[at - stride - channels] : 0;
      const predictor = [0, a, b, Math.floor((a + b) / 2), paeth(a, b, c)][filter];
      pixels[at] = (raw[y * (stride + 1) + x + 1] + predictor) & 255;
    }
  }
  return { width, height, channels, pixels };
}
export function changedPixels(before, after, rect) {
  if (before.width !== after.width || before.height !== after.height || before.channels !== after.channels) throw new Error('Pixel comparisons require matching actual capture sizes');
  let count = 0;
  for (let y = Math.max(0, Math.floor(rect.top)); y < Math.min(before.height, Math.ceil(rect.bottom)); y++) {
    for (let x = Math.max(0, Math.floor(rect.left)); x < Math.min(before.width, Math.ceil(rect.right)); x++) {
      const at = (y * before.width + x) * before.channels;
      if ([0, 1, 2].some(channel => Math.abs(before.pixels[at + channel] - after.pixels[at + channel]) > 10)) count++;
    }
  }
  return count;
}
