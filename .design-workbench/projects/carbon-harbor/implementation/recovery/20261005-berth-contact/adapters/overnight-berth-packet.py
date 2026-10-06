from pathlib import Path
from PIL import Image
import hashlib
import json

scratch = Path(r'C:\Users\tokubica\.copilot\session-state\8732db78-731a-4321-94fd-3dee64537b69\files')
source = scratch / 'overnight-berth-poc-02'
out = scratch / 'overnight-berth-blind-01'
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

previous = json.loads((scratch / 'overnight-checkpoint-blind-05-mapping.json').read_text())
for name in ['intent-installation.png', 'intent-story.png']:
    reference = next(item for item in previous if item['file'] == name)
    add(name, Path(reference['source']), size=(1920, 1080))
for label, variant in [('A', 'connected-slim-loader'), ('B', 'control'), ('C', 'connected-berth')]:
    for file, original, crop, size in [
        (f'{label}-installation.png', 'installation-0-0-native.png', None, None),
        (f'{label}-installation-detail.png', 'installation-0-0-native.png', (800, 350, 1450, 880), None),
        (f'{label}-installation-later.png', 'installation-12-1-native.png', None, None),
        (f'{label}-story.png', 'story-full.png', None, (1920, 1080)),
        (f'{label}-story-native.png', 'story-full.png', (1550, 450, 3470, 1780), None),
    ]:
        add(file, source / variant / original, crop, size)
packet = dict(scope='Image-only diagnostic comparison of three industrial harbor variants against approved concept intent. A/B/C labels are anonymous, not quality ranks. Installation canvases and explicitly named native crops are original pixels without resampling; full Story screens and concepts are explicitly downsampled. Identical crop rectangles are used for every variant. Later images are another deterministic camera time, not motion evidence. Judge maritime/industrial scale, silhouette, coherent physical relationships, materials, contact and overall crafted scene. Do not demand literal reconstruction of accidental generated details. No functional, motion, performance or human-approval conclusions from stills.',
              images=items)
(out / 'packet.json').write_text(json.dumps(packet, indent=2), encoding='utf-8')
(scratch / 'overnight-berth-blind-01-mapping.json').write_text(json.dumps(mapping, indent=2), encoding='utf-8')
print(json.dumps(dict(packet=str(out), imageCount=len(items))))
