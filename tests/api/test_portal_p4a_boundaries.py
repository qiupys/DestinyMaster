"""P4A 首批页面模块与单一 registry 边界。"""
from __future__ import annotations

import unittest
from pathlib import Path

import portal_sources

ROOT = Path(__file__).resolve().parents[2]
BUNDLE = portal_sources.bundle(ROOT)
JS = BUNDLE.text


def module(name: str) -> str:
    return next((segment.text for segment in BUNDLE.segments
                 if segment.path == "web/portal/" + name), "")


class TestP4APageModules(unittest.TestCase):
    def test_home_and_divination_register_once(self):
        for name, feature, renderer in (("home.js", "home", "renderHome"),
                ("features/liuyao.js", "liuyao", "renderLiuyao"),
                ("features/qimen.js", "qimen", "renderQimen")):
            source = module(name)
            needle = "Portal.features." + feature + " ="
            self.assertIn(needle, source)
            self.assertEqual(JS.count("function " + renderer + "("), 1)
            self.assertIn("throw new Error(", source)
        self.assertEqual(JS.count("function toolHero("), 1)
        self.assertEqual(JS.count("function aboutDetails("), 1)

    def test_board_projectors_move_with_their_views(self):
        for name, feature in (("features/liuyao.js", "liuyao"),
                              ("features/qimen.js", "qimen")):
            source = module(name)
            self.assertIn('Portal.board.register("' + feature + '"', source)
            self.assertEqual(source.count("Portal.features." + feature + " ="), 1,
                             feature + " 只能有一次页面描述符声明")

    def test_admin_isolated_state_and_bindings(self):
        admin = module("admin.js")
        for needle in ("var adminKey", "function openAdmin(", "Portal.admin =", "#p-admin-link"):
            self.assertIn(needle, admin)
        self.assertNotIn("function openAdmin(", JS.replace(admin, "", 1))
        self.assertEqual(JS.count("function openAdmin("), 1)
        self.assertIn("x-admin-key", admin)


if __name__ == "__main__":
    unittest.main(verbosity=2)
