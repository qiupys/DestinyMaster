# 剩余边界测试方案：资产 / Markdown / 存储 / 运限

日期：2026-12-02
执行顺序：测试方案 → 当前失败基线 → 设计方案 → 工程实现 → 完整矩阵。
范围：不部署，不提交；真实模型继续使用 RecordingAI / mock SSE。只有命理计算与 Node 子进程运行测试使用真实计算引擎。

## 1. 将问题固化为可执行断言

| 编号 | 当前缺陷 | 必须通过的断言 |
|---|---|---|
| A1 | `server/horoscope.js`、`web/vendor/marked.min.js` 未入库 | 文件存在、非空且与恢复来源哈希一致；不再依赖本机额外挂载文件 |
| A2 | 运限正常路径被 mock 替代 | 对固定出生参数与目标年，真实 Node 子进程返回合法 JSON，含大限/流年及立春边界信息；语义与恢复前实现一致 |
| A3 | 无 Python/Node 依赖清单 | requirements 与 Node 锁定文件存在；精确版本覆盖真实运行所需依赖；干净环境安装步骤可执行 |
| A4 | 启动时无法提前发现资产缺失 | 资产校验在独立校验入口发现缺文件/哈希异常；启动路径使用同一校验；测试缺件时明确失败而非静默运限降级 |
| M1 | 流式与历史答案直接 `marked.parse → innerHTML` | 唯一 `SafeMarkdown.render` 同时服务流式、完成、历史与追问；表格/列表/粗斜体可用 |
| M2 | 恶意答案可形成脚本、事件处理器和危险链接 | `<script>`、`<img onerror>`、`javascript:` 链接、SVG/iframe/style 等不能执行或保留危险属性；不得有全局 XSS 标记 |
| M3 | marked 缺失时显示原始 Markdown | 消毒模块带确定性的纯文本转义降级；消毒后不能重新解析回危险 HTML |
| D1 | `history._ensure_table` 在每次读写执行 DDL/PRAGMA/commit | schema 在连接建立时一次完成，之后重复 `_ensure_table` 不再执行 DDL；历史表数据与旧库迁移兼容 |
| D2 | memory add/update/delete 依赖提前 list_items 建表 | 新隔离库直接 add、update、delete 均可完成；删除档案同步删除 personal_memory |
| D3 | dedupe_key 无匹配索引 | schema 中存在覆盖缓存查询的 `(profile_id,feature,dedupe_key,...)` 索引 |
| N1 | async 请求里同步 subprocess.run 阻塞 | 新增异步 Node 子进程封装，等待慢子进程时事件循环 tick 持续推进；stdout/stderr、非零退出、超时、取消均明确处理 |
| N2 | 紫微 calc/deduce 与 /api/horoscope 可能阻塞 | 路由支持异步计算返回；PythonMonkey 排盘仍主线程，Node 运限等待可让出事件循环；同步兼容函数保留 |
| N3 | 异步改造破坏运限事实/路由身份 | calc/dedupe 既有字段不变；指定运限缺失仍 fail-closed；完整 12 功能浏览器矩阵通过 |

## 2. 测试与失败基线执行方式

- `tests/api/test_runtime_assets.py`：资产、锁版本、启动自检与真实运限 JSON。
- `tests/api/test_db_schema.py`：真实临时 SQLite；schema 初始化、直接记忆 DML、删号清理、去重索引与重复初始化计数。
- `tests/api/test_horoscope_async.py`：临时慢 Node 可执行脚本；事件循环 tick、子进程异常和超时；异步紫微 payload 与工厂兼容。
- `tests/js/test_markdown_safety.js`：真实 Chromium 页面内构造危险答案，断言正文显示且无 DOM 执行面；同时验证常用表格和链接。
- 既有 `test_stream_integrity.py` 验证完成状态与目标运限 fail-closed，不能因本批改造删除或放宽。
- 既有浏览器所有 `/api/horoscope` mock 只在“无本地依赖”分支保留；本批须增加 A2 的真实子进程测试，防止 mock 永远掩盖缺件。

## 3. 隔离与兼容边界

