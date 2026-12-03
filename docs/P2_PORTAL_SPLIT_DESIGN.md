# portal.js 拆分设计

日期：2026-12-02。基线：提交 `026314a`（v148）。本文定义边界与实施顺序；各阶段下方保留原设计并记录落地后的实测修正。

## 1. 现状证据

`web/portal.js` 现在 5,524 行、184 个顶层函数。它是唯一页面入口，同时承担状态、路由、快照、表单、请求、SSE、归档、追问、9 组功能视图和个人中心。

行级操作密度（包含该操作的行数，不是执行次数）：

| 操作 | 行数 |
|---|---:|
| `innerHTML =` | 88 |
| `fetch(` | 32 |
| 事件绑定（`onclick` / `onchange` / `addEventListener` 等） | 146 |
| `Core.` 对象模型调用 | 28 |
| `requestGate.` 调用 | 44 |
| `SafeMarkdown` | 4 |

最大函数：`renderBazi` 325 行、`renderHuangli` 276 行、`renderMeihua` 255 行、`renderAstrology` 221 行、`paintProfile` 199 行、`streamToUrl` 172 行、`renderQimen` 132 行、`zwDetailHTML` 73 行、`zwBind` 73 行。

现有分区可作为拆分起点：Board 投影 L32–352、舞台与重绘 L376–457、工具 L462–651、路由 L652–674、快照 L674–914、通用渲染 L914–949、弹层 L949–1001、出生/地点/双人/日期控件 L1001–1585、登录注册 L1586–1649、首页 L1650–1711、八字 L1712–2075、梅花 L2077–2331、塔罗 L2332–2473、占星 L2474–2694、黄历 L2695–2970、归档/追问/流式 L2971–3475、个人中心 L3477–4055、紫微 L4056–4778、合婚 L4779–4983、六爻 L4984–5133、奇门 L5134–5339、管理员 L5386–5524、启动 L5341–5385。

## 2. 目标与不变量

目标不是把 5,524 行平均切碎，而是建立四个不可穿越的边界：

1. **状态边界**：Board/Reading 仍是唯一解读真相源；拆分不增加 DOM 状态源。
2. **请求边界**：SSE、RequestGate、失败回滚仍各只有一个实现。
3. **投影边界**：Board→只读 HTML 只由投影层负责；功能视图只渲染交互盘面。
4. **装配边界**：`portal.js` 最终只剩启动、路由与页面编排。

不变量：

- 不改 `Reading.rk` / `data-rk` / dedupe key / Board 深冻结 / `storageVersion:2` 快照格式。
- 不改 `requestGate` 的 scope、owner、账号 epoch 语义；不绕过 `completed` 完成门。
- 不复制 `preserveOutputs`、`archiveRound`、`archiveBeforeRepaint`、`streamToUrl`、`currentPersons`、`followNote`。
- 不改页面 URL、DOM id、CSS 类名；不引入 React/Vue/TypeScript/打包器。
- 不顺手重写 HTML 快照、流式渲染合帧、功能注册表或后端接口。

## 3. 最终文件与依赖

文件放在 `web/portal/`，入口仍是 `web/portal.js`；功能模块放 `web/portal/features/`。全部为普通 `<script>`，按固定顺序同步加载，无 `defer`/`async`/动态 import。

| 文件 | 职责 | 主要导出 |
|---|---|---|
| `portal/base.js` | 建命名空间、`S`、`pageEpoch`、DOM/转义/提示工具、功能渲染注册表 | `Portal.core` / `state` / `gate` / `ui` / `features` |
| `portal/storage.js` | `CHART_CACHE`、`chartCacheGet/Set/Clear`、sessionStorage 键规则 | `Portal.storage` |
| `portal/api.js` | 带账号与 owner 代次的 `profileRequest`（不吞旧响应）；其它功能 fetch 原样保留 | `Portal.api.profileRequest` |
| `portal/stage.js` | `stageEl/dropStages`、`OUT_CACHE`、`preserveOutputs/clearOutCache` | `Portal.stage` |
| `portal/board.js` | `putBoard`、唯一 `BOARD_VIEWS` registry、modal-free 通用/命盘/合婚/黄历投影 | `Portal.board.put/view/register` |
| `portal/forms.js` | 出生、地点、双人、日期/农历控件模板与绑定 | `Portal.forms` |
| `portal/reading.js` | `sessOf`、`currentPersons/setPartner`、`archiveRound/archiveBeforeRepaint`、`streamAI/streamToUrl`、追问 | `Portal.reading` |
| `portal/snapshot.js` | 舞台快照保存/恢复、过期清理、`restoreOutputsOnly` | `Portal.snapshot` |
| `portal/account.js` | 登录门禁、`loadProfileBirth/setProfile`、`authParam`、账号清理 | `Portal.account` |
| `portal/home.js` | 首页渲染 | 注册 `home` |
| `portal/features/bazi.js` | 八字页面、十神/神煞分析、命盘表单与提问 | 注册 `bazi` |
| `portal/features/ziwei.js` | 紫微盘、宫位/运限、紫微缓存与快照适配 | 注册 `ziwei` |
| `portal/features/meihua.js` / `tarot.js` / `liuyao.js` / `qimen.js` | 各自起卦/抽牌/起局视图 | 各自功能 |
| `portal/features/huangli.js` | 个人黄历 + 双人择日子功能、`hlApplyMode` | 注册 `huangli` / `huangli_pair` |
| `portal/features/astrology.js` | 占星本命盘 | 注册 `astrology` |
| `portal/features/marriage.js` | 三组合婚视图包装与共享双人结果渲染 | 注册 3 个合婚路由 |
| `portal/profile.js` | 个人中心、历史详情、记忆 | 注册 `profile` |
| `portal/admin.js` | 管理员弹层与日志 | `Portal.admin.open` |
| `portal.js` | 启动事件、hash 路由、页面编排；不再含功能渲染细节 | 启动 `Portal.boot` |

