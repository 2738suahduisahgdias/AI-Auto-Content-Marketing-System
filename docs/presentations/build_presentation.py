#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import math
import re
import shutil
import zipfile
from functools import cache
from pathlib import Path
from xml.etree import ElementTree
from xml.sax.saxutils import escape

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "docs" / "presentations"
ASSETS = OUTPUT / "assets"
SLIDES = OUTPUT / "slides"
W, H = 1920, 1080
PPTX_W, PPTX_H = 12192000, 6858000

INK = "#193C34"
TEXT = "#283B35"
MUTED = "#68776F"
PAPER = "#F6F3EC"
WHITE = "#FFFDF9"
LINE = "#DDDCD3"
CLAY = "#B35E46"
CLAY_LIGHT = "#F1E2D9"
GREEN_LIGHT = "#DDE9DF"
GOLD = "#AD8B4D"
GOLD_LIGHT = "#EFE7D5"
RED = "#A6493C"
RED_LIGHT = "#F3E1DC"
SHADOW = "#D8D5CA"


@cache
def font(size: int, bold: bool = False, latin: bool = False) -> ImageFont.FreeTypeFont:
    if latin:
        candidates = [
            Path(
                "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
                if bold
                else "/System/Library/Fonts/Supplemental/Arial.ttf"
            ),
        ]
    else:
        candidates = [
            Path(
                "/System/Library/Fonts/STHeiti Medium.ttc"
                if bold
                else "/System/Library/Fonts/STHeiti Light.ttc"
            ),
            Path("/System/Library/Fonts/Hiragino Sans GB.ttc"),
            Path("/System/Library/Fonts/Supplemental/Arial Unicode.ttf"),
        ]
    for candidate in candidates:
        if candidate.exists():
            return ImageFont.truetype(str(candidate), size=size)
    raise FileNotFoundError("No Chinese-capable presentation font is available")


def tokenize(value: str) -> list[str]:
    return re.findall(r"[A-Za-z0-9][A-Za-z0-9_./:+#%—–-]*|\s+|.", value)


def wrap_text(
    draw: ImageDraw.ImageDraw, value: str, text_font: ImageFont.FreeTypeFont, width: int
) -> list[str]:
    lines: list[str] = []
    for paragraph in value.split("\n"):
        if not paragraph:
            lines.append("")
            continue
        line = ""
        for token in tokenize(paragraph):
            candidate = line + token
            stripped = token.lstrip()
            if line and draw.textlength(candidate, font=text_font) > width:
                if stripped and stripped[0] in "，。；：！？、）》】」』…":
                    line += stripped
                    continue
                if line[-1] in "（《【「『":
                    carry = line[-1] + stripped
                    line = line[:-1].rstrip()
                    if line:
                        lines.append(line)
                    line = carry
                else:
                    lines.append(line.rstrip())
                    line = stripped
            else:
                line = candidate
        if line:
            lines.append(line.rstrip())
    return lines


def text_box(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int],
    value: str,
    size: int,
    width: int,
    fill: str = TEXT,
    bold: bool = False,
    line_gap: int = 10,
    latin: bool = False,
) -> int:
    text_font = font(size, bold=bold, latin=latin)
    lines = wrap_text(draw, value, text_font, width)
    x, y = xy
    for line in lines:
        draw.text((x, y), line, font=text_font, fill=fill)
        y += size + line_gap
    return y


def card(
    image: Image.Image,
    box: tuple[int, int, int, int],
    fill: str = WHITE,
    radius: int = 24,
    outline: str | None = LINE,
    shadow: bool = True,
) -> None:
    x1, y1, x2, y2 = box
    if shadow:
        layer = Image.new("RGBA", image.size, (0, 0, 0, 0))
        layer_draw = ImageDraw.Draw(layer)
        layer_draw.rounded_rectangle(
            (x1 + 3, y1 + 8, x2 + 3, y2 + 8), radius=radius, fill=(47, 62, 52, 24)
        )
        image.alpha_composite(layer.filter(ImageFilter.GaussianBlur(10)))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle(
        box, radius=radius, fill=fill, outline=outline, width=2 if outline else 0
    )


def pill(
    draw: ImageDraw.ImageDraw,
    xy: tuple[int, int],
    label: str,
    fill: str = GREEN_LIGHT,
    color: str = INK,
) -> int:
    x, y = xy
    text_font = font(20, bold=True)
    width = math.ceil(draw.textlength(label, font=text_font)) + 34
    draw.rounded_rectangle((x, y, x + width, y + 38), radius=19, fill=fill)
    draw.text((x + 17, y + 6), label, font=text_font, fill=color)
    return width


def new_slide(index: int, section: str, title: str, subtitle: str = "") -> Image.Image:
    image = Image.new("RGBA", (W, H), PAPER)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, W, 12), fill=INK)
    draw.text((76, 48), section, font=font(19, bold=True, latin=True), fill=CLAY)
    draw.text((1772, 46), f"{index:02d}", font=font(21, latin=True), fill=MUTED)
    text_box(draw, (76, 94), title, 54, 1690, fill=INK, bold=True, line_gap=8)
    if subtitle:
        text_box(draw, (78, 174), subtitle, 25, 1680, fill=MUTED, line_gap=8)
    return image


def footer(image: Image.Image, value: str, status: str = "事实来源") -> None:
    draw = ImageDraw.Draw(image)
    draw.line((76, 1018, 1844, 1018), fill=LINE, width=2)
    pill(
        draw,
        (76, 1033),
        status,
        fill=GREEN_LIGHT if status != "未验证" else GOLD_LIGHT,
        color=INK,
    )
    draw.text((190, 1040), value, font=font(17), fill=MUTED)


