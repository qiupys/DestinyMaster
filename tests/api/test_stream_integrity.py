"""P0 结果完整性回归：完成状态、失败缓存隔离、紫微目标运限与鉴权顺序。

先于实现编写。当前基线的预期失败：
- answer_events 没有 completed 事件、persist 没有 status；
- history.save 不接受 completion_status；
- calc_ziwei 在目标运限缺失时继续；
- deduce 在鉴权前执行计算。
"""
from __future__ import annotations

import asyncio
import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "server"))

import ai
import deduce
import history
import profile as profile_store
from features import calculations, common, feature_routes

from testkit import ApiTestCase, parse_sse


class TestAnswerEventsCompletion(unittest.IsolatedAsyncioTestCase):
    async def test_success_requires_completed_event(self):
        async def stream(_prompt):
            yield {"type": "delta", "text": "第一段"}
            yield {"type": "delta", "text": "第二段"}
            yield {"type": "completed", "status": "completed"}

        saved = []

        def persist(text, completion_status="completed"):
            saved.append((text, completion_status))
            return 101

        with patch.object(common.ai, "stream_completion_events", new=stream):
            frames = [frame async for frame in common.answer_events("prompt", persist)]
        events = parse_sse("".join(frames))

        answer = "".join(e.get("delta", "") for e in events)
        self.assertTrue(answer.startswith("第一段第二段"), answer)
        self.assertIn(ai.DISCLAIMER, answer)
        self.assertTrue(any(e.get("completed") is True and e.get("status") == "completed" for e in events), events)
        self.assertEqual(saved[0][1], "completed")
        self.assertEqual(events[-1], {"done": True})

    async def test_failure_is_not_persisted_as_success_or_cacheable(self):
        async def stream(_prompt):
            yield {"type": "delta", "text": "尚未完成的内容"}
            yield {"type": "failed", "status": "failed", "error": "模型上游失败，请重试"}

        saved = []

        def persist(text, completion_status="completed"):
            saved.append((text, completion_status))
            return 102

        with patch.object(common.ai, "stream_completion_events", new=stream):
            frames = [frame async for frame in common.answer_events("prompt", persist)]
        events = parse_sse("".join(frames))

        self.assertTrue(any(e.get("completed") is False for e in events), events)
        self.assertTrue(any("模型上游失败" in (e.get("error") or "") for e in events), events)
        self.assertNotIn("模型上游失败", "".join(e.get("delta", "") for e in events),
                         "错误必须走独立事件，不能伪装成正文")
        self.assertEqual(saved, [("尚未完成的内容", "partial")])


    async def test_empty_success_event_is_not_cacheable(self):
        async def stream(_prompt):
            yield {"type": "completed", "status": "completed"}

        saved = []
        with patch.object(common.ai, "stream_completion_events", new=stream):
            frames = [frame async for frame in common.answer_events(
                "prompt", lambda text, completion_status="completed": saved.append(
                    (text, completion_status)) or 103)]
        events = parse_sse("".join(frames))
        self.assertTrue(any(e.get("completed") is False for e in events), events)
        self.assertEqual(saved, [], "成功事件但正文为空也不能落盘或进入缓存")


class TestCLIStreamClassification(unittest.IsolatedAsyncioTestCase):
    class FakeTransport:
        def __init__(self):
            self.closed = False

        def is_closing(self):
            return self.closed

        def close(self):
            self.closed = True

    class FakeProc:
        def __init__(self, lines, returncode=0):
            self._lines = [line.encode("utf-8") + b"\n" for line in lines]
            self.stdout = self
            self.returncode = returncode
            self.killed = False
            self.waited = False
            self._transport = TestCLIStreamClassification.FakeTransport()

        async def readline(self):
            return self._lines.pop(0) if self._lines else b""

        def kill(self):
            self.killed = True
            self.returncode = -9

        async def wait(self):
            self.waited = True
            return self.returncode

    async def _events(self, lines):
        proc = self.FakeProc(lines)
        with patch.object(deduce.asyncio, "create_subprocess_exec", new=AsyncMock(return_value=proc)):
            return [event async for event in deduce.stream_deduce_events("prompt")]

    async def test_success_result_is_completed(self):
        events = await self._events([
            json.dumps({"type": "stream_event", "event": {
                "type": "content_block_delta", "delta": {"type": "text_delta", "text": "正文"}}}),
            json.dumps({"type": "result", "subtype": "success"}),
        ])
        self.assertEqual(events[0], {"type": "delta", "text": "正文"})
        self.assertEqual(events[-1]["type"], "completed")

    async def test_error_result_is_failure_not_delta(self):
        events = await self._events([
            json.dumps({"type": "result", "subtype": "error", "errors": ["upstream failed"]}),
        ])
        self.assertFalse(any(e["type"] == "delta" for e in events), events)
        self.assertEqual(events[-1]["type"], "failed")
        self.assertIn("upstream failed", events[-1]["error"])

    async def test_eof_without_success_result_is_failure(self):
        events = await self._events([
            json.dumps({"type": "stream_event", "event": {
                "type": "content_block_delta", "delta": {"type": "text_delta", "text": "半句"}}}),
        ])
        self.assertEqual(events[-1]["type"], "failed", "EOF 不是完成信号")
        self.assertNotIn("错误", events[-1].get("error", ""))

    async def test_incomplete_stream_closes_process_transport(self):
        proc = self.FakeProc([])
        with patch.object(deduce.asyncio, "create_subprocess_exec",
                          new=AsyncMock(return_value=proc)):
            events = [event async for event in deduce.stream_deduce_events("prompt")]
        self.assertEqual(events[-1]["type"], "failed")
        self.assertTrue(proc.waited, "流结束未等待子进程退出")
        self.assertTrue(proc._transport.closed, "流结束未关闭进程 stdout transport")

    async def test_legacy_stream_adapter_raises_on_failure(self):
        async def failed_stream(_prompt, timeout=300.0):
            yield "半句"
            raise deduce.AIStreamError("推演超时，已中断，请重试")

        # stream_answer 消费 stream_deduce 字符串流；必须 mock 它本身，
        # 不能只 mock stream_completion_events（否则会真实启动 CLI 子进程）。
        with patch.object(ai, "stream_deduce", new=failed_stream):
            with self.assertRaises(ai.AIStreamError):
                _ = [part async for part in ai.stream_answer("prompt")]


