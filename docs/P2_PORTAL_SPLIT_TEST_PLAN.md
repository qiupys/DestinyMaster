# portal.js 拆分前端测试方案

日期：2026-12-02。基线：提交 `c20abf6`（v148 + 拆分设计文档）。
执行顺序：**测试方案 → 当前基线 → 设计方案 → 工程实现 → 完整矩阵**。
范围：`portal.js` 渐进拆分为 `web/portal/**/*.js`。P0 建立测试基线，P1/P2 分批搬移产品函数；后文各阶段保留当时的范围记录。真实模型继续 mock；确定性计算与紫微 JSON 契约按现有口径验证，不部署。P0/P1 基线与 P2/P3/P4 均独立提交、push，上一阶段 commit 即回退点。

## 1. 风险到断言的映射

拆分失败的典型方式不是语法错，而是「文件加了没加载」「函数搬走后护栏还在读旧文件」「同名函数两份」「模块加载时序改变」「DOM 状态还在但对象没了」「异步新响应覆盖旧响应」「视觉尺寸悄悄变化」。因此测试方案锁定以下不变量。

| 编号 | 风险 | 必须可执行的断言 |
|---|---|---|
| B1 | 只新增 JS 文件但未写进 `index.html` | `web/portal/**/*.js` 文件集合与页面 `script src` 中 `/portal/` 集合完全相等；无重复 `src` |
| B2 | 入口不再最后执行 | `portal.js` 必须是最后一个业务脚本；`request-gate`、`reading-core`、`markdown` 及其依赖在它之前 |
| B3 | 模块缺版本导致缓存混杂 | 每个 `/portal/*.js` 与 `/portal/features/*.js` 都有 `?v=<n>`；只有实际改动的文件 bump |
| B4 | 护栏仍只读 `web/portal.js`，迁移后漏检 | 六处 Python 源码护栏统一通过 `portal_sources.py` 读取所有 portal JS；断言集合不减少 |
| B5 | 函数/投影重复定义或漏注册 | 关键符号在 bundle 中恰好定义一次；12 个功能恰好一个专属 projector；`Core.FEATURES` 每项都有页面渲染注册 |
| B6 | 下层反向依赖上层或引入新全局状态 | 依赖方向静态白名单：`base/storage/api/stage/board/forms/reading/snapshot/account/features/profile/admin` 不得反向引用上层的具名函数；不得新增事件总线 |
| B7 | 空 catch、`except: pass` 回潮 | 空 catch 扫描覆盖全部 portal 模块，失败信息带相对文件名和行号 |
| B8 | 只读 Board 摘要被写入按钮/事件 | 运行时 12 功能归档摘要非空，且不含 `.tool-ai/.p-suggest/.p-switch`；projector 静态源码不含 `button/input/onclick/addEventListener` |
| C1 | Board 与 Reading 不同步 | 对象契约矩阵 169 项不变：问题、`rk`、冻结 Board、参与人、slot、追问、快照 JSON |
| C2 | 重绘冲掉解读卡 | 同盘重绘保留 `.p-ai.done`；换盘先归档；紫微切宫位/取消宫位时输出节点不悬空 |
| C3 | SSE 未 `completed` 被当成功 | mock 断流 EOF、失败、取消、`completed` 四条协议；失败作废未完成轮，保留 Board，允许同轮重试 |
| C4 | 请求乱序/换号串会话 | 同一 scope 新请求淘汰旧请求；A→B 清会话；同账号改名不清；黄历旧日、紫微旧年、六爻旧盘迟到均不得落地 |
| C5 | 黄历个人/双人切 tab 归档错位 | 旧轮先按发起时 feature 归档；标题、Board、分享图与日期快照同源 |
| C6 | 刷新或退出后串旧对话 | 页面 epoch + profileToken 双校验；刷新清快照；退出清 Core/命盘缓存/输出缓存 |
| V1 | 视觉尺寸回潮 | 桌面 1280×900、移动 390×844 下，12 功能固定状态的结构/计算样式指纹与基线一致；截图存档供人工复核 |
| V2 | 字体、控件高、宽度源被覆盖 | `test_frontend_tokens.py` 全过；运行时抽检 `.p-card`、`.ui-control`、`.bz-options`、`.mrg-person`、紫微宫位卡的 computed style |
| P1 | 拆分后首屏变慢 | 只测本地可控项：脚本数、`DOMContentLoaded`、首屏 JS 解析耗时、一次功能切换 Layout 次数；记录基线，不作为线上 P99 承诺 |

## 2. 测试分层与执行入口

### L0：语法与装载契约

- 所有 `web/portal.js`、`web/portal/**/*.js` 过 `node --check`。
- 新增 `tests/api/test_portal_bundle.py`：
  - JS 文件集合 = 页面脚本集合；脚本顺序固定；无重复 src；
  - 每个模块 `?v=` 存在；
  - `base.js` 必须最先、`portal.js` 必须最后；
  - 每个模块有依赖命名空间硬失败语句，禁止静默降级；
  - 每个脚本只有一个顶层 `"use strict"` 语义来源；不得用 `defer`/`async`/动态 `import`。
- 不把「某个函数字符串出现」当作模块加载通过的证据，加载问题必须由浏览器 `pageerror` 与运行时断言兜底。

### L1：对象与请求纯逻辑单测（现有，禁止放宽）

- `test_request_gate.js`：14 项，scope/owner/账号 epoch/退出/改名。
- `test_reading_core.js`：对象创建、归档、追问、abort、快照 v1/v2、孤儿 Board、冻结共享。
- `test_contract_matrix.js` + `tests/contracts.json`：12 功能 × 不变量，169 项；新增功能先改契约，不写功能专属测试。
- `test_mutation_probes.js`：4 项；确认把历史 bug 注入临时副本后矩阵会失败。
- 拆分只改变函数所在文件，不改变这些测试；若某断言必须改，需在方案中列明等价替代并保留覆盖强度。

### L2：源码护栏 bundle 化（P0 核心）

新增测试侧读取器 `tests/api/portal_sources.py`：

