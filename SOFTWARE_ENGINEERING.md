# 软件工程约定

> 本文是后端架构、模块边界、开发与发布流程的权威依据。**接手本项目先读本文**，避免重复造轮子、改错模块、改完不部署或漏填变更记录。
> 前端设计与样式见 `FRONTEND_DESIGN.md`；功能实现与引擎映射见 `IMPLEMENTATION.md`；项目功能与接口说明见 `README.md`。

## 1. 目录与模块边界

```
server/
  main.py           FastAPI 入口；档案、紫微排盘/运限数据层、挂载统一功能路由
  feature_api.py    兼容门面：对外暴露 router / _with_disclaimer，内部转发到 features/
  features/         全功能 API 分层（见下方模块边界）
  ai.py             prompt 装配（build_prompt / build_ziwei_prompt）+ stream_answer + 免责
  prompt.py         紫微专属规则（大限/流年/历法对齐）
  history.py        feature_history 落盘/查询/追问/去重 key
  profile.py        档案、注册登录、birth 归一、个人记忆表
  memory.py         personal_memory 个人记忆（个人化注入唯一来源）
  rag.py            紫微语料检索（iztro-learn）
  rag_kb.py         其他九领域语料检索（docs/kb）
  bazi.py / marriage.py / chart.py / deduce.py
  horoscope.js     Node sidecar：iztro + lunar-javascript 运限（立春/节气界）
  db_schema.py     SQLite schema 连接级一次迁移（历史/记忆/档案/索引）
  asset_check.py   horoscope.js 与 marked 的 sha256 启动自检
  meihua.py / liuyao.py / qimen.py / tarot.py / astrology.py / huangli.py
web/
  index.html        单页入口（版本号在这里 bump）
  reading-core.js   AI 解读统一对象模型（纯数据、可 node 单测）：Person/Reading/ReadingSession + 功能注册表
  portal.js         前端装配入口：hash 路由、启动与 P4 余留功能视图；共享生命周期在 portal/ 对应模块
  portal/          base/ui、表单、账号、解读、快照、舞台、Board 及已迁页面；classic script 固定顺序加载
  portal/features/ 已迁功能页面与各自 Board 投影闭包；以 Portal.features 注册 renderer
  portal.css        设计系统 token + 原子组件层 + 功能样式
  request-gate.js   账号代次 + scope 最新请求 + owner 的异步落地门闩
  markdown.js      唯一 AI Markdown 显示边界：marked 解析 + DOM 白名单消毒
  vendor/marked.min.js  marked 12.0.2（入库静态资产，startup hash 自检）
docs/kb/<domain>/    RAG 语料（九领域）
docs/iztro-learn/    紫微语料
tools/               语料抓取/预处理脚本
tests/
  api/              可入库的 API 回归框架（mock AI/引擎，覆盖十一功能链路）
  unit_*.py         引擎单元测试（本地）
  e2e_*.js          浏览器 E2E（本地，不入库）
```

`server/features/` 内部分工：

| 文件 | 职责 |
| --- | --- |
| `common.py` | 鉴权、去重键、RAG 分域检索、免责声明、SSE 事件与统一流式落盘 |
| `context.py` | 档案出生信息 → 八字/星座约束文本，首轮与追问复用同一份注入 |
| `calculations.py` | 十一功能确定性计算入口，只消费公共参数字典 |
| `feature_routes.py` | `common_params` 单一参数依赖 + calc/deduce 动态工厂 |
| `support_routes.py` | 历史/追问、知识库统计、个人记忆端点 |

**模块边界铁律**：
- 一个功能只在一个引擎文件实现确定性计算，在 `ai.py` 只有一个 prompt 入口，在 `features/feature_routes.py` 只有一个工厂路由。新增功能不得在前端自写 fetch 渲染或后端另起一套落盘逻辑。
- **前端解读状态只在 `reading-core.js` 建模**（v117）：一次解读 = `Reading` 对象，参与人 = `Person` 快照（双人=2 个），会话 = `ReadingSession`。新增功能只需在 `FEATURES` 注册表加一行（root/qbox/out/note/arity/needsBirth），再加自己的盘面 `renderXxx`（视图），**不得**另写去重/归档/追问/快照逻辑。DOM 的 `data-rk/data-hid/data-archQ` 是对象投影：写给 CSS/E2E 看，判断状态一律问对象，禁止从 DOM 文本反推「是否解读过」。
- 数据落盘只走 `history.save`（deduce 时）/`history.append_followup`（追问时），calc 从不落库。追问只走 `/api/history/followup`。
- 个人化文本只来自 `personal_memory`（`memory.personalization_text()` → `history.personalization()`），不得恢复已删除的自动画像链路。