def paste_contain(
    image: Image.Image, path: Path, box: tuple[int, int, int, int], padding: int = 0
) -> None:
    x1, y1, x2, y2 = box
    source = Image.open(path).convert("RGB")
    target = (x2 - x1 - padding * 2, y2 - y1 - padding * 2)
    resized = ImageOps.contain(source, target, Image.Resampling.LANCZOS)
    x = x1 + (x2 - x1 - resized.width) // 2
    y = y1 + (y2 - y1 - resized.height) // 2
    image.paste(resized, (x, y))


def screenshot_card(
    image: Image.Image, path: Path, box: tuple[int, int, int, int], label: str
) -> None:
    card(image, box, fill=WHITE, radius=20, shadow=True)
    draw = ImageDraw.Draw(image)
    x1, y1, x2, _ = box
    for offset, color in [(0, CLAY), (24, GOLD), (48, INK)]:
        draw.ellipse((x1 + 22 + offset, y1 + 19, x1 + 32 + offset, y1 + 29), fill=color)
    draw.text((x1 + 94, y1 + 14), label, font=font(17), fill=MUTED)
    paste_contain(image, path, (x1 + 14, y1 + 48, x2 - 14, box[3] - 14))


def numbered_card(
    image: Image.Image,
    box: tuple[int, int, int, int],
    number: str,
    title: str,
    body: str,
    accent: str = CLAY,
) -> None:
    card(image, box)
    draw = ImageDraw.Draw(image)
    x1, y1, x2, _ = box
    draw.rounded_rectangle((x1 + 24, y1 + 24, x1 + 80, y1 + 64), radius=12, fill=accent)
    draw.text(
        (x1 + 35, y1 + 29), number, font=font(22, bold=True, latin=True), fill=WHITE
    )
    text_box(draw, (x1 + 98, y1 + 22), title, 28, x2 - x1 - 124, fill=INK, bold=True)
    text_box(draw, (x1 + 26, y1 + 88), body, 23, x2 - x1 - 52, fill=MUTED, line_gap=10)


def arrow(
    draw: ImageDraw.ImageDraw,
    start: tuple[int, int],
    end: tuple[int, int],
    color: str = CLAY,
) -> None:
    draw.line((*start, *end), fill=color, width=4)
    x, y = end
    draw.polygon([(x, y), (x - 13, y - 8), (x - 13, y + 8)], fill=color)


def slide_01() -> Image.Image:
    image = Image.new("RGBA", (W, H), PAPER)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 22, H), fill=INK)
    draw.text(
        (88, 68),
        "YINGXU · AI PRODUCT DELIVERY",
        font=font(20, bold=True, latin=True),
        fill=CLAY,
    )
    text_box(
        draw,
        (88, 190),
        "如何用 AI 持续开发\n和迭代一个产品",
        76,
        820,
        fill=INK,
        bold=True,
        line_gap=18,
    )
    text_box(draw, (92, 421), "从真实返工，到可验证交付", 34, 700, fill=CLAY, bold=True)
    text_box(
        draw,
        (92, 505),
        "把沟通、功能编号、真实测试、数据安全和迭代记录，\n变成一套每次都能执行的研发规范。",
        28,
        700,
        fill=TEXT,
        line_gap=15,
    )
    pill(draw, (92, 660), "真实错误", fill=RED_LIGHT, color=RED)
    pill(draw, (240, 660), "真实截图", fill=GREEN_LIGHT)
    pill(draw, (388, 660), "真实验收", fill=GOLD_LIGHT)
    draw.text((92, 955), "映序项目复盘 · 2026-11-14", font=font(22), fill=MUTED)
    screenshot_card(
        image,
        ROOT / "docs" / "acceptance" / "video-projects" / "ui-sato-home.png",
        (1000, 105, 1840, 935),
        "映序 · 真实产品首页",
    )
    return image


def slide_02() -> Image.Image:
    image = new_slide(
        2,
        "01 / THE REAL GOAL",
        "用户要的不是“代码写完了”",
        "而是能打开、能操作、能找到结果，并且不用替 AI 补做验收。",
    )
    draw = ImageDraw.Draw(image)
    card(image, (76, 254, 1844, 446), fill=INK, outline=None)
    draw.text((116, 288), "“", font=font(82, bold=True), fill=GOLD)
    text_box(
        draw,
        (202, 292),
        "我是否应该不用修路径、不猜状态、不复述问题，就能完成这一步？",
        38,
        1530,
        fill=WHITE,
        bold=True,
    )
    labels = [
        ("01", "能打开", "客户端能启动；页面入口明确；\n专用浏览器不会三秒自动关闭。"),
        (
            "02",
            "能使用",
            "按钮真的能点；上传、下载、登录、\n复制都走完，不只看接口返回。",
        ),
        (
            "03",
            "能证明",
            "真实截图、任务编号、文件路径、\n失败记录和未验证项一起交付。",
        ),
    ]
    for index, (number, title, body) in enumerate(labels):
        x = 76 + index * 598
        numbered_card(
            image,
            (x, 490, x + 560, 870),
            number,
            title,
            body,
            accent=CLAY if index == 0 else INK,
        )
    footer(image, "验收对象是用户场景，不是助手自己的完成感。")
    return image


