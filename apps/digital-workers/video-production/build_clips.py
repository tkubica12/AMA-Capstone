"""Build crisp 1080p edited Microsoft Teams demo clips for Carbon Harbor from edl.json.

Usage:
    python build_clips.py                    # build all clips
    python build_clips.py 02-barnacle-group  # build selected clip id(s)
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
FONT = r"C\:/Windows/Fonts/seguisb.ttf"


def escape_drawtext(text: str) -> str:
    return (
        text.replace("\\", r"\\")
        .replace(":", r"\:")
        .replace("'", r"\'")
        .replace("%", r"\%")
    )


def probe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=nw=1:nk=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


def build_clip(clip: dict, raw_dir: Path, out_dir: Path, defaults: dict) -> tuple[Path, float, int]:
    src = raw_dir / clip["source"]
    if not src.exists():
        raise FileNotFoundError(f"Missing raw recording: {src}")

    fps = defaults["fps"]
    width = defaults["width"]
    height = defaults["height"]
    crf = defaults["crf"]
    preset = defaults["preset"]
    pad_color = defaults.get("pad_color", "061b2a")
    hold_end = float(clip.get("hold_end", 0))

    scale_filter = (
        f"scale={width}:{height}:force_original_aspect_ratio=decrease:flags=lanczos,"
        f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=0x{pad_color},setsar=1"
    )

    parts: list[str] = []
    labels: list[str] = []
    for i, seg in enumerate(clip["segments"]):
        start = float(seg["start"])
        end = float(seg["end"])
        speed = float(seg.get("speed", 1.0))
        badge = seg.get("badge")

        chain = f"[0:v]trim=start={start:.3f}:end={end:.3f},setpts=(PTS-STARTPTS)/{speed:.4f},{scale_filter}"
        if badge:
            txt = escape_drawtext(badge)
            chain += (
                f",drawtext=fontfile='{FONT}':text='{txt}':"
                "x=(w-text_w)/2:y=22:fontsize=28:fontcolor=0xe5f1f5:"
                "box=1:boxcolor=0x061b2a@0.92:boxborderw=14"
            )
        chain += f",fps={fps}[v{i}]"
        parts.append(chain)
        labels.append(f"[v{i}]")

    if len(labels) == 1:
        concat_chain = f"{labels[0]}null[vcat]"
    else:
        concat_chain = f"{''.join(labels)}concat=n={len(labels)}:v=1:a=0[vcat]"
    parts.append(concat_chain)

    if hold_end > 0:
        parts.append(f"[vcat]tpad=stop_mode=clone:stop_duration={hold_end:.2f},fps={fps}[vout]")
    else:
        parts.append("[vcat]null[vout]")

    filter_complex = ";".join(parts)
    out_path = out_dir / f"{clip['id']}.mp4"
    out_dir.mkdir(parents=True, exist_ok=True)

    cmd = [
        "ffmpeg",
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        str(src),
        "-filter_complex",
        filter_complex,
        "-map",
        "[vout]",
        "-c:v",
        "libx264",
        "-crf",
        str(crf),
        "-preset",
        preset,
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-an",
        str(out_path),
    ]
    subprocess.run(cmd, check=True)
    dur = probe_duration(out_path)
    size = out_path.stat().st_size
    return out_path, dur, size


def main() -> int:
    edl = json.loads((HERE / "edl.json").read_text(encoding="utf-8"))
    raw_dir = (HERE / edl["raw_dir"]).resolve()
    out_dir = (HERE / edl["out_dir"]).resolve()
    defaults = edl["defaults"]

    wanted = set(sys.argv[1:])
    clips = [c for c in edl["clips"] if not wanted or c["id"] in wanted]
    if not clips:
        print("No matching clips found.", file=sys.stderr)
        return 1

    total_dur = 0.0
    total_bytes = 0
    for clip in clips:
        print(f"Building {clip['id']} ({clip['source']})...", flush=True)
        out_path, dur, size = build_clip(clip, raw_dir, out_dir, defaults)
        total_dur += dur
        total_bytes += size
        print(f"  -> {out_path.name}: {dur:5.1f}s  ({size / 1_048_576:5.2f} MB)")

    print(f"Done. Total: {total_dur:.1f}s ({total_dur / 60:.2f} min), {total_bytes / 1_048_576:.2f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
