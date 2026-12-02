# P0 结果完整性测试方案

> 状态：测试先行输入。对应首批变更：流完成状态、紫微目标运限 fail-closed、前端失败回滚重试。
> 非目标：请求代次、资产恢复、Markdown 消毒、SQLite 性能与前端拆包，另立变更集。

## 1. 已确认的被测缺陷

1. `deduce.stream_deduce()` 把超时/失败作为普通文本输出，`features.common.answer_events()` 收到任意文本即结束落库，缓存不以成功为前提。
2. `portal.js` 在 HTTP body EOF 时直接 `finish()`，不要求完成事件；异常路径没有作废 `ReadingSession.current`。
3. 紫微解析出目标年/月后，运限为空仍构造 prompt；无 `horoscope.js` 时可能用静态命盘回答指定运限问题。
4. deduce 在鉴权前重算盘面，未登录请求也可触发昂贵计算。

## 2. 不变量

- I1：`[DONE]` 只代表传输结束，不代表模型成功；只有明确的 `completed` 事件能让 Reading 完成。
- I2：失败、超时、空输出、无完成事件 EOF、取消的结果绝不进入成功缓存；partial 仅作带状态的历史留痕。
- I3：失败时前台可做同问题、同盘重试，不能残留 busy 或把 unfinished Reading 当成已回答。
- I4：指定目标年/月但运限不可用时，禁止构造 prompt、调用模型与落盘。
- I5：deduce 未通过鉴权，计算、RAG、模型、历史写入次数均为 0。
- I6：已有成功流、锁盘、缓存回放、追问、历史迁移与 SSE 15 秒保活语义不回退。

## 3. 用例矩阵

| ID | 层 | 场景与断言 |
|---|---|---|
| S1 | Python common SSE | 两个正常 delta 后有 `completed:true` 与 hid，正文、免责、`[DONE]` 顺序正确；成功 status 为 completed。 |
| S2 | Python common SSE | delta 后模型失败：输出 `error` 与 `completed:false`，`[DONE]` 仍可结束连接；若有已生成文本仅按 partial 保存；缓存查不到。 |
| S3 | Python CLI 解析 | typedef `result.subtype=success` 才成功；`subtype=error`、超时、无 success-result 的 EOF 均产出结构化失败，不把错误拼入正文。 |
| S4 | Python 适配器 | 非流式个人记忆压缩等旧调用遇到模型失败必须抛明确异常，不能保存错误标语为正文。 |
| S5 | Python SQLite | completed 可按 key 命中；partial/failed 即使 answer 非空也不可命中；无 status 列的旧库迁移后保留正常旧回答可用。 |
| Z1 | Python calc | mock `chart.get_chart()` 与 `horoscope_for() -> None`，问题含 2027 年 5 月：`calc_ziwei` 必须显式拒绝，不能返回缺目标的正常 payload。 |
| Z2 | Python route | 紫微目标运限错误到 API 为 `ok:false`；模型调用、历史写入均为 0。排盘过程继续用 mock，避免 PythonMonkey 测试线程限制。 |
| A1 | Python route | 未登录 deduce 的 `_compute` spy 调用为 0；返回现可读的登录错误。 |
| F1 | Node ReadingCore | `abort(reading)` 仅作废所属 current，busy=false；保留 boards；可再次 `begin()` 同问题同 rk；重复 abort 幂等，不能误删其他轮。 |
| F2 | Playwright | 首次 SSE 只有 delta 无 completed 即 EOF：无 `.done`、提示可重试、session busy/current 均清理；第二次 completed 成功：同轮可入，正文/hid/对象回写一致。 |
| R1 | 全矩阵 | API 链路、对象 37 项、对象契约 169 项、变异 4 项、浏览器高频及章程全绿。 |
| R2 | 线上之外 smoke | 用 local 服务与真实非 AI calc/历史前后端，不连接收费模型；坏 CLI 只由 fake process 触发；不连接或修改生产。 |

## 4. 测试隔离与 mock 边界