class TestHistoryCompletionGate(ApiTestCase):
    def test_only_completed_answer_is_cacheable(self):
        pid, _token = self.new_user()
        key = "completion|partial"

        history.save(pid, "bazi", "q", "半截答案", {"fact": "x"}, key,
                     completion_status="partial")
        self.assertIsNone(history.find_cached_entry(pid, "bazi", key),
                          "partial 不得被同题回放")

        history.save(pid, "bazi", "q", "完整答案", {"fact": "x"}, key,
                     completion_status="completed")
        hit = history.find_cached_entry(pid, "bazi", key)
        self.assertIsNotNone(hit)
        self.assertEqual(hit[1], "完整答案")


class TestZiweiTargetFailClosed(unittest.TestCase):
    def test_requested_target_without_horoscope_raises(self):
        params = {
            "year": 1990, "month": 6, "day": 15, "hour": 10,
            "gender": "男", "calendar": "solar",
            "question": "只看 2027 年 5 月的事业发展",
        }
        with patch("chart.get_chart", return_value={"mock": "chart"}), \
             patch("chart.horoscope_for", return_value=None):
            with self.assertRaisesRegex(ValueError, "目标.*运限"):
                calculations.calc_ziwei(params)

    def test_no_target_still_builds_natal_payload(self):
        params = {
            "year": 1990, "month": 6, "day": 15, "hour": 10,
            "gender": "男", "calendar": "solar", "question": "我的性格如何",
        }
        fake = {"digest": "命盘", "target": "", "rag_query": "", "rag_extra": []}
        with patch("chart.get_chart", return_value={"mock": "chart"}), \
             patch("ai.prepare_ziwei", return_value=fake):
            payload = calculations.calc_ziwei(params)
        self.assertIsNone(payload["target_year"])
        self.assertIsNone(payload["target_month"])
        self.assertEqual(payload["fact"], "命盘")


class TestHistoryCompletionMigration(unittest.TestCase):
    def test_legacy_library_preserves_valid_and_invalidates_old_error(self):
        tmp = tempfile.TemporaryDirectory()
        db_path = Path(tmp.name) / "legacy.db"
        raw = sqlite3.connect(db_path)
        raw.execute(
            "CREATE TABLE feature_history ("
            "id INTEGER PRIMARY KEY AUTOINCREMENT, profile_id INTEGER NOT NULL, "
            "feature TEXT NOT NULL, ts TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, "
            "payload TEXT NOT NULL DEFAULT '{}', dedupe_key TEXT, parent_id INTEGER)"
        )
        raw.executemany(
            "INSERT INTO feature_history(profile_id,feature,ts,question,answer,payload,dedupe_key) "
            "VALUES(7,'bazi','now','q',?,'{}',?)",
            [("可复用旧答案", "valid"), ("[推演超时，已中断]", "bad")],
        )
        raw.commit()
        raw.close()

        old_path, old_conn = profile_store.DB_PATH, profile_store._conn
        if old_conn:
            old_conn.close()
            profile_store._conn = None
        try:
            profile_store.DB_PATH = db_path
            profile_store._conn = None
            history._ensure_table()
            self.assertEqual(history.find_cached_entry(7, "bazi", "valid")[1], "可复用旧答案")
            self.assertIsNone(history.find_cached_entry(7, "bazi", "bad"),
                              "已识别的旧失败标语不得继续回放")
        finally:
            if profile_store._conn:
                profile_store._conn.close()
            profile_store.DB_PATH = old_path
            profile_store._conn = old_conn
            tmp.cleanup()


class TestZiweiTargetRoute(ApiTestCase):
    def test_api_rejects_missing_target_horoscope_without_prompt(self):
        pid, token = self.new_user()
        prompt_count = len(self.ai_mock.prompts)
        params = {
            "year": 1990, "month": 6, "day": 15, "hour": 10,
            "gender": "男", "calendar": "solar",
            "q": "只看 2027 年 5 月的事业发展", **self.auth_params(pid, token),
        }
        with patch("chart.get_chart",
                   side_effect=lambda payload, include_horoscope=True: {
                       "mock": "chart", "birth": payload}), \
             patch("chart.horoscope_point_async", new=AsyncMock(return_value=None)), \
             patch("chart.horoscope_for_async", new=AsyncMock(return_value=None)):
            resp = self.client.get("/api/ziwei/deduce", params=params)
        body = resp.json()
        self.assertFalse(body.get("ok"), body)
        self.assertIn("运限", body.get("error", ""))
        self.assertEqual(len(self.ai_mock.prompts), prompt_count, "缺运限不能调用模型")


class TestAuthBeforeCompute(ApiTestCase):
    def test_unauthenticated_deduce_never_computes(self):
        with patch.object(feature_routes, "_compute") as compute:
            resp = self.client.get("/api/bazi/deduce", params={"q": "未登录不应计算"})
        body = resp.json()
        self.assertFalse(body.get("ok"), body)
        self.assertIn("登录", body.get("error", ""))
        compute.assert_not_called()


if __name__ == "__main__":
    unittest.main()
