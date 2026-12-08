"""从 media/<styleKey>/preview.mp4 生成 480 宽 WebP 封面，需要 ffmpeg 与 Pillow。"""

import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / "media"
POSTER_SECONDS = "0.6"


def run(command: list[str]) -> None:
    subprocess.run(command, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def to_webp(video: Path) -> None:
    from PIL import Image

    png = video.with_suffix(".poster.png")
    run(["ffmpeg", "-y", "-ss", POSTER_SECONDS, "-i", str(video), "-frames:v", "1", "-update", "1", str(png)])
    with Image.open(png) as image:
        width, height = image.size
        image = image.convert("RGB").resize((480, max(1, round(height * 480 / width))))
        image.save(video.parent / "poster.webp", "WEBP", quality=82, method=4)
    png.unlink()


def main() -> int:
    items = json.loads((ROOT / "catalog/catalog.json").read_text(encoding="utf-8"))
    for item in items:
        video = MEDIA / item["shotcraft"]["styleKey"] / "preview.mp4"
        if video.is_file() and not (video.parent / "poster.webp").exists():
            to_webp(video)
    print(f"封面已生成：{sum(1 for p in MEDIA.glob('*/poster.webp'))} 张")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