```text
PORTAL_JS_FILES     固定顺序的 web/portal/*.js + web/portal/features/*.js 清单
SHELL_JS            web/portal.js
BUNDLE_TEXT         按上述顺序拼接，附带每个片段的来源文件名
find(symbol)        返回符号所在 (相对路径, 行号)
count(symbol)       返回 bundle 中符号出现次数
```

- 当前仓库没有 `web/portal/`，读取器先以 `web/portal.js` 作为唯一 bundle 成员，保证 **P0 实现前后断言集合完全相同**。
- 六个现有护栏切到读取器：`test_reading_core_guard.py`、`test_frontend_tokens.py`、`test_bazi_liuyue.py`、`test_ziwei_palace_focus.py`、`test_no_silent_except.py`、`test_runtime_assets.py`。
- 切换策略：只替换数据来源，不删断言、不降低计数、不把 `assertIn` 改为 `assertTrue(True)`。每个失败信息必须指出来源文件。
- 新增 bundle 层断言：`Core.followNote` / `Core.outsOf` / `BOARD_VIEWS` / `preserveOutputs` / `archiveBeforeRepaint` / `sessOf` / `Core.findReadingById` / `sess.find|begin|finish` / `putBoard` 唯一入口；12 个 projector 恰好注册一次；没有第二份 `FEATURES` 选择器表。
- `portal_sources.py` 固定顺序必须与 `test_portal_bundle.py` 的页面脚本顺序同源；加文件忘记加载、加载文件忘记扫描都会失败。

### L3：真实浏览器行为矩阵（现有，禁止用单测替代）

- `test_markdown_safety.js`：9/9，流式、完成、历史、追问四处统一走 `SafeMarkdown.render`。
- `test_request_isolation.js`：8/8，跨标签换号、档案迟到、六爻连点、黄历归档与乱序日期、紫微旧年份、无 JS 异常。
- `test_reading_e2e.js`：54/54，六爻 roundtrip、追问、去重、归档、刷新、退出、双人 Person、错误路径。
- `test_browser_matrix.js`：12 功能 × 7 场景，161/161；真实 calc、mock AI。
- 每阶段 P1–P5 结束后都跑 `node tests/js/run_matrix.js`。**新增测试也加入这条命令**，避免只在某次手工执行里绿。

### L4：视觉与计算样式基线（P0 采集，P1 起启用比对）

新增 `tests/js/capture_portal_baseline.js`：

- 固定环境：1280×900 与 390×844；锁定时区 `Asia/Shanghai`、语言 `zh-CN`、动画禁用、字体等待完成；AI SSE 固定文本/hid；紫微 horoscope 固定对象；随机起卦/抽牌类先记录一次真实 calc 响应为本地 fixture，后续重放同一 fixture。
- 每个功能采五个状态：`empty`（表单可见）、`board`（盘面可见）、`answered`（首次解读完成）、`archived`（换问题后归档可见）、`followup`（追问完成）。
- 产物：
  - 截图：`tests/artifacts/portal-baseline/<viewport>/<feature>/<state>.png`（本地忽略目录）；
  - 清单：`tests/frontend-baseline.json`（入库，记录相对路径、sha256、结构指纹、关键 computed style）。
- 自动断言分两类：
  1. **可重复指纹**：可见 stage 的元素计数、关键节点文本（数字/日期/fid 归一化）、`getBoundingClientRect()` 取整、字号/行高/控件高/内容宽等 computed style；
  2. **截图存档**：PNG 只在相同机器/字体环境下做 `sha256` 辅助提示；字体/抗锯齿差异不作为阻断条件，必须由结构指纹决定通过。
- 重点组件：紫微 12 宫、八字 `.bz-options`、黄历双人 tab、合婚 `.mrg-person` 双栏、移动端抽屉与提问卡。
- 拆分过程中若结构指纹变化但属于预期重构，先更新方案说明与基线，不允许无声刷新基线。

### L5：性能与资源（本地可控探针）

- 统计 `index.html` 业务脚本数量与总字节；拆分允许脚本数增加，但首屏不能额外发起 fetch。
- `performance.getEntriesByType("resource")` 记录 JS 解析/下载；`DOMContentLoaded` 前后差；一次功能 hash 切换的 Layout 次数（通过 PerformanceObserver 或浏览器 tracing）。
- 只与同一台机器上的 P0 基线比较，记录数值；不宣称线上 P99、不设 100x 类目标。
- 每批检查是否有 ResourceWarning / 子进程残留；真实 AI mock 下不允许启动 `codebuddy`。

## 3. 隔离与兼容边界

- 浏览器测试统一 mock AI/RAG；紫微 PythonMonkey 由真实 HTTP 浏览器矩阵覆盖，不进 TestClient。
- 测试账号注册在临时本地服务；不读生产数据库，不改线上 nginx/systemd，不执行部署。
- 视觉 fixture 只存本地忽略目录；入库清单不含出生资料、token、hid 之外的用户数据（hid 用固定测试值）。
- 不引入 React/Vue/TypeScript/构建工具；不把 SSE 状态机搬进事件总线；不改 `Reading.rk`、`data-rk`、`storageVersion:2`、dedupe key。
- 不趁拆分修 `S.busy=false` 等噪声，不改后端协议与 CSS token。

## 4. P2 阶段测试方案（先于设计与实现）

P2 只允许迁移 `reading.js`、`snapshot.js`、`storage.js`；功能视图、紫微实现、个人中心和账号仍在入口。测试先锁定现有生命周期，再写模块边界设计。