依赖方向固定为：

```text
reading-core / request-gate / markdown（已有，不改）
                    │
           base ── storage ── api
          /   \       \
      stage   board   forms
          \    /
         reading
            │
        snapshot ── account
            │         │
            └── features / home / profile / admin
                         │
                     portal.js（最后加载，启动路由）
```

规则：

- 上层可调用下层公开成员；下层不得引用上层功能函数。
- 功能模块只注册渲染器与可选适配器，不实现对话生命周期。
- 只有 `portal.js` 在全部模块加载完成后执行首次 `navigate` 与事件绑定。

## 4. 关键耦合的处理

### 4.1 Board 投影注册与视图闭包

L32–352 的通用与命盘/合婚/黄历投影可先机械迁移，但**并非全部 Board 投影都是纯函数**：`meihua` 使用 `guaCard`（L2253–2276），`tarot` 使用 `S.tarotCards`、`noteItem/showCards`（L2365–2416），六爻/奇门在 L5084–5339 注册自己的投影。

处理：BOARD_VIEWS registry 与 `boardView` dispatcher 永远只有一个，位于 `board.js`。纯投影先迁；上述四者在功能模块迁移时连同必要闭包一起迁，并通过 `Portal.board.register(feature, projector)` 注册。不得在 board.js 反向 import 功能视图，也不要求在首批改造这些闭包的数据来源。

P1 实测边界（必须尊重现有闭包）：六爻/奇门原本就在顶层、入口渲染前注册；梅花/塔罗的 projector 与 `guaCard`/`showCards` 一起嵌在各自 `render()` 内，只有进入页面后才存在。**P1 只改为向 `Portal.board.register` 登记，保持这段既有迟注册时机，不违反边界提前迁函数**；P4 把 projector 连同依赖的视图闭包一同迁入功能文件后，才实现在该功能脚本加载时完成注册，早于入口首次渲染。归档不得因延后注册退回旧 DOM HTML。视图局部 projector 仍只能读冻结 Board 与其必要的只读视图数据，不得包含 AI 按钮与生效的交互事件。`register` 保留原直接赋值的替换语义：每次 render 新建的闭包身份不同，静态护栏保证每功能只声明一次，不得把合法的重复 render 当冲突拒绝。

### 4.2 黄历路由依赖 `hlApplyMode`

现状 `navigate()`（L868–910）在 alias 和首次渲染后调用 `hlApplyMode("pair")`，它由 `renderHuangli` 内部在 L2770 赋值。拆分后不能把黄历状态放回路由。

处理：功能注册表增加可选钩子：

```text
Portal.features.huangli = {
  render,
  stageFeature: "huangli",          // huangli_pair 复用同一舞台
  onRoute: function (mode) {...}    // 仅路由可见的适配，不得创建第二份会话状态
}
```

`navigate()` 只执行 `route.render()` 与 `route.onRoute("pair")`，不读取黄历内部变量。

### 4.3 紫微快照依赖 `zwS/zwRender`

现状 `restoreStageSnap` L755–762 直接操作紫微状态并重绘。拆出紫微后若保留这段，快照层会反向依赖功能。

处理：注册可选 `restoreSnapshot(snapshotState, root)`。快照层只负责识别 `zwState` 存在并回调；紫微模块负责视图/宫位/年份恢复顺序。Board 恢复与输出槽回填仍由公共快照层统一完成，功能不得自行写 sessionStorage。

### 4.4 `archiveBeforeRepaint` 与 `sessOf` 的位置

两者属于“解读生命周期”，不属于舞台。`archiveBeforeRepaint` 移入 `reading.js`，`sessOf` 也由 `reading.js` 提供；`stage.js` 只保留节点保活。

### 4.5 `ROOT_SEL/QBOX_SEL` 与 `segSet` 等共享小件

- `ROOT_SEL/QBOX_SEL` 不再复制两张表；快照、归档、提问定位统一调用 `Core.def(feature).root/qbox` 或 `Core.outsOf(feature)`。这是一次纯等价替换，必须在拆分前有静态断言覆盖。
- `segSet`（L2074）虽在八字块附近，却是合婚/黄历共用的分段控件函数，随 `forms.js` 迁移；不得留在八字功能文件。
- `CHART_CACHE` 移入 `storage.js`；账号清理调用 `Portal.storage.clearCharts()`，避免账号模块知道每个功能缓存键。`S.profileBirthLoading` 单飞状态归 `account.js`，只允许本模块写。

### 4.6 登录切换与页面刷新

`setProfile` 需要重建当前页，`account.js` 不反向调用路由。它使用入口处固定的具名回调：

