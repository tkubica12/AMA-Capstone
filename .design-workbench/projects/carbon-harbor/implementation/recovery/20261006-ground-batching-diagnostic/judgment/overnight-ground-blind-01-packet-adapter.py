from pathlib import Path
from PIL import Image
import hashlib
import json

scratch = Path(__file__).parent
out = scratch / 'overnight-ground-blind-01'
out.mkdir()
items, mapping = [], []

def add(name, source, crop=None, width=None):
    image = Image.open(source)
    original_size = image.size
    if crop:
        image = image.crop(crop)
    if width:
        image = image.resize((width, round(image.height * width / image.width)), Image.Resampling.LANCZOS)
    image.save(out / name)
    item = dict(file=name, originalSize=original_size, size=image.size, crop=crop, native=width is None,
                sha256=hashlib.sha256((out / name).read_bytes()).hexdigest())
    items.append(item)
    mapping.append(dict(**item, source=str(source), sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest()))

references = json.loads((scratch / 'overnight-hold-blind-01-mapping.json').read_text())
for name in ['intent-installation.png', 'intent-story.png']:
    reference = next(item for item in references if item['file'] == name)
    source = Path(reference['source'])
    assert hashlib.sha256(source.read_bytes()).hexdigest() == reference['sourceSha256']
    add(name, source, width=1920)
for label, variant in [('A', 'batched'), ('B', 'control')]:
    folder = scratch / 'overnight-ground-batch-poc-01' / variant
    for name, original, crop, width in [
        ('story', 'story-full.png', None, 1920),
        ('canvas', 'story-0-0-native.png', None, 1920),
        ('later', 'story-12-1-native.png', None, 1920),
        ('native-upper', 'story-full.png', (2000, 360, 3760, 1640), None),
        ('native-lower', 'story-full.png', (2400, 1280, 3740, 1900), None),
        ('installation', 'installation-0-0-native.png', None, None),
        ('installation-later', 'installation-12-1-native.png', None, None),
    ]:
        add(f'{label}-{name}.png', folder / original, crop, width)
packet = dict(scope='Anonymous image-only comparison against approved maritime intent. Labels are not ranks or chronology. Assess setting, physical contact, readability, material/geometry craft and any meaningful loss between variants. Original coherent 3D need not copy accidental generated details. Identical crops are unresampled; wider images are resized as recorded. Stills establish neither motion/performance nor engineering accuracy or software acceptance. A tie is legitimate; do not invent differences.',
              images=items)
(out / 'packet.json').write_text(json.dumps(packet, indent=2), encoding='utf-8')
(scratch / 'overnight-ground-blind-01-packet-adapter.py').write_bytes(Path(__file__).read_bytes())
(scratch / 'overnight-ground-blind-01-mapping.json').write_text(json.dumps(mapping, indent=2), encoding='utf-8')
print(json.dumps(dict(packet=str(out), images=len(items))))
