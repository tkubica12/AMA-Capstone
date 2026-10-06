import hashlib
import json
from pathlib import Path
from PIL import Image

scratch = Path(__file__).parent
out = scratch / 'overnight-checkpoint-blind-05'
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
for label, number in [('A', '05'), ('B', '04')]:
    folder = scratch / f'overnight-{number}-captures'
    for name, frame in scenarios.items():
        save(folder / f'native-{frame}.png', f'{label}-{name}.png', size=(1920, 1080))
    save(folder / 'native-presentation-evidence-journey.png', f'{label}-story-native.png', [1550, 450, 3470, 1780])
    save(folder / 'native-world-reverse-installation.png', f'{label}-installation-native.png', [850, 420, 2770, 1480])
save(scratch / 'overnight-05-preview-check-04' / 'story-1440.png', 'A-story-medium.png', size=(1440, 900))
save(scratch / 'overnight-story-harbor-poc-02' / 'control' / 'story-1440-0-0.png', 'B-story-medium.png', size=(1440, 900))
save(scratch / 'overnight-05-preview-check-04' / 'story-1280.png', 'A-story-short.png', size=(1280, 720))
mapping = json.loads((scratch / 'overnight-checkpoint-blind-04-mapping.json').read_text())
for name in ['overview', 'installation', 'story', 'shipment']:
    item = next(row for row in mapping if row['file'] == f'intent-{name}.png')
    source = Path(item['source'])
    assert hashlib.sha256(source.read_bytes()).hexdigest() == item['sourceSha256']
    save(source, f'intent-{name}.png', size=(1920, 1080))
(scratch / 'overnight-checkpoint-blind-05-mapping.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
(out / 'packet.json').write_text(json.dumps(dict(scope='Anonymous integrated comparison against approved concept intent. A/B are not chronological labels. Compare visible craft and UX at whole-screen and native detail levels; do not infer motion/functionality/performance or acceptance from stills. Short A view has no paired B supplied. Full screens explicitly downsampled; native crops unscaled, common rectangles but not equal subject magnification.',
    images=[{k: v for k, v in row.items() if k not in ['source', 'sourceSha256']} for row in manifest]), indent=2), encoding='utf-8')
print(json.dumps(dict(packet=str(out), images=len(manifest))))
