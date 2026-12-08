#!/usr/bin/env python3
"""Read declarative style ZIP packages without executing their contents."""

import json
import zipfile
from pathlib import Path, PurePosixPath

from content_workbench.domain.errors import DomainError

MAX_STYLE_JSON = 1024 * 1024
MAX_REFERENCE_IMAGES = 12
MAX_IMAGE_BYTES = 20 * 1024 * 1024
MAX_TOTAL_IMAGE_BYTES = 100 * 1024 * 1024
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp"}


def package_error(message: str, status: int = 422) -> DomainError:
    return DomainError(
        "STYLE_PACKAGE_INVALID",
        message,
        status,
        "file",
        "重新选择包含 style.json 和参考图片的 ZIP",
    )


def read_package(path: Path) -> tuple[dict[str, object], list[tuple[str, bytes]]]:
    try:
        with zipfile.ZipFile(path) as package:
            info = package.getinfo("style.json")
            if info.file_size > MAX_STYLE_JSON:
                raise package_error("style.json 超过 1MB 上限")
            source = json.loads(package.read(info).decode("utf-8"))
            if not isinstance(source, dict):
                raise package_error("style.json 必须是 JSON 对象")
            requested = source.get("reference_images")
            if requested is None:
                names = [
                    item.filename
                    for item in package.infolist()
                    if item.filename.startswith("references/")
                    and PurePosixPath(item.filename).suffix.lower() in IMAGE_SUFFIXES
                ]
            elif isinstance(requested, list) and all(
                isinstance(name, str) for name in requested
            ):
                names = list(requested)
            else:
                raise package_error("reference_images 必须是图片路径数组")
            if not names:
                raise package_error("ZIP 中没有可供 Kimi 读取的参考图片")
            if len(names) > MAX_REFERENCE_IMAGES:
                raise package_error("每个风格 ZIP 最多包含 12 张参考图片")
            images: list[tuple[str, bytes]] = []
            total = 0
            basenames = set()
            for name in names:
                relative = PurePosixPath(name)
                if (
                    relative.is_absolute()
                    or ".." in relative.parts
                    or not name.startswith("references/")
                ):
                    raise package_error("参考图片必须位于 references/ 目录内")
                if relative.suffix.lower() not in IMAGE_SUFFIXES:
                    raise package_error("参考图片只支持 PNG、JPG、JPEG 或 WebP")
                basename = relative.name
                if basename in basenames:
                    raise package_error("参考图片文件名不能重复")
                basenames.add(basename)
                try:
                    image_info = package.getinfo(name)
                except KeyError:
                    raise package_error(
                        "style.json 记录的图片不存在：" + basename
                    ) from None
                if image_info.file_size > MAX_IMAGE_BYTES:
                    raise package_error("单张参考图片不能超过 20MB：" + basename)
                total += image_info.file_size
                if total > MAX_TOTAL_IMAGE_BYTES:
                    raise package_error("参考图片解压后总大小不能超过 100MB")
                images.append((basename, package.read(image_info)))
            return source, images
    except zipfile.BadZipFile:
        raise package_error("ZIP 文件损坏或格式无效") from None
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise package_error("style.json 不是有效的 UTF-8 JSON") from None


def model_prompt(source: dict[str, object], image_paths: list[Path]) -> str:
    return json.dumps(
        {
            "source_style": source,
            "reference_image_paths": [str(path) for path in image_paths],
        },
        ensure_ascii=False,
    )


def validated_style(raw: dict[str, object]) -> dict[str, str]:
    fields = (
        "name",
        "visual_style",
        "writing_style",
        "avoid",
        "palette",
        "typography",
        "motion",
    )
    if any(not isinstance(raw.get(field), str) for field in fields):
        raise DomainError("STYLE_MODEL_SCHEMA", "Kimi 返回的风格字段不完整", 502)
    result = {field: str(raw[field]).strip() for field in fields}
    if any(not result[field] for field in ("name", "visual_style", "writing_style")):
        raise DomainError(
            "STYLE_MODEL_SCHEMA", "风格名称、视觉规则和写作规则不能为空", 502
        )
    limits = {
        "name": 200,
        "visual_style": 12000,
        "writing_style": 12000,
        "avoid": 4000,
        "palette": 2000,
        "typography": 2000,
        "motion": 4000,
    }
    if any(len(result[field]) > limits[field] for field in fields):
        raise DomainError("STYLE_MODEL_SCHEMA", "Kimi 返回的风格内容超过长度限制", 502)
    return result


def writing_prompt(snapshot: dict[str, object]) -> str:
    style_id = str(snapshot.get("style") or "")
    if not style_id.startswith("custom:"):
        return ""
    raw_styles = snapshot.get("customStyles")
    styles = raw_styles if isinstance(raw_styles, list) else []
    style = next(
        (
            item
            for item in styles
            if isinstance(item, dict) and "custom:" + str(item.get("id")) == style_id
        ),
        {},
    )
    writing = str(style.get("writingStyle") or "").strip()
    avoid = str(style.get("avoid") or "").strip()
    if avoid:
        writing = (writing + "\n" if writing else "") + "禁忌：" + avoid
    return writing
