#!/usr/bin/env python3
import unittest
from unittest.mock import Mock, patch

from content_workbench.domain.errors import DomainError
from content_workbench.publishing.api import PublishingAPI
from content_workbench.publishing.executors import PublishingExecutors


class PublishRuntimeTest(unittest.TestCase):
    def test_disabled_executor_cannot_queue_publication(self):
        app = Mock(publishing_execution_enabled=False)
        service = Mock()
        with self.assertRaises(DomainError) as error:
            PublishingAPI(app, service).handle(Mock(), "POST", "/api/publishing/batches/test/confirm", {}, {})
        self.assertEqual(error.exception.code, "PUBLISH_EXECUTOR_DISABLED")
        service.confirm.assert_not_called()

    def test_bootstrap_reports_actual_executor_state(self):
        app = Mock(publishing_execution_enabled=False)
        service = Mock()
        service.bootstrap.return_value = {}
        PublishingAPI(app, service).handle(Mock(), "GET", "/api/publishing/bootstrap", {}, {})
        self.assertFalse(app.response.call_args.args[1]["execution_enabled"])

    def test_publish_fields_use_selected_codex_without_kimi(self):
        service = Mock()
        context = Mock()
        service.source.return_value = {"title": "验收", "body": "通用验收正文"}
        config = {
            "engine": "codex_cli",
            "model": "default_unpinned",
            "prompt": "",
            "timeout_seconds": 60,
        }
        executor = PublishingExecutors(service)
        with (
            patch(
                "content_workbench.publishing.executors.require_agent_enabled",
                return_value=config,
            ),
            patch(
                "content_workbench.providers.text.CodexCLIProvider.complete_json",
                return_value={"platforms": {"xiaohongshu": {"title": "验收", "body": "正文"}}},
            ) as codex,
        ):
            result = executor.generate_fields(
                {
                    "input": {
                        "content_kind": "article",
                        "source_id": "test",
                        "platforms": ["xiaohongshu"],
                    }
                },
                context,
            )
        self.assertEqual(result["provider"], "codex_cli")
        self.assertFalse(result["auto_published"])
        codex.assert_called_once()
        context.run_process.assert_not_called()

    def test_publish_fields_include_selected_style_writing(self):
        service = Mock()
        context = Mock()
        service.source.return_value = {
            "title": "验收",
            "description": "通用验收正文",
            "style_writing": "克制、冷幽默\n禁忌：避免喊口号",
        }
        config = {
            "engine": "codex_cli",
            "model": "default_unpinned",
            "prompt": "",
            "timeout_seconds": 60,
        }
        executor = PublishingExecutors(service)
        with (
            patch(
                "content_workbench.publishing.executors.require_agent_enabled",
                return_value=config,
            ),
            patch(
                "content_workbench.providers.text.CodexCLIProvider.complete_json",
                return_value={"platforms": {"xiaohongshu": {"title": "验收", "description": "正文"}}},
            ) as codex,
        ):
            executor.generate_fields(
                {
                    "input": {
                        "content_kind": "video",
                        "source_id": "test",
                        "platforms": ["xiaohongshu"],
                    }
                },
                context,
            )
        import json

        request = json.loads(codex.call_args.args[0])
        self.assertEqual("克制、冷幽默\n禁忌：避免喊口号", request["style_writing"])

    def test_slim_browser_uses_frozen_python_with_playwright_driver(self):
        with (
            patch.dict(
                "os.environ",
                {"CONTENT_AGENT_SLIM": "1", "CONTENT_AGENT_DESKTOP": "1"},
                clear=True,
            ),
            patch("content_workbench.accounts.setup.importlib") as library,
            patch("content_workbench.accounts.setup.sys.executable", "/frozen/python"),
        ):
            from content_workbench.publishing.executors import browser_python

            self.assertEqual(browser_python("/workspace"), "/frozen/python")
            library.import_module.assert_called_once_with("playwright.sync_api")
