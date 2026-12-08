#!/usr/bin/env python3
from __future__ import annotations

import json
import math
import subprocess
from collections.abc import Callable
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

WIDTH = 720
HEIGHT = 420
FPS = 12
DURATION = 4
ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public/library/derived"
STYLE_OUTPUT = OUTPUT / "styles/soft-everyday-cats"
CHARACTER_OUTPUT = OUTPUT / "characters/teacher-liu-cat"
SOURCE = ROOT.parents[1] / "outputs/moozoriki"
PAPER = "#F4F0E6"
OAT = "#DCCBAF"
WARM_GREY = "#8D857A"
INK = "#4A453F"
SAGE = "#9AA48F"
BLUE = "#A8BCC6"
WINE = "#A52849"
CREAM = "#E6DDCB"
GOLD = "#B69B65"


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        "/System/Library/Fonts/PingFang.ttc",
        "/System/Library/Fonts/STHeiti Light.ttc",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
    ]
    for candidate in candidates:
        try:
            return ImageFont.truetype(candidate, size=size, index=1 if bold else 0)
        except OSError:
            continue
    return ImageFont.load_default()


TITLE_FONT = font(26, True)
SMALL_FONT = font(17)
TINY_FONT = font(14)
NUMBER_FONT = font(28, True)


def background(title: str, subtitle: str) -> Image.Image:
    image = Image.new("RGB", (WIDTH, HEIGHT), PAPER)
    draw = ImageDraw.Draw(image, "RGBA")
    draw.ellipse((36, 52, 340, 380), fill=(220, 203, 175, 35))
    draw.ellipse((420, 16, 710, 270), fill=(168, 188, 198, 24))
    for y in range(0, HEIGHT, 5):
        draw.line((0, y, WIDTH, y), fill=(74, 69, 63, 3), width=1)
    draw.text((34, 24), title, font=TITLE_FONT, fill=INK)
    draw.text((36, 61), subtitle, font=SMALL_FONT, fill=WARM_GREY)
    draw.line((36, 91, 152, 91), fill=WINE, width=3)
    return image


def draw_cat(
    draw: ImageDraw.ImageDraw,
    x: float,
    y: float,
    scale: float = 1.0,
    *,
    blink: bool = False,
    ear: float = 0.0,
    tail: float = 0.0,
    sweater: bool = True,
) -> None:
    def point(px: float, py: float) -> tuple[float, float]:
        return x + px * scale, y + py * scale

    def ellipse(
        box: tuple[float, float, float, float],
        fill: str,
        outline: str | None = None,
        width: int = 2,
    ) -> None:
        draw.ellipse(
            (*point(box[0], box[1]), *point(box[2], box[3])),
            fill=fill,
            outline=outline,
            width=max(1, round(width * scale)),
        )

    def line(points: list[tuple[float, float]], fill: str, width: int = 2) -> None:
        draw.line(
            [point(px, py) for px, py in points],
            fill=fill,
            width=max(1, round(width * scale)),
            joint="curve",
        )

    tail_points = [
        (48, 182),
        (10 + tail * 12, 169),
        (4 + tail * 18, 126),
        (28 + tail * 16, 115),
    ]
    line(tail_points, WARM_GREY, 15)
    ellipse((48, 135, 175, 263), CREAM if sweater else "#E9E2D4", WARM_GREY)
    if sweater:
        for row in range(6):
            for column in range(5):
                px = 67 + column * 20 + (row % 2) * 5
                py = 163 + row * 14
                line([(px, py), (px + 5, py + 4), (px + 10, py)], OAT, 1)
    left_ear = [(61, 68), (54, 8 + ear * 5), (99, 42)]
    right_ear = [(132, 42), (174, 9 - ear * 7), (169, 72)]
    draw.polygon(
        [point(px, py) for px, py in left_ear], fill="#E9E2D4", outline=WARM_GREY
    )
    draw.polygon(
        [point(px, py) for px, py in right_ear], fill="#E9E2D4", outline=WARM_GREY
    )
    draw.polygon([point(64, 53), point(61, 24 + ear * 4), point(84, 43)], fill=OAT)
    draw.polygon([point(145, 43), point(167, 24 - ear * 5), point(163, 55)], fill=OAT)
    ellipse((48, 43, 179, 164), "#E9E2D4", WARM_GREY)
    draw.polygon(
        [
            point(72, 58),
            point(89, 36),
            point(105, 43),
            point(121, 30),
            point(145, 51),
            point(124, 48),
            point(105, 55),
            point(88, 49),
        ],
        fill=INK,
    )
    line([(83, 43), (91, 28), (99, 24)], INK, 5)
    line([(109, 42), (122, 25), (132, 25)], INK, 5)
    if blink:
        line([(72, 96), (85, 99), (97, 96)], INK, 3)
        line([(129, 96), (141, 99), (154, 96)], INK, 3)
    else:
        ellipse((80, 84, 92, 108), INK)
        ellipse((135, 84, 147, 108), INK)
        ellipse((82, 86, 86, 92), "#FFFDF7")
        ellipse((137, 86, 141, 92), "#FFFDF7")
    for cx in (85, 142):
        draw.ellipse(
            (*point(cx - 26, 72), *point(cx + 26, 121)),
            outline=GOLD,
            width=max(1, round(3 * scale)),
        )
    line([(111, 91), (116, 91)], GOLD, 3)
    line([(58, 88), (48, 84)], GOLD, 3)
    line([(168, 88), (178, 84)], GOLD, 3)
    draw.polygon([point(106, 119), point(120, 119), point(113, 127)], fill="#A98276")
    line([(113, 127), (108, 133), (103, 132)], WARM_GREY, 2)
    line([(113, 127), (118, 133), (123, 132)], WARM_GREY, 2)
    for py in (117, 128):
        line([(55, py), (24, py - 4)], WARM_GREY, 1)
        line([(171, py), (201, py - 4)], WARM_GREY, 1)


