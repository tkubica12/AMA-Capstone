from pathlib import Path
from PIL import Image, ImageChops
import hashlib
import json

scratch = Path(r'C:\Users\tokubica\.copilot\session-state\8732db78-731a-4321-94fd-3dee64537b69\files')
source = scratch / 'overnight-story-harbor-poc-02'
out = scratch / 'overnight-story-harbor-blind-01'
out.mkdir()
mapping = []
items = []

def add(file, origin, crop=None, size=None):
    image = Image.open(origin)
    original_size = image.size
    if crop:
        image = image.crop(crop)
    if size:
        image = image.resize(size, Image.Resampling.LANCZOS)
    image.save(out / file)
    metadata = dict(file=file, originalSize=original_size, size=image.size, crop=crop, native=size is None,
                    sha256=hashlib.sha256((out / file).read_bytes()).hexdigest())
    items.append(metadata)
    mapping.append(dict(**metadata, source=str(origin), sourceSha256=hashlib.sha256(origin.read_bytes()).hexdigest()))

previous = json.loads((scratch / 'overnight-checkpoint-blind-04-mapping.json').read_text())
reference = next(item for item in previous if item['file'] == 'intent-story.png')
add('intent.png', Path(reference['source']), size=(1920, 1080))
for label, variant in [('A', 'harbor-low'), ('B', 'control'), ('C', 'harbor-high')]:
    for file, original, crop, size in [
        (f'{label}-wide.png', 'story-1920-0-0.png', None, (1920, 1080)),
        (f'{label}-medium.png', 'story-1440-0-0.png', None, (1440, 900)),
        (f'{label}-later.png', 'story-1920-12-1.png', None, (1920, 1080)),
        (f'{label}-native.png', 'story-1920-0-0.png', (1550, 450, 3470, 1780), None),
    ]:
        add(file, source / variant / original, crop, size)
packet = dict(scope='Image-only diagnostic comparison of three Evidence Story presentations against approved concept intent. A/B/C labels are anonymous, not quality ranks. Native crops use identical rectangles in the original 3840x2160 screenshots, without resampling. Full screens are explicitly downsampled. Later images show another deterministic camera time, not motion evidence. Judge overall composition, hierarchy, environmental integration and visible geometry/material/contact craft. Do not require accidental literal reproduction of generated reference objects or text. No motion/performance/functional/human-approval conclusion can be drawn from these stills.',
              images=items)
(out / 'packet.json').write_text(json.dumps(packet, indent=2), encoding='utf-8')
(scratch / 'overnight-story-harbor-blind-01-mapping.json').write_text(json.dumps(mapping, indent=2), encoding='utf-8')
differences = []
for variant in ['control', 'harbor-high', 'harbor-low']:
    for width in [1920, 1440]:
        a = Image.open(source / variant / f'story-{width}-0-0.png').convert('RGB')
        b = Image.open(source / variant / f'story-{width}-0-2.png').convert('RGB')
        diff = ImageChops.difference(a, b)
        differences.append(dict(variant=variant, width=width, boundingBox=diff.getbbox(),
                                nonzeroPixels=sum(pixel != (0, 0, 0) for pixel in diff.getdata()), extrema=diff.getextrema()))
(source / 'full-frame-repeat-differences.json').write_text(json.dumps(differences, indent=2), encoding='utf-8')
print(json.dumps(dict(packet=str(out), imageCount=len(items), repeatDifferences=differences)))