def slide_03() -> Image.Image:
    image = new_slide(
        3,
        "02 / TRUST",
        "愤怒的根源：同一个问题，让用户付了多次成本",
        "以下不复述情绪用语，只还原反复消耗信任的事实。",
    )
    draw = ImageDraw.Draw(image)
    events = [
        ("流程未走通", "发码、签名、激活未走通，\n就开始构建安装包。", RED),
        (
            "用户实际失败",
            "授权签名无效、申请码重复、\n上传按钮不可点、客户端打不开。",
            RED,
        ),
        (
            "返工仍不完整",
            "明确要求两个版本，却曾只构建一个；\n用户不得不重复提醒。",
            CLAY,
        ),
        (
            "交付难以使用",
            "只给文件路径或让用户改命令，\n没有直接入口和可执行步骤。",
            GOLD,
        ),
    ]
    draw.line((165, 366, 1755, 366), fill=LINE, width=5)
    for index, (title, body, accent) in enumerate(events):
        x = 76 + index * 444
        draw.ellipse((x + 66, 346, x + 106, 386), fill=accent)
        draw.text(
            (x + 76, 352),
            str(index + 1),
            font=font(20, bold=True, latin=True),
            fill=WHITE,
        )
        card(image, (x, 420, x + 402, 750), fill=WHITE)
        text_box(draw, (x + 26, 452), title, 30, 350, fill=INK, bold=True)
        text_box(draw, (x + 26, 527), body, 24, 350, fill=MUTED, line_gap=14)
    card(image, (76, 812, 1844, 956), fill=CLAY_LIGHT, outline=None, shadow=False)
    text_box(
        draw,
        (112, 842),
        "真正需要修复的不是用户情绪，而是“先宣称完成、后暴露问题”的工作顺序。",
        32,
        1670,
        fill=INK,
        bold=True,
    )
    footer(image, "来源：本次对话中发码、安装、激活、上传与交付过程的反复失败。")
    return image


def slide_04() -> Image.Image:
    image = new_slide(
        4,
        "03 / POSTMORTEM",
        "我犯过的六类错误",
        "这些不是“AI 难免出错”，而是可以通过流程避免的研发失误。",
    )
    errors = [
        (
            "01",
            "过早承诺",
            "单点通过就宣称功能可用；\n没有把跨机、跨版本、失败路径验完。",
        ),
        ("02", "顺序颠倒", "发码激活未走通就打包；\n在错误基础上反复构建，放大返工。"),
        ("03", "范围失控", "热点也被补作者数据；\n用户纠正后才把热点与收藏分开。"),
        (
            "04",
            "证据错位",
            "把前 60 帧 OCR 当作完整转写拆解；\n单一样本被误当成长期成功率。",
        ),
        ("05", "文档漂移", "更新到错误位置或新建文件；\n没有始终维护指定 HTML。"),
        (
            "06",
            "验收失真",
            "按钮、剪贴板、登录窗口只看表面；\n没有实际点击、读取系统结果或持续观察。",
        ),
    ]
    for index, (number, title, body) in enumerate(errors):
        col, row = index % 3, index // 3
        x, y = 76 + col * 598, 256 + row * 342
        numbered_card(
            image,
            (x, y, x + 560, y + 304),
            number,
            title,
            body,
            accent=RED if row == 0 else CLAY,
        )
    footer(
        image,
        "复盘结论：先缩小承诺，再扩大验证；不能用新的承诺掩盖旧的失败。",
        status="错误清单",
    )
    return image


def slide_05() -> Image.Image:
    image = new_slide(
        5,
        "04 / WORKING AGREEMENT",
        "以后：每次开发前，先说清楚，再等你确认",
        "有争议的地方先决定；没有争议的部分不擅自扩大。",
    )
    draw = ImageDraw.Draw(image)
    card(image, (76, 266, 882, 904), fill=RED_LIGHT, outline=None)
    pill(draw, (112, 300), "过去", fill=RED, color=WHITE)
    text_box(
        draw,
        (112, 368),
        "直接做 → 反复改 → 先打包 → 再发现问题",
        36,
        710,
        fill=RED,
        bold=True,
        line_gap=18,
    )
    text_box(
        draw,
        (112, 548),
        "• 需求理解藏在脑子里\n• 修改范围做到一半才暴露\n• 测试结论无法复核\n• 用户承担方向纠正和验收成本",
        27,
        700,
        fill=TEXT,
        line_gap=20,
    )
    arrow(draw, (910, 574), (1000, 574), color=CLAY)
    card(image, (1038, 266, 1844, 904), fill=GREEN_LIGHT, outline=None)
    pill(draw, (1074, 300), "以后", fill=INK, color=WHITE)
    text_box(
        draw,
        (1074, 368),
        "说明方案 → 用户确认\n小步实现 → 举证交付",
        36,
        710,
        fill=INK,
        bold=True,
        line_gap=18,
    )
    text_box(
        draw,
        (1074, 548),
        "• 说清改什么、为什么、影响什么\n• 写明旧数据与兼容方式\n• 先验证主链路，再谈构建\n• 已完成、未接入、未验证分开报告",
        27,
        700,
        fill=TEXT,
        line_gap=20,
    )
    footer(
        image,
        "固定规则：开发前告知计划，确认后进入开发；需求变化则追加新记录，不改写历史。",
    )
    return image


def slide_06() -> Image.Image:
    image = new_slide(
        6,
        "05 / SINGLE SOURCE OF TRUTH",
        "功能编号，把讨论锚定到同一个位置",
        "页面 → 卡片 → 元素 / 功能；以后说 P04-C05-F07，就不再靠“那个下载按钮”猜。",
    )
    screenshot_card(
        image,
        ASSETS / "iteration-html.png",
        (76, 254, 1150, 956),
        "当前功能评审 HTML · 最新迭代记录",
    )
    draw = ImageDraw.Draw(image)
    for value, label, y in [
        ("26", "页面单元", 270),
        ("302", "唯一功能编号", 450),
        ("7", "追加式迭代记录", 630),
    ]:
        draw.text((1220, y), value, font=font(70, bold=True, latin=True), fill=CLAY)
        draw.text((1410, y + 34), label, font=font(25, bold=True), fill=INK)
        draw.line((1220, y + 118, 1836, y + 118), fill=LINE, width=2)
    card(image, (1210, 806, 1844, 956), fill=INK, outline=None, shadow=False)
    draw.text(
        (1242, 832), "P04 - C05 - F07", font=font(35, bold=True, latin=True), fill=WHITE
    )
    draw.text(
        (1242, 894),
        "第 4 页 · 第 5 张卡 · 第 7 项功能",
        font=font(23),
        fill=GREEN_LIGHT,
    )
    footer(
        image,
        "唯一入口：docs/iteration-review/index.html；数据：data/pages.json + data/iterations.json。",
    )
    return image


