# P0 结果完整性设计

> 输入：`docs/P0_RESULT_INTEGRITY_TEST_PLAN.md` 与未修复失败基线。
> 原则：不改变统一路由工厂、锁盘身份、Board/Reading 真相源、既有正常历史缓存与追问机制。

## 1. 状态边界

```text
CLI 子进程 / AI 适配器
  → delta{text}                       仅内容增量
  → completed{status:"completed"}    必须收到模型 result=success
  → failed{status:"failed",error}    超时/上游失败/无成功 EOF

common.answer_events
  → 持续 : ping（模型无字节时每 15s）
  → delta（只转正文，不混错误）
  → 成功：免责声明 + persist(completed) + completed:true
  → 失败：有文本仅 persist(partial) + error + completed:false
  → 取消：有文本仅 persist(partial)，随后 re-raise CancelledError
```

### 模型层

- `deduce.stream_deduce_events` 为唯一 CLI JSON 解析器；只有明确 `result.subtype=="success"` 能产 completed。
- 超时、result 非 success、进程 EOF 而无 success result 都产 failed，不再 yield 「[推演超时]」「推演失败」正文。
- `AIStreamError` 定义在 `deduce` 并由 `ai` 重导出。`stream_deduce` 保留字符串接口作兼容适配器：delta 原样 yield，failed 抛 `AIStreamError`。旧非流式调用不能把失败文本保存为正常结果。
- 新成功事件若没有有效正文，`answer_events` 仍返回“模型未返回有效解读”的失败，不能只凭 result=success 就写空成功历史。

## 2. SSE 线协议

成功：

```text
data: {"delta":"正文"}
data: {"hid":123}
data: {"completed":true,"status":"completed"}
data: [DONE]
```

失败：

```text
data: {"delta":"已经生成但不完整的内容"}  # 若有
透 data: {"error":"可读失败原因"}
data: {"completed":false,"status":"failed"}
data: [DONE]
```

缓存回放只可能查 completed 成功记录，因此与成功流相同，另保留 `cached:true`。`[DONE]` 继续作 HTTP/协议结束符，没有成功语义。正文错误、空 EOF、解析失败均不得以它做完成判断。

## 3. 历史与迁移

`feature_history` 增加 `completion_status TEXT NOT NULL DEFAULT 'completed'`：

- `completed`：生成成功，可查询缓存，也可继续追问。
- `partial`：生成中途取消/失败但有部分正文，保留可读历史，但不可命中缓存。
- `failed`：错误留痕/旧失败记录迁移；无正文的新失败默认不落库。

成熟度：本次不新造 repository 或全局迁移框架；复用 `_ensure_table()`，不做 P1 性能重写。新增列时，旧行由 SQLite 默认补 completed，保持既有正常缓存。只在列新增时对已有“推演超时/推演失败”标语做一次 `failed` 回填，避免已知坏记录继续命中。此前未标记的任意截断文本无法可靠反推，必须如实记为兼容边界，不声称已完全清洗。

`history.save` / `append_followup` 新增可选 `completion_status="completed"`；所有调用方显式传生成状态。缓存 SQL 显式 `completion_status='completed'`。list/detail 返回状态：partial/failed 历史显示未完成提示且不挂追问入口；无此字段的旧历史 JSON 按 completed 兼容。

## 4. reading-core 与浏览器状态

`ReadingSession.abort(reading)`：

- 仅当 `reading === current && !reading.id` 时才作废 current；
- 释放 busy，但保留 boards、latestBoard、boardRk，绝不重抽牌/重排盘；
- 已完成、归档或别的 Reading 不受迟到失败回调影响；
- 不写入 archived，失败 DOM 卡也不是“已回答”的物证。

`streamToUrl`：

- 跟踪 `serverCompleted` 与本地 terminal 标记；仅 `event.completed === true` 设置前者。
- EOF 未收到完成事件走统一 fail：清理 busyKeys、首轮 abort、错误卡 class=`p-ai-failed`、错误提示“解读流未完整结束，请重试”。
- 失败不把全文写入 Reading.answer、不挂追问、不保存“成功会话快照”；追问失败不改已有 Reading 的 followups。
- 收到 error 后停止渲染新增 delta；未收到 completed 的流即使含 `{hid}` 也不作为已完成。
- 已存在可读 partial 内容保留在失败卡内，错误作为单独提示，不伪装成 final answer。
- `findAnswered` 若对象命中但 node 不存在返回 null 或安全回退，避免空节点异常；五秒内同轮 retry 走 begin() 而不是旧失败卡。

## 5. 紫微目标运限与鉴权

deduce 顺序收敛为：`q 校验 → 登录鉴权 → 梅花档案门禁 → 确定性计算 → 锁盘 → 去重 → prompt/SSE`。展示用 `/calc` 仍允许匿名，但 deduce 不能先算再拒绝。

`calc_ziwei`：

- 问题未解析出目标年/月：不调用 `horoscope_for`，按现有 natal payload 运行；`target_year/target_month=None` 保持不变以兼容历史 key。
- 解析出目标年/月却 `horoscope_for` 返回 None：抛 `ValueError("目标流年/流月运限计算失败，请稍后重试")`。
- 此错误由统一 `_compute` 转为 `ok:false`，API 层不得继续 prompt、缓存查询或落盘。
- 不在此批次恢复缺失 `horoscope.js`；只保证缺失/失败不再生成无事实依据的解读。

## 6. 文件变更边界

后端：`deduce.py`、`ai.py`、`features/common.py`、`history.py`、`features/feature_routes.py`、`features/calculations.py`、`features/support_routes.py`。

前端：`reading-core.js` 增 abort，`portal.js` 统一失败收束、空节点保护；版本号同步 `index.html`（core 与 portal 同 bump）。

测试：`tests/api/test_stream_integrity.py`、既有 SSE 测试与 RecordingAI 符合新协议；`test_reading_core.js`、`test_reading_e2e.js`、`test_browser_matrix.js`。成功用例仍断言既有 hid/正文/追问/回放，不只检查完成标志。

文档：`P0_*_TEST_PLAN.md`、`P0_*_DESIGN.md`、`SOFTWARE_ENGINEERING.md` AI 链路说明、`CHANGELOG.md`。

不做：请求代次/AbortController、marked 恢复与消毒、前端分文件、Board 快照体积、Node 线程/process 改造、RAG/PostgreSQL/React 等架构替换。

## 7. 红队自检（实现前必须处理的三点）

1. **重试竞态**：第一次流失败后晚到的回调不得清掉第二次新 Reading。abort 必须比对对象身份与未完成 id；前端发送期间继续 busy key 拦截。
2. **缓存毒化/重复落库**：失败/取消/空 EOF 永不以 completed 持久化；同一次流只能 persist 一次。数据库迁移后正常旧缓存必须仍可命中，已知失败文本不可命中。
3. **协议末端互相误判**：`error` 后可正常 `[DONE]`，但 completed 必须 false；HTTP 正常 EOF 但缺 completed 必须前端失败。模型 result=success 但正文为空仍失败，不能产 hid/缓存。

每个失败点均须由测试覆盖或被代码路径证明不发生，不能以“正常模型不会这样”作豁免。
