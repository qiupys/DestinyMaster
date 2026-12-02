"""py-iztro 排盘 + iztro(node) 运限，统一归一化为 camelCase JSON。"""
from __future__ import annotations

import asyncio
import inspect
import json
import re
import subprocess
from datetime import date
from pathlib import Path

from py_iztro import Astro

from applog import log

BASE = Path(__file__).resolve().parent.parent
# node 可执行文件：环境变量 ZIWEI_NODE 优先，其次 PATH，最后本机 WorkBuddy 托管版本
import os
import shutil as _shutil
NODE = os.environ.get("ZIWEI_NODE") or _shutil.which("node") \
    or "/Users/pengyu/.workbuddy/binaries/node/versions/22.12.0/bin/node"

_astro = Astro()

# py-iztro 底层抛出的农历错误，如 "only 30 days in lunar year 2026 month 10"
_LUNAR_DAYS = re.compile(r"only (\d+) days in lunar year (\d+) month (\d+)", re.I)


def _friendly_chart_error(e: Exception) -> str:
    m = _LUNAR_DAYS.search(str(e))
    if m:
        days, y, mo = m.group(1), m.group(2), m.group(3)
        return f"农历 {y} 年 {mo} 月只有 {days} 天，所选日期不存在，请核对后重试"
    return "排盘失败：日期可能超出支持范围（约 1900–2100 年），请核对后重试"


def _snake_to_camel(s: str) -> str:
    parts = s.split("_")
    return parts[0] + "".join(w.capitalize() for w in parts[1:])