def slide_07() -> Image.Image:
    image = new_slide(
        7,
        "06 / ITERATION LOOP",
        "一轮迭代的 8 步闭环",
        "每一步都有输出物；没有证据，就不能自动跳到“完成”。",
    )
    steps = [
        ("01", "确认范围", "功能编号、页面、原型、\n用户接受标准"),
        ("02", "只读检查", "真实代码、路由、数据、\n现有文档与测试"),
        ("03", "列出影响", "修改文件、共享依赖、\n旧数据和回滚"),
        ("04", "先写验证", "失败复现、接口契约、\n用户操作路径"),
        ("05", "小步实现", "只做确认范围；\n保留兼容与失败状态"),
        ("06", "真实验收", "真实页面、任务、文件、\n登录和错误路径"),
        ("07", "更新记录", "同一 HTML 追加记录；\n保留编号和历史"),
        ("08", "回归交付", "受影响页面回归；\n直接入口与未验证项"),
    ]
    draw = ImageDraw.Draw(image)
    for index, (number, title, body) in enumerate(steps):
        col, row = index % 4, index // 4
        x, y = 76 + col * 444, 266 + row * 346
        numbered_card(
            image,
            (x, y, x + 402, y + 302),
            number,
            title,
            body,
            accent=INK if row == 0 else CLAY,
        )
        if col < 3:
            arrow(draw, (x + 404, y + 148), (x + 432, y + 148), color=GOLD)
    footer(
        image,
        "构建安装包属于交付阶段，不是修复阶段；主链路未通过时不提前打包。",
        status="执行规范",
    )
    return image


def slide_08() -> Image.Image:
    image = new_slide(
        8,
        "07 / FUNCTION CONTRACT",
        "每个功能，都必须能回答这 8 个问题",
        "以 P04-C05-F07「下载视频」为例，功能清单不是文案仓库，而是研发合同。",
    )
    draw = ImageDraw.Draw(image)
    card(image, (76, 256, 650, 948), fill=INK, outline=None)
    pill(draw, (112, 292), "P04-C05-F07", fill=CLAY, color=WHITE)
    text_box(draw, (112, 362), "下载视频", 50, 470, fill=WHITE, bold=True)
    text_box(
        draw,
        (112, 452),
        "用户点击后，通过 Kimi CLI 下载真实视频。\n成功后显示本地完整路径、大小和时长；失败要给出错误。\n不再执行 Whisper、抽帧、OCR 或语义拆解。",
        27,
        470,
        fill=GREEN_LIGHT,
        line_gap=16,
    )
    draw.text((112, 870), "原编号保留；替代关系写入新记录。", font=font(21), fill=WHITE)
    questions = [
        ("01", "入口", "用户从哪里进入？"),
        ("02", "操作", "点击 / 输入后发生什么？"),
        ("03", "限制", "格式、权限、边界是什么？"),
        ("04", "数据", "读取和写入哪些真实数据？"),
        ("05", "依赖", "调用什么服务、CLI 或文件？"),
        ("06", "失败", "错误如何显示、能否重试？"),
        ("07", "证据", "怎样验证成功而非演示状态？"),
        ("08", "风险", "影响哪些旧数据与关联页面？"),
    ]
    for index, (number, title, body) in enumerate(questions):
        col, row = index % 2, index // 2
        x, y = 700 + col * 580, 256 + row * 174
        card(image, (x, y, x + 550, y + 150), shadow=False)
        draw.text(
            (x + 24, y + 24), number, font=font(21, bold=True, latin=True), fill=CLAY
        )
        draw.text((x + 82, y + 20), title, font=font(27, bold=True), fill=INK)
        draw.text((x + 82, y + 76), body, font=font(22), fill=MUTED)
    footer(
        image,
        "文档只描述当前现实；历史结论保留在迭代记录，不用新功能覆盖旧事实。",
        status="功能模板",
    )
    return image


def slide_09() -> Image.Image:
    image = new_slide(
        9,
        "08 / EVIDENCE",
        "“测试通过”必须拆开说",
        "单元测试通过 ≠ 页面可用 ≠ 客户端可用 ≠ 另一台电脑可用。",
    )
    levels = [
        (
            "01",
            "代码与接口",
            "411 项后端通过，1 项跳过；\n前端 44 个文件、114 项通过。",
            "已验证",
            GREEN_LIGHT,
        ),
        ("02", "生产构建", "当前产品生产构建通过。", "已验证", GREEN_LIGHT),
        (
            "03",
            "真实页面",
            "下载详情、完整路径、大小、时长\n在 8765 测试工作区核对。",
            "已验证",
            GREEN_LIGHT,
        ),
        (
            "04",
            "系统结果",
            "打开文件夹成功；清空剪贴板后，\npbpaste 与真实路径一致。",
            "已验证",
            GREEN_LIGHT,
        ),
        (
            "05",
            "安装包",
            "本次没有重新打包 DMG；\n不能把安装版称为已更新。",
            "未验证",
            GOLD_LIGHT,
        ),
        (
            "06",
            "跨平台",
            "Windows / Linux 剪贴板未实机验证；\n单一样本不代表长期成功率。",
            "未验证",
            GOLD_LIGHT,
        ),
    ]
    for index, (number, title, body, status, fill) in enumerate(levels):
        col, row = index % 2, index // 2
        x, y = 76 + col * 894, 252 + row * 234
        card(image, (x, y, x + 854, y + 204), fill=fill, outline=None, shadow=False)
        draw = ImageDraw.Draw(image)
        draw.text(
            (x + 26, y + 22), number, font=font(22, bold=True, latin=True), fill=CLAY
        )
        draw.text((x + 86, y + 20), title, font=font(29, bold=True), fill=INK)
        pill(
            draw,
            (x + 688, y + 18),
            status,
            fill=WHITE,
            color=INK if status == "已验证" else GOLD,
        )
        text_box(draw, (x + 86, y + 80), body, 23, 720, fill=TEXT, line_gap=10)
    footer(
        image,
        "结论必须带范围：什么版本、什么环境、什么样本、什么未验证。",
        status="证据分级",
    )
    return image