| 编号 | 可执行断言 | 失败时必须拦截的回归 |
|---|---|---|
| P2-S1 | `streamToUrl` 仅一份；`sessOf/archiveRound/prepareNewQuestion`、参与人、追问辅助函数均在 reading；入口只有单例别名 | 复制 SSE 状态机或会话定位分支 |
| P2-S2 | mock 第一次 SSE 只有 delta 后 EOF：失败卡、`sess.abort`、无保存 hook、busy 释放；同问题同 rk 重试且 completed 才成功 | `[DONE]`/EOF 冒充完成、失败轮占位、同轮不能重试 |
| P2-S3 | reading 只经 `Portal.hooks.saveStageSnap/onReadingPersisted/requireLogin/profileAuth` 访问上层；后两者由入口原实现注入；不存在 `renderProfile/pfAuth/requireLogin/saveStageSnap` 的直接调用 | 下层反向依赖、鉴权被绕过、历史刷新语义改变 |
| P2-S4 | completed 后快照 hook 按 Reading 所属 feature 调用；`onReadingPersisted` 继续受原 `!noRefresh && S.feature === "profile"` 条件控制，不扩大触发时机 | 快照存错功能或给个人中心引入额外刷新 |
| P2-S5 | `saveStageSnap` 仍写原 `zs-snap-<feature>-<uid>`、相同字段与 storageVersion；恢复前校验 epoch/token，失效立即删除；`restoreOutputsOnly` 不重绘紫微盘面 | 快照格式漂移、跨刷新/账号串话、自愈覆盖盘面 |
| P2-S6 | snapshot 只能通过 `Portal.features[feature].restoreSnapshot(state)` 恢复视图；P2 入口注册的紫微适配仍调用唯一 `zwS/zwRender`；snapshot 内不得出现这两个函数 | 通用快照层反向依赖紫微实现 |
| P2-S7 | `bz-chart-v1/as-chart-v1/zw-chart-v1` 三键原样保留；storage 返回相同 JSON/null；清理仅删这三键，不删 `zs-snap-*` | 登录后算盘失效、错误清空对话 |
| P2-S8 | 新增模块缺依赖明确抛错；缺 storage/reading/snapshot 时入口 fail-closed；目录与 HTML 双集合及依赖图全过 | 文件加了没装、模块残缺仍继续启动 |
| P2-R1 | 既有 API/对象/契约/变异/隔离/高频/12 功能链路、120 个视觉指纹全过 | 任一行为或视觉回归均不得 push 本阶段 |

新增 `test_portal_p2.js` 直接驱动公开模块接口，不创建第二套功能专属场景矩阵；真实 AI 继续 mock。P2 的函数级源码对照以 `4cf6da8` 为基线，定时器参数、忙键、归档与恢复顺序不得改变。

## 5. P3 阶段测试方案（先于设计与实现）

P3 只迁 `api.js`、`forms.js`、`account.js`；P2 的 `7922575` 是回退点，功能与 profile 视图不动。

| 编号 | 可执行断言 | 必须继续成立的契约 |
|---|---|---|
| P3-S1 | API/profile 档案请求捕获 profileId、token、owner、ticket；过期 Promise 返回 null，新响应只属当前账号 | 同 scope 代次、owner、A→B 隔离 |
| P3-S2 | forms 生成/绑定出生、历法、三级出生地与日期时间控件；收集值与原 DOM id 完全一致 | 必填出生地、小时/分钟、无原生 datetime-local、三处共用字段 |
| P3-S3 | pairFormBind 限用 api/profileRequest 与具名登录 hook；pairFormParams 通过注入 onPartner(raw) 透传，forms 无 new Person/new Reading/setPartner 实现 | AI 与用户填写同源，但 forms 不拥有 Reading |
| P3-S4 | `setProfile/loadProfileBirth/renderUser/openAuth/doAuth/submitAuth/requireLogin/applyGate` 单一定义在 account；init 本地登录态和 storage 监听由入口唯一调用 | 登录后自动排盘、同账号改名不清会话、跨标签换号 |
| P3-S5 | account 通过 `hooks.rerenderCurrentPage/resetProfileView/closeNavigation` 访问界面；个人中心 pfState 不迁入 account，也不能直接调用 navigate/renderProfile | 下层不反向持有页面或 profile 私有状态 |
| P3-S6 | 打开 auth 默认为 login，注册 tab 才 `.is-reg`；切换后出生地/出生日期字段生成正常；桌面与移动宽度不变 | 600px 注册 / 420px 登录，移动收窄且不溢出 |
| P3-S7 | 缺 api/forms/account 都 fail-closed；P2 的 stream、快照与缓存契约不变；原全矩阵与 120 个视觉指纹全过 | 迁移不是合并变更，不带业务回归 |

新增 `test_portal_p3.js` 仅测公共模块与跨界适配，不复制 12 功能业务矩阵。先对未拆分的 `7922575` 验证预期 RED，再实现。P3 完成后独立 commit/push。

## 6. P4 分组测试方案（先于设计与实现）

P4 以 `90e0c81` 为总回退点，按 A/B/C 三个独立可回退提交，不将整组功能一次性搬空入口。每个分组按“测试 RED → 接口设计 → 实现 → 全矩阵 → commit/push”收口。

| 分组 | 先锁定的模块与行为 | 必过断言 |
|---|---|---|
| A | `home.js`、`admin.js`、六爻、奇门及通用 UI 片段 | home 真实跳转、stage 复用、六爻/奇门 projector 于加载时注册、奇门备注单例、admin 伪登录/查看日志/关闭的节点与 header、缺四模块均 fail-closed |
| B | 梅花、塔罗、占星、八字；迁移各自 Board projector 依赖闭包 | 全部 12 个 projector 在首屏前恰好一次注册，归档无交互按钮；真实表单/八字运限/牌面/起卦矩阵不变，缺相应脚本时报错 |
| C | 三组合婚、黄历共用舞台、紫微、个人中心 | 功能描述符驱动 navigate、huangli_pair alias/onRoute、紫微 restoreSnapshot/questionSelector、profile persisted 与 reset hook 单一注册，旧 renderer 映射移除 |

共同约束：只做等价搬迁与已声明适配器；DOM id、class、rk、Board 归口、route、登录打字位置、样式与脚本顺序契约不改。`Portal.features` 是唯一页面 registry，lhApplyMode/zwS/zwRender 不许复制到 router。每阶段跑新增契约、完整 API/45/169/4/8/54/161，以及 120 个视觉指纹；失败未修复不 commit/push。

### 6.1 P4B 详细测试方案（v153 基线，先于接口设计与实现）

回退提交为 `9b41d1e`。新增 `test_portal_p4b_boundaries.py` 与 `test_portal_p4b.js`，只测模块边界、首屏注册和跨越 IIFE 后容易丢失的闭包；不重写既有 12 功能业务矩阵。先在当前未迁移基线上运行，预期缺四个模块/描述符、迟到投影与闭包断言失败，再写接口设计。

