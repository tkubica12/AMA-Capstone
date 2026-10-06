from pathlib import Path
from PIL import Image
import hashlib
import json

scratch = Path(__file__).parent
out = scratch / 'overnight-coastal-blind-01'
out.mkdir()
mapping, items = [], []

def add(file, origin, crop=None, width=None):
    image = Image.open(origin)
    original_size = image.size
    if crop:
        image = image.crop(crop)
    if width:
        image = image.resize((width, round(image.height * width / image.width)), Image.Resampling.LANCZOS)
    image.save(out / file)
    metadata = dict(file=file, originalSize=original_size, size=image.size, crop=crop, native=width is None,
                    sha256=hashlib.sha256((out / file).read_bytes()).hexdigest())
    items.append(metadata)
    mapping.append(dict(**metadata, source=str(origin), sourceSha256=hashlib.sha256(origin.read_bytes()).hexdigest()))

previous = json.loads((scratch / 'overnight-hold-blind-01-mapping.json').read_text())
for name in ['intent-installation.png', 'intent-story.png']:
    reference = next(item for item in previous if item['file'] == name)
    assert hashlib.sha256(Path(reference['source']).read_bytes()).hexdigest() == reference['sourceSha256']
    add(name, Path(reference['source']), width=1920)
for label, folder in [
    ('A', scratch / 'overnight-coastal-shadow-poc-01'),
    ('B', scratch / 'overnight-coastal-poc-01' / 'control'),
    ('C', scratch / 'overnight-coastal-poc-01' / 'district'),
]:
    for file, original, crop, width in [
        (f'{label}-story.png', 'story-full.png', None, 1920),
        (f'{label}-canvas.png', 'story-0-0-native.png', None, 1920),
        (f'{label}-later.png', 'story-12-1-native.png', None, 1920),
        (f'{label}-native-upper.png', 'story-full.png', (2000, 360, 3760, 1640), None),
        (f'{label}-native-lower.png', 'story-full.png', (2400, 1280, 3740, 1900), None),
        (f'{label}-installation.png', 'installation-0-0-native.png', None, None),
        (f'{label}-installation-later.png', 'installation-12-1-native.png', None, None),
    ]:
        add(file, folder / original, crop, width)
packet = dict(
    scope='Anonymous image-only comparison against approved maritime concept intent. Judge whole-screen industrial setting, believable scale, coherence, focal hierarchy, surface and lighting craft, contact, and readability at native resolution. Labels are not ranks; no chronology is supplied. Full UI, uncovered canvases and second camera-time stills are resized only as recorded; identical native crops and installation canvases are unresampled. More objects, busier surfaces or higher pixel counts are not inherently better. Crops do not establish clipping. Original coherent implementation need not copy accidental generated details. Stills cannot establish motion, performance, functionality, geographical/engineering accuracy or software acceptance.',
    images=items)
(out / 'packet.json').write_text(json.dumps(packet, indent=2), encoding='utf-8')
(scratch / 'overnight-coastal-blind-01-mapping.json').write_text(json.dumps(mapping, indent=2), encoding='utf-8')
print(json.dumps(dict(packet=str(out), imageCount=len(items))))