def centered_cat(
    image: Image.Image,
    *,
    breath: float = 0.0,
    blink: bool = False,
    ear: float = 0.0,
    tail: float = 0.0,
    x: int = 250,
    y: int = 102,
    scale: float = 1.0,
) -> None:
    layer = Image.new("RGBA", (230, 290), (0, 0, 0, 0))
    draw_cat(ImageDraw.Draw(layer), 0, 0, 1.0, blink=blink, ear=ear, tail=tail)
    if breath:
        layer = layer.resize(
            (
                round(layer.width * (1 + breath * 0.4)),
                round(layer.height * (1 + breath)),
            ),
            Image.Resampling.BICUBIC,
        )
    if scale != 1.0:
        layer = layer.resize(
            (round(layer.width * scale), round(layer.height * scale)),
            Image.Resampling.BICUBIC,
        )
    image.paste(layer, (x, y), layer)


def render_breathing(image: Image.Image, t: float) -> None:
    centered_cat(image, breath=math.sin(t * math.tau / DURATION) * 0.02)


def render_blink(image: Image.Image, t: float) -> None:
    blink = 1.55 <= t <= 1.78 or 3.45 <= t <= 3.58
    centered_cat(image, blink=blink)


def render_ear(image: Image.Image, t: float) -> None:
    pulse = math.exp(-(((t - 1.25) / 0.2) ** 2)) - 0.65 * math.exp(
        -(((t - 1.55) / 0.18) ** 2)
    )
    centered_cat(image, ear=pulse)


def render_tail(image: Image.Image, t: float) -> None:
    centered_cat(image, tail=math.sin(t * math.tau / DURATION))


def draw_workflow_cat(image: Image.Image) -> None:
    centered_cat(image, x=28, y=135, scale=0.65)


def render_search(image: Image.Image, t: float) -> None:
    draw_workflow_cat(image)
    draw = ImageDraw.Draw(image)
    for index, label in enumerate(("作品", "评论", "私信")):
        x = 260 + index * 135
        draw.rounded_rectangle(
            (x, 150, x + 112, 270), radius=12, fill="#F8F5EC", outline=OAT, width=2
        )
        draw.text((x + 30, 193), label, font=SMALL_FONT, fill=INK)
    mx = 278 + (t / DURATION) * 300
    my = 155 + math.sin(t * math.tau / DURATION) * 22
    draw.ellipse((mx, my, mx + 65, my + 65), outline=WINE, width=6)
    draw.line((mx + 51, my + 52, mx + 84, my + 88), fill=WINE, width=8)


