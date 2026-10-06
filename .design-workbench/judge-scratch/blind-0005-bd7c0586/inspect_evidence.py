import hashlib
import json
import pathlib
import subprocess
from PIL import Image, ImageDraw

ROOT = pathlib.Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor\evaluations\0005")
OUT = pathlib.Path(__file__).parent
packet = json.loads((ROOT / "blind-judge-packet.json").read_text())
assert hashlib.sha256((ROOT / "blind-judge-packet.json").read_bytes()).hexdigest() == "c9d0f2099afbba792f1a37c2c2967ca4d242d202cb11677ca07d51b3eb009d6a"


def contact(items, name, columns=2, rows=2, size=(1000, 563)):
    w, h = size
    page_size = columns * rows
    for start in range(0, len(items), page_size):
        page = Image.new("RGB", (columns * w, rows * (h + 28)), "#18202c")
        draw = ImageDraw.Draw(page)
        for index, (image, label) in enumerate(items[start:start + page_size]):
            image = image.copy()
            image.thumbnail(size, Image.Resampling.LANCZOS)
            x = (index % columns) * w
            y = (index // columns) * (h + 28)
            page.paste(image, (x, y + 28))
            draw.text((x + 8, y + 6), label, fill="white")
        page.save(OUT / f"{name}-{start // page_size:02d}.jpg", quality=94)


for group, count in [("reference", 21), ("captures", 36)]:
    items = []
    for n in range(count):
        file = ROOT / f"{group}-{n}.png"
        if group == "captures":
            name = pathlib.PurePosixPath(packet["captures"]["attachments"][n]["source"]).name
        else:
            name = f"approved reference-{n}"
        with Image.open(file) as im:
            items.append((im.copy(), f"{file.name} / {name}"))
    contact(items, group)

with Image.open(ROOT / "calibration-0.png") as im:
    im.thumbnail((2000, 1125), Image.Resampling.LANCZOS)
    im.convert("RGB").save(OUT / "calibration-0-readable.jpg", quality=98)

video = ROOT / "functional-1.webm"
assert hashlib.sha256(video.read_bytes()).hexdigest() == "f9caa806e4b284912fed436ec113146e5a54e495dd2c4598911194efec857df7"
proc = subprocess.Popen(
    ["ffmpeg", "-v", "error", "-i", str(video), "-vf", "scale=640:360",
     "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"],
    stdout=subprocess.PIPE, stderr=subprocess.PIPE
)
samples = []
frame_bytes = 640 * 360 * 3
frames = 0
last = None
distinct = set()
while True:
    data = proc.stdout.read(frame_bytes)
    if not data:
        break
    assert len(data) == frame_bytes
    distinct.add(hashlib.sha256(data).digest())
    last = Image.frombytes("RGB", (640, 360), data)
    if frames % 6 == 0:
        samples.append((last.copy(), f"frame {frames} / t={frames / 25:.2f}s"))
    frames += 1
stderr = proc.stderr.read().decode()
assert proc.wait() == 0, stderr
assert not stderr, stderr
if (frames - 1) % 6:
    samples.append((last.copy(), f"frame {frames - 1} / t={(frames - 1) / 25:.2f}s / final"))
contact(samples, "video", columns=3, rows=4, size=(640, 360))
print(json.dumps({"decodedFrames": frames, "distinctScaledFrames": len(distinct),
                  "sampledFrames": len(samples), "firstSample": samples[0][1],
                  "lastSample": samples[-1][1], "decoderErrors": stderr}))
