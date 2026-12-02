"""调用 codebuddy CLI（服务器端非交互模式）进行紫微推演，流式产出文本增量。"""
from __future__ import annotations

import asyncio
import json
import os
import socket

from applog import log

# 推演模型：默认 glm-5.3-flash（响应快、流式体验好），可用环境变量 ZIWEI_MODEL 覆盖，
# 可选值参考 `codebuddy --help` 中 --model 列表（如 glm-5.3 更深度、kimi-k3-1 等）。
MODEL = os.environ.get("ZIWEI_MODEL", "glm-5.3-flash")
# 推理力度：minimal/low/medium/high/xhigh/max。low 起盘快（首包显著提前），
# 推演质量由强规则 prompt + RAG 摘录兜底；需要更深度可设 ZIWEI_EFFORT=medium/high。
EFFORT = os.environ.get("ZIWEI_EFFORT", "low")


def _free_port() -> int:
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


class AIStreamError(RuntimeError):
    """模型未生成完整结果；错误永不作为普通正文传给缓存/调用方。"""


async def stream_deduce_events(prompt: str, timeout: float = 300.0):
    """spawn codebuddy -p，返回带明确完成状态的结构化事件。"""
    port = _free_port()
    env = dict(os.environ)
    proc = await asyncio.create_subprocess_exec(
        "codebuddy",
        "-p", prompt,
        "--model", MODEL,
        "--effort", EFFORT,
        "--tools", "",
        "--port", str(port),
        "--output-format", "stream-json",
        "--include-partial-messages",
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
        env=env,
    )
    try:
        while True:
            try:
                raw = await asyncio.wait_for(proc.stdout.readline(), timeout=timeout)
            except asyncio.TimeoutError:
                yield {"type": "failed", "status": "failed", "error": "推演超时，已中断，请重试"}
                break
            if not raw:
                yield {"type": "failed", "status": "failed", "error": "推演中断：未收到模型完成信号，请重试"}
                break
            line = raw.decode("utf-8", "ignore").strip()
            if not line:
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError:
                continue
            event_type = obj.get("type")
            if event_type == "stream_event":
                event = obj.get("event") or {}
                if event.get("type") == "content_block_delta":
                    delta = event.get("delta") or {}
                    if delta.get("type") == "text_delta" and delta.get("text"):
                        yield {"type": "delta", "text": delta["text"]}
            elif event_type == "result":
                if obj.get("subtype") == "success":
                    yield {"type": "completed", "status": "completed"}
                else:
                    errors = "；".join(obj.get("errors") or [])[:240] or "未知错误"
                    yield {"type": "failed", "status": "failed", "error": f"推演失败：{errors}"}
                break
    finally:
        if proc.returncode is None:
            try:
                proc.kill()
            except ProcessLookupError:
                log.debug("推演子进程已自行退出，无需 kill")
        await proc.wait()
        # 先停进程，再关闭 stdout transport；否则超时/取消后的事件循环 GC
        # 会报 unclosed transport，长期运行可积累资源。
        transport = getattr(proc, "_transport", None)
        if transport is not None and not transport.is_closing():
            transport.close()
        await asyncio.sleep(0)
        await asyncio.sleep(0)


async def stream_deduce(prompt: str, timeout: float = 300.0):
    """兼容字符串消费方；任何失败都必须抛错，禁止错误文本污染正文。"""
    has_text = False
    async for event in stream_deduce_events(prompt, timeout):
        if event["type"] == "delta":
            has_text = True
            yield event["text"]
        elif event["type"] == "failed":
            raise AIStreamError(event.get("error") or "推演失败，请重试")
    if not has_text:
        raise AIStreamError("模型未返回有效解读，请重试")