- 使用 `ApiTestCase` 临时 SQLite 文件；测试结束恢复原连接/路径。禁止连接 `server/ziwei.db` 做写入验证。
- AI 通过 `RecordingAI` 产确定性短文本；AI 流适配器与同 prompt 内容仍保留断言，不能用测试 mock 掩盖计算/prompt 链路。
- CLI 只 fake `asyncio.create_subprocess_exec`：可控 stdout、returncode、wait/kill；不导出密钥，不启动 codebuddy 子进程。
- 紫微目标失败测试 mock py-iztro 与 Node 运限，不在进程内 TestClient 调 PythonMonkey。真实 HTTP 的紫微正常链路仍保留浏览器矩阵覆盖。
- 浏览器测试本地 uvicorn，AI/SSE 用 route mock；缺失完成事件是刻意 diff。运行前检查 8899，避免误接旧服务。

## 5. 先行阶段操作

1. 先新增失败用例，使用既有测试基座，不预先改产品代码。
2. 只跑新增用例，记录未修复的实测失败： missing completion 事件、partial 可缓存、target None 未拒绝、未鉴权先计算、缺 abort/失败可重试。
3. 基线中已有的正常 mock 将补齐 completed 事件，使新协议既有阳性路径没有被误删；不靠放宽断言通过。
4. 再交设计文档定义协议和兼容策略；实现后逐项让上述用例转绿。

## 6. 通过标准与排除项

通过必须是断言真实成立，不包括跳过、改宽阈值、持久化失败不测试、错误按文本断言后仍标 completed。

若缺失 `horoscope.js` 阻止真实紫微运限验证，本批只证明“缺失时拒绝继续”。恢复资产与恢复后的正常流年推演属于后续 P0 资产生成批次，不能宣称已在 fresh checkout 完整跑通。

浏览器若因本机工具链不可启动，必须明确记录为未执行；不能用对象单测替代 F2 的真实页面验证。完成前必须更新 `CHANGELOG.md`，前端 JS 改动同步 bump `web/index.html`。

## 7. 未修复基线（实测）

- `PYTHONPATH=server:. .venv-dev/bin/python -m unittest discover -s tests/api -p 'test_stream_integrity.py' -v`：10 项；3 个行为失败 + 7 个缺失新协议/字段的 error。`_compute` 未鉴权被调用 1 次、目标 None 未拒绝均已复现。
- `node tests/js/test_reading_core.js`：原 37 项通过，新增 abort 用例失败。
- `node tests/js/test_reading_e2e.js`：50 PASS / 3 FAIL。G2 实测 `done:true`、partial 进入 current.answer、retry 被同轮拦截，直接证明 I1/I3 目 前不成立。
- 首轮环境导入路径与 `calculations` 包名错误已排除；无目标 payload 中 `target_year/target_month = None` 保持现有去重契约，不断言删字段。
- 基线未调真实模型/生产；浏览器使用的是本地 uvicorn 与 mock SSE。

## 8. 实现阶段验证结果

- 阶段顺序已执行：测试方案/失败基线 → 接口与状态设计 → 工程实现 → 回归验收。
- 新增结果完整性 Python 13/13 通过。全 API：91 项 OK（12 skip）。对象：38/38；对象契约：169；变异探针：4。
- 浏览器高频：54/54，包括 G2“无完成事件 EOF → 失败回滚 → 同问题同盘重试”。
- 紫微慢流测试改为真实可控 `ReadableStream`，第一段后保持连接、切视图后补 completed，验证保活与最终对象回写；不再误用“未完成响应已 EOF”当中间态。
- 浏览器链路：161/161。所有阶段均结束无前端 JS 报错。
- 追加旧库迁移断言：有效旧缓存仍可命中，旧“推演超时”记录不可回放；追加紫微 API 断言：缺目标运限返回 `ok:false`，且不生成 prompt。
- 未跑真实 codebuddy、未恢复运行资产、未部署、未访问生产。12 个 skip 为既有 PythonMonkey 进程内安全跳过，紫微由本地 HTTP 浏览器矩阵覆盖。
