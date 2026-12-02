"""静态运行资产校验：缺件或内容漂移必须在启动时显式失败。"""
from __future__ import annotations

import hashlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# 来源：既有部署目录 /opt/destiny 的只读备份，2026-12-02 核对。
REQUIRED_ASSETS = {
    "server/horoscope.js": "bd0ec1ace6b3ff2f5df927449a2dcb37beb7f92e95e7bb043e3f87df751e24ad",
    "web/vendor/marked.min.js": "15fabce5b65898b32b03f5ed25e9f891a729ad4c0d6d877110a7744aa847a894",
}


def verify_assets(root: Path | str | None = None) -> list[str]:
    """返回运行资产问题；没有问题时为空列表，不读取数据库/API 密钥。"""
    base = Path(root) if root is not None else ROOT
    issues = []
    for relative, expected_sha256 in REQUIRED_ASSETS.items():
        path = base / relative
        if not path.is_file():
            issues.append(f"缺少运行资产：{relative}")
            continue
        actual = hashlib.sha256(path.read_bytes()).hexdigest()
        if actual != expected_sha256:
            issues.append(f"运行资产 sha256 不匹配：{relative}（{actual}，期望 {expected_sha256}）")
    return issues


def assert_runtime_assets(root: Path | str | None = None) -> None:
    """校验失败时终止启动，避免用户提问后才静默失去紫微目标运限。"""
    issues = verify_assets(root)
    if issues:
        raise RuntimeError("运行资产自检失败：" + "；".join(issues))
