#!/usr/bin/env python3
import subprocess
import tempfile
import unittest
from pathlib import Path

from content_workbench.domain.errors import DomainError
from content_workbench.media.tools import PROJECT_ROOT, config, ocr_python, save


class MediaToolsTest(unittest.TestCase):
    def test_invalid_paths_do_not_replace_saved_config(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            model = root / "models"
            model.mkdir()
            save(root, {"openvoice_root": str(model)})
            with self.assertRaises(DomainError):
                save(root, {"whisper_python": str(root / "missing")})
            self.assertEqual(config(root), {"openvoice_root": str(model.resolve())})
            save(root, {"openvoice_root": ""})
            self.assertEqual(config(root), {})

    def test_python_symlink_preserves_virtual_environment(self):
        import sys

        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            binary = root / "env/bin/python"
            binary.parent.mkdir(parents=True)
            binary.symlink_to(sys.executable)
            save(root, {"whisper_python": str(binary)})
            self.assertEqual(config(root)["whisper_python"], str(binary.absolute()))

    def test_ocr_python_uses_saved_workspace_path(self):
        import sys

        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            binary = root / "env/bin/python"
            binary.parent.mkdir(parents=True)
            binary.symlink_to(sys.executable)
            save(root, {"ocr_python": str(binary)})
            self.assertEqual(ocr_python(root), binary.absolute())

    def test_ocr_python_preserves_development_default(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            binary = root / ".venv-topics/bin/python"
            binary.parent.mkdir(parents=True)
            binary.touch()
            self.assertEqual(ocr_python(root), binary)

    def test_openvoice_environment_does_not_collide_with_source_directory(self) -> None:
        from content_workbench.media.tools import local_python

        with tempfile.TemporaryDirectory(prefix="openvoice-path-test-") as temp:
            root = Path(temp)
            binary = root / "tools/openvoice-venv/bin/python"
            binary.parent.mkdir(parents=True)
            binary.touch()
            self.assertEqual(
                local_python(root, "openvoice_python", "vendor/openvoice-venv", "openvoice"),
                binary,
            )

    def test_openvoice_root_preserves_saved_and_slim_defaults(self) -> None:
        from unittest.mock import patch

        from content_workbench.media.tools import openvoice_root

        with tempfile.TemporaryDirectory(prefix="openvoice-root-test-") as temp:
            root = Path(temp)
            model = root / "models"
            model.mkdir()
            save(root, {"openvoice_root": str(model)})
            self.assertEqual(openvoice_root(root), model.resolve())
            with self.assertRaises(DomainError):
                save(root, {"openvoice_root": model})
            self.assertEqual(openvoice_root(root), model.resolve())
            slim_root = root / "slim"
            with patch.dict("os.environ", {"CONTENT_AGENT_SLIM": "1"}, clear=True):
                self.assertEqual(openvoice_root(slim_root), slim_root / "tools/OpenVoice")

    def test_desktop_uses_bundled_python_before_development_paths(self):
        from unittest.mock import patch

        from content_workbench.media.tools import demucs_python

        with tempfile.TemporaryDirectory() as d:
            resources = Path(d)
            binary = resources / "python/bin/python3.9"
            binary.parent.mkdir(parents=True)
            binary.touch()
            with (
                patch("content_workbench.media.tools.PROJECT_ROOT", resources),
                patch.dict("os.environ", {"CONTENT_AGENT_DESKTOP": "1"}),
            ):
                self.assertEqual(ocr_python(Path("/unused-workspace")), binary)
                self.assertEqual(demucs_python(Path("/unused-workspace")), binary)

    def test_openvoice_installer_check_fails_explicitly_when_not_installed(self) -> None:
        import sys

        with tempfile.TemporaryDirectory(prefix="openvoice-install-test-") as temp:
            result = subprocess.run(
                [sys.executable, str(PROJECT_ROOT / "scripts/install_openvoice.py"), "--root", temp, "--check"],
                capture_output=True,
                text=True,
                check=False,
                timeout=15,
            )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("OpenVoice 未安装", result.stdout + result.stderr)

    def test_demucs_installer_check_requires_a_real_environment(self) -> None:
        import sys

        with tempfile.TemporaryDirectory(prefix="demucs-install-test-") as temp:
            result = subprocess.run(
                [sys.executable, str(PROJECT_ROOT / "scripts/install_demucs.py"), "--root", temp, "--check"],
                capture_output=True,
                text=True,
                check=False,
                timeout=15,
            )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Demucs 未安装", result.stdout + result.stderr)

    def test_openvoice_worker_uses_installed_package(self) -> None:
        worker = (PROJECT_ROOT / "workers/openvoice_worker.py").read_text(encoding="utf-8")
        self.assertNotIn("sys.path.insert", worker)

    def test_openvoice_worker_uses_workspace_model_cache(self) -> None:
        import os
        from unittest.mock import patch

        from workers.openvoice_worker import configure_model_cache

        with tempfile.TemporaryDirectory(prefix="openvoice-cache-test-") as temp:
            root = Path(temp).resolve()
            with patch.dict(os.environ, {}, clear=True):
                configure_model_cache(root / "tools/OpenVoice")
                self.assertEqual(os.environ["HF_HOME"], str(root / "cache/huggingface"))
                self.assertEqual(os.environ["TRANSFORMERS_CACHE"], str(root / "cache/huggingface"))
                self.assertEqual(os.environ["TORCH_HOME"], str(root / "cache/torch"))
                self.assertEqual(os.environ["NLTK_DATA"], str(root / "cache/nltk"))
                self.assertEqual(os.environ["HOME"], str(root / "cache/home"))
                torch_link = root / "cache/home/.cache/torch"
                self.assertTrue(torch_link.is_symlink())
                self.assertEqual(torch_link.readlink(), Path("../../torch"))
