from pathlib import Path
from PIL import Image
import hashlib
import json

scratch = Path(__file__).parent
source = scratch / 'overnight-rocky-poc-01'
out = scratch / 'overnight-rocky-blind-01'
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
for label, variant in [('A', 'rock-geometry'), ('B', 'rock-surface'), ('C', 'control')]:
    for file, original, crop, size in [
        (f'{label}-installation.png', 'installation-0-0-native.png', None, None),
        (f'{label}-installation-later.png', 'installation-12-1-native.png', None, None),
        (f'{label}-story.png', 'story-full.png', None, (1920, 1080)),
        (f'{label}-story-native.png', 'story-full.png', (1900, 40, 3400, 840), None),
        (f'{label}-story-later.png', 'story-12-1-native.png', None, (1920, 930)),
    ]:
        add(file, source / variant / original, crop, size)
packet = dict(scope='Fresh image-only comparison of three anonymous harbor illustrations against approved concept intent. Labels are not ranks. Compare believable terrain and coastal/industrial scale, surface and lighting hierarchy, whole-screen depth/composition, and whether apparent intricacy actually improves realism rather than adding procedural noise or distraction. Original-pixel installation canvases and native Story crops are not enlarged; concepts, full Story and later Story canvases are resized as recorded. Later stills are a second camera time, not motion evidence. Crop boundaries do not imply screen clipping. Do not demand literal accidental generated details. Stills cannot establish motion, performance, functionality, geographic or engineering accuracy, or acceptance.',
              images=items)
(out / 'packet.json').write_text(json.dumps(packet, indent=2), encoding='utf-8')
(scratch / 'overnight-rocky-blind-01-mapping.json').write_text(json.dumps(mapping, indent=2), encoding='utf-8')
print(json.dumps(dict(packet=str(out), imageCount=len(items))))