def slide_10() -> Image.Image:
    image = new_slide(
        10,
        "09 / DATA SAFETY",
        "数据变更：先备份，后删除，失败就回滚",
        "本次旧拆解清理是真实案例，不是“直接清表”。",
    )
    draw = ImageDraw.Draw(image)
    steps = [
        ("01", "备份并校验", "2 条旧拆解\n180 条证据\n100 个相关文件"),
        ("02", "核对关联", "保留视频项目、文章、\n审核、发布和共享素材"),
        ("03", "尊重约束", "首次漏掉版本关联，\n外键触发回滚"),
        ("04", "补齐再提交", "删除后外键检查通过；\n备份仍可读取"),
    ]
    for index, (number, title, body) in enumerate(steps):
        x = 76 + index * 444
        numbered_card(
            image,
            (x, 282, x + 402, 650),
            number,
            title,
            body,
            accent=CLAY if index == 2 else INK,
        )
        if index < 3:
            arrow(draw, (x + 404, 464), (x + 432, 464), color=GOLD)
    card(image, (76, 714, 1844, 944), fill=GOLD_LIGHT, outline=None, shadow=False)
    pill(draw, (112, 748), "必须保留", fill=GOLD, color=WHITE)
    text_box(
        draw,
        (112, 810),
        "备份位置、影响范围、回滚方式、实际删除数量、外键检查结果；\n任何一步无法证明，就标“未验证”，不能写“兼容无问题”。",
        29,
        1650,
        fill=INK,
        bold=True,
        line_gap=14,
    )
    footer(
        image,
        "备份：YingxuBackups/topic-analysis-20261114-013502；外键回滚后补齐条件才提交。",
    )
    return image


def slide_11() -> Image.Image:
    image = new_slide(
        11,
        "10 / EXTERNAL CAPABILITIES",
        "外部能力，必须在真实环境里验收",
        "接口返回 200，不代表 CLI、浏览器、签名或系统能力真的完成。",
    )
    items = [
        (
            "CLI",
            "Kimi CLI",
            "看真实进程、任务状态和产物；\n模型失败也要保留错误。",
            "真实下载约 20 秒",
        ),
        (
            "WEB",
            "固定 Chrome",
            "固定 Profile，只监听本机；\n登录窗口必须持续存在。",
            "登录状态需持续观察",
        ),
        (
            "SIG",
            "OpenSSL",
            "应用实际调用的二进制、公钥、\n签名与后台结果必须一致。",
            "跨机失败不能只本机自验",
        ),
        (
            "OS",
            "剪贴板与文件",
            "实际点击后读取系统剪贴板；\n打开所在文件夹并核对文件。",
            "macOS 已验证",
        ),
        (
            "ENV",
            "安装与跨平台",
            "在目标机器和全新环境复测；\n没有设备就明确写未验证。",
            "Windows / Linux 未实机",
        ),
    ]
    draw = ImageDraw.Draw(image)
    for index, (code, title, body, status) in enumerate(items):
        x = 76 + index * 356
        card(image, (x, 268, x + 326, 904), fill=WHITE)
        draw.rounded_rectangle(
            (x + 26, 296, x + 106, 352), radius=14, fill=INK if index < 4 else GOLD
        )
        draw.text((x + 38, 309), code, font=font(20, bold=True, latin=True), fill=WHITE)
        text_box(draw, (x + 26, 390), title, 28, 274, fill=INK, bold=True)
        text_box(draw, (x + 26, 474), body, 23, 274, fill=MUTED, line_gap=13)
        draw.line((x + 26, 722, x + 300, 722), fill=LINE, width=2)
        text_box(
            draw,
            (x + 26, 754),
            status,
            22,
            274,
            fill=CLAY if index != 4 else GOLD,
            bold=True,
            line_gap=12,
        )
    footer(
        image,
        "外部依赖只有被实际调用并核对结果后，才可标为“已接入且已验证”。",
        status="环境验收",
    )
    return image


def slide_12() -> Image.Image:
    image = new_slide(
        12,
        "11 / CASE A · SYNC",
        "同步不是一个按钮，而是一条可追踪的任务链",
        "真实问题曾包括：4 条批处理超时、返回字段不兼容，以及热点与收藏范围混淆。",
    )
    screenshot_card(
        image,
        ROOT / "docs" / "acceptance" / "kimi-douyin-sync-records.png",
        (76, 254, 1004, 956),
        "真实同步记录 · 完成、部分完成与错误并存",
    )
    draw = ImageDraw.Draw(image)
    fixes = [
        ("01", "超时", "作者详情从 4 条一批改为逐条补全，\n避免整批被单个慢任务拖住。"),
        (
            "02",
            "协议",
            "统一 results 与 items 返回约定，\n防止后台有数据、前端却读不到。",
        ),
        (
            "03",
            "可见性",
            "同步记录展示处理数量、完成状态、\n失败原因，而不是只显示“已点击”。",
        ),
        ("04", "范围", "热点只抓热点；作者和互动数据\n只服务精选、竞对和高赞作品。"),
    ]
    for index, (number, title, body) in enumerate(fixes):
        y = 254 + index * 174
        card(image, (1050, y, 1844, y + 150), shadow=False)
        draw.text(
            (1076, y + 25), number, font=font(22, bold=True, latin=True), fill=CLAY
        )
        draw.text((1140, y + 20), title, font=font(27, bold=True), fill=INK)
        text_box(draw, (1140, y + 72), body, 22, 660, fill=MUTED, line_gap=8)
    footer(
        image,
        "证据：docs/acceptance/kimi-douyin-sync-records.png；截图保留“部分完成”，不粉饰失败。",
    )
    return image


