#!/usr/bin/env python3
"""A real, non-destructive directing proposal for the existing Yingxu project."""

import copy
import difflib
import hashlib
import json
import math
import re
from collections.abc import Callable

from content_workbench.domain.errors import DomainError

SOURCES = {"Remotion 代码", "AI 视频", "人工上传", "图生视频", "素材库"}
MIN_TRANSCRIPT_SIMILARITY = 0.7


class ApproximateAlignmentError(ValueError):
    def __init__(self, similarity: float):
        super().__init__("近似对齐无法形成连续时间线")
        self.similarity = similarity


def narration(document: str) -> str:
    # Explicit section headings are structure, not narration; blank lines alone are not shots.
    return re.sub(
        r"^[ \t]*(?:#{1,4}[ \t]*)?S\d{1,3}[ \t]*[｜|:：][ \t]*[^\n]*\n?",
        "",
        document,
        flags=re.MULTILINE,
    ).strip()


def validated_words(snapshot: dict) -> list[dict]:
    if snapshot.get("transcriptStale"):
        return []
    raw = (snapshot.get("transcript") or {}).get("words") or []
    if not isinstance(raw, list) or not raw:
        return []
    words = []
    for word in raw:
        if (
            not isinstance(word, dict)
            or not isinstance(word.get("text"), str)
            or not word["text"].strip()
        ):
            raise DomainError(
                "DIRECTOR_TRANSCRIPT_INVALID", "词级时间码缺少文本，请重新生成", 422
            )
        start, end = word.get("start"), word.get("end")
        if (
            isinstance(start, bool)
            or isinstance(end, bool)
            or not isinstance(start, (int, float))
            or not isinstance(end, (int, float))
            or not math.isfinite(start)
            or not math.isfinite(end)
            or not 0 <= start <= end
        ):
            raise DomainError(
                "DIRECTOR_TRANSCRIPT_INVALID",
                "词级时间码的起止时间无效，请重新生成",
                422,
            )
        words.append({"text": word["text"], "start": float(start), "end": float(end)})
    return words


def context(task: dict) -> dict:
    snapshot = task.get("source", {}).get("yingxu", {}).get("snapshot", {})
    manuscript = snapshot.get("manuscript") or {}
    text = narration(str(manuscript.get("text") or ""))
    if not text:
        raise DomainError(
            "DIRECTOR_SCRIPT_REQUIRED", "先输入完整文案，再生成视频方案", 422
        )
    words = validated_words(snapshot)
    audio = next(
        (f for f in task.get("files", []) if f["id"] == snapshot.get("voiceFileId")),
        None,
    )
    audio_seconds = (audio or {}).get("media_info", {}).get("duration_seconds")
    has_voice = (
        snapshot.get("rhythm") == "旁白驱动"
        and isinstance(audio_seconds, (float, int))
        and not isinstance(audio_seconds, bool)
        and audio_seconds > 0
    )
    raw = snapshot.get("targetDuration")
    target = (
        float(audio_seconds)
        if has_voice
        else float(raw)
        if isinstance(raw, (int, float)) and not isinstance(raw, bool) and raw > 0
        else words[-1]["end"]
        if words
        else max(6, round(len(text) / 4.5, 2))
    )
    if not math.isfinite(target) or target > 3600:
        raise DomainError(
            "DIRECTOR_DURATION_INVALID",
            "请将单个项目控制在一小时以内，或拆分为多个项目",
            422,
        )
    locked = [
        {"locked_index": i, "shot": copy.deepcopy(s)}
        for i, s in enumerate(snapshot.get("shots") or [])
        if s.get("locked")
    ]
    brief = {
        key: snapshot[key]
        for key in (
            "scene",
            "audience",
            "goal",
            "structure",
            "effectName",
            "effectPrompt",
            "template",
            "brand",
            "reference",
            "format",
            "rhythm",
        )
        if key in snapshot
    }
    request = {
        "title": manuscript.get("title") or task["title"],
        "document": manuscript.get("text", ""),
        "narration_text": text,
        "brief": brief,
        "default_engine": snapshot.get("defaultEngine") or "Remotion 代码",
        "target_duration_seconds": target,
        "duration_source": "uploaded_narration"
        if has_voice
        else "user_target"
        if raw
        else "estimated_narration",
        "locked_shots": locked,
    }
    if words:
        request["transcript_words"] = words
    return request


