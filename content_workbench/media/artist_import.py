#!/usr/bin/env python3
import argparse
import json
import re
import zipfile
from pathlib import Path, PurePosixPath

STYLE_NAMES = {
    "ART-01": "纸感日常 · 简线小剧场",
    "ART-02": "油彩童梦 · 装饰花园",
    "ART-03": "色层人物 · 绘画叙事",
    "ART-04": "清线寓言 · 空间幽默",
}
COVER_IDS = {
    "ART-01": "GM-01",
    "ART-02": "PD-work-01",
    "ART-03": "GA-anchor",
    "ART-04": "SB-01",
}
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}


def _dict_list(value: object) -> list[dict[str, object]]:
    if not isinstance(value, list) or not all(isinstance(item, dict) for item in value):
        raise ValueError("艺术家证据结构无效")
    return value


def _read_member(archive: zipfile.ZipFile, name: str) -> bytes:
    relative = PurePosixPath(name)
    if relative.is_absolute() or ".." in relative.parts:
        raise ValueError("证据包包含不安全路径")
    if (
        relative.suffix.lower() not in IMAGE_SUFFIXES
        and relative.name != "evidence-v12.json"
    ):
        raise ValueError(f"不支持的证据文件：{name}")
    try:
        return archive.read(name)
    except KeyError:
        raise ValueError(f"缺少作品图片：{name}") from None


def _decade(records: list[dict[str, object]]) -> str:
    years: list[int] = []
    has_unknown = False
    for record in records:
        match = re.search(r"(19|20)\d{2}", str(record.get("work_date", "")))
        if match:
            years.append(int(match.group(0)))
        else:
            has_unknown = True
    if not years:
        return "未标注"
    decades = "、".join(sorted({f"{year // 10 * 10}s" for year in years}))
    return decades + ("（部分记录）" if has_unknown else "")


def _profile_instructions(profile: dict[str, object], keyword: str) -> str:
    rules = _dict_list(profile.get("rules", [])) if profile else []
    areas = {
        "色彩": "色彩与材质",
        "材质": "色彩与材质",
        "构图": "构图与表演",
        "光": "背景",
    }
    area = areas.get(keyword)
    matched = [rule for rule in rules if rule.get("area") == area] if area else []
    if not matched:
        matched = [rule for rule in rules if keyword in str(rule.get("title", ""))]
    return "\n".join(str(rule.get("instruction", "")) for rule in matched) or "暂未整理"


def _observation_text(observations: list[dict[str, object]], keyword: str) -> str:
    return (
        "\n".join(
            str(item.get("claim", ""))
            for item in observations
            if keyword in str(item.get("dimension", ""))
        )
        or "暂未整理"
    )


def _prompt(
    artist_name: str,
    style_name: str,
    observations: list[dict[str, object]],
    profile: dict[str, object],
) -> str:
    if profile and isinstance(profile.get("prompt"), str):
        return str(profile["prompt"])
    claims = "\n".join(
        f"- {item.get('dimension', '观察')}: {item.get('claim', '')}"
        for item in observations
    )
    boundaries = "\n".join(
        f"- {item.get('boundary', '')}" for item in observations if item.get("boundary")
    )
    return (
        f"基于 {artist_name} 的附件证据进行原创视觉整理，不复制单张原作。参考风格：{style_name}。\n"
        f"先读取所选证据图，再组织人物、背景、道具和构图。\n{claims}\n"
        f"证据边界：\n{boundaries or '- 未提供，不能把观察外推为作者全部作品的固定规则。'}"
    )


