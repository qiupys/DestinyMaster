"""紫微 Node 运限异步封装与事件循环可响应性回归。"""
from __future__ import annotations

import asyncio
import json
import os
import stat
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server"))

import chart  # noqa: E402
from features import calculations, feature_routes  # noqa: E402

FAKE_HORO = {
    "mode": "--year",
    "date": "2026-12-02",
    "lichun": {"start": "2027-02-04", "end": "2028-02-03"},
    "decadal": {"range": {"ages": [36, 45], "solarRange": [2025, 2034], "ageType": "虚岁"}},
    "yearly": {"heavenlyStem": "丁", "earthlyBranch": "未"},
    "yearlyTail": {"heavenlyStem": "丙", "earthlyBranch": "午"},
}


def _fake_node(path: Path, delay: float) -> None:
    payload = json.dumps(FAKE_HORO, ensure_ascii=False)
    path.write_text(
        "#!/usr/bin/env python3\n"
        "import json, time\n"
        f"time.sleep({delay})\n"
        f"print({payload!r})\n",
        encoding="utf-8",
    )
    path.chmod(path.stat().st_mode | stat.S_IXUSR)


class TestAsyncHoroscope(unittest.IsolatedAsyncioTestCase):
    async def test_slow_point_horoscope_does_not_block_event_loop(self):
        with tempfile.TemporaryDirectory() as tmp:
            node = Path(tmp) / "fake-node"
            _fake_node(node, 0.30)
            ticks: list[float] = []

            async def ticker():
                for _ in range(10):
                    await asyncio.sleep(0.03)
                    ticks.append(time.monotonic())

            async def point_horoscope():
                # 旧代码只有同步实现且会在事件循环中阻塞；新实现必须走 async 进程封装。
                async_impl = getattr(chart, "get_horoscope_async", None)
                if async_impl is not None:
                    return await async_impl("1990-6-15", 5, "男", True, "2027")
                return chart._get_horoscope("1990-6-15", 5, "男", True, "2027")

            with mock.patch.object(chart, "NODE", str(node)):
                started = time.monotonic()
                _, result = await asyncio.gather(ticker(), point_horoscope())
            elapsed = time.monotonic() - started
            self.assertIsNotNone(result)
            self.assertEqual(result["yearly"]["heavenlyStem"], "丁")
            self.assertGreaterEqual(len(ticks), 5)
            gaps = [later - earlier for earlier, later in zip(ticks, ticks[1:])]
            self.assertLess(max(gaps), 0.20,
                            "等待 Node 期间事件循环被阻塞，SSE 心跳/其它请求会被拖延")
            self.assertGreater(elapsed, 0.25)

    async def test_slow_year_horoscope_returns_normalized_payload(self):
        with tempfile.TemporaryDirectory() as tmp:
            node = Path(tmp) / "fake-node"
            _fake_node(node, 0.05)
            birth = {"date": "1990-6-15", "timeIndex": 5, "gender": "男", "fixLeap": True}
            with mock.patch.object(chart, "NODE", str(node)):
                result = await chart.horoscope_for_async({"birth": birth}, 2027)
            self.assertEqual(result["lichun"]["start"], "2027-02-04")
            self.assertEqual(result["decadal"]["range"]["ages"], [36, 45])
            self.assertEqual(result["yearly"]["earthlyBranch"], "未")

    async def test_timeout_kills_slow_node_and_returns_none(self):
        self.assertTrue(hasattr(chart, "get_horoscope_async"), "缺少带超时关闭的异步 Node 运限入口")
        with tempfile.TemporaryDirectory() as tmp:
            node = Path(tmp) / "fake-node"
            _fake_node(node, 0.50)
            with mock.patch.object(chart, "NODE", str(node)):
                started = time.monotonic()
                result = await chart.get_horoscope_async(
                    "1990-6-15", 5, "男", True, "2027", timeout=0.08)
            self.assertIsNone(result)
            self.assertLess(time.monotonic() - started, 0.45)

    async def test_async_calc_uses_async_horoscope_and_preserves_failure_contract(self):
        self.assertTrue(hasattr(calculations, "calc_ziwei_async"), "缺少紫微异步确定性计算入口")
        birth_chart = {
            "birth": {"date": "1990-6-15", "timeIndex": 5, "gender": "男", "fixLeap": True},
            "palaces": [],
        }
        prepared = {
            "digest": "十二宫静态事实", "target": "目标流年事实",
            "rag_query": "紫微 流年", "rag_extra": ["十四主星"],
        }
        params = {
            "year": 1990, "month": 6, "day": 15, "hour": 10, "gender": "男",
            "calendar": "solar", "question": "2027 年事业如何",
        }
        with mock.patch.object(chart, "get_chart", return_value=birth_chart), \
             mock.patch.object(chart, "horoscope_point_async",
                               new=mock.AsyncMock(return_value={})), \
             mock.patch.object(chart, "horoscope_for_async",
                               new=mock.AsyncMock(return_value={"yearly": {"heavenlyStem": "丁"}})), \
             mock.patch("ai.prepare_ziwei", return_value=prepared):
            payload = await calculations.calc_ziwei_async(params)
        self.assertEqual(payload["target_year"], 2027)
        self.assertEqual(payload["fact"], "十二宫静态事实\n目标流年事实")

        with mock.patch.object(chart, "get_chart", return_value=birth_chart), \
             mock.patch.object(chart, "horoscope_point_async",
                               new=mock.AsyncMock(return_value={})), \
             mock.patch.object(chart, "horoscope_for_async",
                               new=mock.AsyncMock(return_value=None)):
            with self.assertRaisesRegex(ValueError, "目标流年/流月运限计算失败"):
                await calculations.calc_ziwei_async(params)

    async def test_compute_awaits_async_function_without_threading_pythonmonkey(self):
        async def async_compute(params):
            await asyncio.sleep(0.01)
            return {"ok": True, "fact": "异步计算完成"}

        payload = await feature_routes._compute("ziwei", async_compute, {})
        self.assertEqual(payload["fact"], "异步计算完成")
        self.assertEqual(payload["feature"], "ziwei")


if __name__ == "__main__":
    unittest.main()
