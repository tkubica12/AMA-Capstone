from pathlib import Path
from PIL import Image
import hashlib
import json

scratch = Path(__file__).parent
source = scratch / 'overnight-perspective-poc-01'
out = scratch / 'overnight-perspective-blind-01'
out.mkdir()
mapping, items = [], []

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

previous = json.loads((scratch / 'overnight-hold-blind-01-mapping.json').read_text())
for name in ['intent-installation.png', 'intent-story.png']:
    reference = next(item for item in previous if item['file'] == name)
    add(name, Path(reference['source']), size=(1920, 1080))
for label, variant in [('A', 'wide'), ('B', 'control'), ('C', 'wider')]:
    for file, original, crop, size in [
        (f'{label}-story.png', 'story-full.png', None, (1920, 1080)),
        (f'{label}-canvas.png', 'story-0-0-native.png', None, (1920, 930)),
        (f'{label}-later.png', 'story-12-1-native.png', None, (1920, 930)),
        (f'{label}-native.png', 'story-full.png', (2200, 650, 3750, 2050), None),
    ]:
        add(file, source / variant / original, crop, size)
packet = dict(scope='Anonymous image-only Story harbor comparison against approved concept intent. Judge whole-screen depth, perspective, believable industrial scale, focal hierarchy and visual craft; neither larger objects nor blank space alone are improvements. Labels are not ranks and no chronology is supplied. Full UI, uncovered canvases and second camera-time stills are resized as recorded; native crops are unresampled and identical rectangles. Crops do not establish screen clipping. Do not reproduce accidental generated details. Stills do not prove motion, performance, functionality, geography, engineering, or acceptance.', images=items)
(out / 'packet.json').write_text(json.dumps(packet, indent=2), encoding='utf-8')
(scratch / 'overnight-perspective-blind-01-mapping.json').write_text(json.dumps(mapping, indent=2), encoding='utf-8')
print(json.dumps(dict(packet=str(out), imageCount=len(items))))