def import_evidence(package_path: Path, webapp_root: Path) -> list[dict[str, object]]:
    output_root = webapp_root / "public" / "library" / "artists"
    with zipfile.ZipFile(package_path) as archive:
        evidence = json.loads(
            _read_member(archive, "evidence-v12.json").decode("utf-8")
        )
        if not isinstance(evidence, dict):
            raise TypeError("evidence-v12.json 必须是 JSON 对象")
        artists = _dict_list(evidence.get("artists"))
        all_records = _dict_list(evidence.get("records"))
        all_observations = _dict_list(evidence.get("observations", []))
        all_crops = _dict_list(evidence.get("crops", []))
        profiles = evidence.get("style_profiles", {})
        if not isinstance(profiles, dict):
            raise TypeError("style_profiles 结构无效")
        expected_ids = set(STYLE_NAMES)
        if {str(artist.get("id")) for artist in artists} != expected_ids:
            raise ValueError("证据包必须包含 ART-01～ART-04 四位艺术家")

        catalog: list[dict[str, object]] = []
        for artist in sorted(artists, key=lambda item: str(item.get("id"))):
            artist_id = str(artist["id"])
            artist_name = str(artist["name"])
            records = [
                dict(record)
                for record in all_records
                if record.get("artist") == artist_id
            ]
            observations = [
                dict(item)
                for item in all_observations
                if item.get("artist") == artist_id
            ]
            crops = [
                dict(item) for item in all_crops if item.get("artist") == artist_id
            ]
            if not records:
                raise ValueError(f"{artist_id} 没有作品记录")
            profile = next(
                (
                    value
                    for value in profiles.values()
                    if isinstance(value, dict) and value.get("artist") == artist_id
                ),
                {},
            )
            for record in records:
                member = str(record["path"])
                destination = output_root / artist_id / member
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(_read_member(archive, member))
                record["imageUrl"] = f"/library/artists/{artist_id}/{member}"
            for crop in crops:
                member = str(crop["path"])
                destination = output_root / artist_id / member
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(_read_member(archive, member))
                crop["imageUrl"] = f"/library/artists/{artist_id}/{member}"

            cover = next(
                (
                    record
                    for record in records
                    if record.get("id") == COVER_IDS[artist_id]
                ),
                records[0],
            )
            style_name = STYLE_NAMES[artist_id]
            profile_prompt = _prompt(artist_name, style_name, observations, profile)
            catalog.append(
                {
                    "id": f"artist-{artist_id.lower()}",
                    "category": "styles",
                    "name": style_name,
                    "summary": f"{artist.get('archive_name', artist_name)} · {len(records)} 条作品证据",
                    "fields": {
                        "styleCategory": f"艺术家 · {style_name}",
                        "visualFeatures": "\n".join(
                            str(item.get("claim", "")) for item in observations
                        )
                        or "暂未整理",
                        "palette": _profile_instructions(profile, "色彩"),
                        "typography": "暂未整理",
                        "texture": _profile_instructions(profile, "材质")
                        if profile
                        else _observation_text(observations, "媒介"),
                        "lighting": _profile_instructions(profile, "光"),
                        "composition": _profile_instructions(profile, "构图")
                        if profile
                        else _observation_text(observations, "场景"),
                        "usage": "原创分镜与视觉参考（映序整理）",
                    },
                    "prompt": profile_prompt,
                    "source": f"{artist_name} · artist-style-evidence-v12 · 本地证据",
                    "sourceUrl": str(
                        cover.get("source_page") or records[0].get("source_page") or ""
                    )
                    or None,
                    "sourceCategory": "艺术家",
                    "sourceType": "artist",
                    "remoteId": artist_id,
                    "artistName": artist_name,
                    "artistStyle": style_name,
                    "decade": _decade(records),
                    "imageUrl": cover["imageUrl"],
                    "mediaKind": "image",
                    "pattern": "paper",
                    "artistEvidence": {
                        "version": str(evidence.get("version", "12")),
                        "scope": str(evidence.get("scope", "")),
                        "archiveName": str(artist.get("archive_name", artist_name)),
                        "gaps": str(artist.get("gaps", "")),
                        "records": records,
                        "observations": observations,
                        "crops": crops,
                        "profile": profile,
                    },
                }
            )

    output_root.mkdir(parents=True, exist_ok=True)
    (output_root / "catalog.json").write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return catalog


def main() -> None:
    parser = argparse.ArgumentParser(
        description="将 artist-style-evidence-v12.zip 导入映序本地艺术家图鉴"
    )
    parser.add_argument("package", type=Path)
    parser.add_argument("webapp", type=Path)
    args = parser.parse_args()
    items = import_evidence(args.package, args.webapp)
    print(
        f"已导入 {len(items)} 位艺术家，{sum(len(item['artistEvidence']['records']) for item in items)} 条作品证据"
    )


if __name__ == "__main__":
    main()