def render_clone(image: Image.Image, t: float) -> None:
    draw_workflow_cat(image)
    draw = ImageDraw.Draw(image)
    spread = min(1.0, t / 1.3)
    for index, color in enumerate((BLUE, WINE)):
        x = 310 + index * 155 * spread
        y = 142 + index * 30 * spread
        draw.rounded_rectangle(
            (x, y, x + 170, y + 145), radius=10, fill="#F8F5EC", outline=color, width=3
        )
        draw.text(
            (x + 52, y + 44),
            "原稿" if index == 0 else "新稿",
            font=TITLE_FONT,
            fill=INK,
        )
        draw.line((x + 30, y + 96, x + 137, y + 96), fill=OAT, width=4)
    draw.text((322, 330), "一一对应 · 保留原稿", font=SMALL_FONT, fill=WARM_GREY)


def render_generate(image: Image.Image, t: float) -> None:
    draw_workflow_cat(image)
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle(
        (275, 130, 620, 323), radius=12, fill="#F8F5EC", outline=OAT, width=2
    )
    lengths = (255, 205, 235)
    for index, length in enumerate(lengths):
        reveal = max(0.0, min(1.0, t * 1.2 - index * 0.7))
        draw.line(
            (310, 180 + index * 43, 310 + length * reveal, 180 + index * 43),
            fill=BLUE if index != 2 else WINE,
            width=6,
        )
    px = 310 + 235 * max(0.0, min(1.0, t * 1.2 - 1.4))
    draw.line((px, 260, px + 34, 213), fill=INK, width=7)
    draw.polygon(((px + 34, 213), (px + 38, 226), (px + 27, 220)), fill=WINE)


def render_publish(image: Image.Image, t: float) -> None:
    draw_workflow_cat(image)
    draw = ImageDraw.Draw(image)
    progress = min(1.0, t / 3.2)
    x = 270 + 330 * progress
    y = 270 - 120 * math.sin(progress * math.pi / 2)
    points = [(x, y), (x + 75, y - 28), (x + 42, y + 35), (x + 33, y + 9)]
    draw.polygon(points, fill=WINE)
    draw.line((x + 33, y + 9, x + 75, y - 28), fill=PAPER, width=2)
    draw.arc((230, 180, 570, 370), start=190, end=300, fill=OAT, width=3)
    draw.text((330, 335), "确认后，再发布", font=SMALL_FONT, fill=WARM_GREY)


def render_follow(image: Image.Image, t: float) -> None:
    centered_cat(image, x=82, y=118, scale=0.74)
    draw = ImageDraw.Draw(image)
    draw.text((335, 151), "刘量", font=TITLE_FONT, fill=INK)
    draw.text((335, 190), "刘老师猫 · 原创内容", font=SMALL_FONT, fill=WARM_GREY)
    following = t >= 1.8
    color = INK if following else WINE
    draw.rounded_rectangle((335, 236, 555, 296), radius=30, fill=color)
    label = "✓ 已关注" if following else "＋ 关注"
    draw.text((380, 251), label, font=TITLE_FONT, fill=PAPER)
    if 1.55 <= t <= 2.05:
        radius = 42 + (t - 1.55) * 70
        draw.ellipse(
            (445 - radius, 266 - radius, 445 + radius, 266 + radius),
            outline=WINE,
            width=3,
        )


def render_666(image: Image.Image, t: float) -> None:
    draw = ImageDraw.Draw(image)
    for row in range(3):
        for column in range(4):
            x = ((column * 205 - t * (45 + row * 9) + row * 83) % 920) - 110
            y = 122 + row * 86
            draw.rounded_rectangle(
                (x, y, x + 130, y + 58), radius=15, fill="#F8F5EC", outline=OAT, width=2
            )
            draw.ellipse((x + 9, y + 11, x + 43, y + 45), fill=CREAM, outline=WARM_GREY)
            draw.polygon(
                ((x + 12, y + 17), (x + 15, y + 5), (x + 24, y + 14)),
                fill=CREAM,
                outline=WARM_GREY,
            )
            draw.polygon(
                ((x + 29, y + 14), (x + 38, y + 5), (x + 39, y + 19)),
                fill=CREAM,
                outline=WARM_GREY,
            )
            draw.text(
                (x + 54, y + 11),
                "666",
                font=NUMBER_FONT,
                fill=WINE if (row + column) % 3 == 0 else INK,
            )
    draw.text((253, 376), "评论氛围 · 不遮挡主体", font=SMALL_FONT, fill=WARM_GREY)


