import json
from pathlib import Path

from content_workbench.agents.registry import require_agent_enabled
from content_workbench.domain.errors import DomainError
from content_workbench.media.tools import ocr_python
from content_workbench.storage.db import PROJECT_ROOT, utcnow

from .media_review import review_media


class ReviewExecutors:
    def __init__(self, service):
        self.service = service
        self.root = service.root

    def mapping(self):
        return {
            "review.scan": self.scan,
            "review.repair": self.repair,
            "review.ai": self.ai,
        }

    def scan(self, job, context):
        batch = self.service.get_batch(job["input"]["batch_id"])
        items = [item for item in batch["items"] if item["decision"] != "approved"]
        total = len(items)
        results = []
        for index, item in enumerate(items):
            def report_progress(stage, fraction, item_id=item["id"], item_index=index):
                context.progress(
                    "media_review:{}:{}".format(item_id, stage),
                    (item_index + fraction) / total,
                )

            report_progress("queued", 0.0)
            try:
                self.service.assert_delivery(self.service.delivery(item["id"]))
                options = dict(batch["rules"])
                check_ocr = options.pop("check_ocr", True)
                options.pop("ai_risk", None)
                options.setdefault("ocr_python", str(ocr_python(self.root)))
                report = review_media(
                    item["candidate_path"] or item["source_path"],
                    check_ocr=check_ocr,
                    progress=report_progress,
                    **options,
                )
                status = "needs_review"
                error = None
            except Exception as exc:
                report = {
                    "status": "failed",
                    "issues": [
                        {
                            "type": "review_failed",
                            "severity": "error",
                            "recommendation": str(exc),
                        }
                    ],
                }
                status = "failed"
                error = {
                    "code": "REVIEW_MEDIA_FAILED",
                    "message": str(exc)[:800],
                    "action": "检查文件后重新预审",
                }
            with self.service.conn() as conn:
                conn.execute(
                    "UPDATE review_items SET status=?,report_json=?,error_json=?,updated_at=? WHERE id=?",
                    (
                        status,
                        json.dumps(report, ensure_ascii=False),
                        json.dumps(error, ensure_ascii=False) if error else None,
                        utcnow(),
                        item["id"],
                    ),
                )
            results.append({"id": item["id"], "status": status})
            report_progress("item_complete", 1.0)
        with self.service.conn() as conn:
            conn.execute(
                "UPDATE review_batches SET status='needs_review',updated_at=? WHERE id=?",
                (utcnow(), batch["id"]),
            )
        context.progress("review_complete", 1.0)
        return {
            "items": results,
            "progress": {"completed": len(results), "total": total},
            "human_review_required": True,
        }

    def repair(self, job, context):
        item_id = job["input"]["item_id"]
        with self.service.conn(readonly=True) as conn:
            item = conn.execute(
                "SELECT * FROM review_items WHERE id=?", (item_id,)
            ).fetchone()
        if not item:
            raise DomainError(
                "REVIEW_ITEM_NOT_FOUND",
                "审核视频不存在",
                404,
                "item_id",
                "刷新审核批次",
            )
        report = json.loads(item["report_json"])
        command = report["safe_transcode_candidate"]["command"]
        binding = self.service.delivery(item_id)
        self.service.assert_delivery(binding)
        if binding:
            current = str(self.service.delivery_path(binding))
            command = [
                current
                if value in (item["source_path"], report.get("source", {}).get("path"))
                else value
                for value in command
            ]
        work = (
            self.root / "review-work" / item_id
            if binding
            else Path(item["source_path"]).parent / ".审核工作"
        )
        work.mkdir(parents=True, exist_ok=True)
        candidate = work / (
            Path(item["source_path"]).stem
            + "-"
            + job.get("id", "manual-repair")
            + ".mp4"
        )
        command = [
            str(candidate) if value == "media-review-output.mp4" else value
            for value in command
        ]
        context.progress("safe_transcode", 0.05)
        context.run_process(command, timeout=1800, stage="safe_transcode")
        if not candidate.is_file() or candidate.stat().st_size == 0:
            raise DomainError(
                "REVIEW_CANDIDATE_MISSING",
                "转码结束但没有生成新的候选文件",
                502,
                "item_id",
                "查看转码日志后重试，旧候选不能作为新结果",
            )
        context.progress("candidate_created", 0.55)

        def candidate_progress(stage, fraction):
            context.progress("candidate_review:" + stage, 0.55 + fraction * 0.4)

        report = review_media(
            candidate,
            ocr_python=str(ocr_python(self.root)),
            progress=candidate_progress,
        )
        with self.service.conn() as conn:
            conn.execute(
                "UPDATE review_items SET status='needs_review',candidate_path=?,report_json=?,updated_at=? WHERE id=?",
                (
                    str(candidate),
                    json.dumps(report, ensure_ascii=False),
                    utcnow(),
                    item_id,
                ),
            )
        context.progress("repair_complete", 1.0)
        return {
            "candidate_path": str(candidate),
            "progress": {"completed": 1, "total": 1},
            "source_unchanged": True,
            "human_review_required": True,
        }

    def ai(self, job, context):
        config = require_agent_enabled(self.service.db_path, "video_review_agent")
        batch = self.service.get_batch(job["input"]["batch_id"])
        items = [
            {
                "item_id": item["id"],
                "filename": Path(item["source_path"]).name,
                "technical_report": item["report"],
            }
            for item in batch["items"]
            if item["report"]
        ]
        if not items:
            raise DomainError(
                "REVIEW_REQUIRED",
                "没有可供风险分析的机器预审报告",
                409,
                "batch_id",
                "先完成机器预审",
            )
        prompt = json.dumps(
            {
                "operation": "短视频风险证据分析，逐条返回结果，不得声称看到了未提供的画面或事实",
                "items": items,
                "agent_supplement": config["prompt"],
            },
            ensure_ascii=False,
        )
        agent = PROJECT_ROOT / "agents/video-review-agent.md"
        from content_workbench.providers.system import provider_for

        provider = provider_for(self.root, config["engine"])
        payload = provider.complete_json(
            prompt,
            context,
            agent,
            timeout=config["timeout_seconds"],
            stage=config["engine"] + "_video_review",
            model=config["model"],
        )
        try:
            risks = payload["items"]
            by_id = {item["item_id"]: item for item in risks}
        except (IndexError, json.JSONDecodeError, KeyError, TypeError):
            raise DomainError(
                "REVIEW_AI_SCHEMA_INVALID",
                "审核 Agent 未返回规定的 items 风险数组",
                502,
                "provider",
                "重试或人工完成风险审核",
            )
        for item in batch["items"]:
            risk = by_id.get(
                item["id"], {"risks": [], "evidence_scope": "模型未返回该视频风险分析"}
            )
            with self.service.conn() as conn:
                conn.execute(
                    "UPDATE review_items SET ai_risk_json=?,updated_at=? WHERE id=?",
                    (json.dumps(risk, ensure_ascii=False), utcnow(), item["id"]),
                )
        return {
            "items": len(risks),
            "evidence_only": True,
            "human_review_required": True,
        }