| 编号 | 可执行断言 | 拦截的具体回归 |
|---|---|---|
| P4B-S1 | `renderBazi/bzAnalysisHTML`、`renderMeihua`、`renderTarot`、`renderAstrology/signSym` 在各自模块恰好一份，descriptor 恰好一次，入口不再实现或 fallback 四者 | 复制 renderer、散置全局 helper、渐进路由仍绕过新页面 |
| P4B-S2 | 梅花 `guaCard/mhBoardView` 与塔罗 `showCards/trBoardView` 随页面迁出并在脚本加载时唯一注册；全部 12 个 Board projector 在首次 navigate 前可用 | 原本进入页面才注册的投影丢失、归档退回空摘要、首屏时序变化 |
| P4B-S3 | 余留 Huangli/Ziwei/profile/三合婚不提前拆；HOME/admin/六爻/奇门契约不变，四模块缺一都使首页不启动且 pageerror 可见 | 跨阶段混迁、缺文件仍空屏或静默降级 |
| P4B-D1 | 首屏不进任何功能页即有四 renderer 和 12 projector；用原形状最小 Board fixture 投影四功能，含关键字且无 `button/input` | 迟注册和投影交互污染 |
| P4B-D2 | 梅花切手动起卦，点击一次初爻后预览由乾下变为巽下，卦名随原逻辑更新 | `GUA_*`、String 拼 bits、事件委托与闭包状态丢失 |
| P4B-D3 | 梅花以实时真实 calc（固定数字/问题）生成确定性卦面，Board 与 DOM 同轮；投影不依赖旧 DOM | 起卦时点、锁盘参数、archiveRound 迁移遗漏 |
| P4B-D4 | 塔罗保留原三牌/十牌控件与牌义加载，真实 calc 后牌面/rk/deck 匹配，Board 投影保持原牌义只读视图数据来源 | `S.tarotCards`、showCards、牌阵切换或锁牌闭包丢失 |
| P4B-D5 | 占星真实表单/出生地/缓存流程与真实 calc 正常，渲染原 `.as-*` 及行星输出；复用 Board，不重算/改写资料 | SIGN_SYM、cacheKey、自动回填、asParams 与请求门丢失 |
| P4B-D6 | 八字真实 calc 后分析→大运/流年/流月→提问顺序不变，选项能联动 Board 年内干支 | bzAnalysisHTML、baziQS、运限事件委托或 scope 丢失 |
| P4B-D7 | 页面错误与四模块 fail-closed 可观察；以上测试 AI/RAG 只 mock，calc 走真实引擎；之后原全矩阵和视觉 verify 全过 | 用静态字符串或新单测替代真实行为验证 |
| P4B-P1 | P1-2 首屏顶层 projector 集合从 `liuyao,qimen` 扩为 `liuyao,meihua,qimen,tarot`；P1-5 改为重绘后仍只注册一次、projector 函数身份不变，并显式调用 `register` 验证直接替换/还原仍生效 | 顶层注册遗漏、重绘重复注册、借拆分丢失 registry 原直接赋值语义 |

测试停止条件：不通过修改 `Reading.rk`、Board 字段、shared S、旧 7 场景契约或视觉基线求绿；若闭包不能等价迁移，P4B 保持在 `9b41d1e` 可回退。文件函数对照只接受 namespace 别名与注册时机这两类已声明差异，不借拆分顺带改变业务或补私有状态。

RED 记录：静态 `Ran 3 / FAILED (failures=5)`（四 renderer 未迁、两组 Board 闭包未迁；未迁页面边界用例通过），日志 `tests/p4b-static-red.log`。首次浏览器夹具误用不存在的 `session.findBoard`、对 hidden 日期调用 fill、并误把专属 `pf-board-digest` 当通用摘要；修正为公开 `session.getBoard(...getBoard...)` 的真实 API/轮次键、显式 DOM value 赋值与专属结构指纹后，才有有效失败基线。以上均只改测试不碰产品。最终 RED 为浏览器 11 PASS / 7 FAIL，只缺四路由、两组首屏投影与四个缺件拦截；日志 `tests/p4b-browser-red.log`。

GREEN 记录：P4B 静态/装载护栏 33/33；浏览器 18/18，日志 `tests/p4b-browser-green.log`。完整矩阵 API 136（12 项既有安全跳过）、Markdown 9、门闩 14、视觉清单 9、P1 7、P2 12、P3 12、P4A 14、P4B 18、对象 45、契约 169、变异 4、请求隔离 8、高频 54、链路 161，全过，日志 `tests/p4b-matrix.log`。P1 失败曾暴露两项阶段断言写死：顶层注册集合与重绘重注册次数；按已声明设计更新为四顶层注册、重绘零重复注册且显式验证替换语义，非放宽。视觉 verify 123 PASS / 0 FAIL，120 个结构/计算样式指纹全部一致，PNG 漂移 59 仅作既有环境提示，未刷新基线，日志 `tests/visual-verify-p4b.log`。真实 AI/RAG 全 mock，未部署。

### 6.2 P4C 详细测试方案（v154 基线，先于接口设计与实现）

回退提交为 `3d5ff9e`。P4C 迁移黄历（含 `huangli_pair` 共用舞台）、三组合婚、紫微、个人中心，并删除入口旧 renderer 映射。新增 `test_portal_p4c_boundaries.py` 与 `test_portal_p4c.js`，先在未迁移基线运行，预期模块、描述符、hook 与路由适配器全部缺失；不得通过改 rk、Board、SSE、DOM 或视觉基线求绿。

