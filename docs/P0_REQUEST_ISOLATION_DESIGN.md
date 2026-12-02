# P0 请求代次与账号隔离设计

> 输入：`docs/P0_REQUEST_ISOLATION_TEST_PLAN.md` 和 2 PASS / 5 FAIL 基线。
> 原则：请求代次只做“响应能否落地”的判定，不参与 Board/Reading/rk/去重身份，不改变后端协议。

## 1. 单一机制：RequestGate

新增 `web/request-gate.js`（UMD，可 Node 单测），状态只有四类：

```text
profileId   当前账号 id 的字符串（匿名 = ""）
epoch       账号代次；只有账号 id 变化才推进，同账号改名不推进
sequence    全局请求序号，单调递增，不回绕
latest      scope → 最新 ticket
```

API：

```text
syncProfile({id,name} | null) -> bool  账号身份是否改变；变化时清空全部 ticket 并推进 epoch
begin(scope, owner) -> ticket          冻结 {scope, owner, generation, epoch}
isCurrent(ticket) -> bool              epoch、scope 最新 ticket、owner 三者都匹配
invalidateOwner(owner)                 主动作废某舞台的全部在途请求
invalidateScope(scope, owner)          只作废某舞台的一个请求域
```

约束：

- `scope` 是请求域（如 `huangli:day`、`ziwei:horoscope`），`owner` 是发起时的真实对象（stage DOM / 紫微状态对象）。
- 判断以 ticket 对象身份和 owner 引用为准，不读写 DOM 文本、不用时间戳猜测先后。
- 旧 ticket 不能因之后没有新请求而重新有效；`latest` 只前进，不回落。
- `syncProfile` 以 id 为唯一账号身份；匿名和任意登录账号之间切换均推进代次。name/token 更新在不换 id 时不清会话。

## 2. 账号生命周期

`S.profile` 的写入统一走 `setProfile(next, options)`：

1. 归一化为 `{id, token, name}` 或 `null`；无有效 id/token 一律视为匿名。
2. 调 `requestGate.syncProfile(next)` 得到 `accountChanged`。
3. 写入 `S.profile` 和 localStorage（`fromStorage` 时只读事件值，不重复回写）。
4. `accountChanged=true` 时统一 `clearUserData()`：舞台、快照、Core、OUT_CACHE、命盘缓存、个人中心状态；同时关闭个人中心/管理弹层，避免残留他人内容。
5. 同 id 仅改名：只刷新用户栏，不清会话、不强制重建页面。
6. 登录/退出/换号后行为保持既有：个人中心刷新，其它页面强制重建。

`storage` 事件不再直接赋 `S.profile`，而是把解析后的对象交给 `setProfile(p, {fromStorage:true})`，从而享受同一账号比较与清理逻辑。这也覆盖多标签页换号。

页面初始化从 localStorage 恢复登录态时，先 `requestGate.syncProfile(S.profile)` 建立初始代次，不清空本次启动新建的内存。

## 3. Profile 与档案请求

新增内部 helper：

```text
profileRequest(owner, scope) -> Promise<profileResponse|null>
```

- 发起时捕获 id/token；URL 不再在回调读取可变 `S.profile`。
- 响应先过 `requestGate.isCurrent(ticket)`；失效返回 `null`，调用方不得写 DOM/出生资料/盘面。
- `loadProfileBirth()` 使用固定 owner `PROFILE_REQUEST_OWNER` 和 `profile:birth` scope；账号切换或再次刷新会淘汰旧响应。
- `clearUserData()` 把 `profileBirthLoading=false`、`profileBirth=null`；旧请求即使晚到也不能将其改回 true/false 或写入旧出生年。
- `profileBirthChanged()` 清缓存后只通过 `loadProfileBirth()` 重新读取，不再复制一条裸 fetch。
- 八字、梅花、占星、紫微、合婚导入中的档案读取全部改为 `profileRequest(stage, "profile:<feature>")`；`null` 表示已失效，静默退出该次自动流程（不提示错误）。
- 个人中心 `renderProfile` 的 Promise.all 同样绑定发起时 owner/身份；失效响应不得覆盖新账号的 `pfState`。

## 4. 功能计算请求

以下确定性请求在发起时取 ticket，并在 `.then/.catch/finally` 第一行校验：

| 功能 | scope | owner | 发起时快照 |
| --- | --- | --- | --- |
| 八字 | `bazi:calc` | 当前 stage | qs、saveBirth、question/lastQS |
| 梅花 | `meihua:calc` | 当前 stage | q0、参数串 |
| 塔罗 | `tarot:calc` | 当前 stage | 牌阵、q0、drawing 状态 |
| 占星 | `astrology:calc` | 当前 stage | qs、`asProfileBirth` |
| 六爻 | `liuyao:calc` | `#ly-result` | question、castQS |
| 奇门 | `qimen:calc` | 当前 stage | qs、question |
| 合婚 | `<feat>:calc` | 当前 stage | qs |

落地后仍走原 `putBoard`、缓存、DOM 投影；只是旧响应不执行其中任何一步。失败分支同样先校验，旧请求失败不得覆盖新请求的错误提示或清掉新请求 loading。

