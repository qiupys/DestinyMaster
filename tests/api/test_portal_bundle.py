"""portal.js 拆分的装载与 bundle 唯一性护栏。

渐进拆包按 web/portal/**/*.js 的固定顺序读取已迁移模块，
未来阶段未创建的模块不作为缺件；HTML 引用了不存在文件则立即失败。任何「加了文件没加载」「入口不在最后」
「关键生命周期出现两份」「12 个 projector 漏注册/重复注册」都会在这里失败。

运行：PYTHONPATH=server:. .venv-dev/bin/python -m unittest discover -s tests/api -p 'test_*.py'
"""
from __future__ import annotations

import re
import tempfile
import unittest
from collections import Counter
from pathlib import Path

import portal_sources

ROOT = Path(__file__).resolve().parents[2]
HTML = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
BUNDLE = portal_sources.bundle(ROOT)
JS = BUNDLE.text


class TestPortalBundleLoading(unittest.TestCase):
    def test_index_scripts_match_bundle_files_exactly(self):
        scripts = [(path, version) for path, version in portal_sources.script_paths(HTML)
                   if path == "/portal.js" or path.startswith("/portal/")]
        expected = ["/" + rel[len("web/"):] for rel in portal_sources.relative_paths(
            ROOT, ["web" + path for path, _ in scripts])]
        self.assertEqual([path for path, _ in scripts], expected,
                         "页面 portal 脚本集合/顺序与 bundle 读取器不一致")
        self.assertEqual(Counter(path for path, _ in scripts),
                         Counter(expected), "index.html 出现重复 portal 脚本")
        for path, version in scripts:
            self.assertTrue(re.fullmatch(r"\d+", version), f"{path} 缺少 ?v= 版本")

    def test_business_dependencies_load_before_shell(self):
        paths = [path for path, _ in portal_sources.script_paths(HTML)]
        for dependency in ("/request-gate.js", "/reading-core.js", "/markdown.js"):
            self.assertIn(dependency, paths, f"index.html 未加载 {dependency}")
            self.assertLess(paths.index(dependency), paths.index("/portal.js"),
                            f"{dependency} 必须在 portal.js 之前加载")
        self.assertEqual(paths[-1], "/portal.js", "portal.js 必须是最后一个业务脚本")
        if portal_sources.split_started(ROOT):
            # markdown 在 head，gate/core 在 body 尾部；不拼接比较 HTML 字符下标。
            # gate/core 保证最后一个基础依赖之后立即进入 portal 基座即可。
            self.assertEqual(paths[paths.index("/portal/base.js") - 1], "/reading-core.js",
                             "base.js 必须早于其它 portal 模块且晚于全部基础依赖")

    def test_module_load_order_respects_dependency_graph(self):
        paths = [path for path, _ in portal_sources.script_paths(HTML)
                 if path.startswith("/portal/")]
        names = [path.rsplit("/", 1)[-1] for path in paths]
        expected_names = {path.rsplit("/", 1)[-1]
                          for path in portal_sources.MODULE_PATHS}
        self.assertEqual(set(portal_sources.MODULE_DEPENDENCIES), expected_names,
                         "依赖图与固定模块目录不一致")
        before = set()
        for name in names:
            for dependency in portal_sources.MODULE_DEPENDENCIES[name]:
                self.assertIn(dependency, before,
                              f"{name} 的前置依赖 {dependency} 未先加载：{paths}")
            before.add(name)

    def test_scripts_are_synchronous_classic_scripts(self):
        for match in re.finditer(r"<script([^>]+src=\"(?:portal\.js|portal/)[^\"]+\"[^>]*)>", HTML):
            attributes = match.group(1)
            self.assertNotRegex(attributes, r"\b(?:defer|async)\b",
                                "portal 脚本必须保持同步加载顺序")
            self.assertNotIn('type="module"', attributes, "portal 脚本不使用 ES module")

    def test_no_dynamic_import_in_bundle(self):
        self.assertIsNone(re.search(r"\bimport\s*\(", JS),
                          "portal bundle 不得引入动态 import，改变现有同步装载时序")

    def test_missing_split_module_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "web" / "portal").mkdir(parents=True)
            (root / "web" / "portal" / "base.js").write_text('"use strict";\n', encoding="utf-8")
            (root / "web" / "portal.js").write_text('"use strict";\n', encoding="utf-8")
            with self.assertRaisesRegex(AssertionError, "缺失模块"):
                portal_sources.source_files(root, ["web/portal/storage.js"])

    def test_split_scans_only_migrated_modules(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "web" / "portal").mkdir(parents=True)
            (root / "web" / "portal" / "base.js").write_text("base\n", encoding="utf-8")
            (root / "web" / "portal" / "board.js").write_text("board\n", encoding="utf-8")
            (root / "web" / "portal.js").write_text("shell\n", encoding="utf-8")
            paths = portal_sources.relative_paths(root)
            self.assertEqual(paths, ("web/portal/base.js", "web/portal/board.js",
                                     "web/portal.js"))
            self.assertEqual(paths[-1], "web/portal.js")
            self.assertNotIn("web/portal/storage.js", paths,
                             "P1 不能要求尚未迁移的 P2/P3 空壳模块存在")
            (root / "web" / "portal" / "guard.js").write_text("UX", encoding="utf-8")
            with self.assertRaisesRegex(AssertionError, "未登记"):
                portal_sources.source_files(root)

    def test_migrated_modules_fail_explicitly_when_dependency_missing(self):
        for segment in BUNDLE.segments:
            if segment.path == "web/portal.js":
                continue
            self.assertIn("throw new Error(", segment.text,
                          segment.path + " 不得静默降级缺失依赖")