```text
Portal.hooks.rerenderCurrentPage = function () { navigate(S.feature, true); };
```

### 4.7 解读链路与快照/个人中心的互相调用

现状还有五个容易被忽略的跨层回环（后两个由 P2 迁移代码时发现，按真实源码补齐）：

- `streamToUrl` 在完成后调用 `saveStageSnap`（L3409–3410）；
- 具有个人中心路由条件的解读完成后调用 `renderProfile`（L3404，受 `noRefresh` 约束）；
- `qboxFor` 把紫微的两个提问框特判写在公共函数里（L3094–3096）。
- `streamToUrl` 调用 `requireLogin()`，实际实现仍在账号闭包。
- `bindFollowBar` 调用 `pfAuth()`，实际实现仍在个人中心闭包。

处理为五个固定接口，不引入事件总线：

- `Portal.hooks.saveStageSnap`：由 snapshot 注册；reading 只在完成时调用，不直接 import snapshot；
- `Portal.hooks.onReadingPersisted`：由 profile 注册；未在个人中心时保持空操作，不改变现有刷新语义；
- 功能注册表可选 `questionSelector(container)`：紫微接管槽位选择，其它功能默认读 `Core.def(...).qbox`。
- `Portal.hooks.requireLogin`：P2 由入口原账号守卫直接注入，P3 改由 account 模块注入；阅读层不得自定义免登录降级。
- `Portal.hooks.profileAuth`：P2 由入口原 `pfAuth` 注入，P4 随个人中心所有者迁移；追问参数序列化保持原样。

`onReadingPersisted` 保留源码的真实条件 `!noRefresh && S.feature === "profile"`，不是无条件给所有追问刷新个人中心。上述回调只在用户发起解读时执行，模块加载阶段不会运行。禁止再扩张成任意字符串频道。除上述具名接口外，下层不得引用上层功能函数。

### 4.8 视图私有状态与表单适配

`pairFormParams` 末尾写 `setPartner`（L1405）；它不是纯表单模板。抽表单时通过 `Portal.forms.pairFormParams(..., { onPartner })` 接收 reading 提供的回调，forms 不 import Reading/Person。

`pfFeaturesOf` 的历史筛选别名与 `pfState` 全部分段状态留在 `profile.js`；账号清理不再改它的内部结构，而是由 profile 注册固定的 `Portal.hooks.resetProfileView()` 供账号生命周期调用。`loading.*`、`mhDrawing/trDrawing/asDrawing`、`lastPair` 等同样保持在功能所有者内部，禁止聚合成新的全局状态杂物箱。

`OUT_CACHE` 只由 stage 管理；snapshot 不得直接改字典，使用 stage 提供的保存/取回输出槽接口，保持出槽节点身份与事件绑定。

`S.busy=false`、`ReadingSession.busy=false` 在当前代码中是控制噪声，不得趁拆包把它们“修正”为 `S.busyKeys[bkey]` 或开始流式状态。全体 `ReadingCore.toJSON/fromJSON`、契约探针与 public 键都不属于本设计。

## 5. 加载顺序与故障策略

`web/index.html` 底部顺序（`?v=` 按批次更新，未改文件可保持原版本）：

```text
request-gate.js → reading-core.js → portal/base.js → portal/storage.js → portal/api.js →
portal/stage.js → portal/board.js → portal/forms.js → portal/reading.js →
portal/snapshot.js → portal/account.js → portal/home.js →
portal/features/{bazi,ziwei,meihua,tarot,liuyao,qimen,huangli,astrology,marriage}.js →
portal/profile.js → portal/admin.js → portal.js
```

- `base.js` 必须最先执行；`portal.js` 必须最后执行。
- 每个模块开头校验依赖命名空间，缺失直接 `throw new Error("...未加载")`，与现有 `reading-core` / `request-gate` 的硬失败一致；禁止静默降级。
- 只在 `portal.js` 末尾进行一次首屏渲染，防止某功能文件尚未注册时命中空路由。
- 不启用 `defer`，避免改变目前同步脚本执行顺序与 DOM 可达性。

## 6. 分阶段实施与验收

每个阶段单独提交、单独跑矩阵；上一阶段全绿才做下一阶段。

### P0 基线与护栏（不改产品逻辑）

1. 跑 `node tests/js/run_matrix.js` 固化 API 109、对象 45、契约 169、浏览器 54/161。
2. 采集桌面 1280×900 与移动 390×844 的 12 功能截图基线（首页、盘面、已解读、归档、追问五种状态），产物放忽略目录，哈希与清单入设计记录。
3. 新增测试侧 `portal_sources.py`：按固定模块清单读取全部 portal 源码，供现有源码护栏使用。先让 `test_reading_core_guard.py`、`test_frontend_tokens.py`、`test_bazi_liuyue.py`、`test_ziwei_palace_focus.py`、`test_no_silent_except.py`、`test_runtime_assets.py` 全部切到 bundle 读取，并保持断言不放松。
4. 增加启动契约断言：入口最后、`reading-core`/`request-gate`/`markdown` 在前、每个模块 `?v=` 存在、无重复 `src`。