def _normalize(obj):
    """递归把 py-iztro 的 snake_case 键转为 iztro 原生 camelCase 风格。"""
    if isinstance(obj, dict):
        return {_snake_to_camel(k): _normalize(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_normalize(x) for x in obj]
    return obj


def _point_command(solar_date: str, time_index: int, gender: str,
                   fix_leap: bool, date_iso: str | None = None) -> list[str]:
    cmd = [NODE, str(BASE / "server" / "horoscope.js"), solar_date,
           str(time_index), gender, "true" if fix_leap else "false"]
    if date_iso:
        cmd.append(date_iso)
    return cmd


def _mode_command(b: dict, mode: str, arg: str) -> list[str]:
    return [NODE, str(BASE / "server" / "horoscope.js"), b["date"],
            str(b["timeIndex"]), b["gender"], "true" if b["fixLeap"] else "false",
            mode, arg]


def _get_horoscope(solar_date: str, time_index: int, gender: str, fix_leap: bool,
                   date_iso: str | None = None):
    """同步点查询，供既有脚本/兼容调用；异步请求链路用 get_horoscope_async。"""
    cmd = _point_command(solar_date, time_index, gender, fix_leap, date_iso)
    try:
        out = subprocess.run(cmd, cwd=str(BASE), capture_output=True, text=True, timeout=20)
        if out.returncode == 0 and out.stdout.strip():
            return _normalize(json.loads(out.stdout))
        log.warning("紫微点查询运限返回异常 rc=%s stderr=%s",
                    out.returncode, (out.stderr or "")[:200])
    except Exception:
        log.warning("紫微点查询运限调用失败，降级为空运限", exc_info=True)
    return None


def _get_horoscope_mode(b: dict, mode: str, arg: str) -> dict | None:
    """同步整年/整月查询，历法口径完全由 horoscope.js 决定。"""
    cmd = _mode_command(b, mode, arg)
    try:
        out = subprocess.run(cmd, cwd=str(BASE), capture_output=True, text=True, timeout=30)
        if out.returncode == 0 and out.stdout.strip():
            return _normalize(json.loads(out.stdout))
        log.warning("紫微整年/整月运限返回异常 rc=%s stderr=%s",
                    out.returncode, (out.stderr or "")[:200])
    except Exception:
        log.warning("紫微整年/整月运限调用失败，降级为空", exc_info=True)
    return None


async def _run_node_json_async(cmd: list[str], timeout: float, label: str):
    """异步等待 Node 输出 JSON；只用于独立 sidecar，不承载 PythonMonkey。"""
    proc = None
    try:
        proc = await asyncio.create_subprocess_exec(
            *cmd, cwd=str(BASE),
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        )
        out, err = await asyncio.wait_for(proc.communicate(), timeout=timeout)
        if proc.returncode == 0 and out.strip():
            data = json.loads(out.decode("utf-8", "ignore"))
            if isinstance(data, dict):
                return _normalize(data)
            log.warning("%s返回非对象 JSON", label)
            return None
        log.warning("%s返回异常 rc=%s stderr=%s", label, proc.returncode,
                    err.decode("utf-8", "ignore")[:200])
    except asyncio.TimeoutError:
        log.warning("%s超时 %.1fs，终止子进程", label, timeout)
        if proc is not None and proc.returncode is None:
            proc.kill()
            try:
                await asyncio.wait_for(proc.communicate(), timeout=2)
            except (asyncio.TimeoutError, ProcessLookupError):
                log.warning("%s超时后子进程回收未完成", label)
    except asyncio.CancelledError:
        if proc is not None and proc.returncode is None:
            proc.kill()
            try:
                await asyncio.wait_for(proc.communicate(), timeout=2)
            except (asyncio.TimeoutError, ProcessLookupError):
                log.warning("%s取消后子进程回收未完成", label)
        raise
    except Exception:
        log.warning("%s调用失败，降级为空", label, exc_info=True)
    finally:
        # communicate() 已收走 stdout/stderr；显式关闭 transport，避免取消/超时后
        # 事件循环关闭才 GC 出 unclosed transport。
        if proc is not None:
            try:
                # communicate() 读到 EOF 不等于 process transport/退出回调已收敛。
                await asyncio.wait_for(proc.wait(), timeout=2)
            except (asyncio.TimeoutError, ProcessLookupError):
                log.warning("紫微运限子进程退出回收异常")
            transport = getattr(proc, "_transport", None)
            if transport is not None and not transport.is_closing():
                transport.close()
            # 给 BaseSubprocessTransport 一次处理 exit/closed 回调的机会。
            await asyncio.sleep(0)
            await asyncio.sleep(0)
    return None


async def get_horoscope_async(solar_date: str, time_index: int, gender: str,
                              fix_leap: bool, date_iso: str | None = None,
                              timeout: float = 20.0):
    """异步点查询；等待子进程时可继续处理 SSE 心跳与其他请求。"""
    return await _run_node_json_async(
        _point_command(solar_date, time_index, gender, fix_leap, date_iso),
        timeout, "紫微点查询运限",
    )


async def _get_horoscope_mode_async(b: dict, mode: str, arg: str,
                                    timeout: float = 30.0) -> dict | None:
    return await _run_node_json_async(
        _mode_command(b, mode, arg), timeout, "紫微整年/整月运限",
    )


# calc_ziwei_async 通过此别名等待今日运限；测试可显式替换，不触发同步子进程。
horoscope_point_async = get_horoscope_async


def _shape_horoscope(raw: dict | None) -> dict | None:
    if not raw:
        return None
    horo = {
        "date": raw.get("date"),
        "lichun": raw.get("lichun"),
        "decadal": raw.get("decadal"),
        "yearly": raw.get("yearly"),
        "yearlyTail": raw.get("yearlyTail"),
    }
    monthlies = raw.get("monthlies") or []
    if monthlies:
        horo["monthly"] = monthlies[0]
        if len(monthlies) > 1:
            horo["monthlyAlt"] = monthlies[1]
    return horo


def horoscope_for(chart: dict, year: int, month: int | None = None) -> dict | None:
    """同步计算指定年份/月运限（兼容调用与直接测试）。"""
    b = chart.get("birth") or {}
    if not b:
        return None
    raw = _get_horoscope_mode(b, "--ym" if month else "--year",
                              f"{year}-{month}" if month else str(year))
    return _shape_horoscope(raw)


async def horoscope_for_async(chart: dict, year: int, month: int | None = None,
                              timeout: float = 30.0) -> dict | None:
    """异步计算指定年份/月运限，供 API 与统一 calc/deduce 链路使用。"""
    b = chart.get("birth") or {}
    if not b:
        return None
    raw = await _get_horoscope_mode_async(
        b, "--ym" if month else "--year",
        f"{year}-{month}" if month else str(year), timeout=timeout,
    )
    return _shape_horoscope(raw)


def get_chart(payload, include_horoscope: bool = True) -> dict:
    if hasattr(payload, "model_dump"):
        d = payload.model_dump()
    elif hasattr(payload, "_asdict"):
        d = payload._asdict()
    else:
        d = dict(payload.__dict__) if hasattr(payload, "__dict__") else dict(payload)
    date_str: str = d["date"]
    time_index: int = int(d["timeIndex"])
    gender: str = d["gender"]
    fix_leap: bool = bool(d.get("fixLeap", True))
    calendar: str = d.get("calendar", "solar")

    # 校验日期
    try:
        y, m, dd = (int(x) for x in date_str.split("-"))
        date(y, m, dd)
    except Exception:
        raise ValueError("日期格式应为 YYYY-M-D，例如 2000-8-16")
    if not 0 <= time_index <= 12:
        raise ValueError("时辰序号需在 0~12 之间")
    if gender not in ("男", "女"):
        raise ValueError("性别需为 男 或 女")

    try:
        if calendar == "lunar":
            sig = inspect.signature(_astro.by_lunar)
            params = list(sig.parameters)
            # py-iztro 不同版本参数顺序可能不同，这里按参数名取值
            kwargs = {}
            for p in params:
                if p == "lunar_date_str" or p == "lunar_date":
                    kwargs[p] = date_str
                elif p in ("time_index", "timeIndex"):
                    kwargs[p] = time_index
                elif p == "gender":
                    kwargs[p] = gender
                elif p == "fix_leap" or p == "fixLeap":
                    kwargs[p] = fix_leap
            r = _astro.by_lunar(**kwargs)
        else:
            r = _astro.by_solar(date_str, time_index, gender, fix_leap, "zh-CN")
    except ValueError:
        raise
    except Exception as e:
        raise ValueError(_friendly_chart_error(e)) from e

    chart = _normalize(r.model_dump())
    chart["calendar"] = calendar
    chart["inputTimeIndex"] = time_index
    # 缓存出生参数，供后续按年份计算运限
    chart["birth"] = {"date": date_str, "timeIndex": time_index,
                      "gender": gender, "fixLeap": fix_leap}

    if include_horoscope:
        horo = _get_horoscope(date_str, time_index, gender, fix_leap)
        if horo:
            chart["horoscope"] = horo
    return chart
