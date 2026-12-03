"""portal.js 拆分期间的测试侧源码读取器。

所有源码护栏都从这里取文本，避免迁移函数后仍只读 web/portal.js 而漏检。
当前按渐进拆包阶段读取：web/portal.js 始终最后，只纳入已迁移且登记的
web/portal/**/*.js。HTML 引用但不存在的模块、目录内未登记的 JS 都直接失败；
不能要求 P1 提前创建 P2-P4 的空壳文件。

运行：PYTHONPATH=server:. .venv-dev/bin/python -m unittest discover -s tests/api -p 'test_*.py'
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Sequence

ROOT = Path(__file__).resolve().parents[2]

# 与 docs/P2_PORTAL_SPLIT_DESIGN.md 第 5 节的加载顺序一致。shell 必须最后。
MODULE_PATHS = (
    "web/portal/base.js",
    "web/portal/storage.js",
    "web/portal/api.js",
    "web/portal/stage.js",
    "web/portal/board.js",
    "web/portal/forms.js",
    "web/portal/reading.js",
    "web/portal/snapshot.js",
    "web/portal/account.js",
    "web/portal/home.js",
    "web/portal/features/bazi.js",
    "web/portal/features/ziwei.js",
    "web/portal/features/meihua.js",
    "web/portal/features/tarot.js",
    "web/portal/features/liuyao.js",
    "web/portal/features/qimen.js",
    "web/portal/features/huangli.js",
    "web/portal/features/astrology.js",
    "web/portal/features/marriage.js",
    "web/portal/profile.js",
    "web/portal/admin.js",
)
SHELL_PATH = "web/portal.js"
FEATURES = (
    "bazi", "ziwei", "meihua", "liuyao", "qimen", "tarot", "astrology",
    "huangli", "huangli_pair", "bazi_marriage", "ziwei_marriage",
    "astrology_marriage",
)

# 与拆分设计第 3 节依赖方向一一对应。页面与源码读取器共用本图的拓扑顺序；
# 未来模块未迁移时允许缺省，已装载模块的所有前置依赖必须先存在。
MODULE_DEPENDENCIES = {
    "base.js": (),
    "storage.js": ("base.js",),
    "api.js": ("base.js", "storage.js"),
    "stage.js": ("base.js",),
    "board.js": ("base.js",),
    "forms.js": ("base.js", "storage.js", "api.js", "stage.js"),
    "reading.js": ("stage.js", "board.js"),
    "snapshot.js": ("reading.js",),
    "account.js": ("snapshot.js", "forms.js"),
}
for _feature_file in ("home.js", "profile.js", "admin.js",
                      "bazi.js", "ziwei.js", "meihua.js", "tarot.js", "liuyao.js",
                      "qimen.js", "huangli.js", "astrology.js", "marriage.js"):
    MODULE_DEPENDENCIES[_feature_file] = ("reading.js", "snapshot.js", "account.js")


def split_started(root: Path = ROOT) -> bool:
    return (root / "web" / "portal" / "base.js").is_file()


def source_files(root: Path = ROOT,
                 required_paths: Sequence[str] = ()) -> tuple[Path, ...]:
    """返回固定加载顺序的绝对路径，只纳入已完成迁移的模块。

    required_paths 是 HTML 等装配层的引用清单：引用缺失是故障，未来模块未创建不是。
    """
    shell = root / SHELL_PATH
    if not shell.is_file():
        raise AssertionError("portal 源码缺失：" + str(shell))
    missing = [rel for rel in required_paths if not (root / rel).is_file()]
    if missing:
        raise AssertionError("portal 装配引用了缺失模块：" + ", ".join(missing))
    if not split_started(root):
        return (shell,)
    present = [rel for rel in MODULE_PATHS if (root / rel).is_file()]
    present_set = set(present)
    for pattern in ("*.js", "features/*.js"):
        for path in (root / "web" / "portal").glob(pattern):
            rel = path.relative_to(root).as_posix()
            if rel not in present_set:
                raise AssertionError("portal 模块未登记固定加载顺序：" + rel)
    migrated = tuple(root / rel for rel in MODULE_PATHS if rel in present_set)
    return migrated + (shell,)


def relative_paths(root: Path = ROOT,
                   required_paths: Sequence[str] = ()) -> tuple[str, ...]:
    return tuple(p.relative_to(root).as_posix()
                 for p in source_files(root, required_paths))


@dataclass(frozen=True)
class SourceSegment:
    path: str
    text: str

    def lines(self) -> list[str]:
        return self.text.splitlines()


@dataclass(frozen=True)
class PortalBundle:
    segments: tuple[SourceSegment, ...]

    @property
    def text(self) -> str:
        return "\n".join(segment.text for segment in self.segments)

    def __contains__(self, needle: str) -> bool:
        return needle in self.text

    def count(self, needle: str) -> int:
        return self.text.count(needle)

    def index(self, needle: str) -> int:
        return self.text.index(needle)

    def findall(self, pattern: str, flags: int = 0) -> list[str]:
        return re.findall(pattern, self.text, flags)

    def search(self, pattern: str, flags: int = 0):
        return re.search(pattern, self.text, flags)

    def locate(self, needle: str) -> list[str]:
        """返回 needle 出现的相对文件与行号，供护栏失败时定位。"""
        found: list[str] = []
        for segment in self.segments:
            for number, line in enumerate(segment.lines(), 1):
                if needle in line:
                    found.append(f"{segment.path}:{number}")
        return found

    def where(self, needle: str) -> str:
        places = self.locate(needle)
        return "；".join(places) if places else "未找到 " + needle


def bundle(root: Path = ROOT,
           required_paths: Sequence[str] = ()) -> PortalBundle:
    return PortalBundle(tuple(
        SourceSegment(path.relative_to(root).as_posix(),
                      path.read_text(encoding="utf-8"))
        for path in source_files(root, required_paths)
    ))


def script_paths(html: str) -> Iterable[tuple[str, str]]:
    """产出 (网页路径, version)；只解析 index 中的 script src。"""
    for match in re.finditer(r'<script[^>]+src="([^"]+)"', html):
        src = match.group(1)
        path = src.split("?", 1)[0]
        version_match = re.search(r"[?&]v=(\d+)", src)
        yield path, version_match.group(1) if version_match else ""
