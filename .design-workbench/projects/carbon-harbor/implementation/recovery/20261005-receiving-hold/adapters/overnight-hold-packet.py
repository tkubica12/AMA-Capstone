from pathlib import Path
from PIL import Image
import hashlib
import json

scratch = Path(__file__).parent
source = scratch / 'overnight-hold-poc-01'
out = scratch / 'overnight-hold-blind-01'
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

previous = json.loads((scratch / 'overnight-checkpoint-blind-06b-mapping.json').read_text())
for name in ['intent-installation.png', 'intent-story.png']:
    reference = next(item for item in previous if item['file'] == name)
    add(name, Path(reference['source']), size=(1920, 1080))
for label, variant in [('A', 'control'), ('B', 'working-deck'), ('C', 'receiving-hold')]:
    for file, original, crop, size in [
        (f'{label}-installation.png', 'installation-0-0-native.png', None, None),
        (f'{label}-installation-detail.png', 'installation-0-0-native.png', (800, 350, 1450, 880), None),
        (f'{label}-installation-later.png', 'installation-12-1-native.png', None, None),
        (f'{label}-story.png', 'story-full.png', None, (1920, 1080)),
        (f'{label}-story-native.png', 'story-full.png', (2300, 1250, 3600, 2100), None),
        (f'{label}-vessel.png', 'vessel-0-0-native.png', None, None),
        (f'{label}-vessel-later.png', 'vessel-12-1-native.png', None, None),
    ]:
        add(file, source / variant / original, crop, size)
packet = dict(scope='Image-only diagnostic comparison of three harbor/vessel variants against approved concept intent. Labels anonymous, not quality ranks. Installation/vessel canvases and detail/native crops are original pixels without resampling. UI vessel canvases are intentionally smaller than the harbor view, not inflated. Full Story and concept frames are downsampled. Identical crop rectangles across variants. Later frames show another deterministic camera time, not motion. Judge meaningful primary forms, cargo/deck/handling construction, industrial/maritime scale, materials, transfer/contact legibility and whole-scene craft. Do not reward grid lines or added components unless they improve realism. Do not demand literal accidental generated details. Stills cannot establish motion, functionality, performance, actual engineering or human approval.',
              images=items)
(out / 'packet.json').write_text(json.dumps(packet, indent=2), encoding='utf-8')
(scratch / 'overnight-hold-blind-01-mapping.json').write_text(json.dumps(mapping, indent=2), encoding='utf-8')
print(json.dumps(dict(packet=str(out), imageCount=len(items))))
