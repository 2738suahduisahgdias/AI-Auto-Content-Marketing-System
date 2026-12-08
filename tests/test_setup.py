#!/usr/bin/env python3
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from content_workbench.accounts.service import AccountService
from content_workbench.accounts.setup import playwright_python, setup_status
from content_workbench.storage.db import PROJECT_ROOT, connect, expand_schema
from content_workbench.topics.service import TopicService


class SetupCase(unittest.TestCase):
    def test_webbridge_install_and_connection_checks_are_documented(self):
        readme = (PROJECT_ROOT / "README.md").read_text(encoding="utf-8")
        mac_setup = (PROJECT_ROOT / "scripts/setup.sh").read_text(encoding="utf-8")
        windows_setup = (PROJECT_ROOT / "scripts/setup.ps1").read_text(encoding="utf-8")
        self.assertIn("extension_connected", readme)
        self.assertIn("kimi-webbridge start", readme)
        self.assertIn("kimi-webbridge.exe", readme)
        self.assertIn("10086/status", mac_setup)
        self.assertIn("10086/status", windows_setup)
        self.assertIn("extension_connected", windows_setup)

    def test_environment_contract_and_real_platform_evidence(self):
        with tempfile.TemporaryDirectory(prefix="setup-test-") as temp:
            db = Path(temp) / "setup.db"
            with connect(db) as conn:
                expand_schema(conn)
                conn.executescript((PROJECT_ROOT / "migrations/003_publishing.sql").read_text())
            topics = TopicService(db, Path(temp))
            accounts = AccountService(db, topics)
            initial = setup_status(db)
            self.assertTrue(initial["first_run"])
            self.assertIn("local_url", initial)
            self.assertTrue(all("action" in item for item in initial["dependencies"]))
            self.assertNotIn("cookie", str(initial).lower())
            self.assertNotIn("token", str(initial).lower())
            accounts.save_snapshot("douyin", {"account_name": "测试"}, [])
            data = setup_status(db)
            self.assertFalse(data["first_run"])
            self.assertFalse(next(item for item in data["platforms"] if item["platform"] == "douyin")["verified"])
            self.assertEqual(
                "snapshot", next(item for item in data["platforms"] if item["platform"] == "douyin")["status"]
            )
            self.assertEqual(
                "not_verified",
                next(item for item in data["platforms"] if item["platform"] == "wechat_channels")["status"],
            )

    def test_playwright_detection_imports_the_actual_isolated_environment(self) -> None:
        with tempfile.TemporaryDirectory(prefix="browser-runtime-test-") as temp:
            root = Path(temp)
            binary = root / ".venv-topics/bin/python"
            binary.parent.mkdir(parents=True)
            binary.touch()
            binary.chmod(0o755)
            with (
                mock.patch("content_workbench.accounts.setup.PROJECT_ROOT", root),
                mock.patch(
                    "content_workbench.accounts.setup.subprocess.run",
                    return_value=subprocess.CompletedProcess([], 1),
                ) as run,
                mock.patch.dict("os.environ", {}, clear=True),
            ):
                self.assertIsNone(playwright_python(root))
            self.assertEqual(str(binary), run.call_args_list[0].args[0][0])

    def test_frozen_playwright_requires_a_successful_import(self) -> None:
        with mock.patch("content_workbench.accounts.setup.importlib") as library:
            library.import_module.side_effect = ModuleNotFoundError("playwright")
            with mock.patch.dict(
                "os.environ",
                {"CONTENT_AGENT_SLIM": "1", "CONTENT_AGENT_DESKTOP": "1"},
                clear=True,
            ):
                self.assertIsNone(playwright_python(Path("/unused")))


if __name__ == "__main__":
    unittest.main()
