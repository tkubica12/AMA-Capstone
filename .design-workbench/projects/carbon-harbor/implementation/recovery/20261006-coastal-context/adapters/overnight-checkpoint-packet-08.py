import hashlib
import json
from pathlib import Path
from PIL import Image

scratch = Path(__file__).parent
out = scratch / 'overnight-checkpoint-blind-08'
out.mkdir()
manifest = []

def save(source, name, crop=None, size=None):
    with Image.open(source) as image:
        original_size = list(image.size)
        if crop:
            image = image.crop(crop)
        if size:
            image = image.resize(size, Image.Resampling.LANCZOS)
        image.save(out / name)
        final_size = list(image.size)
    manifest.append(dict(file=name, source=str(source), sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(),
                         sha256=hashlib.sha256((out / name).read_bytes()).hexdigest(),
                         originalSize=original_size, size=final_size, crop=crop, native=size is None))

scenarios = dict(overview='world-approved-overview', installation='world-reverse-installation',
                 finance='finance-same-portfolio', story='presentation-evidence-journey', shipment='shipment-tracking-declaration')
for label, folder_name, checks in [('A', 'overnight-07-captures', 'overnight-07-preview-check'), ('B', 'overnight-08-captures', 'overnight-08-preview-check')]:
    folder = scratch / folder_name
    capture = json.loads((folder / 'captures.json').read_text())
    assert capture['status'] == 'CAPTURED' and len(capture['frames']) == 56
    for frame in capture['frames']:
        assert hashlib.sha256((folder / frame['file']).read_bytes()).hexdigest() == frame['sha256']
    for name, frame in scenarios.items():
        save(folder / f'native-{frame}.png', f'{label}-{name}.png', size=(1920, 1080))
    save(folder / 'native-presentation-evidence-journey.png', f'{label}-story-native.png', [2300, 1250, 3600, 2100])
    save(folder / 'native-presentation-evidence-journey.png', f'{label}-story-middle-native.png', [1700, 800, 3600, 1880])
    save(folder / 'native-world-reverse-installation.png', f'{label}-installation-native.png', [850, 420, 2770, 1480])
    save(scratch / checks / 'story-1440.png', f'{label}-story-medium.png', size=(1440, 900))
    save(scratch / checks / 'story-1280.png', f'{label}-story-short.png', size=(1280, 720))
mapping = json.loads((scratch / 'overnight-checkpoint-blind-07-mapping.json').read_text())
for name in ['overview', 'installation', 'story', 'shipment']:
    item = next(row for row in mapping if row['file'] == f'intent-{name}.png')
    source = Path(item['source'])
    assert hashlib.sha256(source.read_bytes()).hexdigest() == item['sourceSha256']
    save(source, f'intent-{name}.png', size=(1920, 1080))
with (scratch / 'overnight-checkpoint-blind-08-mapping.json').open('x', encoding='utf-8') as file:
    json.dump(manifest, file, indent=2)
with (out / 'packet.json').open('x', encoding='utf-8') as file:
    json.dump(dict(scope='Anonymous integrated comparison against approved concept intent. A/B are not chronological labels. Compare visible craft and UX at whole-screen and native detail levels. State exact ties rather than rewarding invisible changes. Do not infer motion/functionality/performance or acceptance from stills. Full screens explicitly downsampled; native crops unscaled with common rectangles.',
        images=[{k: v for k, v in row.items() if k not in ['source', 'sourceSha256']} for row in manifest]), file, indent=2)
print(json.dumps(dict(packet=str(out), images=len(manifest))))