def slide_13() -> Image.Image:
    image = new_slide(
        13,
        "12 / CASE B · SCOPE",
        "范围纠正：热点与收藏作品，不再混为一谈",
        "用户明确指出后，热点原有更新与获取逻辑不改，只停止不必要的作者数据补取。",
    )
    screenshot_card(
        image,
        ROOT / "docs" / "acceptance" / "kimi-douyin-hot-author-engagement.png",
        (76, 270, 884, 910),
        "之前 · 热点也出现作者 / 粉丝 / 互动",
    )
    screenshot_card(
        image,
        ROOT / "docs" / "acceptance" / "kimi-douyin-hot-only.png",
        (1036, 270, 1844, 910),
        "之后 · 热点只显示榜单与热度",
    )
    draw = ImageDraw.Draw(image)
    pill(draw, (748, 244), "范围过宽", fill=RED_LIGHT, color=RED)
    pill(draw, (1710, 244), "已纠正", fill=GREEN_LIGHT, color=INK)
    arrow(draw, (910, 584), (1008, 584), color=CLAY)
    footer(
        image,
        "原则：修改一个卡片的数据展示，不顺手改变另一个模块的采集逻辑。",
        status="真实对照",
    )
    return image


def slide_14() -> Image.Image:
    image = new_slide(
        14,
        "13 / CASE C · DOWNLOAD",
        "最终需求：只下载，并让用户真正找到文件",
        "不再把复杂拆解当成交付目标；下载结果必须可见、可打开、可复制。",
    )
    screenshot_card(
        image,
        ROOT / "docs" / "acceptance" / "download-only-douyin-7676677782491364579.png",
        (76, 254, 1260, 956),
        "真实下载详情 · 完整路径、大小、时长与操作",
    )
    draw = ImageDraw.Draw(image)
    stats = [
        ("≈20 秒", "Kimi CLI 完成"),
        ("20.59 MB", "真实文件大小"),
        ("94.166 秒", "视频时长"),
    ]
    for index, (value, label) in enumerate(stats):
        y = 268 + index * 156
        card(image, (1310, y, 1844, y + 132), shadow=False)
        draw.text((1340, y + 22), value, font=font(37, bold=True), fill=CLAY)
        draw.text((1340, y + 82), label, font=font(21), fill=MUTED)
    card(image, (1310, 754, 1844, 956), fill=GREEN_LIGHT, outline=None, shadow=False)
    text_box(
        draw,
        (1340, 784),
        "打开文件夹：成功\n系统剪贴板：与完整路径一致\n下载任务：job_7827b1bbe84e43e4b586",
        24,
        466,
        fill=INK,
        bold=True,
        line_gap=18,
    )
    footer(
        image,
        "未验证：Windows / Linux 剪贴板；未重新打包 DMG。当前生效于代码与 8765 测试工作区。",
        status="边界",
    )
    return image


def slide_15() -> Image.Image:
    image = new_slide(
        15,
        "14 / DELIVERY GATE",
        "交付之前，必须过这 6 道门",
        "任何一道没有证据，就把对应项标成“未验证”，而不是把整轮称为完成。",
    )
    gates = [
        ("01", "场景", "从用户入口实际操作，\n不是只导入模块。"),
        ("02", "结果", "核对真实文件、任务、\n系统状态和失败路径。"),
        ("03", "兼容", "旧项目、旧链接、旧数据\n和直接依赖都回归。"),
        ("04", "文档", "功能编号与同一 HTML\n同步追加，不另起炉灶。"),
        ("05", "交付", "给直接地址、操作步骤、\n截图、测试范围与风险。"),
        ("06", "边界", "未接入、未验证、未打包\n明确分开，绝不混写。"),
    ]
    for index, (number, title, body) in enumerate(gates):
        col, row = index % 3, index // 3
        x, y = 76 + col * 598, 262 + row * 326
        numbered_card(
            image,
            (x, y, x + 560, y + 286),
            number,
            title,
            body,
            accent=INK if index < 3 else CLAY,
        )
    footer(
        image,
        "主链路未通过，不进入安装包构建；一个版本未验证，就不能宣称两个版本均可用。",
        status="交付门禁",
    )
    return image


def slide_16() -> Image.Image:
    image = new_slide(
        16,
        "15 / FROM NOW ON",
        "以后每次迭代，都留下可继续的事实",
        "不是让下一位 AI 重读漫长对话，而是让它从功能编号、证据和边界继续。",
    )
    draw = ImageDraw.Draw(image)
    card(image, (76, 260, 1080, 904), fill=INK, outline=None)
    pill(draw, (112, 298), "唯一功能与迭代入口", fill=CLAY, color=WHITE)
    text_box(
        draw,
        (112, 368),
        "docs/iteration-review/\nindex.html",
        44,
        880,
        fill=WHITE,
        bold=True,
        latin=True,
        line_gap=18,
    )
    text_box(
        draw,
        (112, 546),
        "每次记录包含：背景、影响编号、真实变更、\n旧数据兼容、验证证据、未验证项、风险、\n回滚方式和修改文件。",
        28,
        860,
        fill=GREEN_LIGHT,
        line_gap=16,
    )
    text_box(
        draw,
        (112, 800),
        "保留原编号 · 新功能追加 · 删除写原因\n历史只追加，不用新结论覆盖旧记录",
        25,
        860,
        fill=WHITE,
        bold=True,
        line_gap=16,
    )
    actions = [
        (
            "你",
            "确认目标与争议点",
            "告诉 AI 改哪个功能编号、接受标准是什么；\n只在关键方向上做决定。",
        ),
        (
            "AI",
            "负责检查与举证",
            "读代码和依赖、实际操作系统、核对数据、\n报告未验证，不要求你代做代码审查。",
        ),
        (
            "共同",
            "让产品可持续",
            "每一轮都能定位、能回滚、能复核，\n不靠记忆和口头承诺维持。",
        ),
    ]
    for index, (role, title, body) in enumerate(actions):
        y = 260 + index * 220
        card(image, (1130, y, 1844, y + 194), fill=WHITE)
        pill(
            draw,
            (1160, y + 24),
            role,
            fill=CLAY_LIGHT if index == 0 else GREEN_LIGHT,
            color=CLAY if index == 0 else INK,
        )
        draw.text((1260, y + 26), title, font=font(27, bold=True), fill=INK)
        text_box(draw, (1160, y + 88), body, 22, 644, fill=MUTED, line_gap=10)
    footer(
        image,
        "这套规范的最终目的：减少返工，让每一次“完成”都经得起用户实际操作。",
        status="持续迭代",
    )
    return image


