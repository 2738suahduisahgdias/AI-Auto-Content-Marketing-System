#!/usr/bin/env python3
from __future__ import annotations

import json
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
CHARACTER = ROOT / "public/library/derived/characters/teacher-liu-cat"
MASTER = CHARACTER / "portrait.png"
WINE = (165, 40, 73, 195)
PAPER = (247, 240, 224, 168)
PENCIL = (128, 157, 166, 120)
OUTLINE = (129, 111, 91, 100)
random.seed(20261202)


def line(
    image: Image.Image,
    points: list[tuple[int, int]],
    color: tuple[int, int, int, int],
    width: int,
) -> None:
    draw = ImageDraw.Draw(image, "RGBA")
    for index in range(len(points) - 1):
        if random.random() > 0.08:
            draw.line((*points[index], *points[index + 1]), fill=color, width=width)


def painted_polygon(
    image: Image.Image,
    points: list[tuple[int, int]],
    fill: tuple[int, int, int, int],
    outline: tuple[int, int, int, int],
) -> None:
    mask = Image.new("L", image.size, 0)
    ImageDraw.Draw(mask).polygon(points, fill=215)
    mask = mask.filter(ImageFilter.GaussianBlur(0.7))
    layer = Image.new("RGBA", image.size, fill)
    image.alpha_composite(Image.composite(layer, Image.new("RGBA", image.size), mask))
    line(image, points + [points[0]], outline, 2)


def add_book(image: Image.Image) -> None:
    painted_polygon(
        image,
        [
            (285, 758),
            (394, 735),
            (457, 764),
            (522, 736),
            (616, 758),
            (603, 935),
            (518, 915),
            (456, 944),
            (388, 917),
            (294, 938),
        ],
        PAPER,
        OUTLINE,
    )
    line(image, [(457, 764), (456, 944)], OUTLINE, 2)
    for y in (792, 819, 846, 873):
        line(image, [(318, y), (409, y - 4)], PENCIL, 3)
        line(image, [(487, y - 4), (574, y - 9)], PENCIL, 3)
    line(image, [(607, 739), (637, 916)], WINE, 10)
    line(image, [(607, 739), (601, 721)], (74, 64, 55, 200), 4)


def add_search(image: Image.Image) -> None:
    draw = ImageDraw.Draw(image, "RGBA")
    draw.ellipse((468, 716, 650, 891), fill=(245, 237, 218, 45), outline=WINE, width=6)
    line(image, [(620, 858), (704, 951)], WINE, 16)
    painted_polygon(
        image, [(267, 805), (382, 792), (392, 902), (275, 917)], PAPER, PENCIL
    )
    for y in (832, 855, 878):
        line(image, [(292, y), (361, y - 3)], PENCIL, 3)


def add_generate(image: Image.Image) -> None:
    painted_polygon(
        image, [(285, 761), (601, 739), (619, 929), (299, 954)], PAPER, OUTLINE
    )
    for y, end in ((800, 538), (830, 503), (860, 564), (890, 445)):
        line(image, [(323, y), (end, y - 6)], PENCIL, 3)
    line(image, [(566, 719), (608, 916)], WINE, 11)
    line(image, [(566, 719), (559, 700)], (74, 64, 55, 200), 4)


def add_publish(image: Image.Image) -> None:
    painted_polygon(
        image,
        [(451, 744), (696, 646), (589, 833), (536, 775)],
        WINE,
        (116, 47, 62, 160),
    )
    line(image, [(536, 775), (696, 646), (566, 806)], (246, 231, 211, 180), 3)
    line(image, [(365, 790), (418, 766), (462, 752)], (179, 153, 119, 90), 3)
    draw = ImageDraw.Draw(image, "RGBA")
    draw.ellipse((612, 848, 701, 937), fill=PAPER, outline=WINE, width=4)
    line(image, [(632, 890), (650, 908), (682, 870)], WINE, 7)


def main() -> None:
    if not MASTER.is_file():
        raise FileNotFoundError(f"缺少角色原图：{MASTER}")
    variants = {
        "focused": add_book,
        "search": add_search,
        "generate": add_generate,
        "publish": add_publish,
    }
    records = []
    with Image.open(MASTER) as master:
        master = master.convert("RGBA")
        master.convert("RGB").save(CHARACTER / "portrait.webp", quality=95, method=6)
        for slug, accessory in variants.items():
            image = master.copy()
            accessory(image)
            directory = CHARACTER / "variants" / slug
            directory.mkdir(parents=True, exist_ok=True)
            image.convert("RGB").save(directory / "portrait.webp", quality=95, method=6)
            manifest_path = directory / "manifest.json"
            manifest = (
                json.loads(manifest_path.read_text(encoding="utf-8"))
                if manifest_path.is_file()
                else {}
            )
            manifest.pop("portraitSvg", None)
            manifest.update(
                {
                    "slug": slug,
                    "portraitUrl": f"/library/derived/characters/teacher-liu-cat/variants/{slug}/portrait.webp",
                    "width": master.width,
                    "height": master.height,
                    "render": "gemini-master-plus-painted-accessories",
                    "source": "Gemini 原创角色 + 本地绘制道具",
                }
            )
            manifest_path.write_text(
                json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            records.append(manifest)
    (CHARACTER / "variants/manifest.json").write_text(
        json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(
        f"已以 {master.width}×{master.height} 原图生成经典版及 {len(records)} 个动作版。"
    )


if __name__ == "__main__":
    main()
