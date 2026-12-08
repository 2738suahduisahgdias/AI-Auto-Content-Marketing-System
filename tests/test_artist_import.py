#!/usr/bin/env python3
import json
import zipfile
from pathlib import Path

import pytest

from content_workbench.media.artist_import import import_evidence


def test_import_evidence_builds_local_artist_catalog(tmp_path: Path) -> None:
    artist_names = {
        "ART-01": "matsugoda / Gomatsu",
        "ART-02": "PDOHK",
        "ART-03": "Guillermo Arias（用户指定作品）",
        "ART-04": "Simon Bailly",
    }
    dates = {
        "ART-01": "2025（页面图注）",
        "ART-02": "unknown",
        "ART-03": "2026（帖子标题）",
        "ART-04": "unknown",
    }
    evidence = {
        "version": "12.0-test",
        "scope": "测试证据",
        "artists": [
            {
                "id": artist_id,
                "name": name,
                "archive_name": f"{name} 档案",
                "gaps": "仍需补充",
            }
            for artist_id, name in artist_names.items()
        ],
        "records": [
            {
                "artist": artist_id,
                "id": f"{artist_id}-image",
                "path": f"images/{artist_id}-image.jpg",
                "title": f"{artist_id} 作品",
                "work_date": dates[artist_id],
                "source_page": f"https://example.com/{artist_id}",
                "source_level": "测试来源",
            }
            for artist_id in artist_names
        ],
        "observations": [
            {
                "artist": "ART-01",
                "dimension": "人物造型",
                "claim": "简化轮廓",
                "boundary": "不能外推",
                "evidence": ["ART-01-image"],
            }
        ],
        "crops": [],
        "style_profiles": {
            "GA-COASTAL": {
                "artist": "ART-03",
                "prompt": "使用附件证据整理风格",
                "rules": [
                    {
                        "area": "色彩与材质",
                        "title": "冷色大面",
                        "instruction": "冷色大面配暖色焦点",
                        "evidence": [],
                    },
                    {
                        "area": "构图与表演",
                        "title": "景别决定信息量",
                        "instruction": "景别决定脸部信息量",
                        "evidence": [],
                    },
                    {
                        "area": "背景",
                        "title": "横带与斜影",
                        "instruction": "用斜影给方向",
                        "evidence": [],
                    },
                ],
            }
        },
    }
    package = tmp_path / "evidence.zip"
    with zipfile.ZipFile(package, "w") as archive:
        archive.writestr("evidence-v12.json", json.dumps(evidence))
        for artist_id in artist_names:
            archive.writestr(f"images/{artist_id}-image.jpg", b"jpeg-data")

    webapp = tmp_path / "webapp"
    items = import_evidence(package, webapp)

    assert len(items) == 4
    assert {item["artistName"] for item in items} == set(artist_names.values())
    assert items[0]["sourceType"] == "artist"
    assert items[0]["sourceCategory"] == "艺术家"
    assert items[0]["decade"] == "2020s"
    assert items[1]["decade"] == "未标注"
    assert items[0]["fields"]["palette"] == "暂未整理"
    assert items[2]["fields"]["palette"] == "冷色大面配暖色焦点"
    assert items[2]["fields"]["texture"] == "冷色大面配暖色焦点"
    assert items[2]["fields"]["composition"] == "景别决定脸部信息量"
    assert items[2]["fields"]["lighting"] == "用斜影给方向"
    assert "简化轮廓" in items[0]["prompt"]
    assert items[0]["imageUrl"].startswith("/library/artists/ART-01/")
    assert items[0]["artistEvidence"]["records"][0]["imageUrl"] == items[0]["imageUrl"]
    assert (webapp / "public/library/artists/catalog.json").is_file()
    assert (
        webapp / "public/library/artists/ART-01/images/ART-01-image.jpg"
    ).read_bytes() == b"jpeg-data"


def test_import_evidence_rejects_missing_artist_image(tmp_path: Path) -> None:
    evidence = {
        "version": "12.0-test",
        "scope": "测试证据",
        "artists": [
            {"id": artist_id, "name": artist_id, "archive_name": "档案", "gaps": "无"}
            for artist_id in ("ART-01", "ART-02", "ART-03", "ART-04")
        ],
        "records": [
            {
                "artist": artist_id,
                "id": f"{artist_id}-image",
                "path": f"images/{artist_id}-image.jpg",
                "work_date": "unknown",
            }
            for artist_id in ("ART-01", "ART-02", "ART-03", "ART-04")
        ],
        "observations": [],
        "crops": [],
        "style_profiles": {},
    }
    package = tmp_path / "invalid.zip"
    with zipfile.ZipFile(package, "w") as archive:
        archive.writestr("evidence-v12.json", json.dumps(evidence))
        for artist_id in ("ART-02", "ART-03", "ART-04"):
            archive.writestr(f"images/{artist_id}-image.jpg", b"jpeg-data")

    with pytest.raises(ValueError, match="缺少作品图片"):
        import_evidence(package, tmp_path / "webapp")