| 编号 | 可执行断言 | 拦截的具体回归 |
|---|---|---|
| P4C-S1 | `renderHuangli/hlApplyMode`、`renderMarriage/renderPairResult/titleForPair`、`renderZiweiEntry/zwS/zwRender`、`renderProfile/pfState` 各在唯一模块；入口不再定义四组 renderer | 复制 renderer、把私有状态塞回入口、跨阶段混迁 |
| P4C-S2 | 14 个导航描述符恰好各注册一次；`huangli_pair` 有 `stageFeature:"huangli"`、`onRoute` 与独立快照归属；三组合婚和紫微/profile 描述符完整 | 旧 hash 丢路由、双人择日另建 stage、快照串到单人会话 |
| P4C-S3 | profile 模块唯一注册 `onReadingPersisted/resetProfileView`；入口只保留依赖 navigate 的 `rerenderCurrentPage` 与 `closeNavigation`；紫微模块唯一注册 `restoreSnapshot/questionSelector`；snapshot.js 不直接认识 zwS/zwRender | hook 双注册、下层反向调用视图、紫微快照恢复丢槽位 |
| P4C-S4 | 入口不再有旧 renderer fallback 映射，navigate 经 `Portal.features[feat]` 且所有 descriptor 必须就绪；四个新模块任一缺件即 fail-closed | 装了脚本未注册、缺文件仍空白、路由静默降级 |
| P4C-D1 | 首屏确认 14 个 descriptor、紫微两个适配器与 profile 两个 hook；四个模块缺件均报“基础模块未加载完整” | 页面 registry 不完整、profile/紫微回调丢失 |
| P4C-D2 | `#/huangli_pair` 只产生一个 `#p-stage-huangli`，无 `#p-stage-huangli_pair`；`hl-tabs` 自动切 pair；切回 personal 保持同一 stage 节点与同一日历/历注容器 | 双人择日被拆成第二个 stage、别名切 tab 丢失、DOM id 重复 |
| P4C-D3 | 逐个导航三组合婚/黄历/紫微/profile，spy 对应 descriptor 的 render 均被调用；紫微 descriptor 的 `questionSelector()` 为 `#zw-q` | 描述符注册但不被 router 使用、旧 fallback 仍在 |
| P4C-D4 | 登录档案后紫微真实排盘，调用 `restoreSnapshot` 适配器返回 true；profile `onReadingPersisted` 调用唯一 profile render，reset hook 可安全执行 | 紫微视图状态恢复丢失、profile hook 指向第二份实现 |
| P4C-D5 | 全程 mock AI/RAG、真实 calc；新增用例纳入统一矩阵，原 161 链路与 120 视觉指纹不回退 | 用静态断言替代真实行为、跨阶段回归 |

测试停止条件：任一断言失败先修产品或修正有证据的测试夹具；不得删测试、降断言或刷新视觉基线。若四组闭包不能等价迁移，保持 `3d5ff9e` 可回退。

## 7. P0 实施顺序与当前基线

1. 先跑完整矩阵，记录当前阶段计数与耗时。
2. 写 `portal_sources.py` 与 `test_portal_bundle.py`；在 `web/portal/` 不存在时仍读 `web/portal.js`，保证六处护栏可无感切换。
3. 六处护栏切 bundle 读取，逐处对比断言数量；失败必须先修读取器，不允许删断言。
4. 加视觉采集脚本并生成一次基线；把清单入库、截图留在忽略目录。
5. 重新跑 `node tests/js/run_matrix.js`，与当前基线逐项对照。
6. 文档写清实际通过数、跳过项、mock 范围、未部署范围。

## 8. 通过标准

| 阶段 | 最低标准 |
|---|---|
| P0 | 源码 bundle 读取器 + 装载契约 + 视觉基线可用；完整矩阵不低于现有通过数；无新增误报 |
| P1 | base/board/stage 抽出后，对象契约、归档摘要、重绘保活、视觉指纹全过 |
| P2 | reading/snapshot/storage 抽出后，断流重试、completed 门、跨号乱序、刷新快照全过 |
| P3 | api/forms/account 抽出后，表单必填、出生地联动、登录自动排盘、注册弹窗宽度全过 |
| P4 | 每个功能迁移后该功能的 7 个浏览器场景与视觉指纹全过； projector 仍恰好一个 |
| P5 | `portal.js` 只剩编排；全仓无重复功能函数；全矩阵绿；文档与版本号同步 |

任何阶段出现无法在该阶段修复的回归，回到上一阶段提交，不带病继续拆分。

## 9. 执行记录

### 拆分前基线

`node tests/js/run_matrix.js`：全部阶段通过。API 109（12 项既有安全跳过）、Markdown 9、请求代次 14、对象 45、对象契约 169、变异探针 4、请求隔离 8、浏览器高频 54、浏览器链路 161。日志：`tests/matrix-baseline-p0.log`。

### P0 实施结果

- 新增 `tests/api/portal_sources.py`：固定加载顺序读取 portal bundle；拆包未开始时只读 `web/portal.js`，出现 `web/portal/base.js` 后要求全部清单模块存在。六处源码护栏切换到 bundle，断言集合不减。
- 新增 `tests/api/test_portal_bundle.py` 10 项：脚本集合/顺序/版本、同步 classic script、依赖顺序、缺模块 fail-closed、生命周期与功能渲染函数唯一、12 个 projector 恰好一次、无第二份 FEATURES 注册表、下层不反向依赖上层。
- 新增 `tests/js/capture_portal_baseline.js`：`record` 固定 AI/horoscope 并录制一次真实 calc；`capture` 以 fixture 重放采集 12 功能 × 2 视口 × 5 状态 = 120 张截图；`verify` 比对结构/计算样式指纹。截图存本地忽略目录，清单 `tests/frontend-baseline.json` 入库（120 条，475,607 字节）。
- 新增 `tests/js/test_portal_visual_manifest.js` 9 项并纳入 `run_matrix.js`：只校验入库清单 schema，完整视觉比对因截图/fixture 属本地资产而保留独立命令。
- 修复视觉采集脚本三处测试自身缺陷：固定 `Date.now()` 导致解读卡 id 复用；`fillBeforeCast` 功能换盘必须先填新问题再 cast；追问等待条件应读对象而非 `.pf-hist-fu.done` 类名。均为测试基础设施问题，未改产品代码。

### 最终验证