P0 已实施（2026-12-02）：`tests/api/portal_sources.py` 提供固定 bundle 读取器，六处源码护栏全部切换；`tests/api/test_portal_bundle.py` 锁定装载顺序、版本、唯一定义和 12 个 projector；`tests/js/capture_portal_baseline.js` 以录制/重放 fixture 采集 12 功能 × 2 视口 × 5 状态共 120 张截图，结构/计算样式指纹写入 `tests/frontend-baseline.json`，截图与 fixture 留本地忽略目录。`tests/js/test_portal_visual_manifest.js` 纳入矩阵。详见 `docs/P2_PORTAL_SPLIT_TEST_PLAN.md` 第 6 节。产品代码未改，不 bump 静态资源版本。

### P1 只抽纯投影与舞台

1. `base.js`：移出 `S`、`pageEpoch`、`esc/$/$$/warn/toast`、功能注册表；不移动业务函数。
2. `board.js`：只移出 L32–352 的 registry、dispatcher 和该范围内的纯 Board 投影与 `putBoard`。meihua/tarot/liuyao/qimen 的投影仍暂留原位置并写入同一个 registry，P4 随各自闭包迁移。
3. `stage.js`：移出 `stageEl/dropStages/preserveOutputs/clearOutCache`，并给 snapshot 窄输出槽接口。

验收：对象契约快照、归档摘要、重绘保护、紫微切宫位保持完整；`test_frontend_tokens.py` 的八字选项顺序仍可通过 bundle 断言。

P1 已实施（2026-12-03，v150）：`base.js` 提供唯一 `S` / requestGate / DOM 工具，`stage.js` 持有舞台与 OUT_CACHE，`board.js` 持有纯 Board registry / projector / putBoard。原入口用别名连接三个单例，不复制实现；快照仍留在入口，只通过 `outputSnapshot` / `restoreOutput` 访问缓存。`tests/api/portal_sources.py` 改为读取已迁移模块，拒绝 HTML 缺件、目录未登记脚本和依赖顺序冲突。新增 `test_portal_boot.js` 7 项：单例身份、首屏实际注册调用、舞台保活、重复渲染、缺模块失败。经源码核对，梅花/塔罗迟注册保持到 P4，不在 P1 强行前移。122 项 API（12 项既有安全跳过）、完整浏览器矩阵和 120 个视觉指纹通过。产品 portal 与新增模块均 bump v150，CSS 未改。

### P2 抽共享解读链路

1. `reading.js`：`sessOf`、归档、去重、参与人、`streamToUrl/streamAI`、追问条；完成回调改为 `Portal.hooks.*`。
2. `snapshot.js`：舞台快照与输出槽恢复；注册 `saveStageSnap` hook；紫微先接 `restoreSnapshot` 适配。
3. `storage.js`：命盘缓存键与清理。

验收：断流失败与同轮重试、completed 门、归档只读、历史追问、刷新清空、A→B 换号、乱序响应全部通过。**此处不改变任何流协议。**

### P2 实施设计（测试先行确认后）

新增 `storage.js → reading.js → snapshot.js`，顺序仍由 HTML 与依赖图共同锁定。它们是原代码的块级迁移，不创建空壳、不改异步执行顺序：

- `Portal.storage`：`getChart/setChart/clearCharts`；`CHART_CACHE` 是唯一位于 storage 中的三键事实源，入口 `profileBirthChanged` 与 `clearUserData` 共用 `clearCharts`。
- `Portal.reading`：迁出 `sessOf`、重绘归档、选择器派生表、轮次查找/归档、新提问准备、Person 快照、完整 `streamToUrl`、追问绑定与重绑。入口通过同名局部别名供尚未迁移的功能继续使用；`_partnerDraft` 只有这一份。
- `Portal.snapshot`：迁出保存、恢复、输出槽自愈与快照清理。保存时仍由 `Core.serializeFeature` 产出 `storageVersion:2`，外层 key、字段、`snapRestored` 标记与 100ms × 20 次等待全部不变。
- `Portal.hooks` 由 base 只创建一次并具有固定成员：`saveStageSnap`、`onReadingPersisted`、`requireLogin`、`profileAuth`、`rerenderCurrentPage`、`resetProfileView`。这是显式依赖表，不是事件总线；P2 只注册前四个，后两个到 P3/P4 才注册。
- `streamToUrl` 内的 `requireLogin()` 改为 `Portal.hooks.requireLogin()`，追问 URL 的 `pfAuth()` 改为 `Portal.hooks.profileAuth()`；入口分别以原有函数直接注入。缺 hook 在真正发起用户操作时明确抛错，不得静默跳过鉴权。
- `!noRefresh && S.feature === "profile"` 的原判断原地保留，只把 `renderProfile()` 替换为 `onReadingPersisted()`；不打穿 noRefresh，不在首轮 feature 页额外刷新个人中心。`finish()` 成功后才调 `saveStageSnap`，失败路径完全不调。
- snapshot 通过 `Portal.reading.rootSelector/rebindFollows` 使用下层能力；`Core.restoreFeature → feature.restoreSnapshot → 输出槽 → 归档 → rebindFollows` 的顺序不变。P2 的 `Portal.features.ziwei.restoreSnapshot` 在入口中配置，仍调用原 `zwS/zwRender`；snapshot 不直接认识紫微。
- `snapshot.js` 只注册一次 `Portal.hooks.saveStageSnap = Portal.snapshot.save`，避免回调链自引用。入口继续负责首次 navigate 和全部已有事件；本阶段不迁 `api/forms/account/home/profile/admin`、不迁任何功能 Board 闭包。

