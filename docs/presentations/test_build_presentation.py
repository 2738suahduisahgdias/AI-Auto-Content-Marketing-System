#!/usr/bin/env python3
from pathlib import Path

import build_presentation as presentation
from PIL import Image, ImageDraw


def test_wrap_keeps_closing_punctuation_off_new_line() -> None:
    image = Image.new("RGB", (500, 200))
    draw = ImageDraw.Draw(image)
    lines = presentation.wrap_text(
        draw, "发码、签名、激活未走通，就开始构建。", presentation.font(24), 230
    )
    assert all(not line.startswith(("，", "。", "；", "！")) for line in lines)


def test_every_slide_builder_has_expected_dimensions() -> None:
    assert len(presentation.SLIDE_BUILDERS) == 16
    for builder in presentation.SLIDE_BUILDERS:
        image = builder()
        assert image.size == (1920, 1080)


def test_pptx_and_pdf_round_trip(tmp_path: Path) -> None:
    slide_paths = []
    for index in range(1, 17):
        path = tmp_path / f"slide-{index:02d}.png"
        Image.new("RGB", (1920, 1080), presentation.PAPER).save(path)
        slide_paths.append(path)
    pptx_path = tmp_path / "deck.pptx"
    pdf_path = tmp_path / "deck.pdf"
    presentation.build_pptx(slide_paths, pptx_path)
    presentation.build_pdf(slide_paths, pdf_path)
    presentation.build_contact_sheet(slide_paths, tmp_path / "contact.png")
    result = presentation.verify_presentation(pptx_path, pdf_path, slide_paths)
    assert result["slides"] == 16
    assert result["pptx_images_match_latest_slides"] is True


def test_delivered_files_contain_latest_slides() -> None:
    slide_paths = [
        presentation.SLIDES / f"slide-{index:02d}.png" for index in range(1, 17)
    ]
    result = presentation.verify_presentation(
        presentation.OUTPUT / "AI持续研发与迭代规范.pptx",
        presentation.OUTPUT / "AI持续研发与迭代规范.pdf",
        slide_paths,
    )
    assert result["real_screenshots"] == 6