- `node tests/js/run_matrix.js`：全部阶段通过。API **119**（12 项既有安全跳过，较基线 +10）、Markdown 9、请求代次 14、视觉清单 9、对象 45、对象契约 169、变异探针 4、请求隔离 8、浏览器高频 54、浏览器链路 161。日志：`tests/matrix-final-p0.log`。
- `VISUAL_MODE=verify node tests/js/capture_portal_baseline.js`：**123 PASS / 0 FAIL**，120 个结构/样式指纹完全一致；截图 PNG 哈希漂移 59 项，按设计仅作提示，不作为阻断条件（字体/抗锯齿/绘制时序会造成字节差异，自动判定以结构指纹为准）。日志：`tests/visual-verify.log`。
- `git diff --check`、Python `py_compile`、新增 JS `node --check` 均通过。真实 AI 全程 mock；未部署、未 push；P1–P5 当时尚未执行。

### P1 实施与验收（v150，2026-12-03）

- 只迁 `portal/base.js`、`portal/stage.js`、`portal/board.js`。`S` / RequestGate / Board registry / OUT_CACHE 都只有一份，入口保留单例别名；解读、快照、功能页仍留入口。OUT_CACHE 仅通过 stage 的 `outputSnapshot` / `restoreOutput` 被存量快照访问。
- `portal_sources.py` 修复“开始拆包就要求所有未来模块存在”的 P0 阶段性错误：只扫描已迁模块，并拒绝 HTML 缺失引用及目录未登记 JS；新增 `MODULE_DEPENDENCIES` 拓扑校验，集合、加载顺序和前置依赖均断言。
- 与 HEAD 原源码剔注释/空白对照 22 个迁移函数代码全等价。`test_portal_boot.js` 7 项通过，包含缺 board fail-closed、实际注册调用、舞台节点身份、输出槽保活、重复 render 无异常。
- 发现原设计把四个闭包都描述为首屏前注册不准确：六爻/奇门在顶层，梅花/塔罗嵌套在自己的 render 中。P1 依照真实源码保留迟注册；register 保留旧直接赋值的替换语义，重复 render 不把新闭包误判为冲突。P4 才把这些实现和依赖一起迁出并改为加载前注册。
- 最终完整矩阵：`node tests/js/run_matrix.js` 全部通过。API **122**（含新增 reader/依赖图 3 项，12 项既有安全跳过）、Markdown 9、请求代次 14、视觉清单 9、P1 启动 7、对象 45、契约 169、变异 4、请求隔离 8、高频 54、链路 161。日志：`tests/matrix-final-p1-complete.log`。
- `VISUAL_MODE=verify node tests/js/capture_portal_baseline.js` **123 PASS / 0 FAIL**，120 个指纹完全一致；未重新 capture、未改 `tests/frontend-baseline.json`。PNG 哈希漂移 59 仍为既有环境噪声，仅记录，不作为判定条件。日志：`tests/visual-verify-p1.log`。
- 实际 AI 调用始终 mock；未部署。P0/P1 当时未 push，后续已作为同一回退基线提交。下一阶段须用 `Portal.hooks.saveStageSnap` / `onReadingPersisted` 切断原规划中的 reading→snapshot/profile 回环，不能直接依赖上层。

### P2 实施与验收（v151，2026-12-03）

- 先执行新增测试并记录预期 RED：P2 静态边界 4/4 fail（模块尚未迁移），浏览器报告三个公开命名空间缺失。设计确认后才迁出 `portal/storage.js`、`portal/reading.js`、`portal/snapshot.js`；入口由 5,118 行降至 4,401 行。
- reading 持有唯一 sessOf/归档/新提问/SSE/追问/参与人实现；snapshot 持有原 epoch/token 快照与恢复；storage 持有三个命盘缓存键。31 个迁移函数以 `4cf6da8` 为基线，函数级归一化对照只回退声明过的 hook/适配器替换，全部等价。
- reading 增加原代码发现的两项依赖注入：`requireLogin/profileAuth`，连同 `saveStageSnap/onReadingPersisted` 白名单，不直接调用账号/个人中心实现。`onReadingPersisted` 仍受原 `!noRefresh && S.feature === "profile"` 限制；失败与显式 `completed:false` 都不保存。
- snapshot 由功能 `restoreSnapshot` 适配紫微，不在通用模块引用 `zwS/zwRender`。本阶段原渲染留在入口，适配仍调用这两个唯一实现；P4 再随功能模块迁出。
- `Portal.storage.chartKey("ziwei")` 成为紫微旧 `ZW_STORE` 的唯一来源；未登录启动复用 `Portal.snapshot.clearAll`，不再复制任一前缀/键表扫描。`storageVersion:2` 与 `zs-snap-*` 格式不变。
- 新增 `test_portal_p2_boundaries.py` 4 项、`test_portal_p2.js` 12 项：EOF 失败→同轮重试、显式失败、完成后 hook、个人中心原门闩、参与人快照、三键兼容、双人舞台快照、过期清理、三模块缺件 fail-closed。P2 JS 已纳入 `run_matrix.js`。
- 先修测试自身对原实现的错误假设：渐进依赖图不得提前要求 P3 forms；恢复测试不得误删待恢复快照；adapter 白名单仅允许具名 `restoreSnapshot/questionSelector`，不能反向读功能 renderer。断言强度不减。
- 完整矩阵：API **126**（12 项既有安全跳过）、Markdown 9、门闩 14、视觉清单 9、P1 启动 7、P2 契约 12、对象 45、契约 169、变异 4、请求隔离 8、高频 54、12 功能链路 161；`node tests/js/run_matrix.js` 全部通过。日志：`tests/matrix-final-p2.log`。
- `VISUAL_MODE=verify node tests/js/capture_portal_baseline.js`：**123 PASS / 0 FAIL**，120 个结构/计算样式指纹与基线一致，未刷新 `tests/frontend-baseline.json`。日志：`tests/visual-verify-p2.log`。纯前端模块与入口 bump v151；stage/board 保持 v150，CSS 未改。真实 AI 全 mock；未部署。

### P3 实施与验收（v152，2026-12-03）