实现后先跑新增静态/浏览器契约，再跑原矩阵和视觉，函数级比对只接受上述 hook 与适配器差异；通过后形成 P2 独立提交并 push，commit 即 P3 回退点。

### P3 抽表单与账号

1. `api.js`：先抽 `profileRequest`，保持 profileId/token/owner/ticket 四重捕获不变。
2. `forms.js`：出生/城市/双人/日期控件原样迁移。
3. `account.js`：登录注册、档案载入、门禁、账号清理；注册 `rerenderCurrentPage` hook。

验收：注册弹窗宽度、双栏合婚行高、出生时间与地点必填、登录后自动排盘、跨标签换号。

### P3 实施设计（测试先行确认后）

以 `7922575` 为可回退基线，新增 `api.js`、`forms.js`、`account.js`，保持经典脚本固定顺序，不事先引入功能模块。迁移仍是非连续的源码块整体迁出，不把无关 UI 函数乘隙搬走。

- **api**：`profileRequest`、唯一 `PROFILE_REQUEST_OWNER` 原样迁出。每次读取 profileId/token 后才创建 fetch，并以 gate 的 owner/scope/ticket 决定结果是否可落地。`Portal.api.profileRequest` 是共享函数，`profileOwner` 供 account 的单飞加载复用；feature 的 `stageEl()` owner 不变。
- **forms**：从 `segBind/segVal` 到农历与日期时间控件整块迁出，补入原靠后声明的 `segSet`。原有 `CAL_ICON/LN_DAYS/GZ60/GEO_DATA/dp*/lp*` 仍是同一份。`birthFields* / placeFields* / pair* / dateTime* / openDateLookup / openLunarPicker` 以兼容原名导出，入口用别名保持现有功能调用。
- `pairFormBind` 继续使用同一 `profileRequest(stageEl(), "profile:pair-import")`，登录守卫经 `Portal.hooks.requireLogin`；forms 不引用 account 实现。`pairFormParams` 构造 plain raw `{role,name,gender,birth}` 后调用注入的 `onPartner`，forms 不实例化 `Core.Person`，不写 Reading。
- `Portal.forms.configure({onPartner})` 由 account 在装载后仅注册一次，回调执行 `Portal.reading.setPartner(new Portal.core.Person(raw))`。缺失注入不再静默丢 Partner，真正调用双人表单时明确报错；account 退出或重渲染不覆盖此稳定绑定。
- **account**：迁入原 authParam、门禁、档案读取、setProfile/renderUser、openAuth/doAuth/submitAuth 与弹层节点绑定。`loadProfileBirth` 的方法名、单飞 ticket 与 `S.profileBirthLoading` 字段不变。`profileAuth` 在 account 产生与原 pfAuth 完全相同的无前导 `&` 字符串；P4 前入口 `pfAuth` 仅作别名。
- `restoreLocal()` 原样负责 localStorage 登录态和未登录快照清理，只在入口启动末尾调用。storage 监听、modal x/mask 事件绑定仍各一次，监听回调走同一 `setProfile(p,{fromStorage:true})`。
- account 通过 `Portal.hooks.rerenderCurrentPage()` 请求原页面分支：当前为 profile 时走原 renderProfile，否则 navigate(true)。`setProfile` 只在 accountChanged 调用，doAuth 保持每次成功调用。`resetProfileView()` 暂由入口写原 pfState 初始结构，P4 再迁注册；`closeNavigation()` 仅转交原 closeNav，不形成任意事件频道。

测试：先确保新增 4 个源码边界和 P3 公共模块契约 RED→GREEN，再恢复全部 P2 生命周期、12 功能矩阵和视觉基线。通过后单独 commit/push，作为 P4 的唯一实施起点。

### P4 抽页面功能

顺序按耦合从低到高：

1. `home.js`、`admin.js`。
2. `liuyao.js`、`qimen.js`，连同各自 Board projector 与纯卦盘/奇门渲染迁移。
3. `meihua.js`、`tarot.js`，各自连同 projector 的 `guaCard` 或牌义闭包；注册表动态登记后先验证归档卡不丢摘要。
4. `astrology.js`、`bazi.js`。
5. `marriage.js`（三路由共享结果渲染）。
6. `huangli.js`（舞台复用 + 模式钩子；`hlApplyMode` 留在其内部）。
7. `ziwei.js`（最大、含缓存与快照适配，最后）。
8. `profile.js`（历史/记忆/详情，依赖最多）。

每个功能迁移后必须保留其页面首个渲染、对象写回、DOM 投影、追问、归档、刷新和退出场景。禁止把 `currentPersons` 等共享逻辑复制到功能文件。

### P4A 实施设计（测试先行确认后）

