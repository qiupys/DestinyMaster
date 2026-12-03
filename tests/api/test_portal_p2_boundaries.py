"""P2 解读/快照/缓存边界：模块装配与上层依赖不得复制或反向引用。"""
from __future__ import annotations

import re
import unittest
from pathlib import Path

import portal_sources

ROOT = Path(__file__).resolve().parents[2]
BUNDLE = portal_sources.bundle(ROOT)
JS = BUNDLE.text
SHELL = next(segment.text for segment in BUNDLE.segments
             if segment.path == "web/portal.js")


def module(name: str) -> str:
    return next((segment.text for segment in BUNDLE.segments
                 if segment.path == "web/portal/" + name), "")


class TestP2ModuleBoundaries(unittest.TestCase):
    def test_modules_loaded_in_dependency_order(self):
        paths = [segment.path for segment in BUNDLE.segments]
        for name in ("storage.js", "reading.js", "snapshot.js"):
            self.assertIn("web/portal/" + name, paths, name + " 未完成迁移或未加载")
        if all("web/portal/" + name in paths
               for name in ("reading.js", "snapshot.js")):
            self.assertLess(paths.index("web/portal/reading.js"),
                            paths.index("web/portal/snapshot.js"))
            self.assertLess(paths.index("web/portal/storage.js"),
                            paths.index("web/portal/reading.js"))

    def test_reading_has_single_lifecycle_owner(self):
        reading = module("reading.js")
        for definition in ("function sessOf(", "function archiveBeforeRepaint(",
                           "function archiveRound(", "function prepareNewQuestion(",
                           "function findAnswered(", "function streamAI(",
                           "function streamToUrl(", "function currentPersons(",
                           "function setPartner(", "function rebindFollows("):
            self.assertIn(definition, reading, "缺少唯一生命周期实现 " + definition)
            self.assertEqual(JS.count(definition), 1,
                             definition + " 不得在两处实现：" + BUNDLE.where(definition))
        self.assertNotRegex(reading, r"\brenderProfile\s*\(")
        for needle in ("requireLogin", "saveStageSnap"):
            self.assertNotRegex(reading, r"(?<!hooks\.)\b" + needle + r"\s*\(",
                                "reading 必须经具名 hook 调用 " + needle)
        self.assertNotIn("pfAuth", reading, "追问鉴权参数不得依赖个人中心闭包")
        self.assertIn("Portal.hooks.saveStageSnap", reading)
        self.assertIn("Portal.hooks.onReadingPersisted", reading)
        self.assertRegex(reading, r'if \(!noRefresh && S\.feature === "profile"\)\s*'
                                  r'Portal\.hooks\.onReadingPersisted\(\);',
                         "个人中心刷新不得越过原有 noRefresh 与当前路由门闩")
    def test_snapshot_keeps_epoch_token_and_ziwei_adapter(self):
        snapshot = module("snapshot.js")
        for needle in ("snap.pageEpoch !== S.pageEpoch", "snap.profileToken !== tokenNow",
                       "removeItem(snapKey(feat))", "Core.restoreFeature",
                       "Portal.stage.restoreOutput", "Portal.reading.rebindFollows"):
            self.assertIn(needle, snapshot, "快照兼容边界缺失 " + needle)
        self.assertNotIn("zwS(", snapshot)
        self.assertNotIn("zwRender(", snapshot)
        self.assertIn("restoreSnapshot(snap.zwState)", snapshot)
        # P4C 起紫微渲染与适配器一并迁入 ziwei.js，入口只做路由；快照层不认识视图实现。
        self.assertIn("restoreSnapshot: function", module("features/ziwei.js"),
                      "紫微适配器须随视图迁入专属模块")
        self.assertNotIn("restoreSnapshot: function", SHELL)

    def test_chart_cache_keys_do_not_move_or_multiply(self):
        storage = module("storage.js")
        self.assertEqual(JS.count("var CHART_CACHE ="), 1)
        for key in ('bazi: "bz-chart-v1"', 'astrology: "as-chart-v1"',
                    'ziwei: "zw-chart-v1"'):
            self.assertIn(key, storage)
        self.assertNotIn("zs-snap-", storage, "命盘缓存清理不得删除会话快照")
        self.assertIn("Portal.storage.clearCharts()", JS)
        # P4C：紫微缓存键读取随视图迁入 ziwei.js，仍取自 storage 唯一来源。
        self.assertIn('Portal.storage.chartKey("ziwei")', module("features/ziwei.js"))
        self.assertNotIn('Portal.storage.chartKey("ziwei")', SHELL)
        self.assertNotIn('var ZW_STORE = "zw-chart-v1"', SHELL)
        self.assertIn("Portal.snapshot.clearAll();", JS)
        self.assertIn("Portal.account.restoreLocal();", SHELL)


if __name__ == "__main__":
    unittest.main(verbosity=2)
