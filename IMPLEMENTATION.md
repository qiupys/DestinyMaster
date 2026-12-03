# 项目实现说明

> 本文记录十功能的实现方式、引擎与接口映射、数据模型与关键机制，供接手者快速定位「某个功能在哪实现、走什么链路」。
> 功能的用户侧说明见 `README.md`；前端样式见 `FRONTEND_DESIGN.md`；后端工程约定见 `SOFTWARE_ENGINEERING.md`。

## 1. 功能 → 引擎 → 接口映射

| 功能 | 入口 hash | 确定性引擎 | calc / 排盘接口 | deduce 入口 | 语料 |
| --- | --- | --- | --- | --- | --- |
| 八字 | `#/bazi` | `server/bazi.py` | `/api/bazi/calc` | `/api/bazi/deduce` | rag_kb / bazi |
| 紫微 | `#/ziwei` | `server/chart.py`（py-iztro）+ `server/horoscope.js`（iztro sidecar） | `/api/chart` + `/api/horoscope` + `/api/ziwei/calc` | `/api/ziwei/deduce` | rag / iztro-learn |
| 八字合婚 | `#/bazi_marriage` | `server/marriage.py::bazi_marriage` | `/api/bazi_marriage/calc` | `/api/bazi_marriage/deduce` | rag_kb / bazi |
| 紫微合婚 | `#/ziwei_marriage` | `server/marriage.py::ziwei_marriage` | `/api/ziwei_marriage/calc` | `/api/ziwei_marriage/deduce` | rag / iztro-learn |
| 梅花 | `#/meihua` | `server/meihua.py` | `/api/meihua/calc` | `/api/meihua/deduce` | rag_kb / meihua |
| 六爻 | `#/liuyao` | `server/liuyao.py` | `/api/liuyao/calc` | `/api/liuyao/deduce` | rag_kb / liuyao |
| 奇门 | `#/qimen` | `server/qimen.py` | `/api/qimen/calc` | `/api/qimen/deduce` | rag_kb / qimen |
| 塔罗 | `#/tarot` | `server/tarot.py` | `/api/tarot/calc` | `/api/tarot/deduce` | tarot.retrieve_excerpts |
| 占星 | `#/astrology` | `server/astrology.py`（pyswisseph） | `/api/astrology/calc` | `/api/astrology/deduce` | rag_kb / astrology |
| 老黄历 | `#/huangli`（含 personal/pair 两 tab） | `server/huangli.py` | `/api/huangli/calc` + `/month` | `/api/huangli/deduce` | rag_kb / huangli |

合婚两种只给「可核对论据与关系结构」，不给匹配分数。黄历双人择日 `huangli_pair` 保留为后端端点/历史分类/AI 规则，入口合并进老黄历 tab。

## 2. 确定性引擎要点

- **八字**：四柱 + 十神 + 藏干 + 五行 + 神煞 + 大运 + 流年；支持阳历/农历、日期/四柱反查（`pillars_to_date`）。
- **紫微**（`chart.py`）：py-iztro 在**主线程**排盘（PythonMonkey 不能进线程池），大限/流年由独立 Node sidecar `horoscope.js` 按立春/节气界计算。API 与紫微工厂只异步等待 Node 进程，不阻塞事件循环；目标运限为空时 fail-closed。命盘是有状态大对象存内存 `CHARTS`，id 索引。`server/asset_check.py` 启动校验 `horoscope.js` 与 `web/vendor/marked.min.js` 的存在和 sha256。
- **合婚**（`marriage.py`）：双人四柱/命盘 + 跨盘对照；双方参数存 payload `_pair`。
- **梅花**（`meihua.py`）：时间/数字/手动/随机起卦，本卦+互卦+变卦+动爻；random 分支用 `sha256(问题|time_ns|random64)` 派生，问题为并列变量。
- **六爻**（`liuyao.py`）：coin/time/number/random/manual 五种起卦；京房八宫 64 卦程序化生成，世应/纳甲/六亲六神/旬空月建日辰/动变；`deck` 为 6 位 6/7/8/9 串。
- **奇门**（`qimen.py`）：时家转盘，24 节气×3 元局表；`method=chaibu`（交节即换）/ `zhirun`（符头为纲，正授/超神/接气，芒种大雪置闰）；地盘/值符值使/九星/八门/八神/旬空驿马门迫击刑入墓。局数星门只由定局表定，年命/用神/起局时间仅改解读焦点。
- **塔罗**（`tarot.py`）：78 张（大阿卡纳 22 + 四花色各 14），三张/凯尔特十字；正逆位在解读前锁定，`question_seed` 派生抽牌，`deck` 锁盘。
- **占星**（`astrology.py`）：pyswisseph 回归黄道 + Placidus 宫制（高纬回落整宫），日月上升中天 + 10 行星 + 12 宫 + 相位 + 元素；`sun_sign(月,日)` 纯查表供塔罗星座。`PLANET_MEANING`/`HOUSE_MEANING` 注入 payload meaning 字段。
- **黄历**（`huangli.py`）：农历、宜忌、二十八宿、神煞、物候；29 项字段（见 `DESIGN_REFERENCE.md` 第三章）。