def canonical(value: str) -> str:
    return re.sub(r"\s+", "", value)


def apply_word_timings(shots: list[dict], request: dict) -> dict:
    if request["locked_shots"]:
        raise ValueError(
            "锁定素材时长可能与真实词级时间码冲突，请先解除锁定并逐镜确认时间"
        )
    words = request["transcript_words"]
    transcript_text = canonical("".join(word["text"] for word in words))
    narration_text = canonical(request["narration_text"])
    matcher = difflib.SequenceMatcher(
        None, transcript_text, narration_text, autojunk=False
    )
    similarity = matcher.ratio()
    approximate = transcript_text != narration_text
    if approximate and similarity < MIN_TRANSCRIPT_SIMILARITY:
        raise ValueError(
            "转写文本与正式文案差异过大，无法可靠对齐；请校对时间码或使用手工分镜"
        )

    def transcript_position(formal_position: int, boundary: str) -> int:
        for (
            tag,
            transcript_start,
            transcript_end,
            formal_start,
            formal_end,
        ) in matcher.get_opcodes():
            if formal_start <= formal_position <= formal_end:
                if (
                    boundary == "start"
                    and formal_position == formal_end
                    and formal_end < len(narration_text)
                ):
                    continue
                if tag == "equal":
                    return transcript_start + formal_position - formal_start
                formal_span = formal_end - formal_start
                ratio = (
                    (formal_position - formal_start) / formal_span if formal_span else 0
                )
                return round(
                    transcript_start + (transcript_end - transcript_start) * ratio
                )
        return len(transcript_text)

    word_ranges = []
    cursor = 0
    for word in words:
        end = cursor + len(canonical(word["text"]))
        if end == cursor:
            raise ValueError("词级时间码包含空白词语，请重新生成")
        word_ranges.append((cursor, end))
        cursor = end

    timed_words = [
        (start, end, word)
        for (start, end), word in zip(word_ranges, words)
        if word["end"] > word["start"]
    ]
    if not timed_words:
        raise ValueError("词级时间码没有有效发声时长，请重新生成")

    def time_at_position(position: int, boundary: str) -> float:
        first_start, _, first = timed_words[0]
        if position <= first_start:
            return first["start"]
        for start, end, word in timed_words:
            if start <= position <= end:
                if boundary == "start" and position == end:
                    continue
                ratio = (position - start) / (end - start)
                return word["start"] + (word["end"] - word["start"]) * ratio
        for previous, following in zip(timed_words, timed_words[1:]):  # noqa: RUF007 - Python 3.9 compatibility
            previous_end, following_start = previous[1], following[0]
            if previous_end <= position <= following_start:
                if boundary == "start" and position == previous_end:
                    return following[2]["start"]
                character_gap = following_start - previous_end
                ratio = (
                    (position - previous_end) / character_gap if character_gap else 0
                )
                time_gap = following[2]["start"] - previous[2]["end"]
                return previous[2]["end"] + time_gap * ratio
        return timed_words[-1][2]["end"]

    spoken_ranges = []
    missing_evidence_shots = []
    cursor = 0
    for shot_index, shot in enumerate(shots):
        end = cursor + len(canonical(shot["text"]))
        mapped_start = transcript_position(cursor, "start")
        mapped_end = transcript_position(end, "end")
        has_word_evidence = any(
            word_start < mapped_end and word_end > mapped_start
            for word_start, word_end, _ in timed_words
        )
        if not has_word_evidence:
            missing_evidence_shots.append(shot_index)
        spoken_ranges.append(
            (
                time_at_position(mapped_start, "start"),
                time_at_position(mapped_end, "end"),
                has_word_evidence,
            )
        )
        cursor = end

    cursor = 0.0
    for index, (shot, spoken) in enumerate(zip(shots, spoken_ranges)):
        end = (
            spoken_ranges[index + 1][0]
            if index + 1 < len(shots)
            else request["target_duration_seconds"]
        )
        if spoken[0] < cursor or end <= cursor:
            if approximate:
                raise ApproximateAlignmentError(similarity)
            raise ValueError(
                f"第 {index + 1} 镜的时间顺序或时长无效（{spoken[0]:.3f}–{end:.3f} 秒），请重新生成"
            )
        shot.update(
            start_seconds=round(cursor, 3),
            end_seconds=round(end, 3),
            duration=round(end - cursor, 3),
            word_start_seconds=round(spoken[0], 3) if spoken[2] else None,
            word_end_seconds=round(spoken[1], 3) if spoken[2] else None,
            timing_source="word_transcript"
            if spoken[2]
            else "estimated_missing_transcript",
        )
        cursor = end
    return {
        "alignment": "word_transcript_approximate"
        if approximate
        else "word_transcript",
        "transcript_similarity": round(similarity, 4),
        "estimated_missing_shot_indexes": missing_evidence_shots,
    }


