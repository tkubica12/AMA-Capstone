import pathlib
import subprocess
from PIL import Image, ImageDraw

ROOT = pathlib.Path(r"D:\AMA-Capstone\.design-workbench\projects\carbon-harbor\evaluations\0005")
OUT = pathlib.Path(__file__).parent
windows = {"reset": (610, 633), "interrupt": (692, 724)}
for label, (first, last) in windows.items():
    result = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(ROOT / "functional-1.webm"),
         "-vf", f"select=between(n\\,{first}\\,{last}),scale=960:540",
         "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True
    )
    assert not result.stderr, result.stderr
    nbytes = 960 * 540 * 3
    count = len(result.stdout) // nbytes
    assert count == last - first + 1
    for offset in range(0, count, 8):
        page = Image.new("RGB", (1920, 568 * 4), "#18202c")
        draw = ImageDraw.Draw(page)
        for k in range(min(8, count - offset)):
            n = offset + k
            image = Image.frombytes("RGB", (960, 540), result.stdout[n * nbytes:(n + 1) * nbytes])
            x, y = (k % 2) * 960, (k // 2) * 568
            page.paste(image, (x, y + 28))
            draw.text((x + 8, y + 6), f"{label} frame {first + n} / {(first + n) / 25:.2f}s", fill="white")
        page.save(OUT / f"{label}-{offset // 8:02d}.jpg", quality=96)
    print(label, count, "successive decoded frames")

for name, box in [
    ("sokhna-detail", (1680, 700, 2700, 1570)),
    ("port-detail", (1700, 900, 2500, 1700)),
]:
    source = "functional-15.png" if name == "sokhna-detail" else "functional-9.png"
    with Image.open(ROOT / source) as im:
        im.crop(box).save(OUT / f"{name}.png")