SLIDE_BUILDERS = [
    slide_01,
    slide_02,
    slide_03,
    slide_04,
    slide_05,
    slide_06,
    slide_07,
    slide_08,
    slide_09,
    slide_10,
    slide_11,
    slide_12,
    slide_13,
    slide_14,
    slide_15,
    slide_16,
]

SLIDE_TITLES = [
    "如何用 AI 持续开发和迭代一个产品",
    "用户要的不是代码写完了",
    "愤怒的根源",
    "我犯过的六类错误",
    "先确认再开发",
    "功能编号是单一事实源",
    "一轮迭代的八步闭环",
    "每个功能的八个问题",
    "测试通过必须拆开说",
    "数据变更先备份再删除",
    "外部能力真实环境验收",
    "案例 A：同步任务链",
    "案例 B：热点与收藏范围",
    "案例 C：真实视频下载",
    "交付门禁",
    "以后每次迭代留下事实",
]


def xml_document(value: str) -> bytes:
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + value).encode(
        "utf-8"
    )


def content_types(slide_count: int) -> bytes:
    slides = "".join(
        f'<Override PartName="/ppt/slides/slide{i}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>'
        for i in range(1, slide_count + 1)
    )
    value = f"""<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/>
<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
<Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/>
<Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/>
<Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>{slides}</Types>"""
    return xml_document(value)


def relationship(rel_id: str, rel_type: str, target: str) -> str:
    return f'<Relationship Id="{rel_id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/{rel_type}" Target="{target}"/>'


def relationships(items: list[str]) -> bytes:
    return xml_document(
        f'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">{"".join(items)}</Relationships>'
    )


def slide_xml(title: str) -> bytes:
    value = f'''<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
<p:pic><p:nvPicPr><p:cNvPr id="2" name="{escape(title)}" descr="{escape(title)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>
<p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{PPTX_W}" cy="{PPTX_H}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>
</p:spTree></p:cSld><p:clrMapOvr><a:overrideClrMapping bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/></p:clrMapOvr></p:sld>'''
    return xml_document(value)


def slide_master_xml() -> bytes:
    value = """<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:cSld name="Full image slides"><p:bg><p:bgPr><a:solidFill><a:srgbClr val="F6F3EC"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
<p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="3200"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="2400"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>"""
    return xml_document(value)


def slide_layout_xml() -> bytes:
    value = """<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1"><p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>"""
    return xml_document(value)


def theme_xml() -> bytes:
    value = """<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Yingxu"><a:themeElements><a:clrScheme name="Yingxu"><a:dk1><a:srgbClr val="193C34"/></a:dk1><a:lt1><a:srgbClr val="F6F3EC"/></a:lt1><a:dk2><a:srgbClr val="283B35"/></a:dk2><a:lt2><a:srgbClr val="FFFDF9"/></a:lt2><a:accent1><a:srgbClr val="B35E46"/></a:accent1><a:accent2><a:srgbClr val="AD8B4D"/></a:accent2><a:accent3><a:srgbClr val="68776F"/></a:accent3><a:accent4><a:srgbClr val="DDE9DF"/></a:accent4><a:accent5><a:srgbClr val="F1E2D9"/></a:accent5><a:accent6><a:srgbClr val="A6493C"/></a:accent6><a:hlink><a:srgbClr val="B35E46"/></a:hlink><a:folHlink><a:srgbClr val="68776F"/></a:folHlink></a:clrScheme><a:fontScheme name="Yingxu"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface="Heiti SC"/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface="Heiti SC"/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Yingxu"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>"""
    return xml_document(value)