## 3. 数据模型与链路

- **SQLite schema**（v147，`server/db_schema.py`）：profiles / messages / summaries / feature_history / personal_memory 全部在 `profile.db()` 新连接首次建立时一次迁移；`history._ensure_table`/`memory._ensure_table` 只确保取得已初始化连接，不在读写热路径重复 DDL/PRAGMA。旧库补 `parent_id`、`completion_status`、`messages.dedupe_key`；缓存查询由 `(profile_id,feature,dedupe_key,completion_status,id DESC)` 索引覆盖。删号同时清个人记忆。
- **原子记录**：`feature_history` 一条 = 问题 + AI 解读 + 个人信息 + 追问链 + `completion_status`。`parent_id` 实现追问父子链（list/stats 只算顶层）；`get_detail()` 归一到 root 带 `followups[]`；删除连坐子记录。只有 `completed` 记录可命中同题缓存；`partial/failed` 保留为用户可见留痕但不回放为成功答案。
- **前端对象模型**（v117，`web/reading-core.js`）：后端一行 ↔ 前端一个 `Reading`。`Person`=用户信息快照（本人来自登录档案，双人功能经 `pairFormParams`→`setPartner` 写入对方），`Reading.persons` 冻结解读当时的参与人（中途改档案不影响旧解读追问）；`ReadingSession` 管当前轮/归档/去重/快照，按 `feature+slot` 隔离（紫微命格盘 vs 运势盘不同 slot）。注册表 `FEATURES` 声明每功能 `arity`（1/2）与 `needsBirth`，`currentPersons()` 据此构造快照。DOM 属性只是对象的渲染投影。单测 `node tests/js/test_reading_core.js`，架构护栏 `tests/api/test_reading_core_guard.py`。
- **RequestGate**（v146，`web/request-gate.js`）：所有异步落地同时校验账号 epoch、scope 最新 ticket 和 owner。同一 scope 新请求淘汰旧请求，账号 id 变化淘汰旧账号全部在途响应；同账号仅改名字仍保留会话。Profile、AI 流、各 calc、黄历日历/历注、紫微 chart/horo 与快照延时恢复均走门闩。门闩不参与盘面身份，Board/rk 与 Board→DOM 单向投影不变。
- **快照单仓位**（v148）：`ReadingSession.toJSON` 使用 `storageVersion:2`，每个运行时 Board 对象仅序列化一次；Reading 保存 `boardKey`，别名保存到 `boardAliases`，latestBoard 只保存键。WeakMap 防止同一 Board 的深拷贝重复；孤儿 Board 保存时补入仓库。恢复时新格式共享冻结对象，旧格式内嵌正文继续兼容；独立 Reading.toJSON 仍为完整自包含结构。仅改变持久化格式，不改 Board/rk/对话生命周期。
- **portal 拆分测试基线与 P1 单例**（v149–v150）：`tests/api/portal_sources.py` 按固定清单、实际迁移集合与依赖图读取源码护栏，缺件或未登记模块 fail-closed。v150 新增 `portal/base.js`（唯一 S / gate / DOM 工具）、`stage.js`（舞台与 OUT_CACHE 唯一所有者）、`board.js`（Board 登记、纯投影与 putBoard）。入口只保留单例别名；快照通过 stage 窄接口读写输出槽。梅花/塔罗嵌套闭包的迟注册时机在 P1 保持，P4 再随功能整体迁移。前端 portal 与新增模块版本 bump v150，CSS 不变。
- **portal 共享解读与快照模块**（v151）：`portal/reading.js` 统一 sessOf、轮次查找/归档、参与人、SSE 与追问，`portal/snapshot.js` 统一 epoch/token 快照、输出槽自愈和紫微视图恢复适配，`portal/storage.js` 统一三类命盘缓存键和清理。reading 以具名 Portal.hooks 消费账号、个人中心和保存回调，snapshot 通过 feature.restoreSnapshot 恢复原紫微视图；不新增状态源，不改 SSE 协议或 storageVersion:2。P2 新增 4 项源码边界和 12 项浏览器契约，覆盖 EOF/显式失败重试、hook 门闩、双人快照与三类缺件。入口/新增模块 v151，CSS 不变。
- **portal 表单/账号分离**（v152）：`portal/api.js` 是 profileRequest 和 owner 唯一所有者，`portal/forms.js` 是出生/历法/地点/双人/日期时间控件唯一所有者，`portal/account.js` 持有档案加载/登录注册/AI 门禁。双人表单将 Partner 原始数据回注 onPartner，由 account 适配器构造 Core.Person 后交给 reading；forms 不实例化 Person、不持 Reading。账号经三类具名回调请求当前页重绘、个人中心重置及关闭抽屉，不直接持有 pfState/router。P3 12 公共契约含 A→B 迟到、注册弹层桌面/移动和三模块缺件；API/静态新增至 130 项（12 项既有安全跳过），多终端回归保持 12 功能与视觉不变。
- **portal 首批功能页分离**（v153/P4A）：`portal/home.js`、`portal/admin.js`、`portal/features/liuyao.js`、`portal/features/qimen.js` 以 `Portal.features.<name> = {render}` 注册；渐进 router 优先读注册 renderer，余留页面仍走临时旧函数映射。base 增加 `Portal.ui` 七组无状态共享片段，forms 导出共享 `baziQS`；六爻/奇门原 Board projector 随页面迁入并在首屏前注册，奇门备注/委托事件及管理员内存口令均保持单份。新增 3 项源码边界及 14 项页面/管理员/缺件契约，入口 3,551→3,011 行；余留 renderer 到 P4B/C 继续迁移，不改任何协议或样式。
- **portal 八字/梅花/塔罗/占星页分离**（v154/P4B）：`portal/features/{bazi,meihua,tarot,astrology}.js` 持有四个 renderer、原页面闭包及 `bzAnalysisHTML/SIGN_SYM/signSym`；入口仅保留单例别名与渐进路由，fallback 仅余黄历与三组合婚。梅花/塔罗 Board projector 从 render 内迟注册移到模块顶层唯一注册，八字/占星沿用 board.js 专属只读投影。P4B 3 项静态边界与 18 项页面契约含首屏 12 projector、手动卦名、真实 calc 锁盘、八字运限和登录占星缓存；P1 启动断言同步为四个顶层注册与重绘不重复注册。入口 3,011→2,034 行，DOM/rk/SSE/快照/样式均不变。
- **portal 剩余页面收口**（v155/P4C）：`portal/features/{huangli,marriage,ziwei}.js` 与 `portal/profile.js` 持有黄历、三组合婚、紫微、个人中心全部 renderer 与私有闭包，入口 2,034→约 220 行、只保留启动/路由/`rerenderCurrentPage`/`closeNavigation`。14 个功能全部经 `Portal.features[feat]` 描述符路由，旧 renderer fallback 删除。黄历双描述符的 `stageFeature:"huangli"` + `onRoute` 让 `#/huangli_pair` 复用同一舞台与日历节点、快照按 `huangli_pair` 独立归属；紫微描述符提供 `restoreSnapshot`/`questionSelector` 适配器，snapshot.js 与 reading.js 只经适配器访问视图实现；profile 模块唯一注册 `onReadingPersisted/resetProfileView`。13 个关键函数逐字等价迁移，P4C 静态 3 项与浏览器 12 项通过，DOM/rk/SSE/快照/样式不变。
- **去重 key**：`_dedupe_key` = 问题 + 完整 payload；前端 rk = 问题 + 确定性盘面身份（塔罗 deck、梅花卦象、六爻 when+deck、奇门 method+局、黄历日期+双人、八字出生参数+scope、紫微 chart id、占星生日+时分+出生地）。严格相等才算同轮。
- **归档**：`archiveRound` 只归档含 `.p-ai` 的轮；双人合婚盘面/提问卡不被归档清空。
- **追问**：全部走 `/api/history/followup`，带 hid + 问题，prompt 带此前要点保持结论一致；未登录不落盘、无追问条。