def apply_proportional_timings(shots: list[dict], request: dict) -> None:
    fixed = sum(
        float(s.get("actualDuration") or s["duration"])
        for s in shots
        if s.get("locked")
    )
    free = [s for s in shots if not s.get("locked")]
    remaining = request["target_duration_seconds"] - fixed
    if free and remaining <= 0:
        raise ValueError("完整锁定素材已经超过目标时长，请先调整旁白或素材")
    weight = sum(float(s["duration"]) for s in free)
    for s in shots:
        s["duration"] = (
            round(float(s.get("actualDuration") or s["duration"]), 3)
            if s.get("locked")
            else round(float(s["duration"]) / weight * remaining, 3)
        )
        if s["duration"] < 0.1:
            raise ValueError("镜头过短，请合并镜头")
        s["timing_source"] = "estimated_transcript_mismatch"
    if free:
        free[-1]["duration"] = round(
            free[-1]["duration"]
            + request["target_duration_seconds"]
            - sum(s["duration"] for s in shots),
            3,
        )
    cursor = 0.0
    for shot in shots:
        end = cursor + shot["duration"]
        shot.update(
            start_seconds=round(cursor, 3),
            end_seconds=round(end, 3),
            word_start_seconds=None,
            word_end_seconds=None,
        )
        cursor = end


