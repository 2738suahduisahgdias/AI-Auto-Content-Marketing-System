#!/usr/bin/env python3
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest import mock

import app
from content_workbench.domain.errors import DomainError
from tests.test_article_images import PNG


class StyleImportCase(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="style-import-")
        self.root = Path(self.temp.name).resolve()
        self.old = app.ROOT, app.DB_PATH
        app.ROOT = self.root
        app.DB_PATH = self.root / "data/content-agent.db"
        app.init_db()
        self.task = app.create_task({"title": "风格导入", "source_type": "original"})

    def tearDown(self):
        app.ROOT, app.DB_PATH = self.old
        self.temp.cleanup()

    def upload_package(self, style=None, images=True):
        payload = io.BytesIO()
        with zipfile.ZipFile(payload, "w") as package:
            package.writestr(
                "style.json",
                json.dumps(
                    style
                    or {
                        "name": "清线寓言",
                        "version": "1.0.0",
                        "visual_style": "清晰细轮廓与平涂色块",
                        "writing_style": "",
                        "avoid": "避免塑料质感",
                        "reference_images": ["references/reference.jpg"],
                    }
                ),
            )
            if images:
                package.writestr("references/reference.jpg", PNG)
            package.writestr(
                "references/ignored.tsx", "throw new Error('never execute')"
            )
        data = payload.getvalue()
        package = app.upload_file(
            self.task,
            "asset",
            "style.zip",
            (io.BytesIO(data), len(data)),
            studio=True,
        )
        self.task["files"].append(package)
        return package

    def provider_result(self):
        return {
            "name": "清线寓言 · 空间幽默",
            "visual_style": "清晰细轮廓、平涂色块和大面积留白",
            "writing_style": "克制、冷幽默，以日常事物形成反差",
            "avoid": "避免塑料质感",
            "palette": "#f2e6ce、#477c72",
            "typography": "简洁无衬线",
            "motion": "角色动作克制，物件关系逐步揭示",
        }

    def test_kimi_reads_legacy_json_and_images_then_returns_existing_custom_style(self):
        package = self.upload_package(
            {
                "recipe_name": "旧版风格",
                "version": "0.8.0",
                "prompt": "旧版视觉规则",
                "avoid": "避免通用人物",
                "reference_images": ["references/reference.jpg"],
            }
        )
        provider = mock.Mock()
        provider.complete_json.return_value = self.provider_result()
        with mock.patch(
            "content_workbench.providers.system.provider_for", return_value=provider
        ) as factory:
            result = app.import_style_zip(self.task, {"file_id": package["id"]})

        factory.assert_called_once_with(app.ROOT, "kimi_cli")
        request = provider.complete_json.call_args.args[0]
        self.assertIn("旧版视觉规则", request)
        self.assertIn("reference.jpg", request)
        self.assertIn(
            "ReadMediaFile", provider.complete_json.call_args.args[2].read_text()
        )
        self.assertEqual("清线寓言 · 空间幽默", result["name"])
        self.assertEqual("克制、冷幽默，以日常事物形成反差", result["writingStyle"])
        self.assertEqual("避免塑料质感", result["avoid"])
        self.assertEqual(package["id"], result["sourceZipFileId"])
        self.assertEqual(1, len(result["referenceFileIds"]))
        self.assertEqual("0.8.0", result["version"])

    def test_package_requires_real_reference_images(self):
        package = self.upload_package(images=False)
        provider = mock.Mock()
        with (
            mock.patch(
                "content_workbench.providers.system.provider_for", return_value=provider
            ),
            self.assertRaises(DomainError) as blocked,
        ):
            app.import_style_zip(self.task, {"file_id": package["id"]})
        self.assertEqual(422, blocked.exception.status)
        provider.complete_json.assert_not_called()

    def test_model_result_must_include_visual_and_writing_rules(self):
        package = self.upload_package()
        provider = mock.Mock()
        provider.complete_json.return_value = {"name": "不完整"}
        with (
            mock.patch(
                "content_workbench.providers.system.provider_for", return_value=provider
            ),
            self.assertRaises(DomainError) as blocked,
        ):
            app.import_style_zip(self.task, {"file_id": package["id"]})
        self.assertEqual(502, blocked.exception.status)

    def test_uploaded_reference_uses_same_kimi_agent_without_creating_another_file(
        self,
    ):
        image = app.upload_file(self.task, "asset", "reference.png", PNG, studio=True)
        self.task["files"].append(image)
        provider = mock.Mock()
        provider.complete_json.return_value = self.provider_result()
        with mock.patch(
            "content_workbench.providers.system.provider_for", return_value=provider
        ) as factory:
            result = app.analyze_style_reference(
                self.task,
                {"file_id": image["id"], "name": "清线寓言", "description": "细轮廓"},
            )

        factory.assert_called_once_with(app.ROOT, "kimi_cli")
        request = provider.complete_json.call_args.args[0]
        self.assertIn("清线寓言", request)
        self.assertIn("reference.png", request)
        self.assertEqual("清晰细轮廓、平涂色块和大面积留白", result["visualStyle"])
        self.assertEqual(image["id"], result["visualAnalyzedFileId"])
        self.assertEqual(1, len(self.task["files"]))

    def test_reference_analysis_rejects_non_image_without_calling_model(self):
        document = app.upload_file(
            self.task, "asset", "notes.txt", b"text", studio=True
        )
        self.task["files"].append(document)
        provider = mock.Mock()
        with (
            mock.patch(
                "content_workbench.providers.system.provider_for", return_value=provider
            ),
            self.assertRaises(Exception) as blocked,
        ):
            app.analyze_style_reference(self.task, {"file_id": document["id"]})
        self.assertEqual(422, blocked.exception.status)
        provider.complete_json.assert_not_called()

    def test_selected_style_has_a_separate_writing_contract(self):
        snapshot = {
            "style": "custom:art-04",
            "customStyles": [
                {
                    "id": "art-04",
                    "visualStyle": "清晰细轮廓",
                    "writingStyle": "克制、冷幽默",
                    "avoid": "避免喊口号",
                }
            ],
        }
        self.assertEqual(
            "克制、冷幽默\n禁忌：避免喊口号",
            app.style_writing_prompt(snapshot),
        )


if __name__ == "__main__":
    unittest.main()