- 先于实现记录 P3 静态 4 项和浏览器无三模块的预期 RED；设计确认后迁入 `portal/api.js`、`portal/forms.js`、`portal/account.js`。入口由 4,401 行降至 3,551 行，功能页面和个人中心未在本批迁移。
- `profileRequest` 继续捕获发起时 profileId/token，并交给 owner/scope/ticket 门闩；仅一个 `PROFILE_REQUEST_OWNER` 位于 api。account 继续使用原 `S.profileBirthLoading` 单飞字段，同账号改名不清会话。
- 所有出生、历法、地点、双人、日期时间控件原样迁出并导出兼容名，第二份 `segSet` 也收编在 forms。forms 只经 Portal.api 发起同一 `profile:pair-import` 请求，不持有 Reading 与账号实现。
- 双人 `pairFormParams` 通过 onPartner 注入 plain raw 数据；account 唯一的适配器再以 `Core.Person` 冻结 Partner，沿用 `Portal.reading.setPartner`。不允许 forms 自己复制 Reading/Person 生命周期。
- account 只经 rerenderCurrentPage/resetProfileView/closeNavigation 三个固定回调跨层：个人中心 pfState 仍由入口原实现代理恢复初始值，P4 才将注册与实现一起迁到 profile。登录、换号、storage 监听与 auth 弹层节点绑定仍各一次。
- 新增 `test_portal_p3_boundaries.py` 4 项、`test_portal_p3.js` 12 项：出生/地点/时间收集、Partner 同源、login/reg 宽度、桌面/移动注册、出生地必填、A→B 迟到及三模块缺件。真实 AI/RAG 全 mock。
- 修正 A→B 测试夹具的时序：不是路由内嵌 page.evaluate、也不靠固定 sleep，而由 Node 显式阻塞 A、等 B 完成、放行 A，确保“迟到”可重复。保持原请求隔离断言，不删测试或放宽覆盖。
- 完整矩阵：API **130**（12 项既有安全跳过）、Markdown 9、门闩 14、视觉清单 9、P1 启动 7、P2 契约 12、P3 契约 12、对象 45、契约 169、变异 4、请求隔离 8、高频 54、12 功能链路 161。日志：`tests/matrix-final-p3.log`，命令 `node tests/js/run_matrix.js` 全过。
- 新模块与入口 bump v152，已迁移的 base/stage/board/reading/snapshot/storage 保持各自版本，CSS 未改。真实 AI 全 mock，未部署。
- `VISUAL_MODE=verify node tests/js/capture_portal_baseline.js`：**123 PASS / 0 FAIL**，120 个结构/计算样式指纹与基线一致，截图哈希漂移 59 为既有提示，未刷新基线。日志：`tests/visual-verify-p3.log`。真实 AI 全 mock，未部署。

### P4A 实施与验收（v153，2026-12-03）

- 先于实现建立静态与页面失败基线，再确认首页/管理员/六爻/奇门的 descriptor + 渐进路由设计；不碰梅花、塔罗的迟注册闭包和 P4C 的紫微/黄历/profile 适配。入口由 3,551 行降至 3,011 行。
- 新增 3 项静态边界：功能 renderer 唯一，六爻/奇门 Board projector 随页面注册且 descriptor 唯一，管理员内存状态及原事件绑定只存在一份。`portal_sources.py` 支持已迁功能的文件集合，不要求未来模块提前存在。
- 新增 `test_portal_p4a.js` 14 项：首屏前三个 renderer + 两个 projector 注册、首页真实卡片导航及舞台节点身份、奇门方法与年命、备注打开/Escape 单例关闭、管理员内存鉴权/日志/关闭、四种功能模块缺件 fail-closed、无 JS 异常。测试已纳入 `run_matrix.js`，不建立第二套 12 功能业务场景。
- 源码护栏两处按真实 bundle 边界校正：八字选项卡顺序只检查 `renderBazi` 函数体，功能 descriptor 声明次数限定为 1；奇门运行时测试选择真实已有 `#qm-method`，不是修改生产 id。原断言目标与覆盖未减少。
- 完整矩阵：API **133**（12 项既有安全跳过）、Markdown 9、门闩 14、视觉清单 9、P1 启动 7、P2 契约 12、P3 契约 12、P4A 页面 14、对象 45、契约 169、变异 4、请求隔离 8、高频 54、链路 161；命令 `node tests/js/run_matrix.js` 全过，日志：`tests/p4a-matrix.log`。真实 AI/RAG 全 mock，未部署。
- 视觉 verify **123 PASS / 0 FAIL**，120 个结构/计算样式指纹全部一致，PNG 哈希漂移 59 仅作既有环境提示；未刷新基线。日志：`tests/visual-verify-p4a.log`。新增 JS `node --check`、新增 Python `py_compile`、`git diff --check` 均通过。P4A 独立提交，之后才进入 P4B。

### P4B 实施与验收（v154，2026-12-03）

- 先建立静态与页面失败基线，再确认八字/梅花/塔罗/占星四模块 descriptor + projector 前移设计。新增 `test_portal_p4b_boundaries.py` 3 项与 `test_portal_p4b.js` 18 项，纳入统一矩阵；入口 3,011→2,034 行。
- 修正两处测试自身问题：`ReadingSession` 只有 `getBoard(rk)` 无 `findBoard`，跨槽用 `Portal.core.findBoard`；注册夹具名去掉连字符以符合后端 `[A-Za-z0-9_]{2,24}`。P1-2 断言同步为四个顶层 projector，P1-5 改为重绘不重复注册并显式验证直接替换/还原语义。均为夹具/设计同步，不放宽覆盖。
- 完整矩阵 API 136（12 项既有安全跳过），P4B 18 项与其余阶段全过；视觉 verify 123 PASS / 0 FAIL，120 指纹一致。日志：`tests/p4b-matrix.log`、`tests/visual-verify-p4b.log`。P4B 独立提交 `3d5ff9e`。

### P4C 实施与验收（v155，2026-12-03）

