r"""Package docs/cbam/teams-demo-player.html and its 7 MP4 clips into one self-contained offline HTML file.

Usage:
    python build_single_player.py
Output:
    D:\AMA-Capstone\artifacts\carbon-harbor-teams-demo-single.html  (gitignored portable bundle)
"""
from __future__ import annotations

import base64
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
PLAYER = REPO / "docs" / "cbam" / "teams-demo-player.html"
VIDEO_DIR = REPO / "docs" / "cbam" / "video"
OUT = REPO / "artifacts" / "carbon-harbor-teams-demo-single.html"


def main() -> int:
    html = PLAYER.read_text(encoding="utf-8")
    replaced = 0

    def inline_match(match: re.Match[str]) -> str:
        nonlocal replaced
        name = match.group(1)
        mp4 = VIDEO_DIR / name
        if not mp4.exists():
            raise FileNotFoundError(f"Missing edited clip: {mp4}. Run build_clips.py first.")
        b64 = base64.b64encode(mp4.read_bytes()).decode("ascii")
        replaced += 1
        return f'data-src="data:video/mp4;base64,{b64}"'

    bundled = re.sub(r'data-src="\./video/([^"]+\.mp4)"', inline_match, html)
    if replaced == 0:
        raise RuntimeError("No ./video/*.mp4 references found in teams-demo-player.html")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(bundled, encoding="utf-8")
    size_mb = OUT.stat().st_size / 1_048_576
    print(f"Wrote {OUT} ({replaced} clips inlined, {size_mb:.2f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