- base 扩展原 `hero/sec/term/toolHero/resultTitle/aboutDetails/steps` 七组无状态 UI 片段，`Portal.ui` 仍是唯一导出；forms 增加原 `baziQS`。入口仅为余留功能提供函数别名，不保留第二份实现。功能模块将别名绑定到 `Portal.ui/forms/reading/account/storage/api/stage/board` 的公开接口。
- `home.js`、`features/liuyao.js`、`features/qimen.js` 登记 `Portal.features.<name> = {render}`。六爻/奇门的 renderer、Board projector、qmNote 状态及原委托事件一起迁出。首页卡片仍只赋同一个 feature hash；不把 navigate/go 放进页面模块。
- `admin.js` 持有原 adminKey/adminTab、登录/列表/日志与现有 admin modal 事件；只公开 `Portal.admin.open`。口令不重写、不持久化，数据只 mock 验证。
- 渐进路由：已注册页面用 `Portal.features[feat].render`，余留功能暂时走原映射。home 分支强制要求描述符，防止装了脚本未注册而静默空白。个人中心/紫微/黄历分支保持不变至 P4C，P4C 才删除最后一组旧映射。
- 目录仍用 `MODULE_PATHS + HTML` 双集合同源，新增模块缺硬依赖立即抛错；首次 navigate 仍只在 portal.js 末尾。A 阶段只新增四个页面文件及必要共享片段，不把梅花/塔罗闭包提前抽出。
- A 清单：P4A 静态与浏览器的 RED→GREEN，P1/P2/P3 契约不删，原 161 链路及 120 视觉一致后独立 commit/push。
- 实测记录：入口由 3,551 行降到 3,011 行；共享 UI 与 `baziQS` 实现各一份，home/admin/liuyao/qimen 均按上述边界迁出，未提前触碰 P4B 的梅花/塔罗闭包或 P4C 的适配器。新增静态 3 项、页面 14 项，统一矩阵 API 133、对象/契约/请求隔离/高频/161 链路全过；120 个结构/样式指纹保持原基线。独立提交前只做记录与语法检查，真实 AI/RAG 全 mock，未部署。

### P4B 实施设计（RED 基线确认后）

- RED 基线：静态 5 项失败（四个模块缺失、投影未前移），浏览器 7 项失败（四路由缺失、梅花/塔罗首屏仍用兜底摘要、四个缺件未 fail-closed）。夹具中注册名已改为 `/^[A-Za-z0-9_]{2,24}$/`，P4B-10 以真实注册+自动排盘通过，排除测试自身错误。日志：`tests/p4b-static-red.log`、`tests/p4b-browser-red.log`。
- 迁移边界：`bazi.js` 收 `bzAnalysisHTML` 与 `renderBazi`；`meihua.js` 收 `renderMeihua`、`guaCard`、`mhBoardView`；`tarot.js` 收 `renderTarot`、`xcard`、`noteItem`、`showCards`、`trBoardView`；`astrology.js` 收 `SIGN_SYM`、`signSym`、`renderAstrology`。入口只保留别名与渐进路由，不再定义这四个 renderer。
- 投影时机：梅花/塔罗的 projector 从 render 内部移到模块顶层，在页面首次渲染前登记；保留 `Portal.board.register` 的替换语义，不改归档只读投影内容。八字/占星继续由 `board.js` 的专属投影登记，不在功能模块重复注册。
- 依赖方向：四个模块只绑定 `Portal.core/state/gate/ui/board/stage/storage/reading/snapshot/forms/account/api` 的公开别名；不复制 S、RequestGate、SSE、Board registry 或表单实现。缺任一基础命名空间立即抛错；重复注册立即抛错。
- 路由边界：`portal.js` 启动检查必须发现四个新描述符；渐进 fallback 仅余黄历与三组合婚。P4C 再处理黄历/紫微/profile 的受限适配与旧映射收口，本批不提前修改。
- 不变量：出生档案联动、八字大运/流年/流月、梅花手动卦名、塔罗牌阵/牌签、占星缓存/经纬度、rk、DOM 与样式全部沿用原函数文本；只改所在文件、公开别名来源和 projector 注册时机。
- 实测记录：入口由 3,011 行降到 2,034 行；B 四模块按上述边界迁出，梅/塔罗 projector 在首屏前完成唯一注册。新增静态 3 项、页面 18 项；P1 两项旧断言按设计精确更新。统一矩阵 API 136、对象/契约/变异/隔离/高频/161 链路全过；120 个结构/样式指纹保持原基线。独立提交前仅记录与语法检查，真实 AI/RAG 全 mock，未部署。

### P4C 实施设计（RED 基线确认后）