- 不连接真实模型、不读取或改写生产数据库；Node 资产仅通过只读方式从可信部署备份恢复，恢复后记录哈希。
- 所有直接记忆与删号测试使用 `tempfile.TemporaryDirectory`。
- Markdown 消毒必须是浏览器真实 DOM 行为测试，不用“存在某个函数名”的源码字符串代替。
- 不 vnode 化、不引入 React/TypeScript，不改 Board、rk、ReadingSession 或统一 deduce 工厂语义。
- py-iztro / PythonMonkey 的非主线程约束保持，仅 Node 子进程使用 asyncio 进程 API；不得把整个紫微计算 `to_thread`。
- 旧完成的 AI 回答保留展示；partial/failed 仍不可缓存。旧 schema 的补列状态兼容测试继续运行。

## 4. 通过标准

1. 上述新增用例在旧代码上能抓出缺失、缓存/安全/竞态问题；实现后全部转绿，记录前后计数。
2. 运行 `node tests/js/run_matrix.js` 全阶段通过；新增 JS 测试纳入该入口。
3. 真实 Node 运限输出至少解析一份目标年 JSON；不能只看到 HTTP 200 或有对象就判通过。
4. 慢 Node 期间对事件循环 tick 设宽而有界阈值，避免把机器短暂调度抖动当回归；不得用放宽到同步阻塞程度的方式过测。
5. `git diff --check`、Python/JS 语法检查通过；CHANGELOG、工程文档、启动说明和静态版本号同步。
6. 最终明确 mock 的范围、真实计算的范围，以及仍未做的部署/线上并发验证。

## 5. 实际验证记录

### 基线 → 实现

- 旧运行资产/清单用例 5 fail + 1 error；恢复后资产、manifest 与真实 Node 契约全通过。
- 旧存储基线：重复 `_ensure_table` 触发 18 条 DDL/PRAGMA；改为连接级迁移后 0 条。首次写 memory、删号清理、dedupe 索引与 legacy 保留均通过。
- 旧慢 Node 阻塞与异步接口缺陷 3 fail + 2 error；异步子进程、超时回收与工厂 await 适配均转绿。
- 旧 Markdown 页面缺依赖 0 pass；恢复后 9/9 通过。脚本、事件属性、事件链接、iframe/SVG 与图片全部隔离；表格、正文、链接和纯文本 fallback 保留。
- 真实 Node 固定参数输出 `yearly=丁未`、`lichun=2027-02-04..2028-02-03`，并有 `decadal.range.ages=[36,45]` 与 `yearlyTail`。Python 适配器返回同一事实。

### 性能与资源

- 同一 350ms 假 Node 的对照探针：同步最大事件循环 tick 间隔 **784.2ms**，异步 **39.9ms**，约 **19.7×** 改善；两次输出同为“丁”。测量的是本地事件循环可响应性；不含生产模型延迟、并发吞吐或 P99 承诺。
- 追踪一个 ResourceWarning 后，补充 CLI/Node kill-wait-close transport 清理。另发现旧 `test_legacy_stream_adapter_raises_on_failure` 只 mock 上层事件函数，误启真实 CLI；已改为精确 mock `ai.stream_deduce`，复跑不再创建真实模型子进程。
- 未调用真实 AI、未连接生产数据库；线上仅只读取得既有 horoscope/marked 源文件并核对 sha256，没有在服务器执行安装、重启或配置变更。

### 最终矩阵

`node tests/js/run_matrix.js` 全阶段通过：

| 阶段 | 结果 |
| --- | --- |
| API/真实 Node/静态护栏 | 109 项通过，12 项既有安全跳过 |
| Markdown 安全浏览器 | 9/9 |
| 请求代次 | 14/14 |
| ReadingCore 对象 | 38/38 |
| 对象层契约 | 169/169 |
| 变异探针 | 4/4 |
| 请求/账号隔离浏览器 | 8/8 |
| 既有高频浏览器 | 54/54 |
| 12 功能浏览器链路 | 161/161 |

最终 `git diff --check` 与后端 py_compile / 前端 JS 语法检查通过。未提交、未部署、未测生产并发；前端拆包/快照去重不属于本批。

### 安装验证口径

- `npm ci --ignore-scripts` 已实际执行并生成 7 个锁定的 Node 包。
- Python 直接运行依赖以当前实际可用环境版本固定，并完成 py_compile、API 与真实引擎回归；没有另建一套空白 Linux/线上 Python 环境执行安装或重启验证。