- 先固化 P4C 方案（6.2 节）与失败基线：静态 3 项共 12 处失败、浏览器 8 项失败且 4 项行为不变量已通过；只读审计确认四组闭包边界、适配器现状与需同步的阶段断言。日志：`tests/p4c-static-red.log`、`tests/p4c-browser-red.log`。真实注册 + mock AI/RAG，排除夹具错误。
- 机械迁移黄历/三合婚/紫微/profile 四组函数文本，逐字校验 13 个关键函数零改写；入口 2,034→约 220 行。按真实边界同步断言：P2 两项（紫微适配器/缓存键改到 ziwei.js）、P4B 一项（未迁移页面断言反转）、P4C 一项 hook 计数改为精确 `" = "` 匹配避免 `===` 误报。均不放宽覆盖。
- 修正 P4C 两处测试观测点：舞台 `ready=1` 复用分支不调 render，测试先清 ready 标记强制走 render；`onReadingPersisted` 调模块闭包 `renderProfile` 而非描述符属性，改为观测真实重绘（marker 被移除）。产品代码未因测试改动。
- 发现并修复一处真实设计缺陷：reading.js 初版直接读 `Portal.features[S.feature]` 触发"下层不反向依赖上层"护栏，改为护栏已登记的 `Portal.features[S.feature].questionSelector` 具名适配器形式；HTML 脚本顺序对齐 `MODULE_PATHS` 登记顺序。
- 完整矩阵：API **139**（12 项既有安全跳过）、Markdown 9、门闩 14、视觉清单 9、P1/7、P2/12、P3/12、P4A/14、P4B/18、P4C/12、对象 45、契约 169、变异 4、请求隔离 8、高频 54、链路 161，全部通过；日志 `tests/p4c-matrix.log`。视觉 verify **123 PASS / 0 FAIL**，120 指纹一致；日志 `tests/visual-verify-p4c.log`。真实 AI/RAG 全 mock，未部署，P4C 独立提交形成回退点。

## 7. P4C 后回归修复测试方案（v156，2026-12-03）

### 7.1 背景与复现事实

用户线上反馈两处问题，本地复现后确认性质不同：

- **个人中心 `Cannot read properties of undefined (reading '390')`**：线上加载 `portal.js?v=143`（P0 前老版），老版 `resetProfileView` 重置 `pfState` 时漏 `selected` 字段；带 id=390 的历史记录进入 `paintProfile` 时 `pfState.selected[390]` 崩溃。本地 v155 迁移时已按审计建议补齐 `selected: {}`；用 mock 历史 id=390 + 触发 `resetProfileView` + 进个人中心复现，无错误。**修复已在代码库，线上需部署后生效**。
- **导入本人信息后切农历，日期不换算**：v155 本地稳定复现。导入公历 1990-06-15 后点农历，`-ly/-lm/-ld` 仍为默认 `1990/1/1`，`birthCollect` 收集到错误农历日期（会算错盘）。根因 `forms.js` 的 `applyCal()` 只调 `refreshBirthBtn` 重绘按钮文字，不做历法换算。

### 7.2 测试矩阵（先于设计与实现）

**A. 后端换算端点（新增 `tests/api/test_calendar_convert.py`）**
- C1 `lunar_python` 双向往返：公历 1990-06-15 → 农历 1990-5-23 → 公历 1990-06-15；跨年 2000-01-01 → 农历 1999-11-25 往返一致。
- C2 端点 `GET /api/calendar/convert?from=solar|lunar&y=&m=&d=` 返回 `ok:true` 与目标三元组；非法参数（月 13、非数字、超范围）返回 `ok:false`，不抛 500。
- C3 静态护栏：`forms.js` 声明换算法与竞态/降级留痕；`resetProfileView` 重置字面量必须含 `selected: {}`（防老版缺陷回归）。

**B. 浏览器契约（新增 `tests/js/test_calendar_switch.js`，接入 run_matrix.js）**
- D1 合婚页导入本人信息（公历 1990-06-15）→ 点农历 → `-ly/-lm/-ld` 变为 `1990/5/23`、按钮文字 `农历 一九九〇年五月廿三`、`birthCollect` 返回 `calendar:"lunar"` + 换算值。
- D2 从农历切回阳历 → `-date` 回到 `1990-06-15`、`birthCollect` 返回 `calendar:"solar"` + 公历值（往返一致）。
- D3 档案原本是农历（导入时 `init.calendar:"lunar"`）不被初始化换算覆盖原值；只有用户点击切换才换算。
- D4 竞态：快速连点 阳历→农历→阳历，最终字段与最后一次点击一致，无中途结果回填（序号 token 门闩）。
- D5 降级：mock 换算端点 500，按钮 seg 回滚到原历法、字段不被改写、`console.warn` 留痕、toast 提示；不静默吞错。
- D6 个人中心回归：mock 历史 id=390 + 触发 `resetProfileView` + 进个人中心 → `#pf-body` 正常渲染历史卡、无 pageerror；验证 `selected` 字段已补齐。

**C. 停止条件**
- 任何一项失败先定位是夹具还是产品；修夹具需有证据且不放宽断言。
- 换算端点不得引入独立农历算法源（必须复用 `lunar_python`）。
- 全矩阵 + 视觉 verify 必须零回退；AI/RAG 全 mock，不部署。

### v156 实施与验收（2026-12-03）

- 复现固化：`reading '390'` 用 mock 历史 id=390 + `resetProfileView` 确认本地 v155 无错、线上 v143 老版漏 `selected`；农历用导入公历 1990-06-15 后切农历，字段变 `1990/1/1`、`birthCollect` 拿到错误农历，确认会算错盘。
- RED：API 4/5 失败（端点/helper/前端护栏缺失，profile selected 1 项通过证明修复在位）；浏览器 4/10 失败（换算、竞态、降级），6 项行为不变量通过。日志 `tests/calendar-red.log`。
- 实现期真实缺陷修正：端点首版 Query 用 `year/month/day` 而前端发 `y/m/d`，浏览器契约抓到 HTTP 422 → 端点参数别名对齐；前端首版 `applyCal` 删除后遗漏初始化调用，改 `refreshBirthBtn`。均为实现缺陷，非放宽测试。
- GREEN：API 5/5、浏览器 10/10；完整矩阵全部阶段通过（API 144 / 12 skip，历法 10，其余与 v155 一致）；视觉 verify 123 PASS / 0 FAIL、120 指纹一致。日志 `tests/calendar-green.log`、`tests/v156-matrix.log`、`tests/visual-verify-v156.log`。AI/RAG 全 mock，未部署。