class TestPortalBundleUniqueness(unittest.TestCase):
    def test_lifecycle_functions_have_single_definition(self):
        for name in ("putBoard", "boardView", "generalBoardView", "sessOf",
                     "preserveOutputs", "clearOutCache", "archiveBeforeRepaint",
                     "stageEl", "archiveRound", "streamToUrl", "currentPersons",
                     "saveStageSnap", "restoreStageSnap", "navigate", "warn"):
            needle = "function " + name + "("
            self.assertEqual(JS.count(needle), 1,
                             f"{needle} 在 bundle 中应恰好一处：" + BUNDLE.where(needle))

    def test_feature_renderers_have_single_definition(self):
        for name in ("renderHome", "renderBazi", "renderMeihua", "renderTarot",
                     "renderAstrology", "renderHuangli", "renderProfile",
                     "renderZiweiEntry", "renderMarriage", "renderBaziMarriage",
                     "renderZiweiMarriage", "renderAstrologyMarriage",
                     "renderLiuyao", "renderQimen"):
            needle = "function " + name + "("
            self.assertEqual(JS.count(needle), 1,
                             f"{needle} 重复定义：" + BUNDLE.where(needle))

    def test_board_view_registry_single_and_complete(self):
        self.assertEqual(len(re.findall(r"\b(?:var|const|let)\s+BOARD_VIEWS\b", JS)), 1,
                         "BOARD_VIEWS 只能有一个注册表：" + BUNDLE.where("BOARD_VIEWS"))
        for feature in portal_sources.FEATURES:
            needles = ("BOARD_VIEWS." + feature + " =",
                       'Portal.board.register("' + feature + '",')
            registrations = sum(JS.count(needle) for needle in needles)
            self.assertEqual(registrations, 1,
                             f"{feature} projector 必须恰好注册一次：" +
                             "；".join(BUNDLE.where(needle) for needle in needles))

    def test_no_second_feature_registry_table(self):
        # 首页 renderHome 的本地 FEATURES 是展示卡片数组，不是注册表对象；
        # 这里只禁止再建一份对象形式的选择器/arity 事实源。
        for needle in ("var FEATURES = {", "window.FEATURES =", "const FEATURES = {"):
            self.assertNotIn(needle, JS, "portal bundle 不得自建第二份 FEATURES 注册表：" + needle)
        self.assertIn("Core.FEATURES", JS,
                      "portal bundle 必须从 reading-core 注册表派生选择器：" +
                      BUNDLE.where("Core.FEATURES"))

    def test_lower_modules_do_not_reference_upper_layers(self):
        lower = {
            "web/portal/storage.js", "web/portal/api.js", "web/portal/stage.js",
            "web/portal/board.js", "web/portal/forms.js", "web/portal/reading.js",
            "web/portal/snapshot.js", "web/portal/account.js",
        }
        forbidden = ("Portal.features", "Portal.profile", "Portal.admin")
        for segment in BUNDLE.segments:
            if segment.path not in lower:
                continue
            text = segment.text
            if segment.path in ("web/portal/reading.js", "web/portal/snapshot.js"):
                # 仅允许设计明确登记的功能适配点，不能把任意上层函数塞进白名单。
                text = re.sub(r"if \(Portal\.features\[[^\]\n]+\] &&", "", text)
                text = re.sub(r"Portal\.features\[[^\]\n]+\]\."
                              r"(?:restoreSnapshot|questionSelector)", "", text)
            for needle in forbidden:
                self.assertNotIn(needle, text,
                                 f"{segment.path} 反向依赖上层 {needle}")


if __name__ == "__main__":
    unittest.main(verbosity=2)