- RED 基线：静态 3 项共 12 处失败（四模块缺失、14 描述符不齐、入口残留旧 renderer 与 hook 注册、路由未收口）；浏览器 8 项失败（描述符/路由/questionSelector/profile hook/四模块缺件 fail-closed），4 项必须保持的行为不变量已通过（黄历单舞台、紫微适配器恢复、无 JS 异常）。夹具用真实注册 + mock AI/RAG，排除测试自身错误。日志：`tests/p4c-static-red.log`、`tests/p4c-browser-red.log`。
- 只读审计确认四组闭包边界：黄历 `portal.js:154-421`（含跨层 `hlApplyMode`）、三组合婚 `:1725-1927`（三者共用 `renderMarriage/renderPairResult/titleForPair`）、紫微 `:995-1720`（11 张顶层常量表 + 30 余个 `zw*` helper）、个人中心 `:423-993`（`pfState` 及全部 `pf*` 闭包，hook 在 `:1996-2004`）。目标归属 `features/huangli.js`、`features/marriage.js`、`features/ziwei.js`、`profile.js`。
- 迁移边界：`huangli.js` 收 `renderHuangli`、`hlApplyMode` 与黄历全部私有闭包，注册描述符 `huangli`（`stageFeature:"huangli"`、`onRoute`）与 `huangli_pair`（`stageFeature:"huangli"`、独立快照归属），双人择日仍由 `hlApplyMode("pair")` 切同一舞台的 tab，不新建 `#p-stage-huangli_pair`；`marriage.js` 收三合婚共用实现，注册三个描述符；`ziwei.js` 收 `zwS/zwRender` 与全部紫微闭包、11 张常量表和 `restoreSnapshot` 适配器，并新增 `questionSelector` 适配器（命格槽 `#zw-q`、宫位槽 `#zw-dq`）；`profile.js` 收 `renderProfile`/`pfState` 及全部 `pf*` 闭包，唯一注册 `onReadingPersisted` 与 `resetProfileView`。
- 适配器与 hook：`snapshot.js` 不认识 `zwS/zwRender`，仍只经 `Portal.features.ziwei.restoreSnapshot` 恢复视图状态；`reading.js` 的 `qboxFor` 读取 `Portal.features.ziwei.questionSelector` 替代紫微硬编码分支，缺省仍用 `QBOX_SEL`。`rerenderCurrentPage` 与 `closeNavigation` 留在入口（依赖 navigate/closeNav），`onReadingPersisted` 只调用 `Portal.features.profile.render()`，`resetProfileView` 重置 profile 模块私有的 `pfState`（含 `batchMode/selected` 等全部字段）。
- 依赖方向：四个模块只绑定 `Portal.core/state/gate/ui/board/stage/storage/reading/snapshot/forms/account/api/hooks` 的公开别名，不复制 S、SSE、Board registry、表单或账号实现。缺任一基础命名空间立即抛错；重复注册立即抛错。`pfAuth` 使用账号模块 `Portal.account.profileAuth`，消除入口局部同名遮蔽。
- 路由收口：`navigate` 删除旧 renderer fallback 映射，统一经 `Portal.features[feat]`；profile 与 ziwei 特例改由描述符的 `stageFeature/onRoute/restoreSnapshot` 表达，`huangli_pair` 别名仍复用 `huangli` 舞台并按 `huangli_pair` 存取快照。启动检查要求全部 14 个描述符就绪，任一模块缺件即 fail-closed。
- 既有断言同步：按真实 bundle 边界反转 `test_portal_p4b_boundaries.py` 的“未迁移页面留在 SHELL”与 `test_portal_p2_boundaries.py` 的“入口注册 restoreSnapshot 适配器/紫微缓存键在 SHELL”断言，改到目标模块验证；这是同步设计，不是放宽。
- 不变量：所有迁移函数文本原样保留，只改所在文件与别名来源；`Reading.rk`/`data-rk`、`storageVersion:2`、SSE `completed` 门、epoch/token 校验、紫微恢复顺序、`profile` 门闩与批量删除、DOM id 与视觉样式全部不变。
- 验证计划：完成后跑全矩阵与 `VISUAL_MODE=verify`，120 个结构/样式指纹不回退；真实 AI/RAG 全 mock，不部署；独立提交形成 P4C 回退点。

### P5 收口

- `portal.js` 只剩 L652–674 路由、L865–912 页面分发、L5341–5385 启动事件和入口编排。
- 删除已迁移函数留下的重复定义；全仓 `rg "function renderBazi"` 只应命中一个模块。
- 更新 `FRONTEND_DESIGN.md`（前端文件职责）与 `IMPLEMENTATION.md`；为本批写 changelog。
- 最后再评估是否把 HTML 快照投影化；**不与拆分同批进行**。

## 7. 测试与护栏策略

拆分是等价迁移，不以“新测试全绿”替代旧行为：

- `run_matrix.js` 每个阶段必跑；浏览器高频与 12 功能链路是主要回归网，真实 AI 继续 mock。
- 源码护栏改为读取 bundle，而仍检查同一不变量：`Core.followNote`、`Core.outsOf`、`BOARD_VIEWS` 唯一 registry、`preserveOutputs`、`archiveBeforeRepaint`、`sessOf`、`Core.findReadingById`、`sess.find/begin/finish`、`putBoard` 各功能一次、快照 epoch/token 校验。
- Board 视图不再要求所有 projector 位于同一文件：增加“每个功能恰好一个 projector 注册”的测试，并用真实 DOM 验证归档卡没有 `.tool-ai/.p-suggest/.p-switch`、摘要非空；这比按 `generalBoardView→boardView` 的源码区间巡查更准确。
- 阶段 P1 的静态源码面可能变大，只要源码面新断言全过即合理；`test_no_silent_except.py` 必须同时扫描全部模块并报告文件名与行号。
- 测试侧 `portal_sources.py` 固定读取顺序，`web/portal/**/*.js` 集合与 index 的 script src 集合必须一致，避免“加了文件没加载”或“加载了文件没被任何护栏扫描”。
- 增加模块契约测试：所有 `Core.FEATURES` 均有注册渲染器；注册的页面都能被 `navigate` 找到；不存在重复功能注册；启动时必须报出缺失模块。
- 视觉回归：同视口截图与基线做像素差异，重点检查紫微宫位卡、八字选项卡、黄历双人切换、合婚双栏与移动端抽屉。
- 性能验证只测可控项：脚本数、`DOMContentLoaded`、首屏 JS 解析时间、一次功能切换的 Layout 次数；不作为线上 P99 承诺。拆分目标是降耦合，不承诺此处有 100x。

