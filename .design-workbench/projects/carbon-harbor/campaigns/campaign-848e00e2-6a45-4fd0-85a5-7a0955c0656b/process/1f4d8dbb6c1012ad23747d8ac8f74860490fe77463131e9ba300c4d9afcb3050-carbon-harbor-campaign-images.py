import hashlib
import io
import json
import pathlib
import sys

from PIL import Image, ImageDraw, ImageFont


def immutable(file, content):
    try:
        with file.open("xb") as output:
            output.write(content)
    except FileExistsError:
        if file.read_bytes() != content:
            raise RuntimeError(f"Immutable derivative conflict: {file}")


def encoded(image, format, **options):
    output = io.BytesIO()
    image.save(output, format=format, **options)
    return output.getvalue()


mode, directory, source = sys.argv[1:4]
directory = pathlib.Path(directory)
if mode == "review":
    records = []
    for item in json.loads(source):
        file = pathlib.Path(item["file"])
        original = file.read_bytes()
        if hashlib.sha256(original).hexdigest() != item["imageHash"]:
            raise RuntimeError(f"Source image hash changed: {file}")
        with Image.open(io.BytesIO(original)) as native:
            native.load()
            if native.size != (3840, 2160):
                raise RuntimeError(f"Unexpected native dimensions: {native.size}")
            images = [("overview", native.convert("RGB"), "JPEG", ".jpg")]
            for name, box in [
                ("north-west", (0, 0, 1920, 1080)),
                ("north-east", (1920, 0, 3840, 1080)),
                ("south-west", (0, 1080, 1920, 2160)),
                ("south-east", (1920, 1080, 3840, 2160)),
            ]:
                images.append((name, native.crop(box), "PNG", ".png"))
            for name, image, format, extension in images:
                target = directory / (item["role"] + "-" + name + extension)
                data = encoded(image, format, **({"quality": 97, "subsampling": 0} if format == "JPEG" else {}))
                immutable(target, data)
                records.append({
                    "id": item["role"] + "-" + name,
                    "role": item["role"],
                    "file": str(target),
                    "sha256": hashlib.sha256(data).hexdigest(),
                    "sourceFile": str(file),
                    "sourceImageHash": item["imageHash"],
                    "dimensions": list(image.size),
                    "derivation": "native-size JPEG overview, no resize" if format == "JPEG" else "lossless native-pixel quadrant",
                })
    print(json.dumps(records))
elif mode == "overview":
    inventory = json.loads(pathlib.Path(source).read_text(encoding="utf-8"))
    count = len(inventory["screens"])
    rows = (count + 2) // 3
    board = Image.new("RGB", (2400, 130 + rows * 510 + 40), "#061b2a")
    draw = ImageDraw.Draw(board)
    font_file = pathlib.Path(r"C:\Windows\Fonts\segoeui.ttf")
    title_font = ImageFont.truetype(str(font_file), 36)
    caption_font = ImageFont.truetype(str(font_file), 23)
    small_font = ImageFont.truetype(str(font_file), 19)
    draw.text((24, 18), f"Carbon Harbor | {count} best-reviewed reference screens", font=title_font, fill="#e5f1f5")
    draw.text((24, 70), "Concept references only. Remaining defects are explicit. Materials and framework not approved.",
              font=caption_font, fill="#aec6d3")
    for index, screen in enumerate(inventory["screens"]):
        x = (index % 3) * 800 + 12
        y = (index // 3) * 510 + 130
        original = pathlib.Path(screen["file"]).read_bytes()
        if hashlib.sha256(original).hexdigest() != screen["imageHash"]:
            raise RuntimeError("Overview source changed")
        with Image.open(io.BytesIO(original)) as image:
            thumbnail = image.convert("RGB").resize((776, 436), Image.Resampling.LANCZOS)
            board.paste(thumbnail, (x, y))
        caption = f'{screen["number"]:02d}  {screen["title"]}'
        if len(caption) > 61:
            caption = caption[:58] + "..."
        draw.text((x, y + 440), caption, font=caption_font, fill="#e5f1f5")
        business = screen["businessReview"]
        status = f'{screen["reviewStatus"]} | attempt {screen["attemptNumber"]} | checks {screen["passingChecks"]}/{screen["totalChecks"]} | business {business["passingChecks"]}/{business["totalChecks"]}'
        draw.text((x, y + 472), status, font=small_font,
                  fill="#70c8ae" if screen["reviewStatus"] == "passed" and not business["unresolved"] else "#f2a04a")
    name = sys.argv[4] if len(sys.argv) > 4 else ("numbered-fifteen-screen-overview.jpg" if count == 15 else f"numbered-{count}-screen-overview.jpg")
    if pathlib.Path(name).name != name or not name.endswith(".jpg"):
        raise ValueError("Overview name must be a plain JPEG filename")
    target = directory / name
    data = encoded(board, "JPEG", quality=94, subsampling=0)
    immutable(target, data)
    print(json.dumps({"overviewFile": str(target), "overviewSha256": hashlib.sha256(data).hexdigest(),
                      "overviewDimensions": list(board.size)}))
else:
    raise ValueError(f"Unknown image operation: {mode}")
