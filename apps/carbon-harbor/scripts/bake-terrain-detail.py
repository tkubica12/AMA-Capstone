"""Bake the illustrative atlas terrain-detail texture from retained Terrarium tiles.

Offline, no network. Verifies every retained tile against its provenance hash, merges
zoom-5 base and zoom-7 regional elevation (both include ETOPO1 bathymetry), adds
relief-scaled illustrative ridge detail and writes one RGB texture:
  R, G = world-space surface normal x / z (y reconstructed), illustrative exaggeration
  B    = signed elevation code (land and sea depth), see ENCODING
Usage:
  python bake-terrain-detail.py <base-dir> <regional-dir> [--replace]
Each directory contains provenance.json and tiles/. Outputs go to apps/carbon-harbor/src.
"""
import hashlib
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

WEST, SOUTH, EAST = -30.0, 0.0, 60.0
WIDTH, HEIGHT = 4096, 3277
STEP = (EAST - WEST) / WIDTH
NORTH = SOUTH + HEIGHT * STEP
CODE_RANGE_M = 6000.0
NORMAL_EXAGGERATION = 4.0
DETAIL_SEED = 20261008
REGIONAL_BLEND_DEGREES = 1.0
VERSION = 'terrain-detail-v1'


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_tiles(directory):
    provenance = json.loads((directory / 'provenance.json').read_text(encoding='utf8'))
    tiles = {}
    for entry in provenance['tiles']:
        path = directory / entry['file']
        if sha256(path) != entry['sha256']:
            raise SystemExit(f'Tile hash mismatch: {path}')
        z, x, y = (int(part) for part in path.stem.split('-'))
        rgb = np.asarray(Image.open(path).convert('RGB'), dtype=np.float64)
        tiles[(x, y)] = (rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256) - 32768
    zooms = {int(Path(entry['file']).stem.split('-')[0]) for entry in provenance['tiles']}
    if len(zooms) != 1:
        raise SystemExit(f'Mixed zoom levels in {directory}')
    return zooms.pop(), tiles, len(provenance['tiles'])


