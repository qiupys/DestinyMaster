# 剩余边界设计：资产 / Markdown / 存储 / 运限

日期：2026-12-02
前置：执行 `P1_RUNTIME_BOUNDARIES_TEST_PLAN.md`。旧代码到设计前实际失败基线为：资产 5 fail + 1 error、数据库 2 fail + 2 error、异步 3 fail + 2 error、Markdown 浏览器 0 pass + 2 fail。慢子进程等待中事件循环 tick 明显停顿；测试不用这些数字宣传吞吐收益。

## 1. 运行资产与启动自检

- `server/horoscope.js`：按盘备份的原始 2026-10-26 版恢复，sha256 `bd0ec1ace6b3ff2f5df927449a2dcb37beb7f92e95e7bb043e3f87df751e24ad`。不改写立春/节气算法。
- `web/vendor/marked.min.js`：恢复 marked **12.0.2**，sha256 `15fabce5b65898b32b03f5ed25e9f891a729ad4c0d6d877110a7744aa847a894`；本地静态托管，不运行时依赖 CDN。
- 根目录 `requirements.txt`：pin 现有运行环境 `fastapi / uvicorn / pydantic / lunar-python / py-iztro / pyswisseph / pythonmonkey`。
- 根目录 `package.json` + `package-lock.json`：pin `iztro==2.6.2`、`lunar-javascript==1.7.7` 与已解析的传递依赖，`node_modules` 不入库。
- 新增 `server/asset_check.py`：对上述两个文件做存在、非空、sha256 校验；返回可读的 issues 列表，`assert_runtime_assets` 用于 FastAPI 入口 fail closed。缺资产在启动时显式失败，而不是用户问到目标流年后才丢运限。
- 对固定出生参数 `1990-6-15 / timeIndex=5 / 男 / --year 2027` 运行真实 Node，确认 `lichun=2027-02-04..2028-02-03`、`yearly=丁未`、大限区间和年初尾盘结构。

## 2. SafeMarkdown：集中解析 + DOM 白名单消毒

- 新增 `web/markdown.js`，先于 portal.js 加载。
- `SafeMarkdown.render(text)`：
  1. marked 存在则解析 Markdown，否则按纯文本转义并保留换行；
  2. 使用真实 DOM 对结果进行消毒；
  3. 允许段落、标题、粗斜体、删除线、代码块、引用、列表、表格、分隔线及链接；
  4. 删除 script/style/iframe/object/embed/svg/math/img/form/input/template 等节点，其他非法标签只保留安全文本；
  5. 清理所有非白名单属性，链接只允许 http/https/mailto/同源相对地址，禁 `javascript:`、`data:`、`vbscript:` 和 `on*`；外链增加 `noopener noreferrer`；
  6. 异常或缺少 marked 时返回转义后的纯文本，不配置 restore HTML 的二次解析。
- `portal.js` 流式 render、完成 finish、历史主答案、追问答案四处全部改为 `SafeMarkdown.render`，不保留第二份 Markdown parser。
- 这些只是不可信 AI 文本的显示边界，不改后端答案原文、缓存、历史状态或 Board。

## 3. 连接级 schema 迁移

- 新增 `server/db_schema.py`，集中 profiles/messages/summaries/feature_history/personal_memory 的建表、补列与索引。
- `profile.db()` 在**每个连接首次建立**时调用 schema；未创建 feature/memory 表的常见操作由连接初始化保证，不再分别依赖 list 先建表。
- schema 读取 `PRAGMA user_version` 并执行可重复迁移：legacy 表补 `parent_id / completion_status / messages.dedupe_key`，保留默认 completed 与旧失败标语回填规则；新增缓存索引 `(profile_id, feature, dedupe_key, completion_status, id DESC)`。
- `history._ensure_table` 和 `memory._ensure_table` 保留入口兼容，但只确保取得已初始化的 db 连接，不在每次调用重复 DDL/PRAGMA/commit。
- `admin_delete` 同一事务中额外删除 `personal_memory`，再删 profiles。删除功能保留原有行为，不新增级联外键副作用。
- 不迁 PostgreSQL，不把全局 SQLite 连接改线程池；测试继续用隔离 db path + conn。

## 4. 仅异步化 Node 运限进程

- `chart.py` 保留原同步 API 作为直接脚本/测试兼容；新增 `get_horoscope_async`、`horoscope_for_async`、`horoscope_point_async`。
- 使用 `asyncio.create_subprocess_exec` + `communicate` + `asyncio.wait_for`，正确覆盖非零退出、空输出、非法 JSON、超时、取消；超时/取消 kill 并等待子进程，记日志。
- `get_chart(..., include_horoscope=True)` 默认行为不变；异步流程传 `False` 先只做主线程 py-iztro，再异步等待 Node，绝不把 PythonMonkey 放线程池。
- `calculations.calc_ziwei_async(p)`：在主线程取命盘；今日运限和目标年/月运限用 async Node。设置 chart.horoscope 后继续原 `prepare_ziwei`，事实、稳定 digest、birth、target 与 fail-closed 规则保持。目标为空时绝不继续生成 prompt。
- 工厂 `_compute` 改 async：同步功能直接在主线程执行；返回 awaitable 时才 await。calc/deduce 两处共同调用，无双套 dedupe/SSE/落盘链路。
- 注册紫微为 `calc_ziwei_async`；`/api/chart` 与 `/api/horoscope` 同样的“主线程排盘 → 异步 Node”边界。既有同步 `horoscope_for` 保留并继续被真实 Node 用例覆盖。

## 5. 非目标与验收

- 不在此批加向量库、React、TypeScript、PostgreSQL，不拆 marriage/qimen/portal 大类，不同时重写 UI 快照和 Board。
- 不自动部署、不在生产执行 npm/pip，不调用真实 AI。线上只读取得的源文件仅用于恢复和验证。
- 实现后先按文件跑定向单测，再跑全矩阵。前端 `portal.js` / 新 `markdown.js` 版本写入 index.html，CHANGELOG 追加 v147，README/工程说明同步启动安装步骤。
- 最终交付列明真实 Node 输出、慢子进程 tick 基线与结果、所有测试计数和未验证的生产并发边界。
