#!/usr/bin/env python3
import copy
import json
import unittest
from unittest.mock import Mock, patch

from content_workbench.domain.errors import DomainError
from content_workbench.media.yingxu_director import (
    ApproximateAlignmentError,
    context,
    generate_plan,
    narration,
    validate_plan,
)


class DirectorCase(unittest.TestCase):
    def setUp(self):
        self.task = {
            "content_id": "test",
            "title": "任务",
            "source": {
                "yingxu": {
                    "revision": 3,
                    "snapshot": {
                        "manuscript": {
                            "title": "换轨",
                            "text": "S01｜开头\n学习会暂时变慢。\n\nS02｜解释\n因为旧习惯正在重建。",
                        },
                        "rhythm": "旁白驱动",
                        "voiceFileId": 12,
                        "scene": "知识卡片",
                        "effectPrompt": "黑白线条和橙色强调",
                        "shots": [],
                    },
                }
            },
            "files": [{"id": 12, "media_info": {"duration_seconds": 146.822}}],
        }
        self.plan = {
            "palette": {
                "background": "#111111",
                "text": "#EEEEEE",
                "accent": "#FF9900",
            },
            "style_summary": "线条与信息层级",
            "timing_note": "两段递进",
            "shots": [
                {
                    "title": "开头",
                    "label": "钩子",
                    "text": "学习会暂时变慢。",
                    "purpose": "提出矛盾",
                    "desc": "速度曲线下降",
                    "motion": "曲线从左绘制到右",
                    "emphasis": "变慢",
                    "sound_effect": "",
                    "duration": 3,
                    "source": "Remotion 代码",
                    "locked_index": None,
                },
                {
                    "title": "解释",
                    "label": "原因",
                    "text": "因为旧习惯正在重建。",
                    "purpose": "解释变化",
                    "desc": "旧线路淡出、新线路连通",
                    "motion": "旧线逐段退场，新线接续",
                    "emphasis": "重建",
                    "sound_effect": "",
                    "duration": 7,
                    "source": "Remotion 代码",
                    "locked_index": None,
                },
            ],
        }

    def test_whole_document_and_real_voice_define_plan_without_mutating_task(self):
        original = copy.deepcopy(self.task)
        generate = Mock(return_value=json.dumps(self.plan, ensure_ascii=False))
        result = generate_plan(self.task, generate)
        request = json.loads(generate.call_args[0][0])
        self.assertEqual(
            request["narration_text"], "学习会暂时变慢。\n\n因为旧习惯正在重建。"
        )
        self.assertEqual(request["brief"]["effectPrompt"], "黑白线条和橙色强调")
        self.assertEqual(result["candidate"]["duration_seconds"], 146.822)
        self.assertEqual(len(result["candidate"]["shots"]), 2)
        self.assertEqual(self.task, original)

    def test_omitted_or_rewritten_narration_rejected_preserves_old_plan(self):
        self.plan["shots"][0]["text"] = "模型擅自改稿"
        generate = Mock(return_value=json.dumps(self.plan, ensure_ascii=False))
        with self.assertRaises(DomainError):
            generate_plan(self.task, generate)
        self.assertEqual(generate.call_count, 2)
        self.assertEqual(self.task["source"]["yingxu"]["snapshot"]["shots"], [])

    def test_locked_media_must_be_retained_and_cannot_be_replaced_by_fabricated_id(
        self,
    ):
        original = {
            **self.plan["shots"][0],
            "locked": True,
            "fileId": 42,
            "actualDuration": 12,
            "duration": 12,
            "source": "人工上传",
        }
        self.task["source"]["yingxu"]["snapshot"]["shots"] = [original]
        request = context(self.task)
        with self.assertRaises(ValueError):
            validate_plan(self.plan, request)
        self.plan["shots"][0].update(locked_index=0, fileId=999, source="AI 视频")
        result = validate_plan(self.plan, request)
        self.assertEqual(result["shots"][0]["fileId"], 42)
        self.assertEqual(result["shots"][0]["source"], "人工上传")
        self.assertEqual(result["shots"][0]["duration"], 12)

    def test_word_transcript_defines_real_shot_boundaries_and_preserves_pauses(self):
        snapshot = self.task["source"]["yingxu"]["snapshot"]
        snapshot["transcript"] = {
            "words": [
                {"text": "学习", "start": 0.2, "end": 0.5},
                {"text": "会暂时变慢。", "start": 0.5, "end": 1.4},
                {"text": "因为", "start": 2.0, "end": 2.3},
                {"text": "旧习惯正在重建。", "start": 2.3, "end": 3.4},
            ]
        }
        self.task["files"][0]["media_info"]["duration_seconds"] = 4.0
        request = context(self.task)
        result = validate_plan(self.plan, request)
        first, second = result["shots"]
        self.assertEqual(request["transcript_words"][0]["text"], "学习")
        self.assertEqual(
            (first["start_seconds"], first["end_seconds"], first["duration"]),
            (0, 2.0, 2.0),
        )
        self.assertEqual(
            (first["word_start_seconds"], first["word_end_seconds"]), (0.2, 1.4)
        )
        self.assertEqual(
            (second["start_seconds"], second["end_seconds"], second["duration"]),
            (2.0, 4.0, 2.0),
        )
        self.assertEqual(result["alignment"], "word_transcript")
        self.assertEqual(result["duration_seconds"], 4.0)

    def test_zero_duration_word_is_kept_for_text_alignment_without_blocking_plan(self):
        snapshot = self.task["source"]["yingxu"]["snapshot"]
        snapshot["transcript"] = {
            "words": [
                {"text": "学习", "start": 0.0, "end": 0.42},
                {"text": "会", "start": 0.42, "end": 0.42},
                {"text": "暂时变慢。", "start": 0.42, "end": 1.4},
                {"text": "因为", "start": 2.0, "end": 2.3},
                {"text": "旧习惯正在重建。", "start": 2.3, "end": 3.4},
            ]
        }
        self.plan["shots"][0]["text"] = "学习会暂时变慢。"
        self.task["files"][0]["media_info"]["duration_seconds"] = 4.0
        request = context(self.task)
        result = validate_plan(self.plan, request)
        self.assertEqual(request["transcript_words"][1]["text"], "会")
        self.assertEqual(result["shots"][0]["word_start_seconds"], 0.0)
        self.assertEqual(result["shots"][0]["word_end_seconds"], 1.4)
        self.assertEqual(result["shots"][1]["start_seconds"], 2.0)
        snapshot["transcript"]["words"][1]["end"] = 0.41
        with self.assertRaises(DomainError):
            context(self.task)

    def test_approximate_transcript_alignment_is_marked_and_preserves_real_times(self):
        snapshot = self.task["source"]["yingxu"]["snapshot"]
        snapshot["transcript"] = {
            "words": [
                {"text": "学习", "start": 0.2, "end": 0.5},
                {"text": "会暂时边慢。", "start": 0.5, "end": 1.4},
                {"text": "因为", "start": 2.0, "end": 2.3},
                {"text": "旧习惯正在重建。", "start": 2.3, "end": 3.4},
            ]
        }
        self.task["files"][0]["media_info"]["duration_seconds"] = 4.0
        result = validate_plan(self.plan, context(self.task))
        self.assertEqual(result["alignment"], "word_transcript_approximate")
        self.assertGreater(result["transcript_similarity"], 0.9)
        self.assertEqual(result["shots"][0]["word_start_seconds"], 0.2)
        self.assertEqual(result["shots"][0]["word_end_seconds"], 1.4)
        self.assertEqual(result["shots"][1]["start_seconds"], 2.0)

    def test_failed_approximate_alignment_returns_honest_estimated_candidate(self):
        snapshot = self.task["source"]["yingxu"]["snapshot"]
        snapshot["transcript"] = {
            "words": [
                {"text": "学习", "start": 0.2, "end": 0.5},
                {"text": "会暂时边慢。", "start": 0.5, "end": 1.4},
                {"text": "因为", "start": 2.0, "end": 2.3},
                {"text": "旧习惯正在重建。", "start": 2.3, "end": 3.4},
            ]
        }
        with patch(
            "content_workbench.media.yingxu_director.apply_word_timings",
            side_effect=ApproximateAlignmentError(0.7563),
        ):
            result = validate_plan(self.plan, context(self.task))
        self.assertEqual(result["alignment"], "estimated_transcript_mismatch")
        self.assertEqual(result["transcript_similarity"], 0.7563)
        self.assertIn("估算", result["timing_warning"])
        self.assertEqual(result["duration_seconds"], 146.822)
        self.assertTrue(all(shot["duration"] > 0 for shot in result["shots"]))
        first, second = result["shots"]
        self.assertEqual(
            (first["start_seconds"], first["end_seconds"]), (0.0, first["duration"])
        )
        self.assertEqual(second["start_seconds"], first["end_seconds"])
        self.assertEqual(second["end_seconds"], 146.822)

    def test_word_transcript_mismatch_is_rejected_instead_of_estimating(self):
        snapshot = self.task["source"]["yingxu"]["snapshot"]
        snapshot["transcript"] = {
            "words": [{"text": "识别结果不一致", "start": 0, "end": 1}]
        }
        with self.assertRaises(ValueError):
            validate_plan(self.plan, context(self.task))

    def test_no_voice_is_allowed_with_honest_estimated_duration(self):
        self.task["files"] = []
        request = context(self.task)
        result = validate_plan(self.plan, request)
        self.assertEqual(result["duration_source"], "estimated_narration")

    def test_section_headers_do_not_become_spoken_copy(self):
        self.assertEqual(
            narration("S01｜引子\n正文\n\nS02｜结尾\n结束"), "正文\n\n结束"
        )