## 2. AI 链路（十一功能同构）

```
calc（确定性计算，出盘面/牌面/卦面）
  → fact / rag_query / rag_extra（引擎产出，可 JSON 落盘）
  → prompt（ai.py 装配 + 个人记忆注入 + RAG 检索）
  → ai.stream_completion_events（delta / completed / failed 结构化事件）
  → features.common.answer_events（SSE + 15s ping + 完成判定）
  → history.save（completed 才可缓存；partial/failed 只留痕）
  → features.common.with_disclaimer（仅成功正文；免责由系统附加）
  → /api/history/followup（追问，用 payload 重建盘面）
```

- **完成语义**：`[DONE]` 只表示传输结束，不代表模型成功。只有 CLI 明确 `result.subtype=success` 才生成 `completed:true`；超时、错误、无成功 EOF 必须生成 `error` + `completed:false`。前端 EOF 但未收到完成事件一律判失败并允许同轮重试。禁止把错误/超时文本拼进正文或允许其命中缓存。
- **deduce 顺序**：`q 校验 → 登录鉴权 → 梅花档案门禁 → 确定性计算 → 锁盘 → 去重 → prompt/SSE`。未登录请求不得先触发排盘/子进程；展示用 calc 仍可匿名。
- **紫微目标运限 fail-closed**：问题解析出目标年/月而 `horoscope_for_async` 返回空时直接报错，不得用静态命盘冒充指定流年/流月解读。`calc_ziwei_async` 先在主线程用 py-iztro 排盘，再异步等待独立 Node 运限；禁止把整个紫微计算 `to_thread`。
- **运行资产 fail-closed**：`server/asset_check.py` 校验 `server/horoscope.js`、`web/vendor/marked.min.js` 的存在与 sha256，失败终止应用启动；Python/Node 依赖分别固定在 `requirements.txt`、`package-lock.json`。
- 紫微保留 `/api/chart` + `/api/horoscope` 排盘数据层（命盘是有状态大对象），但推演统一走 `/api/ziwei/calc` + `/api/ziwei/deduce`，把命盘结构化为 `ziwei_data` 存 payload，追问不依赖内存 chart；重启后由请求中的 birth 参数确定性重算，不走独立 deduce 或旧重建路由。
- 免责声明幂等，deduce / followup / 缓存回放三条路径都带。
- **所有 AI SSE 必须保活**：`features.common.answer_events` 每 15s 发一个 SSE 注释帧 `: ping`（不是 `data:` 事件，前端忽略），防止模型冷启动/上游拥塞的长首包被中间层判为静默超时。线上 nginx 对 `/api/<feature>/deduce` 与 `/api/history/followup` 都必须 `proxy_read_timeout 300s` + `proxy_buffering off` + `X-Accel-Buffering no`；追问不共享 deduce 的 `limit_conn destiny_aiconn 2`，避免互相挤占。`network error` 先查 nginx error.log 的 `upstream timed out`，再查 429，别先改前端文案。

## 3. 关键约束（踩过坑，勿回退）

