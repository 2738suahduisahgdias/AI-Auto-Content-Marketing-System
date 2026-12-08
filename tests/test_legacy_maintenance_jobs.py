import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import app
from content_workbench.domain.errors import DomainError
from content_workbench.storage.portable import export_workspace, restore_workspace


class Context:
    def __init__(self):
        self.events = []

    def progress(self, stage, value=None):
        self.events.append((stage, value))


class LegacyOperationJobTest(unittest.TestCase):
    def test_transcribe_uses_persistent_context_and_returns_saved_task(self):
        task = {"content_id": "20261117-001", "files": []}
        saved = {**task, "files": [{"id": 4, "kind": "srt"}]}
        context = Context()
        connection = mock.MagicMock()
        connection.__enter__.return_value = connection
        connection.__exit__.return_value = None
        job = {
            "kind": "legacy.transcribe",
            "aggregate_id": task["content_id"],
            "input": {"file_id": 3, "model": "small"},
        }
        with (
            mock.patch.object(app, "connect", return_value=connection),
            mock.patch.object(app, "get_task", return_value=task),
            mock.patch.object(app, "transcribe_audio", return_value=saved) as transcribe,
        ):
            result = app.legacy_task_operation_job(job, context)
        transcribe.assert_called_once_with(task, job["input"], context)
        self.assertEqual(saved, result["task"])
        self.assertEqual("正在使用 WhisperX 转写并生成真实 SRT", context.events[0][0])

    def test_business_failure_is_not_reported_as_unknown_worker_error(self):
        task = {"content_id": "20261117-001", "files": []}
        connection = mock.MagicMock()
        connection.__enter__.return_value = connection
        connection.__exit__.return_value = None
        job = {"kind": "legacy.cover", "aggregate_id": task["content_id"], "input": {"source": "ai"}}
        with (
            mock.patch.object(app, "connect", return_value=connection),
            mock.patch.object(app, "get_task", return_value=task),
            mock.patch.object(app, "generate_cover", side_effect=app.ApiError(503, "渲染环境缺失")),
            self.assertRaises(DomainError) as caught,
        ):
            app.legacy_task_operation_job(job, Context())
        self.assertEqual("渲染环境缺失", caught.exception.message)
        self.assertEqual("LEGACY_OPERATION_FAILED", caught.exception.code)


class WorkerProgressTest(unittest.TestCase):
    def test_worker_start_does_not_invent_five_percent_progress(self):
        from types import SimpleNamespace

        from content_workbench.jobs.worker import Worker

        worker = Worker(executors={"legacy.test": lambda _job, _context: {"ok": True}})
        worker.store = SimpleNamespace(
            heartbeat=mock.Mock(),
            assert_lease=mock.Mock(),
            finish=mock.Mock(),
            get=mock.Mock(),
        )
        job = {"id": "job_progress", "kind": "legacy.test", "fencing_token": 1}
        worker._execute(job)
        first_progress = worker.store.heartbeat.call_args_list[0]
        self.assertEqual("running", first_progress.args[3])
        self.assertIsNone(first_progress.args[4])


class ExecutorRegistryTest(unittest.TestCase):
    def test_command_line_and_desktop_share_all_video_job_executors(self):
        source = Path("desktop/entry.py").read_text(encoding="utf-8")
        self.assertIn("app.background_job_executors()", source)
        executors = app.background_job_executors()
        expected = {
            "video.produce",
            "video.preview",
            "workspace.export",
            "workspace.restore",
            "media.test.remotion",
            "media.test.voice",
            "media.test.whisperx",
            "media.test.openvoice",
            *{"project." + operation for operation in app.PROJECT_OPERATIONS},
            *app.LEGACY_TASK_OPERATIONS,
        }
        self.assertEqual(expected, set(executors))
        self.assertTrue(all(callable(executor) for executor in executors.values()))