def build_pptx(slide_paths: list[Path], destination: Path) -> None:
    count = len(slide_paths)
    slide_ids = "".join(
        f'<p:sldId id="{255 + i}" r:id="rId{i}"/>' for i in range(1, count + 1)
    )
    presentation = f'''<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId{count + 1}"/></p:sldMasterIdLst><p:sldIdLst>{slide_ids}</p:sldIdLst><p:sldSz cx="{PPTX_W}" cy="{PPTX_H}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle/></p:presentation>'''
    presentation_rels = [
        relationship(f"rId{i}", "slide", f"slides/slide{i}.xml")
        for i in range(1, count + 1)
    ]
    presentation_rels.extend(
        [
            relationship(
                f"rId{count + 1}", "slideMaster", "slideMasters/slideMaster1.xml"
            ),
            relationship(f"rId{count + 2}", "presProps", "presProps.xml"),
            relationship(f"rId{count + 3}", "viewProps", "viewProps.xml"),
            relationship(f"rId{count + 4}", "theme", "theme/theme1.xml"),
            relationship(f"rId{count + 5}", "tableStyles", "tableStyles.xml"),
        ]
    )
    core = """<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>如何用 AI 持续开发和迭代一个产品</dc:title><dc:subject>映序真实复盘与研发规范</dc:subject><dc:creator>Kimi Code</dc:creator><cp:lastModifiedBy>Kimi Code</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">2026-11-14T00:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-11-14T00:00:00Z</dcterms:modified></cp:coreProperties>"""
    app = f"""<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>Kimi Code</Application><PresentationFormat>On-screen Show (16:9)</PresentationFormat><Slides>{count}</Slides><Notes>0</Notes><HiddenSlides>0</HiddenSlides><ScaleCrop>false</ScaleCrop><Company>Moonshot AI</Company></Properties>"""
    with zipfile.ZipFile(
        destination, "w", zipfile.ZIP_DEFLATED, compresslevel=6
    ) as archive:
        archive.writestr("[Content_Types].xml", content_types(count))
        archive.writestr(
            "_rels/.rels",
            relationships(
                [
                    relationship("rId1", "officeDocument", "ppt/presentation.xml"),
                    relationship(
                        "rId2", "metadata/core-properties", "docProps/core.xml"
                    ),
                    relationship("rId3", "extended-properties", "docProps/app.xml"),
                ]
            ),
        )
        archive.writestr("docProps/core.xml", xml_document(core))
        archive.writestr("docProps/app.xml", xml_document(app))
        archive.writestr("ppt/presentation.xml", xml_document(presentation))
        archive.writestr(
            "ppt/_rels/presentation.xml.rels", relationships(presentation_rels)
        )
        archive.writestr("ppt/slideMasters/slideMaster1.xml", slide_master_xml())
        archive.writestr(
            "ppt/slideMasters/_rels/slideMaster1.xml.rels",
            relationships(
                [
                    relationship(
                        "rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"
                    ),
                    relationship("rId2", "theme", "../theme/theme1.xml"),
                ]
            ),
        )
        archive.writestr("ppt/slideLayouts/slideLayout1.xml", slide_layout_xml())
        archive.writestr(
            "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
            relationships(
                [
                    relationship(
                        "rId1", "slideMaster", "../slideMasters/slideMaster1.xml"
                    )
                ]
            ),
        )
        archive.writestr("ppt/theme/theme1.xml", theme_xml())
        archive.writestr(
            "ppt/presProps.xml",
            xml_document(
                '<p:presentationPr xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>'
            ),
        )
        archive.writestr(
            "ppt/viewProps.xml",
            xml_document(
                '<p:viewPr xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>'
            ),
        )
        archive.writestr(
            "ppt/tableStyles.xml",
            xml_document(
                '<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>'
            ),
        )
        for index, slide_path in enumerate(slide_paths, start=1):
            archive.write(slide_path, f"ppt/media/image{index}.png")
            archive.writestr(
                f"ppt/slides/slide{index}.xml", slide_xml(SLIDE_TITLES[index - 1])
            )
            archive.writestr(
                f"ppt/slides/_rels/slide{index}.xml.rels",
                relationships(
                    [
                        relationship(
                            "rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"
                        ),
                        relationship("rId2", "image", f"../media/image{index}.png"),
                    ]
                ),
            )


def build_pdf(slide_paths: list[Path], destination: Path) -> None:
    images = [Image.open(path).convert("RGB") for path in slide_paths]
    images[0].save(
        destination,
        "PDF",
        resolution=144.0,
        save_all=True,
        append_images=images[1:],
        quality=92,
    )
    for image in images:
        image.close()


def build_contact_sheet(slide_paths: list[Path], destination: Path) -> None:
    thumb_w, thumb_h = 480, 270
    sheet = Image.new("RGB", (thumb_w * 4, thumb_h * 4), PAPER)
    for index, path in enumerate(slide_paths):
        with Image.open(path) as slide:
            thumb = slide.convert("RGB").resize(
                (thumb_w, thumb_h), Image.Resampling.LANCZOS
            )
        sheet.paste(thumb, ((index % 4) * thumb_w, (index // 4) * thumb_h))
    sheet.save(destination)


def verify_presentation(
    pptx_path: Path, pdf_path: Path, slide_paths: list[Path]
) -> dict[str, object]:
    if len(slide_paths) != 16:
        raise ValueError("The presentation must contain 16 slides")
    for path in slide_paths:
        with Image.open(path) as image:
            if image.size != (W, H):
                raise ValueError(f"Unexpected slide size: {path}")
    with zipfile.ZipFile(pptx_path) as archive:
        if archive.testzip() is not None:
            raise ValueError("PPTX archive is damaged")
        names = archive.namelist()
        for index in range(1, 17):
            if f"ppt/slides/slide{index}.xml" not in names:
                raise ValueError(f"Missing slide {index}")
            media_name = f"ppt/media/image{index}.png"
            if media_name not in names:
                raise ValueError(f"Missing slide image {index}")
            if archive.read(media_name) != slide_paths[index - 1].read_bytes():
                raise ValueError(f"Outdated slide image {index}")
        for name in names:
            if name.endswith((".xml", ".rels")):
                ElementTree.fromstring(archive.read(name))
    if not pdf_path.exists() or pdf_path.stat().st_size < 100000:
        raise ValueError("PDF was not created correctly")
    return {
        "slides": len(slide_paths),
        "dimensions": [W, H],
        "pptx_bytes": pptx_path.stat().st_size,
        "pdf_bytes": pdf_path.stat().st_size,
        "pptx_xml_valid": True,
        "pptx_images_match_latest_slides": True,
        "real_screenshots": 6,
    }


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Build the Yingxu AI product delivery presentation"
    )
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    pptx_path = OUTPUT / "AI持续研发与迭代规范.pptx"
    pdf_path = OUTPUT / "AI持续研发与迭代规范.pdf"
    slide_paths = [SLIDES / f"slide-{index:02d}.png" for index in range(1, 17)]
    if not args.verify_only:
        if SLIDES.exists():
            shutil.rmtree(SLIDES)
        SLIDES.mkdir(parents=True)
        for index, builder in enumerate(SLIDE_BUILDERS, start=1):
            image = builder().convert("RGB")
            image.save(slide_paths[index - 1], optimize=True)
        build_pptx(slide_paths, pptx_path)
        build_pdf(slide_paths, pdf_path)
        build_contact_sheet(slide_paths, OUTPUT / "preview-contact-sheet.png")
    result = verify_presentation(pptx_path, pdf_path, slide_paths)
    (OUTPUT / "verification.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