def mosaic(zoom, tiles):
    xs = sorted({x for x, _ in tiles}); ys = sorted({y for _, y in tiles})
    x0, y0 = xs[0], ys[0]
    image = np.full(((ys[-1] - y0 + 1) * 256, (xs[-1] - x0 + 1) * 256), np.nan)
    for (x, y), values in tiles.items():
        image[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = values
    if np.isnan(image).any():
        raise SystemExit('Tile mosaic has gaps')
    return image, x0 * 256, y0 * 256, 256 * 2 ** zoom


def sample(image, px0, py0, world, lon, lat, smoothing):
    image = ndimage.gaussian_filter(image, smoothing, mode='nearest') if smoothing else image
    px = (lon + 180) / 360 * world - px0 - .5
    py = (1 - np.log(np.tan(np.radians(lat)) + 1 / np.cos(np.radians(lat))) / math.pi) / 2 * world - py0 - .5
    return ndimage.map_coordinates(image, [py, px], order=3, mode='nearest'), px, py, image.shape


def illustrative_noise(shape, seed):
    """Ridged fractal detail; deterministic, illustrative, never geographic data."""
    rng = np.random.default_rng(seed)
    total = np.zeros(shape); amplitude = 1.0; norm = 0.0
    for cells in (24, 48, 96, 192, 384):
        coarse = rng.standard_normal((max(2, cells * shape[0] // shape[1]) + 3, cells + 3))
        field = ndimage.zoom(coarse, (shape[0] / (coarse.shape[0] - 3), shape[1] / (coarse.shape[1] - 3)), order=3)
        field = field[:shape[0], :shape[1]]
        field /= field.std() + 1e-9
        total += amplitude * (1 - np.abs(np.tanh(field)))
        norm += amplitude; amplitude *= .55
    total /= norm
    return (total - total.mean()) / (total.std() + 1e-9)


def main():
    args = [arg for arg in sys.argv[1:] if not arg.startswith('--')]
    replace = '--replace' in sys.argv
    if len(args) != 2 or not all(Path(arg).is_absolute() for arg in args):
        raise SystemExit(__doc__)
    base_dir, regional_dir = (Path(arg) for arg in args)
    out_dir = Path(__file__).resolve().parents[1] / 'src'
    png_path, meta_path = out_dir / 'terrain-detail.png', out_dir / 'terrain-detail.json'
    if not replace and (png_path.exists() or meta_path.exists()):
        raise SystemExit('Refusing to overwrite existing terrain detail; pass --replace explicitly')

    lon = WEST + (np.arange(WIDTH) + .5) * STEP
    lat = NORTH - (np.arange(HEIGHT) + .5) * STEP  # image rows north to south
    lon_grid, lat_grid = np.meshgrid(lon, lat)

    base_zoom, base_tiles, base_count = load_tiles(base_dir)
    regional_zoom, regional_tiles, regional_count = load_tiles(regional_dir)
    base_image, bx0, by0, bworld = mosaic(base_zoom, base_tiles)
    regional_image, rx0, ry0, rworld = mosaic(regional_zoom, regional_tiles)
    base, *_ = sample(base_image, bx0, by0, bworld, lon_grid, lat_grid, 0)
    regional, rpx, rpy, rshape = sample(regional_image, rx0, ry0, rworld, lon_grid, lat_grid, .6)

    # Regional coverage weight: smooth one-degree ramp inside the zoom-7 mosaic.
    edge_px = np.minimum.reduce([rpx, rshape[1] - 1 - rpx, rpy, rshape[0] - 1 - rpy])
    degrees_per_px = 360 / rworld
    weight = np.clip(edge_px * degrees_per_px / REGIONAL_BLEND_DEGREES, 0, 1)
    weight = weight * weight * (3 - 2 * weight)
    elevation = base * (1 - weight) + regional * weight

    # Illustrative ridge detail scales with measured local relief; plains stay calm.
    land = elevation > 0
    local_mean = ndimage.uniform_filter(elevation, 9)
    local_relief = np.sqrt(np.maximum(ndimage.uniform_filter(elevation ** 2, 9) - local_mean ** 2, 0))
    amplitude = np.clip(local_relief * .22, 0, 180) * (1.35 - .35 * weight) + 6
    detail = illustrative_noise(elevation.shape, DETAIL_SEED) * amplitude * land
    shaded = np.where(land, elevation + detail, elevation)

    metres_per_px = STEP * 111320
    gy, gx = np.gradient(shaded, metres_per_px)  # gy: per row (southward), gx: eastward
    dhdx = gx * NORMAL_EXAGGERATION
    dhdlat = -gy * NORMAL_EXAGGERATION
    sea = ~land
    dhdx[sea] = 0; dhdlat[sea] = 0
    length = np.sqrt(dhdx ** 2 + 1 + dhdlat ** 2)
    # World X is east and world Z is south: n = (-dh/dx, 1, +dh/dlat).
    nx, nz = -dhdx / length, dhdlat / length

    code = 127.5 + 127.5 * np.sign(elevation) * np.sqrt(np.minimum(np.abs(elevation), CODE_RANGE_M) / CODE_RANGE_M)
    rgb = np.stack([nx * 127.5 + 127.5, nz * 127.5 + 127.5, code], axis=-1)
    rgb = np.clip(np.rint(rgb), 0, 255).astype(np.uint8)
    out_dir.mkdir(parents=True, exist_ok=True)
    Image.fromarray(rgb, 'RGB').save(png_path, optimize=True)

    metadata = {
        'schemaVersion': 1,
        'version': VERSION,
        'file': png_path.name,
        'sha256': sha256(png_path),
        'width': WIDTH, 'height': HEIGHT,
        'bounds': [WEST, SOUTH, EAST, NORTH],
        'rowOrder': 'north-to-south image; sample with v = (lat - south) / (north - south)',
        'channels': {
            'r': 'world normal x * 0.5 + 0.5 (east)',
            'g': 'world normal z * 0.5 + 0.5 (south); y = sqrt(1 - x^2 - z^2)',
            'b': 'elevation code = 0.5 + 0.5 * sign(m) * sqrt(min(|m|, codeRangeMetres) / codeRangeMetres)'
        },
        'codeRangeMetres': CODE_RANGE_M,
        'normalExaggeration': NORMAL_EXAGGERATION,
        'sources': {
            'base': {'zoom': base_zoom, 'tiles': base_count, 'provenance': 'implementation/recovery/20261005-elevation/experiments/source-elevation/provenance.json', 'provenanceSha256': sha256(base_dir / 'provenance.json')},
            'regional': {'zoom': regional_zoom, 'tiles': regional_count, 'provenance': 'implementation/recovery/20261005-regional-relief/experiments/regional-data/provenance.json', 'provenanceSha256': sha256(regional_dir / 'provenance.json'), 'blendDegrees': REGIONAL_BLEND_DEGREES}
        },
        'illustrativeDetail': {
            'seed': DETAIL_SEED,
            'method': 'Five-octave ridged fractal noise added to land normals only; amplitude 0.22 x measured local relief (9-pixel window), capped at 180 m, +35% outside regional coverage.',
            'qualification': 'User-directed illustrative terrain detail (2026-10-08). Measured elevation anchors ridges, coasts and seafloor depth; added ridges are invented craft, not survey, navigation or engineering data.'
        },
        'attribution': [
            'Mapzen Terrain Tiles',
            'SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey.',
            'Global ETOPO1 terrain data: DOC/NOAA/NESDIS/NCEI. Not endorsed by source agencies.'
        ]
    }
    meta_path.write_text(json.dumps(metadata, indent=2) + '\n', encoding='utf8')
    print(json.dumps({'png': str(png_path), 'bytes': png_path.stat().st_size, 'elevation': [float(elevation.min()), float(elevation.max())]}))


if __name__ == '__main__':
    main()
