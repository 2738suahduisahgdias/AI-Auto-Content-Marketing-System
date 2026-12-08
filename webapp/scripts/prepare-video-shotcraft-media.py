"""把 video-shotcraft 的官方样片整理成素材库目录并生成封面。"""

import json
import shutil
import subprocess
import sys
from pathlib import Path

MEDIA_ROOT = Path("/Volumes/EXTERNAL_USB/kimi/storage/library/video-shotcraft")
DOWNLOADS = MEDIA_ROOT / "_download"
POSTER_SECONDS = "0.6"


def run(command: list[str]) -> None:
    subprocess.run(command, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def to_webp(video: Path) -> Path:
    from PIL import Image

    png = video.with_suffix(".poster.png")
    run(["ffmpeg", "-y", "-ss", POSTER_SECONDS, "-i", str(video), "-frames:v", "1", "-update", "1", str(png)])
    with Image.open(png) as image:
        width, height = image.size
        image = image.convert("RGB").resize((480, max(1, round(height * 480 / width))))
        poster = video.parent / "poster.webp"
        image.save(poster, "WEBP", quality=82, method=4)
    png.unlink()
    return poster


def main() -> int:
    items = json.loads((MEDIA_ROOT / "catalog.json").read_text(encoding="utf-8"))
    keys = [item["shotcraft"]["styleKey"] for item in items]
    missing = [key for key in keys if not (DOWNLOADS / f"{key}.mp4").is_file() and not (MEDIA_ROOT / key / "preview.mp4").is_file()]
    if missing:
        print(f"缺少 {len(missing)} 个样片，例如：{missing[:5]}", file=sys.stderr)
        return 1
    for key in keys:
        target = MEDIA_ROOT / key
        target.mkdir(exist_ok=True)
        source = DOWNLOADS / f"{key}.mp4"
        if not (target / "preview.mp4").exists():
            shutil.move(str(source), str(target / "preview.mp4"))
        poster = target / "poster.webp"
        if not poster.exists():
            to_webp(target / "preview.mp4")
    if DOWNLOADS.is_dir():
        shutil.rmtree(DOWNLOADS)
    print(f"已整理 {len(keys)} 条样片与封面。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
