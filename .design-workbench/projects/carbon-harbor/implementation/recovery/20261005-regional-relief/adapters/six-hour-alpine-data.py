import concurrent.futures
import datetime
import hashlib
import io
import json
import math
import sys
from pathlib import Path
import urllib.request
from PIL import Image

assert sys.argv[1:] in ([], ["regional"])
regional = sys.argv[1:] == ["regional"]
output = Path(__file__).parent / ("six-hour-regional-data-01" if regional else "six-hour-alpine-data-01")
output.mkdir()
(output / "tiles").mkdir()
west, south, east, north = (-12, 25, 46, 53) if regional else (3, 42, 18, 50)
step, zoom = .05, 7
width, height = round((east - west) / step) + 1, round((north - south) / step) + 1
def pixels(lon, lat):
    return (lon + 180) / 360 * 2 ** zoom * 256, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** zoom * 256
x0, y0 = pixels(west, north)
x1, y1 = pixels(east, south)
jobs = [(x, y) for x in range(math.floor(x0 / 256), math.floor(x1 / 256) + 1)
        for y in range(math.floor(y0 / 256), math.floor(y1 / 256) + 1)]
assert len(jobs) <= (320 if regional else 40)
records, tiles = [], {}
def fetch(job):
    x, y = job
    url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{x}/{y}.png"
    with urllib.request.urlopen(url, timeout=30) as response:
        data, headers = response.read(), dict(response.headers)
    filename = f"tiles/{zoom}-{x}-{y}.png"
    (output / filename).write_bytes(data)
    source = next((v for k, v in headers.items() if k.lower() == "x-amz-meta-x-imagery-sources"), None)
    assert source and all(item.strip().startswith(("srtm/", "gmted/", "etopo1/")) for item in source.split(",")), source
    with Image.open(io.BytesIO(data)) as image:
        assert image.size == (256, 256)
        rgb = image.convert("RGB")
    return job, rgb, {"url": url, "file": filename, "sha256": hashlib.sha256(data).hexdigest(), "sourceHeader": source, "headers": headers}
manifest = {
    "status": "RUNNING", "sourceScope": "Public Terrain Tiles data and attribution documentation only; no internal or community research",
    "retrievedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "documentation": [{"url": "https://github.com/tilezen/joerd/blob/master/docs/attribution.md", "tool": "WebIQ browse", "status": "searched", "resultCount": 1, "supports": "SRTM, GMTED2010, ETOPO1 attribution and modifications notice", "publication": "Repository attribution document; displayed last edit 9 years ago"}],
    "tiles": records,
}
try:
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        for job, image, record in pool.map(fetch, jobs):
            tiles[job] = image
            records.append(record)
    def elevation(lon, lat):
        x, y = pixels(lon, lat)
        tx, ty = math.floor(x / 256), math.floor(y / 256)
        px, py = x - tx * 256, y - ty * 256
        r, g, b = tiles[(tx, ty)].getpixel((min(255, round(px)), min(255, round(py))))
        return max(0, r * 256 + g + b / 256 - 32768)
    values = [elevation(west + x * step, south + y * step) for y in range(height) for x in range(width)]
    sigma, radius = (1.25 if regional else 1.0), 4 if regional else 3
    weights = [math.exp(-.5 * (d / sigma) ** 2) for d in range(-radius, radius + 1)]
    total = sum(weights)
    tmp = [sum(values[y * width + min(width - 1, max(0, x + d))] * weights[d + radius]
               for d in range(-radius, radius + 1)) / total for y in range(height) for x in range(width)]
    smoothed = [round(sum(tmp[min(height - 1, max(0, y + d)) * width + x] * weights[d + radius]
                          for d in range(-radius, radius + 1)) / total) for y in range(height) for x in range(width)]
    grid = {"schemaVersion": 1, "units": "metres", "rowOrder": "south-to-north", "bounds": [west, south, east, north],
            "width": width, "height": height, "stepDegrees": step, "values": smoothed,
            "qualification": f"Regional illustrative {'Mediterranean' if regional else 'Alpine'} patch from retained zoom7 Terrarium tiles. Source metadata identifies SRTM, GMTED2010 and ETOPO1 mixture, not one guaranteed source per pixel. Nearest-pixel sampled at0.05degrees, negative heights clamped0, Gaussian sigma{sigma * step}degrees radius{radius * step}degrees, edge extension, integer metres. No navigation, site survey, engineering, water-depth or compliance use. Modifications not endorsed by source agencies.",
            "attribution": ["Mapzen Terrain Tiles", "SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey.",
                            "Global ETOPO1 terrain data: DOC/NOAA/NESDIS/NCEI > National Centers for Environmental Information, NESDIS, NOAA, U.S. Department of Commerce. U.S. Government data is not subject to copyright protection within the United States."]}
    raw = json.dumps(grid, separators=(",", ":")).encode()
    (output / "elevation-grid.json").write_bytes(raw)
    manifest.update(status="DECODED_DIAGNOSTIC", gridSha256=hashlib.sha256(raw).hexdigest(), samples=len(values), tileCount=len(jobs))
except Exception as error:
    manifest.update(status="FAIL", error=repr(error))
    raise
finally:
    (output / "provenance.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
print(json.dumps({key: manifest[key] for key in ["status", "samples", "tileCount", "gridSha256"]}))
