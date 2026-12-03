"""P4B 四功能模块、投影注册时机与入口边界。"""
from __future__ import annotations

import unittest

import portal_sources

BUNDLE = portal_sources.bundle()
JS = BUNDLE.text


def module(name: str) -> str:
    return next((segment.text for segment in BUNDLE.segments
                 if segment.path == "web/portal/" + name), "")


SHELL = next((segment.text for segment in BUNDLE.segments
             if segment.path == "web/portal.js"), "")
PAGES = (("bazi", "renderBazi"), ("meihua", "renderMeihua"),
         ("tarot", "renderTarot"), ("astrology", "renderAstrology"))
PROJECTORS = ("bazi", "ziwei", "meihua", "liuyao", "qimen", "tarot",
              "astrology", "huangli", "huangli_pair", "bazi_marriage",
              "ziwei_marriage", "astrology_marriage")


class TestP4BFeatureModules(unittest.TestCase):
    def test_feature_modules_own_their_renderers_and_helpers(self):
        for feature, renderer in PAGES:
            with self.subTest(feature=feature):
                source = module("features/" + feature + ".js")
                self.assertIn("throw new Error(", source, feature + " 必须缺依赖 fail-closed")
                self.assertEqual(source.count("Portal.features." + feature + " ="), 1)
                self.assertIn("render: " + renderer, source)
                self.assertEqual(JS.count("function " + renderer + "("), 1)
                self.assertNotIn("function " + renderer + "(", SHELL)
                self.assertNotIn(feature + ": " + renderer + ",", SHELL)
        self.assertEqual(JS.count("function bzAnalysisHTML("), 1)
        self.assertEqual(JS.count("var SIGN_SYM ="), 1)
        self.assertEqual(JS.count("function signSym("), 1)

    def test_board_closures_move_and_projectors_are_eager(self):
        for feature, helpers in (("meihua", ("guaCard", "mhBoardView")),
                                 ("tarot", ("showCards", "trBoardView"))):
            source = module("features/" + feature + ".js")
            self.assertEqual(source.count('Portal.board.register("' + feature + '"'), 1)
            for helper in helpers:
                self.assertEqual(JS.count("function " + helper + "("), 1)
                self.assertIn("function " + helper + "(", source)
            self.assertNotIn('Portal.board.register("' + feature + '"', SHELL)
        self.assertEqual(JS.count("Portal.board.register("), 4)
        for feature in PROJECTORS:
            with self.subTest(feature=feature):
                self.assertTrue('Portal.board.register("' + feature + '"' in JS or
                                "BOARD_VIEWS." + feature + " =" in JS)

    def test_late_pages_migrated_to_own_modules(self):
        # P4C 起原"未迁移、留在 SHELL"的四组页面迁入专属模块；唯一性断言强度不减。
        owners = {
            "renderHuangli": "features/huangli.js",
            "renderZiweiEntry": "features/ziwei.js",
            "renderMarriage": "features/marriage.js",
            "renderProfile": "profile.js",
            "zwRender": "features/ziwei.js",
        }
        for symbol, path in owners.items():
            self.assertIn("function " + symbol + "(", module(path))
            self.assertNotIn("function " + symbol + "(", SHELL)
            self.assertEqual(JS.count("function " + symbol + "("), 1)
        self.assertIn("var hlApplyMode = null", module("features/huangli.js"))
        self.assertNotIn("var hlApplyMode = null", SHELL)


if __name__ == "__main__":
    unittest.main(verbosity=2)