MOTIONS: dict[str, tuple[str, str, Callable[[Image.Image, float], None]]] = {
    "breathing": ("呼吸起伏", "身体约 2% 缓慢起伏", render_breathing),
    "blink": ("眨眼", "错开时机的自然眨眼", render_blink),
    "ear-flick": ("耳尖轻弹", "短促回弹，不高频抖动", render_ear),
    "tail-sway": ("尾巴慢摆", "低幅度缓慢左右摆动", render_tail),
    "search": ("搜索路径", "放大镜依次查看结果", render_search),
    "clone": ("克隆路径", "原稿与新稿分离并对应", render_clone),
    "generate": ("生成路径", "铅笔逐行写出内容", render_generate),
    "publish": ("发布路径", "纸飞机沿弧线离场", render_publish),
    "follow": ("关注状态", "酒红＋关注切换为✓已关注", render_follow),
    "comment-666": ("666 评论氛围", "多组猫咪小牌形成评论弹幕", render_666),
}


def render_frame(
    slug: str,
    title: str,
    subtitle: str,
    renderer: Callable[[Image.Image, float], None],
    frame: int,
) -> Image.Image:
    del slug
    image = background(title, subtitle)
    renderer(image, frame / FPS)
    return image


def encode(
    slug: str, title: str, subtitle: str, renderer: Callable[[Image.Image, float], None]
) -> dict[str, object]:
    directory = CHARACTER_OUTPUT / "motions" / slug
    directory.mkdir(parents=True, exist_ok=True)
    command = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "-s",
        f"{WIDTH}x{HEIGHT}",
        "-r",
        str(FPS),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "19",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(directory / "preview.mp4"),
    ]
    process = subprocess.Popen(command, stdin=subprocess.PIPE)
    assert process.stdin is not None
    with process.stdin:
        for frame in range(FPS * DURATION):
            process.stdin.write(
                render_frame(slug, title, subtitle, renderer, frame).tobytes()
            )
    if process.wait() != 0:
        raise RuntimeError(f"FFmpeg 未能生成 {slug}")
    poster = render_frame(slug, title, subtitle, renderer, FPS * 2)
    poster.save(directory / "poster.webp", quality=91)
    return {
        "slug": slug,
        "name": title,
        "status": "candidate",
        "origin": "映序派生候选，非 Motion Prompt 官方内容",
        "posterUrl": f"/library/derived/characters/teacher-liu-cat/motions/{slug}/poster.webp",
        "previewUrl": f"/library/derived/characters/teacher-liu-cat/motions/{slug}/preview.mp4",
        "width": WIDTH,
        "height": HEIGHT,
        "duration": DURATION,
        "fps": FPS,
        "previewGenerated": True,
    }


def main() -> None:
    STYLE_OUTPUT.mkdir(parents=True, exist_ok=True)
    CHARACTER_OUTPUT.mkdir(parents=True, exist_ok=True)
    source_poster = SOURCE / "绒感日常猫-风格图鉴.png"
    with Image.open(source_poster) as image:
        image.convert("RGB").save(STYLE_OUTPUT / "poster.webp", quality=92)
    portrait = background("刘老师猫", "黑色蓬松额发 · 细金圆眼镜 · 米白针织毛衣")
    centered_cat(portrait, x=245, y=88)
    portrait.save(CHARACTER_OUTPUT / "portrait.webp", quality=92)
    records = [
        encode(slug, title, subtitle, renderer)
        for slug, (title, subtitle, renderer) in MOTIONS.items()
    ]
    manifest = {
        "id": "teacher-liu-cat",
        "name": "刘老师猫",
        "owner": "刘量",
        "origin": "映序原创个人指纹",
        "researchReference": "Moozoriki 公开作品与见乔视频，仅作高层视觉研究参考",
        "portraitUrl": "/library/derived/characters/teacher-liu-cat/portrait.webp",
        "portraitSvg": "/library/derived/characters/teacher-liu-cat/portrait.svg",
        "motions": records,
    }
    (CHARACTER_OUTPUT / "motions/manifest.json").write_text(
        json.dumps(records, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (CHARACTER_OUTPUT / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"已生成风格封面、角色封面和 {len(records)} 个真实 MP4 动效候选。")


if __name__ == "__main__":
    main()
