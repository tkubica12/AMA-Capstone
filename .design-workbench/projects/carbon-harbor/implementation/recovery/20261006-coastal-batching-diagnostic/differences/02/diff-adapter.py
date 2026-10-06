from pathlib import Path
from PIL import Image, ImageChops
import hashlib
import json
import sys

scratch = Path(__file__).parent
attempt = sys.argv[1]
assert attempt in ['02', '03']
source = scratch / f'overnight-coastal-batch-poc-{attempt}'
output = scratch / f'overnight-coastal-batch-diff-{attempt}'
output.mkdir()
(output / 'diff-adapter.py').write_bytes(Path(__file__).read_bytes())
report = json.loads((source / 'report.json').read_text())
records = []
for comparison in report['comparisons']:
    file = comparison['file']
    before_path, after_path = source / 'control' / file, source / 'batched' / file
    assert hashlib.sha256(before_path.read_bytes()).hexdigest() == comparison['controlSha256']
    assert hashlib.sha256(after_path.read_bytes()).hexdigest() == comparison['batchedSha256']
    before, after = Image.open(before_path).convert('RGBA'), Image.open(after_path).convert('RGBA')
    assert before.size == after.size
    difference = ImageChops.difference(before, after)
    bands = difference.split()
    maximum = bands[0]
    for band in bands[1:]:
        maximum = ImageChops.lighter(maximum, band)
    histogram = maximum.histogram()
    changed = sum(histogram[1:])
    record = dict(file=file, size=before.size, controlSha256=comparison['controlSha256'],
                  batchedSha256=comparison['batchedSha256'], changedPixels=changed,
                  totalPixels=before.width * before.height,
                  maxChannelDifference=max(i for i, count in enumerate(histogram) if count),
                  above1=sum(histogram[2:]), above10=sum(histogram[11:]), bbox=maximum.getbbox())
    if changed:
        if changed < 100:
            record['pixels'] = []
            for index, value in enumerate(maximum.getdata()):
                if value:
                    x, y = index % before.width, index // before.width
                    record['pixels'].append(dict(x=x, y=y, before=before.getpixel((x, y)), after=after.getpixel((x, y))))
        overlay = after.convert('RGB')
        overlay.paste((255, 30, 30), mask=maximum.point(lambda value: 255 if value else 0))
        overlay.save(output / file.replace('.png', '-changes.png'))
        record['cells'] = []
        for y in range(6):
            for x in range(8):
                box = (x * before.width // 8, y * before.height // 6, (x + 1) * before.width // 8, (y + 1) * before.height // 6)
                cell = maximum.crop(box).histogram()
                count = sum(cell[1:])
                if count:
                    record['cells'].append(dict(column=x, row=y, changed=count, above10=sum(cell[11:])))
    records.append(record)
(output / 'report.json').write_text(json.dumps(dict(
    scope='Quantitative changed-build image classification, not an equivalence or harmlessness judgment. All fresh unbatched captures exactly match prior candidate; instancing caused repeatable changed-build differences.',
    records=records), indent=2), encoding='utf-8')
print(json.dumps([dict(file=r['file'], changedPixels=r['changedPixels'], above10=r['above10'],
                       maxChannelDifference=r['maxChannelDifference'], bbox=r['bbox']) for r in records]))