## 8. 风险清单

| 风险 | 触发 | 预防 |
|---|---|---|
| 加载顺序改变导致 `undefined` | 功能文件先于 base / 入口先执行 | 固定同步顺序，模块装载断言，入口最后启动 |
| 顶层 `var`/闭包迁移后时序变化 | 直接把代码搬到新 IIFE | 代码原样迁移；所有可变共享值先收口到 base/storage；每个模块自包含 `"use strict"` |
| 快照恢复丢紫微对话 | 快照层反向依赖功能 | `restoreSnapshot` 适配器；同批跑 I/M 紫微场景 |
| 黄历双人串单人会话 | 路由别名被拆掉 | 注册表保留 `stageFeature` 与 `onRoute`；跑双人归档/切换 |
| 静态护栏大面积误报 | 仍读单一 portal.js | 先上 bundle 读取器，禁止删除断言以求绿 |
| 缓存混用旧模块 | 新文件未 bump 版本 | 每批只 bump 改动文件，index 保持 no-store；启动检查版本存在 |
| 拆分变成重写 | 同批改流式/快照/框架 | 明确非目标；每阶段只移动职责并保持已有 API |

## 9. 回滚

每阶段独立 commit，按模块文件为单位删除并恢复 `portal.js` 对应片段即可回滚；不改数据库 schema、不改后端协议、不改 CSS token。若任一阶段出现无法在阶段内修复的浏览器回归，立即回到上一阶段提交，不带病继续拆。

## 10. 本批结论

P0/P1/P2/P3 已建立 bundle 读取、依赖图、启动单例、视觉基线，并依次抽出 base / stage / board、reading / snapshot / storage 与 api / forms / account。具名 hook 和功能适配器隔开共享生命周期与页面私有实现。P4A 再迁首页、管理员、六爻/奇门及必要的共享 UI/表单片段，路由只优先读 descriptor，尚未迁功能仍由原函数映射兜底。qimen 的备注委托、admin 的内存口令和 Board projector 随功能迁移，未新增全局状态源。本批完整矩阵及视觉通过；下一步 P4B 只迁梅花、塔罗、占星、八字及相应闭包，遵守同样的 RED→设计→实现→全验证→独立提交顺序，P4C 再收口余留 renderer 与适配器，不提前混入 P5。

## 11. v156 历法切换换算修复设计（P4C 后回归）

### 11.1 边界与事实源

- 农历算法唯一事实源是后端 `lunar_python`（`server/profile.py` 写入端已用其做农历→公历）。新增 `server/features/support_routes.py` 的 `convert_calendar(from, year, month, day)` 纯函数与 `GET /api/calendar/convert` 端点；前端不得内嵌任何农历表或换算算法。
- `forms.js` 是唯一持有历法切换 UI 行为的模块；`birthFieldsBind(pfx, init)` 的 `applyCal` 从「只重绘」改为「用户点击时换算 + 重绘」。初始化路径（含 `init.calendar==="lunar"` 档案原值）**不触发**换算，保持档案原值不被覆盖。
- 竞态用模块级 `calSeq` 序号：每次点击自增，异步回填前比对序号与当前 seg，只有最后一次点击胜出。
- 降级：端点失败/非 2xx/解析失败一律 `warn("calendar.convert", e)` + `toast` 提示，seg 回滚到源历法，字段不改写。禁止 `catch(function () {})` 静默吞错。

### 11.2 数据流

1. 用户点 `-cal button[data-v=lunar|solar]` → `segSet` 切目标 + `calSeq++` + 读源字段：
   - 源 solar：读 `#pfx-date`（YYYY-MM-DD）
   - 源 lunar：读 `#pfx-ly/-lm/-ld`
2. `fetch("/api/calendar/convert?from=<源>&y=&m=&d=")` → `{ok, calendar, year, month, day}`
3. 回填前校验 `seq===calSeq && segVal(cal)===目标`：
   - 目标 lunar：`birthSetLunar(pfx, y, m, d)`
   - 目标 solar：`birthSetDate(pfx, y, m, d)`
4. 失败：seg 回滚源值，`warn` + `toast`，字段原样。

### 11.3 个人中心 reading '390'

本地 v155 的 `resetProfileView` 已含 `selected: {}` 与 `batchMode: false`，属线上 v143 老版缺陷；不重复改产品代码，只加静态护栏（`test_calendar_convert.py::test_profile_reset_keeps_selected_field`）与浏览器 D6 回归锁定。线上生效需部署，由用户显式授权，本批不部署。

### 11.4 不变量

- 不改 DOM id / CSS class / 视觉 token；只 bump `forms.js` 版本号与 `index.html` 对应 `?v=`（沿用当前最高 v155 → v156）。
- 不改 rk、Board、SSE、快照协议；不新增前端农历算法；不改 database schema。
- 换算端点无副作用、不写库、不需登录（本地纯计算），与 `/api/huangli/month` 同层。
- 每阶段 RED → 设计 → 实现 → 全矩阵 + 视觉 → 独立 commit/push；AI/RAG 全 mock。
