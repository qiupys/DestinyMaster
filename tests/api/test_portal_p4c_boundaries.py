"""P4C 剩余页面模块、描述符路由与 hook 单一所有权。"""
from __future__ import annotations

import unittest

import portal_sources

BUNDLE = portal_sources.bundle()
JS = BUNDLE.text
SHELL = next((segment.text for segment in BUNDLE.segments
              if segment.path == "web/portal.js"), "")


def module(name: str) -> str:
    return next((segment.text for segment in BUNDLE.segments
                 if segment.path == "web/portal/" + name), "")


ROUTES = (
    "home", "bazi", "meihua", "tarot", "liuyao", "qimen", "astrology",
    "huangli", "huangli_pair", "ziwei", "bazi_marriage", "ziwei_marriage",
    "astrology_marriage", "profile",
)
PAGES = (
    ("features/huangli.js", "renderHuangli", "huangli"),
    ("features/marriage.js", "renderMarriage", "bazi_marriage"),
    ("features/ziwei.js", "renderZiweiEntry", "ziwei"),
    ("profile.js", "renderProfile", "profile"),
)


class TestP4CRemainingPages(unittest.TestCase):
    def test_all_modules_own_their_pages_and_private_state(self):
        for path, renderer, route in PAGES:
            with self.subTest(path=path):
                source = module(path)
                self.assertIn("throw new Error(", source)
                self.assertIn("function " + renderer + "(", source)
                self.assertEqual(JS.count("function " + renderer + "("), 1)
                self.assertNotIn("function " + renderer + "(", SHELL)
                self.assertEqual(source.count("Portal.features." + route + " ="), 1)
        huangli = module("features/huangli.js")
        self.assertIn("var hlApplyMode = null", huangli)
        self.assertIn("stageFeature: \"huangli\"", huangli)
        self.assertIn("onRoute:", huangli)
        marriage = module("features/marriage.js")
        for symbol in ("function renderPairResult(", "function titleForPair(",
                       "function renderBaziMarriage(", "function renderZiweiMarriage(",
                       "function renderAstrologyMarriage("):
            self.assertEqual(JS.count(symbol), 1)
            self.assertIn(symbol, marriage)
        ziwei = module("features/ziwei.js")
        for symbol in ("function zwS(", "function zwRender(",
                       "restoreSnapshot: function", "questionSelector: function"):
            self.assertIn(symbol, ziwei)
            self.assertEqual(JS.count(symbol), 1)
        profile = module("profile.js")
        self.assertIn("var pfState =", profile)
        self.assertIn("Portal.hooks.onReadingPersisted =", profile)
        self.assertIn("Portal.hooks.resetProfileView =", profile)

    def test_all_navigation_descriptors_register_once(self):
        for route in ROUTES:
            with self.subTest(route=route):
                self.assertEqual(JS.count("Portal.features." + route + " ="), 1,
                                 route + " 页面描述符必须恰好一次：" + BUNDLE.where(
                                     "Portal.features." + route + " ="))

    def test_router_is_descriptor_only_and_hooks_are_single_owner(self):
        for forbidden in ("function renderHuangli(", "function renderZiweiEntry(",
                          "function renderMarriage(", "function renderProfile(",
                          "var hlApplyMode = null", "var pfState =",
                          "Portal.features.ziwei =", "Portal.hooks.onReadingPersisted =",
                          "Portal.hooks.resetProfileView =", "bazi_marriage: renderBaziMarriage"):
            self.assertNotIn(forbidden, SHELL, "入口不得残留：" + forbidden)
        for needle in ("Portal.features[feat]", "route.stageFeature", "route.onRoute",
                       "Portal.hooks.rerenderCurrentPage =", "Portal.hooks.closeNavigation =",
                       "Portal.features.profile.render()"):
            self.assertIn(needle, SHELL, "描述符路由收口缺少：" + needle)
        for hook in ("onReadingPersisted", "resetProfileView", "rerenderCurrentPage", "closeNavigation"):
            self.assertEqual(JS.count("Portal.hooks." + hook + " = "), 1,
                             hook + " 必须恰好注册一次：" + BUNDLE.where("Portal.hooks." + hook + " = "))
        snapshot = module("snapshot.js")
        self.assertNotIn("zwS(", snapshot)
        self.assertNotIn("zwRender(", snapshot)
        self.assertIn("restoreSnapshot(snap.zwState)", snapshot)


if __name__ == "__main__":
    unittest.main(verbosity=2)