def validate_plan(raw: dict, request: dict) -> dict:
    shots = raw.get("shots") if isinstance(raw, dict) else None
    if not isinstance(shots, list) or not 2 <= len(shots) <= 40:
        raise ValueError("必须返回2～40个有叙事结构的镜头")
    result = []
    seen = set()
    locked = {x["locked_index"]: x["shot"] for x in request["locked_shots"]}
    for i, s in enumerate(shots):
        if not isinstance(s, dict):
            raise TypeError("镜头必须是对象")
        keys = (
            "title",
            "label",
            "text",
            "purpose",
            "desc",
            "motion",
            "emphasis",
            "sound_effect",
        )
        if any(not isinstance(s.get(k), str) for k in keys):
            raise ValueError("镜头字段不完整")
        if any(not s[k].strip() for k in ("text", "purpose", "desc", "motion")):
            raise ValueError("镜头必须有原文、叙事目的、具体画面与动作")
        d = s.get("duration")
        if (
            isinstance(d, bool)
            or not isinstance(d, (int, float))
            or not math.isfinite(d)
            or d <= 0
        ):
            raise ValueError("镜头时长无效")
        item = {k: s[k].strip() for k in keys}
        item["duration"] = float(d)
        index = s.get("locked_index")
        if index is not None:
            if isinstance(index, bool) or index not in locked or index in seen:
                raise ValueError("锁定镜头引用缺失或重复")
            seen.add(index)
            original = copy.deepcopy(locked[index])
            original.update(
                {k: item[k] for k in ("purpose", "motion", "emphasis", "sound_effect")}
            )
            item = original
        else:
            source = s.get("source") or request["default_engine"]
            if source not in SOURCES:
                raise ValueError("镜头来源无效")
            item.update(source=source, status="待制作", image=i % 4)
        item["action"] = item.get("motion", "")
        item["sound"] = (
            "建议：" + item.get("sound_effect", "") if item.get("sound_effect") else ""
        )
        result.append(item)
    if seen != set(locked):
        raise ValueError("必须保留所有锁定素材")
    if canonical("".join(s["text"] for s in result)) != canonical(
        request["narration_text"]
    ):
        raise ValueError("口播原文被改写、遗漏或重复，请按原文完整分配镜头")
    timing = {}
    if request.get("transcript_words"):
        try:
            timing = apply_word_timings(result, request)
        except ApproximateAlignmentError as error:
            apply_proportional_timings(result, request)
            timing = {
                "alignment": "estimated_transcript_mismatch",
                "transcript_similarity": round(error.similarity, 4),
                "timing_warning": "转写与正式文案存在差异，本候选按文案估算时长，请逐镜校对",
            }
    else:
        apply_proportional_timings(result, request)
    if (
        not isinstance(raw.get("style_summary"), str)
        or not raw["style_summary"].strip()
    ):
        raise ValueError("缺少整条视频的统一视觉方案")
    palette = raw.get("palette") or {}
    if not isinstance(palette, dict) or any(
        not isinstance(palette.get(k), str)
        or not re.fullmatch(r"#[0-9A-Fa-f]{6}", palette[k])
        for k in ("background", "text", "accent")
    ):
        raise ValueError("必须提供符合本片视觉要求的十六进制三色 palette")
    return {
        "palette": palette,
        "style_summary": raw["style_summary"],
        "timing_note": str(raw.get("timing_note") or ""),
        "shots": result,
        "duration_seconds": round(sum(s["duration"] for s in result), 3),
        "duration_source": request["duration_source"],
        "alignment": timing.get(
            "alignment",
            "proportional_narration"
            if request["duration_source"] == "uploaded_narration"
            else "planned",
        ),
        "transcript_similarity": timing.get("transcript_similarity"),
        "timing_warning": timing.get("timing_warning", ""),
        "estimated_missing_shot_indexes": timing.get(
            "estimated_missing_shot_indexes", []
        ),
    }


def generate_plan(task: dict, generate: Callable[[str], str]) -> dict:
    request = context(task)
    serialized = json.dumps(request, ensure_ascii=False, sort_keys=True)
    if len(serialized) > 50000:
        raise DomainError(
            "DIRECTOR_INPUT_TOO_LARGE", "文案或素材说明过长，请分为多个项目", 422
        )
    error = ""
    for attempt in range(2):
        response = generate(
            serialized
            + ("\n上次校验失败，请按原文修正完整方案：" + error if error else "")
        ).strip()
        if response.startswith("```") and response.endswith("```"):
            response = "\n".join(response.splitlines()[1:-1])
        try:
            plan = validate_plan(json.loads(response), request)
            return {
                "candidate": plan,
                "revision": task.get("source", {}).get("yingxu", {}).get("revision", 0),
                "input_hash": hashlib.sha256(serialized.encode()).hexdigest(),
            }
        except (ValueError, TypeError, KeyError) as e:
            error = str(e)
    raise DomainError(
        "DIRECTOR_OUTPUT_INVALID",
        "编导方案未通过校验，原文与原分镜保持不变：" + error,
        502,
    )