1. **py-iztro / PythonMonkey 非线程安全**：所有调用它的端点必须 `async def`（sync `def` 被 FastAPI 丢线程池会段错误崩 uvicorn，无 traceback）。TestClient 下测紫微也会崩，用真实 HTTP 测。独立的 Node `horoscope.js` 不依赖 PythonMonkey，可异步启动并等待；`chart._run_node_json_async` 的超时/取消必须 kill、wait、关闭 transport。
2. **calc/deduce 锁盘**：塔罗 `deck`、六爻 `deck`、梅花 `upper/lower/moving` 回传后由 deduce 用 `manual` 重建，保证「所见即所解」；合婚 `_pair`、黄历双人 `_p1/_p2` 纳入去重 key。
3. **轮次身份 rk = 问题 + 确定性盘面**，严格相等才算同轮；任一变化即平级归档。`findAnswered()` 传 rk 必须严格相等。
4. **共用确定性结果的功能页必须单一 stage**（如老黄历 personal/pair 两 tab 共用一张日历），禁止拆两个 stage 造成重复 DOM id。
5. **出生资料唯一源 = 档案 `profile.birth`**；后端 `_birth_to_solar` 统一农历转公历；写回只在 `save=1`，普通排盘不覆盖。
6. **nginx 配置备份绝不留在 `sites-enabled/`**（被 include 全部加载致多 server 块冲突），放 `sites-available/` 或 `/root/nginx-backups/`；改完 `nginx -t` 必须无 `conflicting server name` 警告。入口页 no-store，静态资源 no-cache。
7. **重绘型页面必须保留解读输出容器（全功能统一）**：同盘重绘走 `preserveOutputs()`，盘面身份变化走 `archiveBeforeRepaint()`；容器清单与 slot 映射只在 `FEATURES.outs/slots` 声明，禁止给单个功能写 `xxxKeepOutputs`。此前八字重排、黄历切 tab、紫微换盘都直接 `innerHTML=` 冲掉解读卡而对象还在（画面空/对象在）。追问容器 `.ai-follow-slot` 无 id，`sessOf` 沿 DOM 祖先找 slot。
8. **轮次 key 严格 = 盘面/卦面/牌面身份 rk + 问题**：跨 slot 用 `Core.sessionsOf` 查；个人中心历史追问按 hid 用 `Core.findReadingById` 写回**原功能** Reading（不能落进 `profile` 会话），并同时保存原功能快照。紫微等异步命盘页必须在 `navigate()` 里调用 `restoreStageSnap`，等待排盘的判据不能只认 `.p-result`（紫微没有）。
9. **登录态清理彻底**：未登录启动清残留快照；登录主动 `Core.clearAll()`；退出清全部命盘缓存与重绘缓存。别依赖「未登录不能解读」的前提。
10. **运限失败只重排一次**：`zwHoro()` 失败重试必须一次性（新 chart id 会让它看起来像新请求），否则运算接口持续失败时会无限重排、结果区永远停在「正在起盘」；失败一律 `warn` 留痕。
11. **测试跟着契约走，不跟着 bug 走**：`tests/contracts.json` 是「功能 × 场景 × 不变量」单一事实源，必须与 `reading-core.js` 的 FEATURES 严格对齐；对象层、API 链路层、浏览器层三套矩阵都从它生成。禁止为新发现的 bug 单独写一个功能专属测试文件——把不变量补进契约，让全部功能一起跑。`test_contract_matrix_guard.py` 会拦截新增功能漏登记、不变量无执行点。链路层禁止 mock 计算引擎（旧 `TestAllFeatures` mock 掉引擎，正好掩盖六爻「所见非所解」）；只 mock AI/RAG 输出。紫微/紫微合婚因 PythonMonkey 线程安全只能在浏览器矩阵走真实 HTTP。变异探针 `test_mutation_probes.js` 把历史 bug 注入临时副本，确认矩阵确实会报警。
12. **请求代次与账号隔离（v146）**：`web/request-gate.js` 是唯一门闩，`begin(scope, owner)` 与 `isCurrent(ticket)` 决定响应能否落地。账号身份只按 id；A→B 与退出登录一样清会话，同账号改名不清。所有 calc/profile/SSE 回调、黄历日期/月历、紫微 chart/horo、快照延时恢复都必须先过门闩；失败回调也不能覆盖新请求。黄历先按旧 feature 归档再切 tab；rk/标题/Board 数据用同一日期快照。门闩不允许进入 dedupe key。
13. **运行资产、AI 输出与存储热路径（v147）**：`asset_check.assert_runtime_assets` 是启动自检唯一入口；`SafeMarkdown.render` 是 AI Markdown 唯一显示入口，不允许直接 `marked.parse → innerHTML`。`db_schema.ensure` 仅由 `profile.db()` 新连接调用，禁止在每次 history/memory 读写重复 DDL。删号连 `personal_memory` 一起清理。模型适配层与 Node 的超时/取消必须清理子进程与管道；单元测试声称 mock AI 时，必须 patch 被调用的那一层，禁止误启真实 `codebuddy`。
14. **Session 快照 Board 单仓位（v148）**：`storageVersion:2` 下 `boards` 只存 canonical Board 正文，`boardAliases` 存 rk→canonical key，Reading 只存 `boardKey`，`latestBoardKey` 指向同一仓库。禁止重新内嵌 Reading.board/latestBoard 或按别名复制盘面。孤儿 Board 序列化时必须补入仓库；`Reading.toJSON()` 无参数仍自包含以兼容独立调用；fromJSON 必须同时读旧内嵌格式和新引用格式。运行时 Board 冻结/共享、rk/data-rk、pageEpoch/profileToken 边界不变。
15. **portal 拆分测试基线（v149）**：所有源码护栏必须经 `tests/api/portal_sources.py` 按固定顺序读取 portal bundle，禁止继续只读 `web/portal.js` 而漏检新模块。`tests/api/test_portal_bundle.py` 锁定脚本集合/顺序/版本、同步加载、生命周期函数唯一、12 个 Board projector 恰好一次及依赖方向；`tests/js/capture_portal_baseline.js` 以录制/重放 calc fixture 采集 12 功能 × 2 视口 × 5 状态的结构/样式指纹，截图与 fixture 留本地忽略目录，清单 `tests/frontend-baseline.json` 入库。截图 PNG 哈希只作提示，拆分回归以结构指纹为准。完整视觉比对是独立命令，矩阵内只跑清单 schema。
16. **portal 三层单例（v150/P1）**：`portal/base.js` 唯一拥有 `S` / requestGate 与 DOM 小工具，`stage.js` 唯一拥有舞台与 OUT_CACHE，`board.js` 唯一拥有纯 Board registry / projector / putBoard；入口只可放单例别名，不得另建第二份。OUT_CACHE 对快照只暴露 `outputSnapshot` / `restoreOutput`，不得直接编制字典。拆包只扫描已迁移模块、校验页面引用、登记顺序和 `MODULE_DEPENDENCIES`，不为未来阶段造假模块。梅花/塔罗 projector 在 P1 仍保留原有嵌套闭包与迟注册时机；P4 连同视图闭包整体迁出后才提前注册。
17. **portal 共享解读所有权（v151）**：`portal/reading.js` 是 sessOf、归档、去重、参与人、完整 SSE 与追问唯一实现；`portal/snapshot.js` 持有原 sessionStorage 快照格式与恢复流程；`portal/storage.js` 持有三个命盘缓存键（含紫微旧 ZW_STORE 的派生）。reading 访问账号、个人中心与保存快照只可走 `Portal.hooks.requireLogin/profileAuth/onReadingPersisted/saveStageSnap`；快照恢复紫微必须通过功能 `restoreSnapshot` 适配，不得反向引用 zwS/zwRender。不得改写 completed 完成门、noRefresh 条件、storageVersion:2、busyKeys 或重试语义。新增 P2 契约同时覆盖 EOF/显式失败、同轮重试、双人快照、三类缓存键与三模块缺件。
18. **portal 表单与账号边界（v152）**：`portal/api.js` 持有唯一 profileRequest/PROFILE_REQUEST_OWNER；身份四要素是发起时 profileId、token、owner、ticket，过期响应不得写档案。`portal/forms.js` 统一出生/地点/双人/日期时间控件（含 segSet/CAL_ICON），双人 raw 由注入 onPartner 交回，禁止在 forms 建 Reading/Person。`portal/account.js` 持有登录/门禁/档案单飞，跨层只能走 rerenderCurrentPage/resetProfileView/closeNavigation，禁止直接持有 pfState/导航实现。P3 断言保留登录弹层 desktop/mobile、表单必填、双人同源、A→B 迟到与三模块缺件。
19. **portal 首批页面 registry（v153/P4A）**：`Portal.features` 是页面 renderer 唯一注册表；home/liuyao/qimen 的 renderer 在首屏前就绪，余留功能暂时保留旧映射，P4C 才统一收口。功能 Board projector 连同原视图闭包迁移，六爻/奇门顶层注册；不得把 qmNote 或管理员口令复制到入口/存储。base 的 `Portal.ui` 是七组共享 UI 片段唯一来源，forms 导出 `baziQS`，入口仅有单例别名。每批新增源码边界、真实页面与缺件 fail-closed 契约，并跑全矩阵及视觉 verify。
20. **portal 四功能页面与首屏投影（v154/P4B）**：`portal/features/{bazi,meihua,tarot,astrology}.js` 是八字/梅花/塔罗/占星 renderer 与页面闭包的唯一所有者；入口不再实现或 fallback 这四者。梅花 `guaCard/mhBoardView`、塔罗 `xcard/noteItem/showCards/trBoardView` 随页面迁出后在脚本装载时唯一登记 projector，重绘不得重复注册；`register` 仍保留直接赋值替换语义。出生档案、真实 calc、Board/rk、SSE、快照和 DOM 全部沿用原文本，只改文件归属、公开别名来源与已声明的注册时机。P4C 才处理黄历/紫微/profile/三合婚及最后收口。
21. **portal 页面收口与具名适配器（v155/P4C）**：`portal/features/{huangli,marriage,ziwei}.js` 与 `portal/profile.js` 是余下四组页面的唯一所有者，入口只做启动/路由/具名 hook 编排，14 个功能全部经 `Portal.features[feat]` 描述符路由。跨层只用登记过的具名适配器：snapshot.js 经 `Portal.features.ziwei.restoreSnapshot` 恢复视图、reading.js 经 `Portal.features[S.feature].questionSelector` 取提问框，不在下层写 `zwS/zwRender` 等视图实现；黄历 `stageFeature:"huangli"` + `onRoute` 保证 `huangli_pair` 别名共用舞台而快照独立归属；profile 唯一注册 `onReadingPersisted/resetProfileView`。迁移函数逐字等价，不得借收口改 rk/Board/SSE/快照/DOM。阶段断言随真实边界同步（P2/P4B 旧位置的断言改到目标模块），不放宽覆盖。
22. **历法切换换算的唯一事实源（v156）**：农历算法只在后端 `lunar_python`，前端 `forms.js` 不得内嵌农历表或换算；`convert_calendar(from,y,m,d)` + `GET /api/calendar/convert` 是无副作用的单点换算，参数名 `from/y/m/d` 与前端一致（曾用 `year/month/day` 导致 FastAPI 422，已被浏览器契约抓住）。用户点历法按钮才换算，初始化档案农历原值不触发；`calSeq` 序号门闩保证快速连点只有最后一次回填。换算失败必须 `warn("calendar.convert")` + toast + seg 回滚 + 字段不改写，禁止静默吞错。`resetProfileView` 重置 `pfState` 必须含 `selected: {}`/`batchMode: false`，否则历史 id 触发 `Cannot read properties of undefined (reading '<id>')`——线上 v143 老版此缺陷的静态与浏览器回归均已锁定。
## 4. 开发与验证流程

