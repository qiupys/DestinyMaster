"""v156 历法切换回归：后端换算端点 + 前端换算/竞态/降级 + 个人中心 selected 字段。"""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

import portal_sources

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server"))

BUNDLE = portal_sources.bundle(ROOT)
JS = BUNDLE.text


def segment(path: str) -> str:
    return next((s.text for s in BUNDLE.segments if s.path == path), "")


class TestCalendarConvertBackend(unittest.TestCase):
    def test_convert_helper_roundtrip(self):
        """lunar_python 双向往返必须一致；不允许前端另造农历算法。"""
        from features.support_routes import convert_calendar

        solar = convert_calendar("solar", 1990, 6, 15)
        self.assertTrue(solar["ok"])
        self.assertEqual((solar["year"], solar["month"], solar["day"]), (1990, 5, 23))
        lunar = convert_calendar("lunar", solar["year"], solar["month"], solar["day"])
        self.assertEqual((lunar["year"], lunar["month"], lunar["day"]), (1990, 6, 15))

    def test_convert_rejects_invalid_input(self):
        from features.support_routes import convert_calendar

        for args in (("solar", 1990, 13, 1), ("lunar", 1990, 0, 1),
                     ("solar", 1990, 6, 31), ("mars", 1990, 6, 15)):
            with self.subTest(args=args):
                result = convert_calendar(*args)
                self.assertFalse(result["ok"])
                self.assertIn("error", result)

    def test_convert_endpoint_registered(self):
        from features.support_routes import router

        paths = {r.path for r in router.routes}
        self.assertIn("/api/calendar/convert", paths)


class TestCalendarConvertFrontend(unittest.TestCase):
    def test_forms_declares_convert_with_guard_and_no_silent_failure(self):
        forms = segment("web/portal/forms.js")
        self.assertIn("/api/calendar/convert", forms)
        self.assertIn("convertCalendar", forms)
        # 竞态门闩与降级留痕必须存在，禁止静默吞错
        self.assertIn("calSeq", forms)
        self.assertIn('warn("calendar.convert"', forms)
        self.assertNotIn("catch(function () {})", forms)
        self.assertNotIn("catch (e) {}", forms)

    def test_profile_reset_keeps_selected_field(self):
        """老版 reading '390' 缺陷：resetProfileView 漏 selected 导致 pfState.selected[390] 崩溃。"""
        profile = segment("web/portal/profile.js")
        self.assertIn("Portal.hooks.resetProfileView = function ()", profile)
        reset = profile.split("Portal.hooks.resetProfileView = function ()", 1)[1]
        self.assertIn("selected: {}", reset, "reset 必须补 selected 字段，防老版 reading '390' 回归")
        self.assertIn("batchMode: false", reset)