class MediaCapabilityJobTest(unittest.TestCase):
    def test_success_comes_from_the_real_test_function_result(self):
        context = Context()
        expected = {"ready": True, "last_success": "actual-test-time"}
        with mock.patch.object(app, "test_system_voice", return_value=expected) as test_voice:
            result = app.media_capability_test_job({"kind": "media.test.voice"}, context)
        test_voice.assert_called_once_with(context)
        self.assertEqual(expected, result["status"])
        self.assertEqual("真实媒体输出检查通过", context.events[-1][0])

    def test_failed_media_test_remains_a_business_failure(self):
        with (
            mock.patch.object(app, "test_clone_voice", side_effect=app.ApiError(503, "缺少授权参考样本")),
            self.assertRaises(DomainError) as caught,
        ):
            app.media_capability_test_job({"kind": "media.test.openvoice"}, Context())
        self.assertEqual("MEDIA_TEST_FAILED", caught.exception.code)
        self.assertEqual("缺少授权参考样本", caught.exception.message)

    def test_changed_environment_paths_require_new_real_tests(self):
        previous = {"whisper_python": "/old-whisper", "openvoice_root": "/old-openvoice"}
        saved = {"whisper_python": "/new-whisper", "openvoice_root": "/old-openvoice"}
        with (
            mock.patch("content_workbench.media.tools.config", return_value=previous),
            mock.patch("content_workbench.media.tools.save", return_value=saved),
            mock.patch.object(app, "record_media_result") as record,
        ):
            result = app.save_media_tool_paths({"whisper_python": "/new-whisper"})
        self.assertEqual(saved, result)
        record.assert_called_once_with("whisperx", "环境位置已修改，请重新完成真实能力测试")


class PortableProgressTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="portable-progress-")
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name)
        self.root = self.base / "workspace"
        (self.root / "config").mkdir(parents=True)
        (self.root / "config" / "video_templates.json").write_text("{}", encoding="utf-8")
        (self.root / "voice").mkdir()
        (self.root / "voice" / " narration.wav ").write_bytes(b"real-audio")
        self.database = self.root / "data" / "content-agent.db"
        self.database.parent.mkdir()
        with sqlite3.connect(self.database) as connection:
            connection.execute("CREATE TABLE tasks(content_id TEXT PRIMARY KEY, title TEXT)")
            connection.execute("INSERT INTO tasks VALUES ('20261117-001', '保留项目')")

    def test_export_and_restore_report_actual_counts_and_bytes(self):
        export_events = []
        package = self.base / "package"
        exported = export_workspace(
            self.database,
            self.root,
            package,
            progress=lambda *event: export_events.append(event),
        )
        self.assertEqual(3, exported["files"])
        self.assertGreater(exported["bytes"], 10)
        copy_events = [event for event in export_events if event[0] == "copying"]
        self.assertEqual(exported["files"], copy_events[-1][2])
        self.assertEqual(exported["files"], copy_events[-1][1])
        self.assertEqual(exported["bytes"], copy_events[-1][4])

        restore_events = []
        destination = self.base / "restored"
        restored = restore_workspace(
            package,
            destination,
            progress=lambda *event: restore_events.append(event),
        )
        self.assertEqual(exported["files"], restored["files"])
        self.assertEqual(exported["bytes"], restored["bytes"])
        self.assertEqual("real-audio", (destination / "voice" / " narration.wav ").read_bytes().decode())
        with sqlite3.connect(destination / "data" / "content-agent.db") as connection:
            self.assertEqual("保留项目", connection.execute("SELECT title FROM tasks").fetchone()[0])
        self.assertTrue(any(event[0] == "verifying" for event in restore_events))
        self.assertTrue(any(event[0] == "copying" for event in restore_events))

    def test_cancelled_copy_cleans_partial_destination_and_preserves_source(self):
        destination = self.base / "cancelled"

        def cancel(stage, *_counts):
            if stage == "copying":
                raise DomainError("JOB_CANCELLED", "任务已取消", 409)

        with self.assertRaises(DomainError):
            export_workspace(self.database, self.root, destination, progress=cancel)
        self.assertFalse(destination.exists())
        self.assertTrue(self.database.is_file())
        self.assertEqual("{}", (self.root / "config" / "video_templates.json").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
