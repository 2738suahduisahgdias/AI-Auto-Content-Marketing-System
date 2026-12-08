import json
import subprocess
from pathlib import Path

from content_workbench.domain.errors import DomainError
from content_workbench.domain.services import Workbench
from content_workbench.jobs.store import JobStore
from content_workbench.media.style_import import writing_prompt
from content_workbench.storage.db import PROJECT_ROOT, connect, dumps, file_hash, immediate, loads, new_id, payload_hash, utcnow
from .contracts import contract_fields
from .schemas import ARTICLE_PLATFORMS, PLATFORM_NAMES, VIDEO_PLATFORMS, prepare_supported, validate_payload, validate_video_source


class PublishingService:
    def __init__(self, db_path, root):
        self.db_path = str(db_path)
        self.root = Path(root).resolve()
        self.workbench = Workbench(db_path, self.root)
        self.jobs = JobStore(db_path)
        self.ensure_schema()
        with self.conn() as conn, immediate(conn):
            interrupted = conn.execute("SELECT j.id,j.error_json FROM wb_jobs j JOIN publish_targets t ON t.job_id=j.id WHERE j.status IN ('failed','cancelled','unknown_remote') AND t.status IN ('preparing','publishing')").fetchall() if conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='wb_jobs'").fetchone() else []
            for job in interrupted:
                self.jobs.reconcile_publish_failure(conn, job["id"], loads(job["error_json"], None))

    def conn(self, readonly=False):
        return connect(self.db_path, readonly=readonly)

    def ensure_schema(self):
        with self.conn() as conn:
            conn.executescript((PROJECT_ROOT / "migrations/003_publishing.sql").read_text())
            conn.executescript((PROJECT_ROOT / "migrations/005_video_workflow.sql").read_text())
            columns = {row[1] for row in conn.execute("PRAGMA table_info(publish_batches)")}
            if "source_file_id" not in columns:
                conn.execute("ALTER TABLE publish_batches ADD COLUMN source_file_id INTEGER")

    def source(self, kind, source_id, source_file_id=None):
        if kind == "article":
            item = self.workbench.get_item(source_id)
            if item["content_type"] != "article":
                raise DomainError("PUBLISH_SOURCE_KIND_MISMATCH", "该来源不是文章任务", 422, "source_id", "从文章任务选择已批准正文")
            revision_id = item["active_revisions"].get("draft")
            if not revision_id or item["state"] not in ("approved", "exported"):
                raise DomainError("PUBLISH_ARTICLE_NOT_APPROVED", "文章尚未完成人工审批", 409, "source_id", "先批准当前正文再创建发布批次", source_id)
            revision = self.workbench.get_revision(revision_id)
            from content_workbench.articles.layout import picture_rows, image_file
            images = []
            for picture in picture_rows(revision["payload"]):
                if not picture.get("asset_id"):
                    continue
                with self.conn(readonly=True) as conn:
                    asset = conn.execute("SELECT * FROM wb_assets WHERE id=?", (picture["asset_id"],)).fetchone()
                image_path = image_file(self.workbench, asset)
                images.append({"asset_id": asset["id"], "sha256": asset["sha256"], "absolute_path": str(image_path),
                               "after_paragraph": picture.get("after_paragraph", 0), "description": picture.get("description", "")})
            pages = []
            export_id = item["active_revisions"].get("export")
            if export_id:
                exported = self.workbench.get_revision(export_id)["payload"]
                if exported.get("source_revision_id") == revision_id:
                    for asset_id in exported.get("page_asset_ids", []):
                        with self.conn(readonly=True) as conn:
                            asset = conn.execute("SELECT * FROM wb_assets WHERE id=?", (asset_id,)).fetchone()
                        path = image_file(self.workbench, asset)
                        pages.append({"asset_id":asset_id,"sha256":asset["sha256"],"absolute_path":str(path)})
            return {"kind": kind, "source_id": source_id, "source_hash": item["manifest"]["hash"],
                    "title": item["campaign"]["title"], "body": revision["payload"].get("text", ""),
                    "article_images": images, "article_pages": pages, "revision_id": revision_id}
        if kind != "video":
            raise DomainError("PUBLISH_KIND_INVALID", "发布类型仅支持文章或视频", 422, "content_kind", "选择文章或视频")
        if source_id.startswith("reviewitem_"):
            from content_workbench.review.service import ReviewService
            return ReviewService(self.db_path, self.root).source_for_publish(source_id)
        with self.conn(readonly=True) as conn:
            task = conn.execute("SELECT * FROM tasks WHERE content_id=?", (source_id,)).fetchone()
            if source_file_id:
                file = conn.execute("SELECT * FROM files WHERE id=? AND content_id=? AND kind='video'", (source_file_id, source_id)).fetchone()
            else:
                file = conn.execute("SELECT * FROM files WHERE content_id=? AND kind='video' ORDER BY id DESC LIMIT 1", (source_id,)).fetchone()
            variant = conn.execute("SELECT * FROM video_variants WHERE content_id=? AND file_id=?",
                                   (source_id, file["id"] if file else None)).fetchone() if file else None
        if task and "source_json" in task.keys() and loads(task["source_json"], {}).get("yingxu_handoff"):
            raise DomainError("YINGXU_REVIEW_SOURCE_REQUIRED", "映序交付必须从对应的审核通过项进入发布", 409)
        if not task or not file or (variant and not variant["approved_at"]) or (not variant and task["state"] != "approved"):
            raise DomainError("PUBLISH_VIDEO_NOT_APPROVED", "选择的视频版本尚未完成人工批准", 409, "source_file_id", "先完成该版本的质检和人工最终审核", source_id)
        relative = file["relative_path"].replace("\\", "/")
        from content_workbench.media.task_assets import resolve_task_asset
        path = resolve_task_asset(self.db_path, self.root, file)
        if path.suffix.lower() != ".mp4" or not path.is_file():
            raise DomainError("PUBLISH_VIDEO_MISSING", "已批准 MP4 不存在或路径无效", 409, "source_file_id", "重新上传并批准 MP4", source_id)
        digest = file_hash(path)
        if variant and digest != variant["file_sha256"]:
            raise DomainError("PUBLISH_VIDEO_CHANGED", "视频文件与人工批准时不一致", 409, "source_file_id", "重新质检并批准该文件", source_id)
        scripts = loads(task["scripts_json"], {})
        source_data = loads(task["source_json"], {}) if "source_json" in task.keys() else {}
        snapshot = source_data.get("yingxu", {}).get("snapshot", {})
        return {"kind": kind, "source_id": source_id, "source_file_id": file["id"], "source_hash": digest,
                "title": task["title"], "description": scripts.get("douyin") or scripts.get("master") or task["title"],
                "style_writing": writing_prompt(snapshot),
                "revision_id": file["id"], "video_path": relative, "absolute_video_path": str(path)}

    def resolve_assets(self, payload, platform=None, kind=None):
        result = dict(payload)
        definitions = contract_fields(platform, kind) if platform and kind else [{"name": "cover_asset_id", "label": "封面"}]
        for definition in definitions:
            if definition.get("control") != "asset":
                continue
            name = definition["name"]
            asset_id = result.get(name)
            if not asset_id:
                continue
            with self.conn(readonly=True) as conn:
                asset = conn.execute("SELECT * FROM wb_assets WHERE id=?", (asset_id,)).fetchone()
            if not asset or not str(asset["mime_type"]).startswith("image/"):
                raise DomainError("PUBLISH_COVER_INVALID", definition["label"] + "不是有效图片资产", 422, name, "上传 PNG、JPG 或 WebP 图片")
            path = self.workbench.resolve_asset_path(asset, verify=True)
            if definition.get("min_width") or definition.get("aspect_ratio"):
                process = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0",
                                          "-show_entries", "stream=width,height", "-of", "json", str(path)],
                                         capture_output=True, text=True, timeout=30)
                try:
                    stream = json.loads(process.stdout or "{}")["streams"][0]
                    width, height = int(stream["width"]), int(stream["height"])
                except (KeyError, IndexError, TypeError, ValueError, json.JSONDecodeError):
                    raise DomainError("PUBLISH_COVER_PROBE_FAILED", "无法读取" + definition["label"] + "尺寸", 422, name, "重新上传有效图片")
                if width < definition.get("min_width", 0) or height < definition.get("min_height", 0):
                    raise DomainError("PUBLISH_COVER_TOO_SMALL", "{}尺寸为 {}×{}，至少需要 {}×{}".format(
                        definition["label"], width, height, definition.get("min_width", 0), definition.get("min_height", 0)),
                        422, name, "使用更大尺寸的图片")
                ratio = definition.get("aspect_ratio")
                if ratio and abs(width / height - ratio) > definition.get("aspect_tolerance", 0.03):
                    raise DomainError("PUBLISH_COVER_RATIO_INVALID", definition["label"] + "宽高比不符合要求", 422, name,
                                      definition.get("description") or "按字段提示裁剪图片")
            result[name.replace("_asset_id", "_path")] = str(path)
        return result

    def generate_fields(self, kind, source_id, platforms, prompt="", idempotency_key=None, source_file_id=None):
        self.source(kind, source_id, source_file_id)
        allowed = ARTICLE_PLATFORMS if kind == "article" else VIDEO_PLATFORMS if kind == "video" else ()
        if not isinstance(platforms, list) or not platforms:
            raise DomainError("PUBLISH_TARGETS_REQUIRED", "至少选择一个生成字段的平台", 422, "platforms", "勾选需要发布 Agent 填写的平台")
        if len(platforms) != len(set(platforms)) or any(platform not in allowed for platform in platforms):
            raise DomainError("PUBLISH_CONTENT_PLATFORM_MISMATCH", "生成字段的平台与内容类型不匹配或存在重复", 422, "platforms", "文章选择公众号或小红书；视频选择抖音、小红书或视频号")
        prompt = str(prompt or "").strip()
        if len(prompt) > 2000:
            raise DomainError("PUBLISH_PROMPT_TOO_LONG", "补充要求不能超过 2000 字", 422, "prompt", "精简补充要求后重试")
        return self.jobs.enqueue("publish.fields", {"content_kind": kind, "source_id": source_id, "source_file_id": source_file_id, "platforms": platforms, "prompt": prompt},
                                 kind + ":" + source_id, idempotency_key, max_attempts=2, resource_key="cloud_text")

    def create_batch(self, kind, source_id, targets, source_file_id=None):
        source = self.source(kind, source_id, source_file_id)
        if not isinstance(targets, list) or not targets:
            raise DomainError("PUBLISH_TARGETS_REQUIRED", "至少选择一个发布平台", 422, "targets", "勾选目标平台")
        seen = set()
        for target in targets:
            platform = target.get("platform")
            if platform in seen:
                raise DomainError("PUBLISH_DUPLICATE_TARGET", "同一平台不能重复添加", 422, "platform", "每个平台只保留一个版本")
            seen.add(platform)
            payload = validate_payload(kind, platform, target.get("payload"))
            self.resolve_assets(payload, platform, kind)
            if kind == "video":
                validate_video_source(platform, source, payload)
        with self.conn(readonly=True) as conn:
            published = conn.execute("""SELECT t.platform FROM publish_targets t JOIN publish_batches b ON b.id=t.batch_id
                WHERE b.content_kind=? AND b.source_id=? AND t.status='published'""", (kind, source_id)).fetchall()
        duplicates = seen & {row[0] for row in published}
        if duplicates:
            raise DomainError("PUBLISH_ALREADY_RECORDED", "相同内容已有平台发布记录：" + "、".join(duplicates), 409, "targets", "先核对真实发布结果；不要重复发布")
        with self.conn(readonly=True) as conn:
            row = conn.execute("""SELECT id FROM publish_batches WHERE content_kind=? AND source_id=? AND source_hash=?
                ORDER BY created_at DESC LIMIT 1""", (kind, source_id, source["source_hash"])).fetchone()
        batch_id = row[0] if row else new_id("pubbatch")
        timestamp = utcnow()
        with self.conn() as conn, immediate(conn):
            if row:
                conn.execute("UPDATE publish_batches SET status='draft',confirmed_by=NULL,confirmed_at=NULL,updated_at=? WHERE id=?", (timestamp, batch_id))
            else:
                conn.execute("""INSERT INTO publish_batches(id,content_kind,source_id,source_hash,source_file_id,status,
                                confirmed_by,confirmed_at,created_at,updated_at) VALUES (?,?,?,?,?, 'draft',NULL,NULL,?,?)""",
                             (batch_id, kind, source_id, source["source_hash"], source.get("source_file_id"), timestamp, timestamp))
            for target in targets:
                platform = target["platform"]
                payload = validate_payload(kind, platform, target["payload"])
                encoded = dumps(payload)
                existing = conn.execute("SELECT * FROM publish_targets WHERE batch_id=? AND platform=?", (batch_id, platform)).fetchone()
                if existing and existing["status"] == "published":
                    raise DomainError("PUBLISH_ALREADY_RECORDED", PLATFORM_NAMES[platform] + "已有发布记录", 409, "platform", "不要重复发布")
                if existing and existing["payload_json"] == encoded and existing["status"] in ("ready", "published"):
                    continue
                target_id = existing["id"] if existing else new_id("pubtarget")
                conn.execute("""INSERT INTO publish_targets(id,batch_id,platform,payload_json,status,preview_json,error_json,job_id,external_url,created_at,updated_at)
                    VALUES (?,?,?,?,'draft','{}',NULL,NULL,NULL,?,?)
                    ON CONFLICT(batch_id,platform) DO UPDATE SET payload_json=excluded.payload_json,status='draft',preview_json='{}',
                    error_json=NULL,job_id=NULL,external_url=NULL,updated_at=excluded.updated_at""",
                    (target_id, batch_id, platform, encoded, timestamp, timestamp))
        self.update_batch_status(batch_id)
        return self.get_batch(batch_id)

    def get_batch(self, batch_id):
        with self.conn(readonly=True) as conn:
            row = conn.execute("SELECT * FROM publish_batches WHERE id=?", (batch_id,)).fetchone()
            if not row:
                raise DomainError("PUBLISH_BATCH_NOT_FOUND", "发布批次不存在", 404, "batch_id", "重新创建发布批次", batch_id)
            batch = dict(row)
            targets = [dict(value) for value in conn.execute("SELECT * FROM publish_targets WHERE batch_id=? ORDER BY created_at,platform", (batch_id,))]
        for target in targets:
            target["payload"] = loads(target.pop("payload_json"), {})
            target["payload_hash"] = payload_hash(target["payload"])
            target["preview"] = loads(target.pop("preview_json"), {})
            target["error"] = loads(target.pop("error_json"), None)
            target["platform_name"] = PLATFORM_NAMES[target["platform"]]
        batch["targets"] = targets
        states = {target["status"] for target in targets}
        for state in ("publishing", "preparing", "unknown_remote", "failed"):
            if state in states:
                batch["status"] = state
                break
        return batch

    def retrospective(self):
        suggestions = {
            "douyin": "用内容管理中的标题和发布时间核验发布；短信验证完成后仍需核对作品列表。",
            "xiaohongshu": "长文控制篇幅与图片数量，公众号长文不要直接复用到小红书。",
            "wechat_channels": "保留人工选文件断点；上传后核对时长、短标题与描述再公开。",
            "wechat_official_account": "公众号保留完整深度文章，并为管理员微信验证预留确认步骤。",
        }
        result = {platform: {"platform_name": PLATFORM_NAMES[platform], "items": [],
                             "suggestion": suggestions[platform], "suggestion_kind": "流程建议，不是平台效果结论",
                             "data_boundary": "发布记录已核验；曝光、互动及分时间窗口指标未关联到本条内容，暂不能判断传播效果。"}
                for platform in PLATFORM_NAMES}
        with self.conn(readonly=True) as conn:
            rows = conn.execute("""SELECT t.id AS target_id,t.platform,t.payload_json,t.preview_json,t.external_url,t.updated_at,
                                       b.id AS batch_id,b.content_kind,b.source_id
                                FROM publish_targets t JOIN publish_batches b ON b.id=t.batch_id
                                WHERE t.status='published' ORDER BY t.updated_at DESC""").fetchall()
        for row in rows:
            payload = loads(row["payload_json"], {})
            preview = loads(row["preview_json"], {})
            result[row["platform"]]["items"].append({
                "target_id": row["target_id"], "batch_id": row["batch_id"], "source_id": row["source_id"],
                "content_kind": row["content_kind"], "title": payload.get("title") or row["source_id"],
                "verified_at": preview.get("reconciled_at") or row["updated_at"],
                "external_url": row["external_url"], "evidence": preview.get("published_evidence"),
            })
        return {"platforms": result, "total_published": len(rows),
                "note": "仅包含已核验发布记录；提升建议来自工作流证据，不代表内容效果已得到验证。"}

    def publication_queue(self):
        with self.conn(readonly=True) as conn:
            tasks = conn.execute("SELECT * FROM tasks ORDER BY created_at DESC").fetchall()
            variants = conn.execute("SELECT * FROM video_variants WHERE approved_at IS NOT NULL ORDER BY created_at DESC").fetchall()
            batches = conn.execute("SELECT * FROM publish_batches ORDER BY created_at DESC").fetchall()
        variants_by_task = {}
        for variant in variants:
            variants_by_task.setdefault(variant["content_id"], []).append(dict(variant))
        items = []
        for task in tasks:
            if "source_json" in task.keys() and loads(task["source_json"], {}).get("yingxu_handoff"):
                continue
            selected = variants_by_task.get(task["content_id"])
            if selected:
                candidates = selected
            elif task["state"] == "approved":
                with self.conn(readonly=True) as conn:
                    file = conn.execute("SELECT * FROM files WHERE content_id=? AND kind='video' ORDER BY id DESC LIMIT 1",
                                        (task["content_id"],)).fetchone()
                candidates = [dict(file) ] if file else []
            else:
                continue
            for candidate in candidates:
                file_id = candidate["file_id"]
                batch_row = next((row for row in batches if row["content_kind"] == "video" and row["source_id"] == task["content_id"]
                                  and (row["source_file_id"] == file_id or not row["source_file_id"])), None)
                batch = self.get_batch(batch_row["id"]) if batch_row else None
                metadata_incomplete = False
                if batch:
                    for target in batch["targets"]:
                        try:
                            validate_payload("video", target["platform"], target["payload"])
                        except DomainError:
                            metadata_incomplete = True
                statuses = {target["status"] for target in batch["targets"]} if batch else set()
                status = ("unknown_remote" if "unknown_remote" in statuses else "failed" if "failed" in statuses
                          else "publishing" if statuses & {"preparing", "publishing"} else "ready" if "ready" in statuses
                          else "metadata_incomplete" if metadata_incomplete else "draft")
                items.append({
                    "id": task["content_id"], "title": task["title"],
                    "body": loads(task["scripts_json"], {}).get("douyin") or loads(task["scripts_json"], {}).get("master") or task["title"],
                    "file_id": file_id, "variant_id": candidate.get("id"),
                    "preview_url": "/api/files/{}/media".format(file_id),
                    "status": status, "batch": batch,
                })
        from content_workbench.review.service import ReviewService
        for source in ReviewService(self.db_path, self.root).approved_sources():
            batch_row = next((row for row in batches if row["source_id"] == source["source_id"] and row["content_kind"] == "video"), None)
            batch = self.get_batch(batch_row["id"]) if batch_row else None
            items.append({"id":source["source_id"],"title":source["title"],"body":source.get("description",source["title"]),
                          "preview_url":source.get("preview_url"),"status":batch["status"] if batch else "draft","batch":batch,"delivery":source.get("delivery")})
        return {"items": items}

    def bootstrap(self, kind=None, source_id=None, source_file_id=None):
        batch = None
        field_jobs = []
        target_jobs = {}
        if kind and source_id:
            with self.conn(readonly=True) as conn:
                if source_file_id is not None:
                    try:
                        source_file_id = int(source_file_id)
                    except (TypeError, ValueError):
                        raise DomainError("INVALID_SOURCE_FILE", "成片文件编号无效", 422)
                    row = conn.execute("SELECT id FROM publish_batches WHERE content_kind=? AND source_id=? AND source_file_id=? ORDER BY created_at DESC LIMIT 1", (kind, source_id, source_file_id)).fetchone()
                else:
                    row = conn.execute("SELECT id FROM publish_batches WHERE content_kind=? AND source_id=? ORDER BY created_at DESC LIMIT 1", (kind, source_id)).fetchone()
            if row:
                batch = self.get_batch(row[0])
                target_jobs = {
                    target["id"]: self.jobs.get(target["job_id"])
                    for target in batch["targets"] if target.get("job_id")
                }
            aggregate_id = kind + ":" + source_id
            field_jobs = [job for job in self.jobs.list(200) if job["kind"] == "publish.fields" and job["aggregate_id"] == aggregate_id and (source_file_id is None or str(job.get("input", {}).get("source_file_id")) == str(source_file_id))][:10]
        return {
            "batch": batch, "field_jobs": field_jobs, "target_jobs": target_jobs,
            "article_platforms": ARTICLE_PLATFORMS, "video_platforms": VIDEO_PLATFORMS,
            "platform_names": PLATFORM_NAMES,
            "prepare_supported": {name: prepare_supported(name) for name in PLATFORM_NAMES},
        }

    def target(self, target_id):
        with self.conn(readonly=True) as conn:
            row = conn.execute("SELECT batch_id FROM publish_targets WHERE id=?", (target_id,)).fetchone()
        if not row:
            raise DomainError("PUBLISH_TARGET_NOT_FOUND", "平台发布目标不存在", 404, "target_id", "刷新发布批次", target_id)
        batch = self.get_batch(row[0])
        target = next(value for value in batch["targets"] if value["id"] == target_id)
        return batch, target

    def assert_current(self, batch):
        current = self.source(batch["content_kind"], batch["source_id"], batch.get("source_file_id"))
        if current["source_hash"] != batch["source_hash"]:
            raise DomainError("PUBLISH_SOURCE_CHANGED", "内容或审批版本已变化，旧预览不能发布", 409, "source_id", "重新创建批次并生成预览", batch["source_id"])
        return current

    def prepare(self, batch_id, platforms, idempotency_key=None):
        batch = self.get_batch(batch_id)
        self.assert_current(batch)
        selected = [target for target in batch["targets"] if not platforms or target["platform"] in platforms]
        if not selected:
            raise DomainError("PUBLISH_TARGETS_REQUIRED", "没有可预览的平台", 422, "platforms", "选择批次中的平台")
        if any(target["payload"].get("manual_transfer") for target in selected):
            raise DomainError("PUBLISH_MANUAL_TRANSFER", "此批次含手动发布平台，请复制内容并在平台后台选择封面后发布", 409)
        return self._enqueue_targets(batch, selected, "publish.prepare", "preparing", idempotency_key)

    def _enqueue_targets(self, batch, targets, kind, status, idempotency_key=None):
        jobs = []
        with self.conn() as conn, immediate(conn):
            for target in targets:
                row = conn.execute("SELECT * FROM publish_targets WHERE id=?", (target["id"],)).fetchone()
                if row["status"] == "published":
                    continue
                payload = loads(row["payload_json"], {})
                if payload.get("manual_transfer"):
                    raise DomainError("PUBLISH_MANUAL_TRANSFER", "请复制内容并在平台后台手动发布", 409)
                if kind == "publish.prepare" and not prepare_supported(row["platform"]):
                    raise DomainError("PUBLISH_CONNECTOR_PENDING", "此平台需要手动发布", 409)
                if row["status"] in ("preparing", "publishing"):
                    existing = conn.execute("SELECT * FROM wb_jobs WHERE id=?", (row["job_id"],)).fetchone()
                    if existing:
                        jobs.append(self.jobs.job_dict(existing))
                    continue
                if row["status"] == "unknown_remote":
                    raise DomainError("PUBLISH_RETRY_BLOCKED", "请先核实平台结果，不能重复提交", 409)
                if kind == "publish.execute" and row["status"] != "ready":
                    raise DomainError("PUBLISH_PREVIEW_REQUIRED", "平台尚未完成预览", 409)
                job = self.jobs.enqueue(kind, {"target_id": row["id"]}, row["id"], idempotency_key,
                                        scope=kind + ":" + row["id"], max_attempts=1, resource_key="browser", connection=conn)
                conn.execute("UPDATE publish_targets SET status=?,error_json=NULL,job_id=?,updated_at=? WHERE id=?",
                             (status, job["id"], utcnow(), row["id"]))
                jobs.append(job)
        self.update_batch_status(batch["id"])
        return jobs

    def confirm(self, batch_id, source_hash, platforms=None, actor="local_user", idempotency_key=None):
        batch = self.get_batch(batch_id)
        if not source_hash or source_hash != batch["source_hash"]:
            raise DomainError("PUBLISH_CONFIRMATION_STALE", "确认的内容版本已变化", 409, "source_hash", "刷新并重新确认当前版本")
        self.assert_current(batch)
        selected = [target for target in batch["targets"] if target["status"] == "ready" and (not platforms or target["platform"] in platforms)]
        if not selected:
            raise DomainError("PUBLISH_PREVIEW_REQUIRED", "没有已完成预览并等待确认的平台", 409, "targets", "先成功生成平台预览")
        timestamp = utcnow()
        with self.conn() as conn, immediate(conn):
            conn.execute("UPDATE publish_batches SET confirmed_by=?,confirmed_at=?,updated_at=? WHERE id=?", (actor, timestamp, timestamp, batch_id))
        return self._enqueue_targets(batch, selected, "publish.execute", "publishing", idempotency_key)

    def retry(self, target_id, idempotency_key=None):
        batch, target = self.target(target_id)
        if target["status"] not in ("failed", "draft"):
            raise DomainError("PUBLISH_RETRY_BLOCKED", "待人工核对或执行中的平台不能直接重试", 409, "status", "先核对平台后台，或重新生成预览")
        self.assert_current(batch)
        return self._enqueue_targets(batch, [target], "publish.prepare", "preparing", idempotency_key)[0]

    def verify(self, target_id, idempotency_key=None):
        batch, target = self.target(target_id)
        if target["status"] != "unknown_remote":
            raise DomainError("PUBLISH_RECONCILE_NOT_REQUIRED", "只有待人工核对的目标需要后台结果核验", 409, "status", "先完成预览或核对当前状态")
        self.assert_current(batch)
        with self.conn() as conn, immediate(conn):
            job = self.jobs.enqueue("publish.verify", {"target_id":target_id}, target_id, idempotency_key, scope="verify:"+target_id, max_attempts=1, resource_key="browser", connection=conn)
            conn.execute("UPDATE publish_targets SET job_id=? WHERE id=?", (job["id"],target_id))
        return job

    def reconcile(self, target_id, evidence, external_url=None):
        batch, target = self.target(target_id)
        if target["status"] != "unknown_remote":
            raise DomainError("PUBLISH_RECONCILE_NOT_REQUIRED", "只有待人工核对的目标可以确认发布结果", 409, "status", "先完成预览或核对当前状态")
        evidence = str(evidence or "").strip()
        if len(evidence) < 10:
            raise DomainError("PUBLISH_RECONCILE_EVIDENCE_REQUIRED", "请提供平台后台的实际发布证据", 422, "evidence", "填写后台时间、内容或真实链接，不要只写已发布")
        preview = dict(target.get("preview") or {})
        preview.update({"published_evidence": evidence, "reconciled_by": "local_user", "reconciled_at": utcnow()})
        self.set_target_result(target_id, "published", preview, external_url=external_url)
        return self.target(target_id)[1]

    def set_target_result(self, target_id, status, preview=None, error=None, job_id=None, external_url=None):
        with self.conn() as conn, immediate(conn):
            current = conn.execute("SELECT job_id FROM publish_targets WHERE id=?", (target_id,)).fetchone()
            job = conn.execute("SELECT status FROM wb_jobs WHERE id=?", (job_id,)).fetchone() if job_id else None
            if job_id and (not current or current["job_id"] != job_id or not job or job["status"] not in ("queued", "leased", "running")):
                raise DomainError("FENCING_REJECTED", "旧发布任务不能覆盖当前结果", 409)
            conn.execute("""UPDATE publish_targets SET status=?,preview_json=?,error_json=?,job_id=COALESCE(?,job_id),
                external_url=COALESCE(?,external_url),updated_at=? WHERE id=?""",
                (status, dumps(preview or {}), dumps(error) if error else None, job_id, external_url, utcnow(), target_id))
        with self.conn(readonly=True) as conn:
            row = conn.execute("SELECT batch_id FROM publish_targets WHERE id=?", (target_id,)).fetchone()
        if row:
            self.update_batch_status(row[0])

    def update_batch_status(self, batch_id):
        batch = self.get_batch(batch_id)
        statuses = [target["status"] for target in batch["targets"]]
        if any(value == "publishing" for value in statuses):
            status = "publishing"
        elif any(value == "preparing" for value in statuses):
            status = "preparing"
        elif any(value == "unknown_remote" for value in statuses):
            status = "requires_action"
        elif statuses and all(value == "published" for value in statuses):
            status = "published"
        elif any(value == "published" for value in statuses):
            status = "partially_succeeded"
        elif any(value == "failed" for value in statuses):
            status = "failed"
        elif statuses and all(value == "ready" for value in statuses):
            status = "ready"
        else:
            status = "draft"
        with self.conn() as conn, immediate(conn):
            conn.execute("UPDATE publish_batches SET status=?,updated_at=? WHERE id=?", (status, utcnow(), batch_id))
        return status