## 4. 登录态与个人信息

- **命盘类（八字/紫微/占星）**：登录以档案 `profile.birth` 为唯一源，进页自动排盘、收起表单、三段平级（盘面/提问/AI）；sessionStorage `CHART_CACHE` 三 key（`bz-chart-v1`/`zw-chart-v1`/`as-chart-v1`），信息不变不重排，仅 `profileBirthChanged` 清缓存。占星「修改出生信息」就地展开写回。
- **占卜类（梅花/塔罗/黄历）**：不自带命盘，导入个人信息+提问，绿框 `.p-bazi-gate` 放表单首位。
- **约束注入**：梅花 deduce `_bazi_complete(pid)` 门禁缺出生信息则拒绝；塔罗 `#tr-star` → `use_star=1` 用 `astrology.sun_sign` 注入太阳星座；黄历 `use_bazi=1` 注入八字。注入文本存 payload，开关状态入去重 key。
- **个人化**：唯一来源 `personal_memory`（`memory.personalization_text()` → `history.personalization()` 注入所有 prompt）。自动画像 `user_profile` 链路已删除。

## 5. RAG 检索

- 八字/梅花/塔罗/占星/黄历/合婚用 `rag_kb`（docs/kb 九领域）；紫微用 `rag`（docs/iztro-learn）。
- 塔罗不走模糊检索：`tarot.retrieve_excerpts` 按 slug 一牌一篇精确取文献，追问按焦点牌置顶。
- 梅花按本卦序号 `rag_primary_idx` 精确锁本卦语料 + 动爻标准爻称召回爻辞；占星 top8/2800；八字/黄历 top5/1400。
- 语料共 628 篇 / 9 领域 + 6ygua 47 本 2252 章 + iztro-learn 21 篇。新增/修改后同步运行目录并用 `/api/kb/stats` 核对。

