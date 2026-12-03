"""运行资产、依赖锁定与真实运限子进程的回归测试。

这些用例不调用 AI，也不连接线上服务；horoscope.js 使用真实 Node 引擎运行。
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import portal_sources

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server"))

HOROSCOPE_SHA256 = "bd0ec1ace6b3ff2f5df927449a2dcb37beb7f92e95e7bb043e3f87df751e24ad"
MARKED_SHA256 = "15fabce5b65898b32b03f5ed25e9f891a729ad4c0d6d877110a7744aa847a894"
RUNTIME_PINS = {
    "fastapi": "0.165.0",
    "uvicorn": "0.54.0",
    "pydantic": "2.10.6",
    "lunar-python": "1.4.9",
    "py-iztro": "0.1.5",
    "pyswisseph": "2.10.3.2",
    "pythonmonkey": "1.1.0",
}


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


class TestRuntimeAssets(unittest.TestCase):
    def test_horoscope_and_marked_are_tracked_runtime_assets(self):
        horoscope = ROOT / "server" / "horoscope.js"
        marked = ROOT / "web" / "vendor" / "marked.min.js"
        self.assertTrue(horoscope.is_file(), "缺少 server/horoscope.js：紫微运限无法复现")
        self.assertTrue(marked.is_file(), "缺少 web/vendor/marked.min.js：Markdown 只能降级为纯文本")
        self.assertEqual(_sha256(horoscope), HOROSCOPE_SHA256)
        self.assertEqual(_sha256(marked), MARKED_SHA256)

    def test_dependency_manifests_are_pinned(self):
        req = ROOT / "requirements.txt"
        pkg = ROOT / "package.json"
        lock = ROOT / "package-lock.json"
        self.assertTrue(req.is_file(), "缺少 Python 依赖清单")
        self.assertTrue(pkg.is_file(), "缺少 Node 依赖清单")
        self.assertTrue(lock.is_file(), "缺少 Node 锁定文件")
        lines = [
            line.strip() for line in req.read_text(encoding="utf-8").splitlines()
            if line.strip() and not line.strip().startswith("#")
        ]
        pins = {}
        for line in lines:
            match = re.fullmatch(r"([A-Za-z0-9_.-]+)==([^\s;]+)", line)
            if match:
                pins[match.group(1).lower().replace("_", "-")] = match.group(2)
        for name, version in RUNTIME_PINS.items():
            self.assertEqual(pins.get(name), version, f"requirements 必须锁定 {name}=={version}")
        manifest = json.loads(pkg.read_text(encoding="utf-8"))
        deps = manifest.get("dependencies") or {}
        self.assertEqual(deps.get("iztro"), "2.6.2")
        self.assertEqual(deps.get("lunar-javascript"), "1.7.7")
        locked = json.loads(lock.read_text(encoding="utf-8"))
        self.assertEqual(locked.get("lockfileVersion"), 3)
        root_deps = ((locked.get("packages") or {}).get("") or {}).get("dependencies") or {}
        self.assertEqual(root_deps.get("iztro"), "2.6.2")
        self.assertEqual(root_deps.get("lunar-javascript"), "1.7.7")

    def test_asset_verifier_fails_closed(self):
        import asset_check

        self.assertEqual(asset_check.verify_assets(ROOT), [])
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "server").mkdir()
            (root / "web" / "vendor").mkdir(parents=True)
            (root / "server" / "horoscope.js").write_text("// wrong", encoding="utf-8")
            (root / "web" / "vendor" / "marked.min.js").write_text("// wrong", encoding="utf-8")
            issues = asset_check.verify_assets(root)
            self.assertEqual(len(issues), 2)
            self.assertTrue(all("sha256" in item for item in issues), issues)
            with self.assertRaises(RuntimeError):
                asset_check.assert_runtime_assets(root)

    def test_real_node_horoscope_year_contract(self):
        import chart

        script = ROOT / "server" / "horoscope.js"
        cmd = [chart.NODE, str(script), "1990-6-15", "5", "男", "true", "--year", "2027"]
        result = subprocess.run(cmd, cwd=str(ROOT), capture_output=True,
                                text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stderr[:800])
        data = json.loads(result.stdout)
        self.assertEqual(data.get("mode"), "year")
        self.assertEqual(data["lichun"], {"start": "2027-02-04", "end": "2028-02-03"})
        self.assertEqual(data["yearly"]["heavenlyStem"], "丁")
        self.assertEqual(data["yearly"]["earthlyBranch"], "未")
        self.assertEqual(data["decadal"]["range"]["ages"], [36, 45])
        self.assertIn("yearlyTail", data)

    def test_real_python_horoscope_adapter(self):
        import chart

        payload = {
            "date": "1990-6-15", "timeIndex": 5, "gender": "男",
            "calendar": "solar", "fixLeap": True,
        }
        horo = chart.horoscope_for({"birth": payload}, 2027)
        self.assertIsNotNone(horo)
        self.assertEqual(horo["lichun"]["start"], "2027-02-04")
        self.assertEqual(horo["yearly"]["heavenlyStem"], "丁")
        self.assertEqual(horo["decadal"]["range"]["ages"], [36, 45])


class TestAdminLogPrivacy(unittest.IsolatedAsyncioTestCase):
    async def test_query_birth_data_never_enters_admin_log(self):
        from fastapi import Request
        from fastapi.responses import Response
        import main

        request = Request({
            "type": "http", "asgi": {"version": "3.0", "spec_version": "2.3"},
            "method": "GET", "path": "/api/chart", "raw_path": b"/api/chart",
            "query_string": b"date=1990-6-15&gender=%E7%94%B7&lat=30.27&lon=120.15",
            "headers": [], "client": ("127.0.0.1", 12345),
        })
        before = list(main.ADMIN_LOGS)
        main.ADMIN_LOGS.clear()

        async def call_next(_request):
            return Response(status_code=200)

        try:
            await main._admin_access_log(request, call_next)
            record = main.ADMIN_LOGS[-1]
            self.assertEqual(record["path"], "/api/chart")
            for secret in ("1990-6-15", "gender", "30.27", "120.15", "date="):
                self.assertNotIn(secret, str(record))
        finally:
            main.ADMIN_LOGS.clear()
            main.ADMIN_LOGS.extend(before)


class TestFrontendMarkdownUsage(unittest.TestCase):
    def test_portal_has_single_sanitized_markdown_entry(self):
        bundle = portal_sources.bundle(ROOT)
        portal = bundle.text
        markdown = ROOT / "web" / "markdown.js"
        index = (ROOT / "web" / "index.html").read_text(encoding="utf-8")
        self.assertTrue(markdown.is_file(), "缺少统一的 Markdown 消毒模块")
        self.assertNotIn("marked.parse", portal,
                         "portal bundle 仍有绕过消毒的直接 Markdown 解析：" + bundle.where("marked.parse"))
        self.assertGreaterEqual(portal.count("SafeMarkdown.render"), 4,
                                "流式、完成、历史与追问四处必须统一走 SafeMarkdown：" +
                                bundle.where("SafeMarkdown.render"))
        self.assertLess(index.index("/markdown.js"), index.index("/portal.js"),
                        "markdown.js 必须在 portal.js 之前加载")
        self.assertIn("/vendor/marked.min.js", index)


if __name__ == "__main__":
    unittest.main()
