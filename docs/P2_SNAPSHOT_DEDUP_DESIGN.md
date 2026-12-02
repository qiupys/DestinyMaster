# P2 快照单仓位设计

基于 `P2_SNAPSHOT_DEDUP_TEST_PLAN.md` 的真实测量与失败基线。只修改 ReadingCore 持久化格式；Board、Reading、Session 的运行时对象关系和 rk 契约不变。

## 1. v2 存储格式

每个 ReadingSession 快照增加 `storageVersion: 2`：

```text
boards: {
  [canonicalBoardKey]: Board JSON       // 每个运行时 Board 对象仅一份正文
},
boardAliases: {
  [roundKey]: canonicalBoardKey         // bindBoardToRound 等别名仅存字符串
},
current: Reading JSON + boardKey,
archived: [Reading JSON + boardKey],
latestBoardKey: canonicalBoardKey
```

- canonicalBoardKey 优先取 `board.roundKey`；空键时回退到 Reading.rk；二者皆空使用本次快照内的 `board|anonymous-N`（只防孤儿数据丢失，不参与 rk/去重）。
- Reading 不再内嵌 board。最新盘面不再内嵌 latestBoard。
- 同一 Board 对象被多个 rk 索引时，用 WeakMap 记录已序列化身份；各别名只写 canonical key。正文深拷贝次数从 O(Reading + 别名 + 1) 降为 O(不同 Board 对象数)。
- 未登记进 Session.boards 的 Reading.board 在序列化时补进 boards，不允许引用悬空或丢盘。
- board.roundKey 是两个不同盘面的唯一身份约束仍由原系统负责；本批不改变 rk 算法，也不引入内容哈希和随机键。

## 2. 兼容策略

- `Reading.toJSON()` 无参数仍返回含完整 board 的旧结构，保持独立调用方兼容。
- Session 内部调用 `Reading.toJSON({ boardRef: true, boardKey })`，才切换为引用。
- `ReadingSession.fromJSON` 同时识别：
  - 新：boardKey → boards / boardAliases 对应的冻结 Board；
  - 旧：内嵌 board、latestBoard 按原样恢复；读旧不写旧，下一次保存自然升级。
- 新快照恢复时 Reading.board、latestBoard 与 boards 中对应项共享同一个 Board 实例，恢复后不额外深拷贝。旧快照优先保留内嵌 Reading.board 的确切内容，不以仓库内容覆盖它。
- `serializeFeature` / `restoreFeature` 的外形不变，portal.js 无需改变保存与恢复入口。

## 3. 崩溃点预防

1. 别名键与 Reading.rk 不同：只认 boardKey，不猜 rk。
2. 孤儿 Board：保存时强制收录，恢复后仍有完整事实。
3. 旧快照混读：内嵌正文与引用均有各自回退，缺失字段不抛异常。
4. 无 Board 的 Reading：boardKey 为空，仍恢复为 null，不造空盘事实。

## 4. 不做的事项

不改 Board.toJSON/fromJSON 的深冻结；不改 Reading.rk/data-rk；不删除 rootHtml/outHtml/arcHtml；不启用压缩；不把 generation、random、时间戳混入 Board 身份；不引入构建工具。HTML 投影消除在下一阶段单独测试和实施。