0. **首选一条命令跑全矩阵**：`node tests/js/run_matrix.js`（API 链路矩阵+护栏 → Markdown 消毒浏览器 → 请求代次单测 → 对象定点单测 → 对象契约矩阵 → 变异探针 → 请求与账号隔离浏览器回归 → 浏览器高频场景 → 浏览器链路矩阵；已有服务可设 `BASE_URL`）。任何改动都先让它全绿，再考虑手工 E2E。`test_runtime_assets.py` 会真实执行 Node 目标运限；不得用 mock 替代这份真实计算验证。
1. 本地改代码 → 语法检查（`node --check`、`python -m py_compile`）。
2. 跑 API 回归（必做，mock AI/引擎，秒级）：`PYTHONPATH=server:. .venv-dev/bin/python -m unittest discover -s tests/api -p 'test_*.py'`。改 prompt/路由/历史/去重时优先补这里的断言。portal 拆包的每个阶段还需跑 `VISUAL_MODE=verify node tests/js/capture_portal_baseline.js`，比对双视口结构/样式指纹；改视觉基线须在测试方案中说明，禁止静默刷新。
3. 跑单元测试：`tests/unit_*.py`（六爻/奇门/合婚/历史等）。本地起 uvicorn（空闲端口）。
4. 前端样式改动额外跑 `tests/api/test_frontend_tokens.py`（token 护栏）与 `tests/e2e_v101.js` 的设计断言；必要时用 Playwright 采集各功能页 computed style 与截图逐页比对（字号/间距/控件高）。
5. 跑 E2E：`tests/e2e_v101.js`（设计系统/流程）、`e2e_v97.js`（主流程）、`e2e_v94.js`（基础），符号说明见测试文件。断言版本号 `>=` 当前版本。
   - Playwright 在 `/Users/pengyu/.workbuddy/binaries/node/workspace/node_modules`，launch 加 `--no-sandbox --disable-dev-shm-usage`。
   - 排查 DOM 交互务必限定可见 stage `#p-stage-<feat>`，否则全局选择器命中隐藏 stage 缓存节点（height=0）误判。
6. 用浏览器注入本地 js/css（route 拦截线上页面）验证纯前端改动，无需重启服务。

## 5. 发布流程（每次必做）

1. bump `web/index.html` 的 `portal.css?v=` / `portal.js?v=`（版本号唯一来源，toybox `sed -i ''` 不稳定，用编辑工具）。
2. 填写 `CHANGELOG.md`（强制，见文件顶部规范）。
3. 提交并推送 git。
4. scp 改动文件到运行目录 `/opt/destiny` → 校验 md5 一致 → `systemctl restart destiny`（仅改静态前端时不必重启，但 bump 版本号必做）。旧目录 `/opt/ziwei` / 旧服务 `ziwei` 已于 v131 迁移下线。
5. 线上跑全部 E2E + 检查服务 active + 应用日志无 error/traceback/segfault。
6. SSH 偶发 `channel refused`，用 `-o ControlMaster=no -o ControlPath=none` 直连。

**敏感信息**（`CODEBUDDY_API_KEY`、`.adminkey`）只在运行环境/本地文件注入，绝不入库。

## 6. 变更记录

所有版本变更见 `CHANGELOG.md`。每个版本必须填写，否则视为未完成。
