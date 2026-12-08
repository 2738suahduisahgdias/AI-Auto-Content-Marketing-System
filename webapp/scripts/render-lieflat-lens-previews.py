#!/usr/bin/env python3
from __future__ import annotations

import hashlib
import io
import json
import os
import subprocess
from pathlib import Path
from typing import TypedDict, cast

from PIL import Image, ImageStat
from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import Page, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = Path(os.environ.get("LIEFLAT_LENS_OUTPUT", str(ROOT / "public/library/lieflat-lens")))
START = int(os.environ.get("LIEFLAT_LENS_START", "1"))
ITEM_COUNT = 64
FPS = 8
FRAME_COUNT = 34
POSTER_FRAME_INDEXES = (4, 12, 20, 28)
WIDTH = 960
HEIGHT = 540


class LensPreview(TypedDict):
    posterUrl: str
    previewUrl: str
    sourceHash: str
    width: int
    height: int
    fps: int


class LensFailure(TypedDict):
    id: str
    error: str


class LensManifest(TypedDict):
    version: int
    fps: int
    width: int
    height: int
    sourceHash: str
    items: dict[str, LensPreview]
    failures: list[LensFailure]


INIT_SCRIPT = """
window.__rafQueue = [];
window.requestAnimationFrame = callback => { window.__rafQueue.push(callback); };
window.__renderAt = time => {
  const callback = window.__rafQueue.shift();
  if (callback) callback(time);
};
"""


def load_manifest(path: Path, source_hash: str) -> LensManifest:
    if not path.exists():
        return {
            "version": 1,
            "fps": FPS,
            "width": WIDTH,
            "height": HEIGHT,
            "sourceHash": source_hash,
            "items": {},
            "failures": [],
        }
    manifest = cast(LensManifest, json.loads(path.read_text(encoding="utf-8")))
    if manifest["sourceHash"] != source_hash:
        raise ValueError("Lieflat Lens 源文件已变化，请重新生成全部预览")
    return manifest


def mark_success(manifest: LensManifest, item_id: str, preview: LensPreview) -> None:
    manifest["items"][item_id] = preview
    manifest["failures"] = [failure for failure in manifest["failures"] if failure["id"] != item_id]


def mark_failure(manifest: LensManifest, item_id: str, error: str) -> None:
    manifest["failures"] = [failure for failure in manifest["failures"] if failure["id"] != item_id]
    manifest["failures"].append({"id": item_id, "error": error})


def poster_path(destination: Path) -> Path:
    return destination.with_name("poster.webp")


def write_poster(image: bytes, destination: Path) -> None:
    with Image.open(io.BytesIO(image)) as frame:
        frame.save(destination, format="WEBP", quality=87)


def write_best_poster(frames: list[bytes], destination: Path) -> None:
    def visual_variance(image: bytes) -> float:
        with Image.open(io.BytesIO(image)) as frame:
            return ImageStat.Stat(frame.convert("L")).var[0]

    write_poster(max(frames, key=visual_variance), destination)


def encode(page: Page, destination: Path) -> None:
    command = [
        "ffmpeg",
        "-y",
        "-loglevel",
        "error",
        "-f",
        "image2pipe",
        "-vcodec",
        "mjpeg",
        "-framerate",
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
        str(destination),
    ]
    process = subprocess.Popen(command, stdin=subprocess.PIPE)
    assert process.stdin is not None
    poster_frames = []
    with process.stdin:
        for frame in range(FRAME_COUNT):
            page.evaluate("time => window.__renderAt(time)", frame * 1000 / FPS)
            image = page.locator("#pv").screenshot(type="jpeg", quality=87)
            process.stdin.write(image)
            if frame in POSTER_FRAME_INDEXES:
                poster_frames.append(image)
    if process.wait() != 0:
        raise RuntimeError(f"FFmpeg 未能生成 {destination}")
    write_best_poster(poster_frames, poster_path(destination))


def main() -> None:
    if not 1 <= START <= ITEM_COUNT:
        raise ValueError(f"LIEFLAT_LENS_START 必须在 1 到 {ITEM_COUNT} 之间")
    source = Path(os.environ["LIEFLAT_LENS_HTML"])
    source_hash = hashlib.sha256(source.read_bytes()).hexdigest()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    manifest_path = OUTPUT / "manifest.json"
    manifest = load_manifest(manifest_path, source_hash)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, channel="chrome")
        try:
            for index in range(START, ITEM_COUNT + 1):
                item_id = f"{index:02d}"
                directory = OUTPUT / item_id
                directory.mkdir(parents=True, exist_ok=True)
                page = browser.new_page(viewport={"width": WIDTH, "height": HEIGHT}, device_scale_factor=1)
                try:
                    page.add_init_script(INIT_SCRIPT)
                    page.goto(f"{source.as_uri()}?seq={item_id}&dur=4.2", wait_until="load")
                    page.wait_for_selector("#pv", state="attached", timeout=10000)
                    encode(page, directory / "preview.mp4")
                    mark_success(
                        manifest,
                        item_id,
                        {
                            "posterUrl": f"/library/lieflat-lens/{item_id}/poster.webp",
                            "previewUrl": f"/library/lieflat-lens/{item_id}/preview.mp4",
                            "sourceHash": source_hash,
                            "width": WIDTH,
                            "height": HEIGHT,
                            "fps": FPS,
                        },
                    )
                    print(f"[{index}/{ITEM_COUNT}] Lens #{item_id} 完成", flush=True)
                except (
                    PlaywrightError,
                    subprocess.SubprocessError,
                    RuntimeError,
                    OSError,
                ) as error:
                    mark_failure(manifest, item_id, str(error))
                    print(
                        f"[{index}/{ITEM_COUNT}] Lens #{item_id} 失败：{error}",
                        flush=True,
                    )
                finally:
                    page.close()
                manifest_path.write_text(
                    json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8",
                )
        finally:
            browser.close()
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"完成 {len(manifest['items'])} 条，失败 {len(manifest['failures'])} 条。")
    if manifest["failures"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