不使用 AbortController 取消网络：计算已发出时取消收益有限，统一代次落地即可；SSE 仍由现有取消/失败链路处理。

## 5. 黄历

`loadDay()`：

- 发起时复制 `selected={y,m,d}`、`featureAtStart=feat`、`qs=hlParam()`。
- ticket scope=`huangli:day`，owner=stage。
- 回调只使用 `selected` 生成 Board rk、标题、分享日期，不再读可变 `sel`。
- `putBoard(featureAtStart, ...)`，保证个人/双人身份与发起时一致。
- 分享按钮捕获同一 `selected`，不因后续选日改变导出标题。
- 失败提示也需 current；旧失败不得覆盖新日期面板。

`renderCal()`：

- 发起时复制 `{year:view.y, month:view.m}`，scope=`huangli:calendar`。
- 返回 HTML、年份/月下拉选中态、日期格 `sel` 判断全部用快照。
- 回调 current 才写 `#hl-cal`；否则旧月份不得覆盖新月份。

`setMode(v)` 顺序固定：

1. 捕获 `oldFeat=feat`；
2. `requestGate.invalidateScope("huangli:day", stage)`；
3. 用 `oldFeat` 执行 `archiveBeforeRepaint`；
4. 再切 `isPair/feat`、tab、表单；
5. 调 `loadDay()` 为新子功能建立 Board。

`archiveBeforeRepaint` 已负责从旧 ReadingSession 归档；本轮不重写归档算法。

## 6. 紫微

owner 使用 `zwS()` 返回的紫微状态对象；每次换盘或换年都以新 ticket 淘汰旧 ticket。

`zwStart(birth, force, keepView)`：

- 进入即 `invalidateOwner(st)`，阻止旧盘继续回写。
- 缓存命中只应用当前 `st` 状态，不发起请求。
- 实际 `/api/chart` 使用 scope=`ziwei:chart`；请求发起时保存 `chartKey=key`、`birth`。
- 回调校验 ticket + `zwS()===st` + `st.key===key`；不满足则完全不改 chart/id/horo/Board。
- 失败仅 current 时展示错误与展开表单；旧盘失败不得覆盖新盘。

`zwHoro(retried)`：

- 捕获 `chartId=st.id`、`year=st.year`，scope=`ziwei:horoscope`。
- 回调校验 ticket + `zwS()===st` + `st.id===chartId` + `st.year===year`。
- 只有 current 成功响应可写 `st.horo`；失败/重建逻辑也仅 current 执行。
- 切回普通本命视图无需作废请求：回调可以更新 `st.horo` 供以后使用，但不得修改 `st.view`；`st.year` 仍以用户最后选择为准。
- `.then(zwRender)` 可以继续调用，但渲染读取的是当前状态；旧 ticket 无权写状态。

## 7. AI 流与快照

`streamToUrl` 为每个输出容器发起 `stream:<container.id>` ticket：

- 事件解析、正文写回、`finish/fail`、Reading finish/abort、busyKeys 清理，全部先过 `isCurrent(ticket)`。
- 账号切换、stage 销毁或同容器新流开始后，旧 delta/finish/error 均不得触碰新界面。
- 仍保留既有 completed 协议：只有 `completed:true` 才成功；本设计不改变上一批的结果完整性语义。
- `restoreStageSnap` 的延时 attempt 绑定 `snapshot:<feature>` ticket + stage owner，舞台销毁/换号后不再继续轮询写入。

## 8. 兼容与文件边界

- 后端零改动。
- 新增 `web/request-gate.js`、`tests/js/test_request_gate.js`、`tests/js/test_request_isolation.js`。
- 修改 `web/index.html`（加载 RequestGate、bump 版本）、`web/portal.js`。
- 测试矩阵加入 RequestGate 单测与请求隔离浏览器用例。
- 不拆 `portal.js`、不重写 Board/Reading、不改 CSS、不做 P1 数据层性能优化。

## 9. 红队自检

1. **同账号改名 vs 换号**：只改 name 不能清会话；id 变化必须清。token 变化但 id 相同按同一账号保留会话，这是显式取舍；后端鉴权仍阻止旧 token 读写。
2. **旧失败覆盖新成功**：每个 catch 先校验 ticket；不得清新请求 loading/busy，不得把新盘错误换成旧盘错误。
3. **黄历标题与 Board 事实错配**：日期、rk、Board data 必须来自同一 `selected` 快照；分享图也不得读后来的 `sel`。
4. **紫微 chart/horo 交叉**：旧 chart 的 horo 不得写入新 chart；同 chart 旧年份不得写入新年份。
5. **AI 与账号切换**：旧流既不能落库（后端已鉴权）也不能改新账号 DOM/Core/busy；同容器重试不被旧失败 abort 新 Reading。
6. **快照恢复**：换号后延时 attempt 与旧身份快照都失效，不能借 sessionStorage 把 A 的对话画回 B 的舞台。

以上每点都有纯单测、浏览器测试或代码路径证据；不满足则不进入全矩阵。
