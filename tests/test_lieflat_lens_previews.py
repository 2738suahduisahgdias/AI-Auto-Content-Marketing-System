#!/usr/bin/env python3
import hashlib
import importlib.util
import io
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest import mock

from PIL import Image


class LieflatLensPreviewManifestCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        playwright = types.ModuleType("playwright")
        sync_api = types.ModuleType("playwright.sync_api")
        sync_api.Error = RuntimeError
        sync_api.Page = object
        sync_api.sync_playwright = mock.Mock()
        playwright.sync_api = sync_api
        script = Path(__file__).resolve().parents[1] / "webapp/scripts/render-lieflat-lens-previews.py"
        spec = importlib.util.spec_from_file_location("render_lieflat_lens_previews", script)
        assert spec is not None and spec.loader is not None
        cls.module = importlib.util.module_from_spec(spec)
        with mock.patch.dict(sys.modules, {"playwright": playwright, "playwright.sync_api": sync_api}):
            spec.loader.exec_module(cls.module)

    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory(prefix="lieflat-lens-manifest-")
        self.manifest_path = Path(self.temp.name) / "manifest.json"

    def tearDown(self) -> None:
        self.temp.cleanup()

    def test_resume_preserves_completed_items_and_pending_failures(self) -> None:
        previous = {
            "version": 1,
            "fps": 8,
            "width": 960,
            "height": 540,
            "sourceHash": "same-hash",
            "items": {"01": {"previewUrl": "/library/lieflat-lens/01/preview.mp4"}},
            "failures": [{"id": "51", "error": "disk full"}],
        }
        self.manifest_path.write_text(json.dumps(previous), encoding="utf-8")

        manifest = self.module.load_manifest(self.manifest_path, "same-hash")

        self.assertEqual(previous["items"], manifest["items"])
        self.assertEqual(previous["failures"], manifest["failures"])

    def test_resume_rejects_a_different_source_version(self) -> None:
        self.manifest_path.write_text(json.dumps({"sourceHash": "old-hash"}), encoding="utf-8")

        with self.assertRaisesRegex(ValueError, "源文件已变化"):
            self.module.load_manifest(self.manifest_path, "new-hash")

    def test_poster_path_uses_the_public_catalog_filename(self) -> None:
        self.assertEqual(
            Path("/tmp/poster.webp"),
            self.module.poster_path(Path("/tmp/preview.mp4")),
        )

    def test_poster_is_encoded_as_a_real_webp(self) -> None:
        source = io.BytesIO()
        Image.new("RGB", (2, 2), "red").save(source, "JPEG")
        destination = Path(self.temp.name) / "poster.webp"

        self.module.write_poster(source.getvalue(), destination)

        with Image.open(destination) as poster:
            self.assertEqual("WEBP", poster.format)

    def test_poster_selects_a_frame_with_visual_information(self) -> None:
        frames = []
        for draw_content in (False, True):
            source = io.BytesIO()
            image = Image.new("RGB", (20, 20), "white")
            if draw_content:
                for x in range(0, 20, 2):
                    for y in range(0, 20, 2):
                        image.putpixel((x, y), (0, 0, 0))
            image.save(source, "JPEG")
            frames.append(source.getvalue())
        destination = Path(self.temp.name) / "poster.webp"

        self.module.write_best_poster(frames, destination)

        with Image.open(destination) as poster:
            self.assertNotEqual((255, 255, 255), poster.getpixel((0, 0)))

    def test_success_clears_only_the_matching_failure(self) -> None:
        manifest = {
            "items": {},
            "failures": [
                {"id": "50", "error": "old"},
                {"id": "51", "error": "disk full"},
            ],
        }
        preview = {"previewUrl": "/library/lieflat-lens/51/preview.mp4"}

        self.module.mark_success(manifest, "51", preview)

        self.assertEqual({"51": preview}, manifest["items"])
        self.assertEqual([{"id": "50", "error": "old"}], manifest["failures"])

    @staticmethod
    def jpeg_bytes() -> bytes:
        source = io.BytesIO()
        Image.new("RGB", (20, 20), "white").save(source, "JPEG")
        return source.getvalue()

    def test_encode_writes_video_frames_and_a_real_poster(self) -> None:
        page = mock.Mock()
        page.locator.return_value.screenshot.return_value = self.jpeg_bytes()
        process = mock.Mock()
        process.stdin = io.BytesIO()
        process.wait.return_value = 0
        destination = Path(self.temp.name) / "preview.mp4"

        with mock.patch.object(self.module.subprocess, "Popen", return_value=process):
            self.module.encode(page, destination)

        self.assertEqual(34, page.evaluate.call_count)
        self.assertEqual(34, page.locator.return_value.screenshot.call_count)
        with Image.open(Path(self.temp.name) / "poster.webp") as poster:
            self.assertEqual("WEBP", poster.format)

    def test_encode_surfaces_ffmpeg_failure(self) -> None:
        page = mock.Mock()
        page.locator.return_value.screenshot.return_value = self.jpeg_bytes()
        process = mock.Mock()
        process.stdin = io.BytesIO()
        process.wait.return_value = 1

        with (
            mock.patch.object(self.module.subprocess, "Popen", return_value=process),
            self.assertRaisesRegex(RuntimeError, "FFmpeg 未能生成"),
        ):
            self.module.encode(page, Path(self.temp.name) / "preview.mp4")

    def test_main_resumes_from_51_and_preserves_the_first_50_items(self) -> None:
        source = Path(self.temp.name) / "index.html"
        source.write_text("<html></html>", encoding="utf-8")
        output = Path(self.temp.name) / "output"
        output.mkdir()
        source_hash = hashlib.sha256(source.read_bytes()).hexdigest()
        manifest = {
            "version": 1,
            "fps": 8,
            "width": 960,
            "height": 540,
            "sourceHash": source_hash,
            "items": {f"{index:02d}": {"previewUrl": f"old-{index}"} for index in range(1, 51)},
            "failures": [{"id": "51", "error": "disk full"}],
        }
        (output / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
        pages = []

        def new_page(**kwargs: object) -> mock.Mock:
            page = mock.Mock()
            pages.append(page)
            return page

        def encode(page: mock.Mock, destination: Path) -> None:
            destination.write_bytes(b"video")
            self.module.write_poster(self.jpeg_bytes(), self.module.poster_path(destination))

        browser = mock.Mock()
        browser.new_page.side_effect = new_page
        playwright = mock.Mock()
        playwright.chromium.launch.return_value = browser
        context = mock.MagicMock()
        context.__enter__.return_value = playwright

        with (
            mock.patch.dict("os.environ", {"LIEFLAT_LENS_HTML": str(source)}),
            mock.patch.object(self.module, "OUTPUT", output),
            mock.patch.object(self.module, "START", 51),
            mock.patch.object(self.module, "sync_playwright", return_value=context),
            mock.patch.object(self.module, "encode", side_effect=encode),
        ):
            self.module.main()

        result = json.loads((output / "manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(64, len(result["items"]))
        self.assertEqual([], result["failures"])
        self.assertEqual("old-1", result["items"]["01"]["previewUrl"])
        self.assertEqual(14, len(pages))
        self.assertTrue(all(page.close.called for page in pages))
        browser.close.assert_called_once_with()

    def test_main_rejects_an_invalid_start_index(self) -> None:
        with (
            mock.patch.object(self.module, "START", 65),
            self.assertRaisesRegex(ValueError, "LIEFLAT_LENS_START"),
        ):
            self.module.main()


if __name__ == "__main__":
    unittest.main()