## 6. AI 链路与重启恢复

- 全部经 `ai.stream_completion_events`（delta / completed / failed）→ `features.common.answer_events` 流式 + 系统免责 + 落 `feature_history` + followup；首轮与追问共用同一条链路。只有 completed 进入缓存。
- 紫微统一走 `/api/ziwei/calc` + `/api/ziwei/deduce`，不再有独立 deduce 路由。无缓存命中时从请求出生参数确定性重算命盘，再用 async Node 获取今日/目标运限；目标运限为空应明确失败，不进入 prompt 生成。
- **Markdown 显示边界**（v147，`web/markdown.js`）：marked 12.0.2 解析后用真实 DOM 白名单消毒；流式、完成、历史详情、追问四处只调 `SafeMarkdown.render`。允许表格/列表/粗斜体/安全链接，删除脚本、图片、iframe/SVG、`on*`、style 与 `javascript:` 链接。marked 缺失时转义为纯文本。
- 前端 `streamToUrl` 检测响应 content-type：非 `text/event-stream` 的 JSON 错误直接显示 `error` 文字。

## 7. 历法切换换算与个人中心回归（v156）

- 后端 `server/features/support_routes.py` 新增 `convert_calendar(from_cal, year, month, day)` 与 `GET /api/calendar/convert`（Query 别名 `from/y/m/d`），复用 `lunar_python` 双向换算；非法日期返回 `ok:false` 并留痕，不抛 500、不写库、免登录。
- 前端 `web/portal/forms.js` 的 `birthFieldsBind` 改为用户点击 `-cal` 按钮时经 `convertCalendar` 异步换算：源 solar 读 `#pfx-date`、源 lunar 读 `#pfx-ly/-lm/-ld`，回填目标字段并重绘按钮。`calSeq` 序号门闩防连点竞态；失败 `warn("calendar.convert")` + toast + seg 回滚，字段不改写。初始化（含档案农历原值）只重绘不换算，避免覆盖档案。
- 个人中心 `reading '390'` 为线上 v143 老版 `resetProfileView` 漏 `selected` 字段；本地 v155 已补齐，本批仅加静态护栏与浏览器 D6 回归，不改产品代码。线上生效需单独部署（待用户授权）。
- 验证：新增 `tests/api/test_calendar_convert.py`（5）与 `tests/js/test_calendar_switch.js`（10），接入 run_matrix.js；API 144 / 12 项既有安全跳过，历法 10/10，完整矩阵全部阶段通过；视觉 verify 123 PASS / 0 FAIL。
