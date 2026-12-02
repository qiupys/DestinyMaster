/*
 * 统一解读对象模型的单元测试（node 直接跑，无需浏览器/DOM）。
 *   node tests/js/test_reading_core.js
 * 这是「所见即所解」的第二道防线：去重身份、归档、追问链、快照全部落在对象上，
 * 不依赖 DOM 文本解析——六爻那类 bug 从此可以在毫秒级单测里拦下。
 */
"use strict";
var assert = require("assert");
var Core = require("../../web/reading-core.js");

var pass = 0;
function t(name, fn) {
  try { fn(); pass++; console.log("  ok  " + name); }
  catch (e) { console.error("  FAIL " + name + ": " + (e.stack || e)); process.exitCode = 1; }
}

console.log("=== reading-core 单元测试 ===");

t("注册表覆盖全部 11 功能 + 双人择日子 tab", function () {
  var keys = ["bazi", "ziwei", "meihua", "liuyao", "qimen", "tarot", "astrology",
    "huangli", "huangli_pair", "bazi_marriage", "ziwei_marriage", "astrology_marriage"];
  keys.forEach(function (k) { assert(Core.def(k), "缺少功能声明 " + k); });
  Object.keys(Core.FEATURES).forEach(function (k) {
    var d = Core.def(k);
    assert(d.name && d.root && d.qbox, k + " 声明不完整");
    assert(d.note && d.note.indexOf("追问") >= 0, k + " 缺追问提示");
  });
});

t("outSel：独立 ai-out 容器与同容器功能都正确", function () {
  assert.strictEqual(Core.outSel("bazi"), "#bz-ai-out");
  assert.strictEqual(Core.outSel("meihua"), "#mh-result");
  assert.strictEqual(Core.outSel("astrology_marriage"), "#asm-ai-out");
});

t("Reading 同一轮 = 问题 + rk 严格相等", function () {
  var r = new Core.Reading({ feature: "liuyao", question: "能否长持？", rk: "liuyao|t|879877" });
  assert(r.isSameRound("能否长持？", "liuyao|t|879877"));
  assert(!r.isSameRound("能否长持？", "liuyao|t|879878"), "换卦必须不同轮");
  assert(!r.isSameRound("能长持吗？", "liuyao|t|879877"), "换问题必须不同轮");
});

t("六爻回归：deck 879877 与 879878 是两轮，不会误命中", function () {
  var s = Core.session("liuyao");
  var r = s.begin("宁德时代能够长持吗？", "liuyao|2026-11-25T16:01:50|879877");
  s.finish(11, "巽为风解读");
  assert(s.find("宁德时代能够长持吗？", "liuyao|2026-11-25T16:01:50|879877"));
  assert(!s.find("宁德时代能够长持吗？", "liuyao|2026-11-25T16:01:50|879878"),
    "换一爻绝不能命中旧解读");
  Core.drop("liuyao");
});

t("归档：current 移到 archived 顶部并释放 current", function () {
  var s = Core.session("tarot");
  s.begin("问题一", "tarot|three|deckA"); s.finish(1, "A");
  s.begin("问题二", "tarot|three|deckB"); s.finish(2, "B");
  var moved = s.archive();
  assert.strictEqual(moved.question, "问题二");
  assert.strictEqual(s.current, null);
  assert.strictEqual(s.archived.length, 1);
  assert.strictEqual(s.archived[0].status, "archived");
  // 归档后仍能查到
  assert(s.find("问题二", "tarot|three|deckB").archived);
  Core.drop("tarot");
});

t("追问链挂到正确 reading，按 id 可定位", function () {
  var s = Core.session("bazi");
  var r = s.begin("事业如何？", "birth|scope"); s.finish(7, "正文");
  var f1 = r.addFollowup("那今年呢？", "今年答", 71);
  var f2 = r.addFollowup("换行业呢？", "换行业答", 72);
  assert.strictEqual(r.followups.length, 2);
  assert.strictEqual(f2.question, "换行业呢？");
  assert.strictEqual(s.findById(7), r);
  assert.strictEqual(s.findById(71), null, "追问不是独立 Reading");
  Core.drop("bazi");
});

t("快照：序列化 → 恢复，解读/归档/追问无损，busy 归零", function () {
  var s = Core.session("astrology");
  s.begin("本命", "astro|b1"); s.finish(3, "本命答");
  s.current.addFollowup("细化", "细化答", 31);
  s.archive();
  s.begin("流年", "astro|b1|2027"); s.finish(4, "流年答");
  s.busy = true;
  var blob = Core.serializeFeature("astrology");
  assert(Object.keys(blob).length === 1);
  Core.drop("astrology", "");
  Core.restoreFeature(blob);
  var back = Core.session("astrology");
  assert.strictEqual(back.busy, false, "恢复后不应仍在 streaming");
  assert.strictEqual(back.current.question, "流年");
  assert.strictEqual(back.current.followups.length, 0);
  assert.strictEqual(back.archived[0].question, "本命");
  assert.strictEqual(back.archived[0].followups[0].answer, "细化答");
  Core.drop("astrology", "");
});

t("多 slot 隔离：紫微命格盘与运势盘互不覆盖", function () {
  var a = Core.session("ziwei", "");
  var b = Core.session("ziwei", "zw-d");
  a.begin("命格", "chart|1"); a.finish(1, "命格答");
  b.begin("流年", "chart|1|2027"); b.finish(2, "流年答");
  assert.notStrictEqual(a, b);
  assert.strictEqual(a.current.question, "命格");
  assert.strictEqual(b.current.question, "流年");
  var blob = Core.serializeFeature("ziwei");
  assert.strictEqual(Object.keys(blob).length, 2, "两个 slot 都要进出快照");
  Core.clearAll();
});

t("clearAll：退出登录清空所有会话", function () {
  Core.session("qimen").begin("x", "q");
  Core.clearAll();
  assert.strictEqual(Core.session("qimen").current, null);
});

t("失败回滚：abort 作废当前轮、保留盘面身份、允许同问重试", function () {
  var s = Core.session("liuyao");
  var board = new Core.Board({ feature: "liuyao", roundKey: "liuyao|retry|deck", data: { deck: "879877" } });
  s.setBoard(board);
  var failed = s.begin("断流后重试", "liuyao|retry|deck");
  assert.strictEqual(typeof s.abort, "function", "ReadingSession 必须提供 abort");
  s.abort(failed);
  assert.strictEqual(s.current, null, "失败轮不能占住 current");
  assert.strictEqual(s.busy, false, "失败后必须释放 busy");
  assert(s.getBoard("liuyao|retry|deck"), "失败不得丢弃已冻结盘面");
  var retried = s.begin("断流后重试", "liuyao|retry|deck");
  assert.strictEqual(retried.rk, "liuyao|retry|deck");
  s.finish(81, "重试成功");
  s.abort(retried);  // 已完成的轮不能被迟到的失败回调误删
  assert.strictEqual(s.current, retried, "abort 只作用于传入的失败轮");
  Core.drop("liuyao");
});

t("注册表 arity：单人=1，双人合婚/择日=2", function () {
  ["bazi", "ziwei", "meihua", "liuyao", "qimen", "tarot", "astrology", "huangli"].forEach(function (f) {
    assert.strictEqual(Core.def(f).arity, 1, f + " 应为单人");
  });
  ["huangli_pair", "bazi_marriage", "ziwei_marriage", "astrology_marriage"].forEach(function (f) {
    assert.strictEqual(Core.def(f).arity, 2, f + " 应为双人");
  });
  assert.strictEqual(Core.def("bazi").needsBirth, true);
  assert.strictEqual(Core.def("liuyao").needsBirth, false);
});

t("Person：用户信息快照与 hasBirth 判定", function () {
  var p = new Core.Person({
    role: "self", name: "张三", gender: "男", profileId: 7,
    birth: { year: 1990, month: 5, day: 12, hour: 8, minute: 30, lat: 31.2, lon: 121.5, place: "上海" },
    memory: "偏谨慎"
  });
  assert(p.hasBirth());
  assert.strictEqual(p.birth.place, "上海");
  assert.strictEqual(p.role, "self");
  var blank = new Core.Person({ role: "partner" });
  assert(!blank.hasBirth(), "缺出生资料应判否");
});

t("双人对话：一个 Reading 持两个 Person，快照冻结", function () {
  var self = new Core.Person({ role: "self", name: "甲", birth: { year: 1990, month: 1, day: 1 } });
  var mate = new Core.Person({ role: "partner", name: "乙", birth: { year: 1992, month: 3, day: 4 } });
  var s = Core.session("bazi_marriage");
  var r = s.begin("今年适合结婚吗？", "bazi-mar|qs", [self, mate]);
  s.finish(20, "合盘正文");
  assert.strictEqual(r.persons.length, 2);
  assert.strictEqual(r.person("self").name, "甲");
  assert.strictEqual(r.person("partner").name, "乙");
  // 用户后来改档案，不影响这次解读的快照
  self.name = "改名了";
  assert.strictEqual(r.person("self").name, "甲", "对话应冻结解读当时的用户信息");
  Core.drop("bazi_marriage");
});

t("双人对话快照：两个 Person 随 Reading 无损序列化", function () {
  var s = Core.session("astrology_marriage");
  s.begin("合盘", "astro-mar|qs", [
    new Core.Person({ role: "self", name: "甲", birth: { year: 1990, month: 1, day: 1 } }),
    new Core.Person({ role: "partner", name: "乙", birth: { year: 1991, month: 2, day: 2 } })
  ]);
  s.finish(21, "正文");
  var blob = Core.serializeFeature("astrology_marriage");
  Core.drop("astrology_marriage", "");
  Core.restoreFeature(blob);
  var back = Core.session("astrology_marriage").current;
  assert.strictEqual(back.persons.length, 2);
  assert.strictEqual(back.person("partner").birth.year, 1991);
  Core.clearAll();
});

/* ============ 边界语义补充（对象层是唯一真相源，必须逐条锁定） ============ */

t("find：rk 为空时跨所有轮只按问题匹配（模板问题定位）", function () {
  var s = Core.session("meihua");
  s.begin("事业如何", "gua|本|A"); s.finish(1, "A");
  s.current.addFollowup("细化", "A细化", 11);
  s.archive();
  s.begin("事业如何", "gua|本|B"); s.finish(2, "B");
  var hit = s.find("事业如何", "");
  assert(hit, "无 rk 应按问题命中");
  assert.strictEqual(hit.reading.rk, "gua|本|A", "无 rk 时按既有优先级命中归档轮");
  assert.strictEqual(s.find("别的问", ""), null);
  Core.drop("meihua");
});

t("find：归档轮优先于当前轮（同问题同 rk 命中归档）", function () {
  var s = Core.session("tarot");
  s.begin("感情", "tarot|three|deckX"); s.finish(3, "旧");
  s.archive();
  s.begin("感情", "tarot|three|deckX"); s.finish(4, "新");
  var hit = s.find("感情", "tarot|three|deckX");
  assert(hit.archived, "相同身份应命中先入队的归档轮");
  assert.strictEqual(hit.reading.answer, "旧");
  Core.drop("tarot");
});

t("find：rk 严格相等，前缀/包含都不算命中", function () {
  var s = Core.session("liuyao");
  s.begin("长持吗", "liuyao|t|879877"); s.finish(5, "巽为风");
  assert(s.find("长持吗", "liuyao|t|879877"));
  assert.strictEqual(s.find("长持吗", "liuyao|t|87987"), null, "少一位不能命中");
  assert.strictEqual(s.find("长持吗", "liuyao|t|879877|x"), null, "多后缀不能命中");
  Core.drop("liuyao");
});

t("begin：新轮直接覆盖 current（归档是调用方职责，对象不隐式归档）", function () {
  var s = Core.session("qimen");
  var a = s.begin("问一", "qimen|a"); s.finish(6, "A");
  var b = s.begin("问二", "qimen|b"); s.finish(7, "B");
  assert.strictEqual(s.current, b);
  assert.strictEqual(s.archived.length, 0, "对象层不替调用方归档，避免隐藏副作用");
  assert.notStrictEqual(a, b);
  Core.drop("qimen");
});

t("finish：无 id 时保留已有 id，busy 归零", function () {
  var s = Core.session("bazi");
  var r = s.begin("事业", "b|s");
  s.busy = true;
  s.finish(88, "正文");
  assert.strictEqual(r.id, 88);
  s.finish(0, "正文2");
  assert.strictEqual(r.id, 88, "无 id 不应抹掉落盘 id");
  assert.strictEqual(r.answer, "正文2");
  assert.strictEqual(s.busy, false);
  Core.drop("bazi");
});

t("archive：current 为空时安全返回 null，不破坏 archived", function () {
  var s = Core.session("ziwei");
  assert.strictEqual(s.archive(), null);
  s.begin("命格", "chart|1"); s.finish(1, "答"); s.archive();
  assert.strictEqual(s.archive(), null, "二次归档不应重复入队");
  assert.strictEqual(s.archived.length, 1);
  Core.drop("ziwei");
});

t("all()：current 在前，archived 最新在前", function () {
  var s = Core.session("astrology");
  s.begin("一", "a|1"); s.finish(1, "1"); s.archive();
  s.begin("二", "a|2"); s.finish(2, "2"); s.archive();
  s.begin("三", "a|3"); s.finish(3, "3");
  var all = s.all();
  assert.deepStrictEqual(all.map(function (r) { return r.question; }), ["三", "二", "一"]);
  Core.drop("astrology");
});

t("setBoard：同步 lastQ 与 boardRk（换盘时更新盘面身份）", function () {
  var s = Core.session("huangli");
  s.setBoard("哪天搬家", "day|2026-11-26");
  assert.strictEqual(s.lastQ, "哪天搬家");
  assert.strictEqual(s.boardRk, "day|2026-11-26");
  s.setBoard("", "");
  assert.strictEqual(s.boardRk, "");
  Core.drop("huangli");
});

t("findById：能在归档轮里定位（追问历史卡重绑依赖它）", function () {
  var s = Core.session("bazi_marriage");
  s.begin("合不合", "bazi-mar|q"); s.finish(91, "答");
  s.addFollowupById ? s.addFollowupById(91, "追问", "追答", 92) : s.current.addFollowup("追问", "追答", 92);
  s.archive();
  assert.strictEqual(s.findById(91).question, "合不合");
  assert.strictEqual(s.findById(92), null, "追问 id 不是独立 Reading，不参与 findById");
  Core.drop("bazi_marriage");
});

t("Reading JSON 往返：追问链 + persons + status 无损", function () {
  var r = new Core.Reading({
    id: 9, feature: "ziwei_marriage", question: "合吗", rk: "zm|q",
    answer: "正文", status: "archived", ts: "2026-11-25T00:00:00Z",
    followups: [{ id: 91, question: "追问", answer: "追答", ts: "t" }],
    persons: [
      { role: "self", name: "甲", birth: { year: 1990, month: 1, day: 2 } },
      { role: "partner", name: "乙", birth: { year: 1992, month: 3, day: 4 } }
    ]
  });
  var back = Core.Reading.fromJSON(JSON.parse(JSON.stringify(r.toJSON())));
  assert.strictEqual(back.status, "archived");
  assert.strictEqual(back.followups[0].answer, "追答");
  assert.strictEqual(back.persons.length, 2);
  assert.strictEqual(back.person("partner").birth.year, 1992);
});

t("Person：hour=0 / minute=0 不能被 falsy 判断吞掉", function () {
  var p = new Core.Person({
    role: "self", birth: { year: 2000, month: 1, day: 1, hour: 0, minute: 0 }
  });
  assert.strictEqual(p.birth.hour, 0, "子时 0 点必须保留");
  assert.strictEqual(p.birth.minute, 0);
  assert(p.hasBirth());
});

t("Person JSON 往返：memory / profileId / 经纬度不丢", function () {
  var p = new Core.Person({
    role: "self", name: "甲", gender: "女", profileId: 42, memory: "偏谨慎",
    birth: { year: 1990, month: 5, day: 6, lat: 30.2, lon: 120.1, tz: 8, place: "杭州" }
  });
  var back = Core.Person.fromJSON(JSON.parse(JSON.stringify(p.toJSON())));
  assert.strictEqual(back.profileId, 42);
  assert.strictEqual(back.memory, "偏谨慎");
  assert.strictEqual(back.birth.place, "杭州");
  assert.strictEqual(back.birth.lat, 30.2);
});

t("快照：serializeFeature 只含指定功能，不串台", function () {
  Core.clearAll();
  Core.session("liuyao").begin("六爻问", "ly|q"); Core.session("liuyao").finish(1, "答");
  Core.session("tarot").begin("塔罗问", "tr|q"); Core.session("tarot").finish(2, "答");
  var blob = Core.serializeFeature("liuyao");
  assert.strictEqual(Object.keys(blob).length, 1);
  assert(blob["liuyao|"].current.question === "六爻问");
  assert(!JSON.stringify(blob).includes("塔罗问"), "不能把别的功能带进快照");
  Core.clearAll();
});

t("快照：restoreFeature 增量恢复，不覆盖未涉及的会话", function () {
  Core.clearAll();
  Core.session("qimen").begin("保留我", "qm|1"); Core.session("qimen").finish(1, "答");
  var blob = Core.serializeFeature("qimen");
  Core.session("meihua").begin("梅花", "mh|1"); Core.session("meihua").finish(2, "答");
  Core.restoreFeature(blob);
  assert.strictEqual(Core.session("qimen").current.question, "保留我");
  assert.strictEqual(Core.session("meihua").current.question, "梅花", "未涉及的会话应保留");
  Core.clearAll();
});

t("followNote：全部功能文案来自注册表（单一来源，无散写 MAP）", function () {
  Object.keys(Core.FEATURES).forEach(function (f) {
    var note = Core.followNote(f);
    assert(note && note.indexOf("追问") >= 0, f + " 追问提示缺失");
    assert.strictEqual(note, Core.def(f).note, f + " 提示未走注册表");
  });
  assert(Core.followNote("not_exist").indexOf("追问") >= 0, "未知功能应有兜底文案");
});

t("FEATURES 冻结：注册表不可被运行期篡改", function () {
  assert(Object.isFrozen(Core.FEATURES));
  var before = Core.def("bazi").name;
  try { Core.FEATURES.bazi.name = "篡改"; } catch (e) {}
  assert.strictEqual(Core.def("bazi").name, before);
});

t("clearAll：多 slot 会话一并清空，重建是全新对象", function () {
  Core.session("ziwei", "").begin("命格", "c|1");
  var d = Core.session("ziwei", "zw-d");
  d.begin("流年", "c|1|2027");
  Core.clearAll();
  assert.strictEqual(Core.session("ziwei", "").current, null);
  assert.strictEqual(Core.session("ziwei", "zw-d").current, null);
  assert.notStrictEqual(Core.session("ziwei", ""), d, "清空后应重建全新会话对象");
});

t("sessionsOf：跨 slot 返回同一功能的全部会话", function () {
  Core.clearAll();
  Core.session("ziwei", "").begin("命格问题", "chart|1");
  Core.session("ziwei", "zw-d").begin("宫位问题", "chart|1|2027");
  Core.session("liuyao").begin("卦问题", "liuyao|deck");
  var ss = Core.sessionsOf("ziwei");
  assert.strictEqual(ss.length, 2, "紫微应有命格与宫位两个槽");
  assert(ss.some(function (s) { return s.slot === "zw-d"; }));
  assert(!ss.some(function (s) { return s.feature === "liuyao"; }));
  Core.clearAll();
});

t("findReadingById：历史追问跨 slot 全局定位 Reading", function () {
  Core.clearAll();
  var r = Core.session("ziwei", "zw-d").begin("宫位问题", "chart|1|2027");
  Core.session("ziwei", "zw-d").finish(777, "答案");
  var hit = Core.findReadingById(777);
  assert(hit && hit.feature === "ziwei" && hit.slot === "zw-d", "应定位到原功能与槽");
  assert.strictEqual(hit.reading, r);
  assert.strictEqual(Core.findReadingById(0), null);
  Core.clearAll();
});

t("outsOf/slotMap：重绘保护清单从注册表派生", function () {
  assert.deepStrictEqual(Core.outsOf("ziwei"), ["#zw-ai-out", "#zw-d-ai-out"]);
  assert.deepStrictEqual(Core.outsOf("bazi"), ["#bz-ai-out"]);
  assert.deepStrictEqual(Core.outsOf("liuyao"), ["#ly-result"], "无独立 out 时回退 root");
  assert.strictEqual(Core.slotMap()["zw-d-ai-out"], "zw-d");
  assert.strictEqual(Core.slotMap()["bz-result"], undefined, "普通功能不应产生 slot 映射");
});

/* ============ Board：盘面一等对象（v126） ============ */
t("Board 深拷贝 + 深冻结：解读快照不受外部数据变化影响", function () {
  var src = { cards: [{ slug: "ace", reversed: false }], spread: "three" };
  var b = new Core.Board({ feature: "tarot", kind: "tarot|three", roundKey: "tarot|three|deckA",
    data: src, params: { deck: "deckA" }, castTime: "t1" });
  src.cards[0].reversed = true;                 // 外部改源数据
  assert.strictEqual(b.data.cards[0].reversed, false, "Board 必须深拷贝，不被外部篡改");
  assert(Object.isFrozen(b.data) && Object.isFrozen(b.data.cards) && Object.isFrozen(b.data.cards[0]),
    "Board.data 必须逐层冻结");
  assert(Object.isFrozen(b.params), "Board.params 必须冻结");
  assert.throws(function () { b.data.cards[0].reversed = true; }, "冻结后不可写");
});

t("Board JSON 往返无损（cards/gua/palaces 任意结构）", function () {
  var b = new Core.Board({ feature: "liuyao", kind: "liuyao", roundKey: "liuyao|t|879877",
    data: { deck: "879877", gua: { name: "巽为风", yao: [6, 7, 8, 9, 6, 7] } },
    params: { method: "manual", deck: "879877" }, castTime: "2026-11-25T16:01:50" });
  var b2 = Core.Board.fromJSON(JSON.parse(JSON.stringify(b.toJSON())));
  assert.deepStrictEqual(b2.toJSON(), b.toJSON());
});

t("Reading 持有 Board：begin 冻结当前盘面进 Reading", function () {
  var s = Core.session("meihua");
  s.setBoard({ feature: "meihua", kind: "meihua|gua", roundKey: "gua|11-3-8|t1",
    data: { ben_gua: { index: 11, name: "泰" }, moving: 3 }, params: { method: "manual", moving: 3 }, when: "t1" });
  var r = s.begin("事业如何？", "gua|11-3-8|t1", []);
  assert(r.board, "Reading 必须持有盘面对象");
  assert.strictEqual(r.board.data.ben_gua.name, "泰");
  assert.strictEqual(r.board.roundKey, r.rk, "盘面身份与轮次身份一致");
  s.finish(1, "解读");
  var snap = Core.serializeFeature("meihua");
  Core.drop("meihua");
  Core.restoreFeature(snap);
  var r2 = Core.session("meihua").current;
  assert(r2.board && r2.board.data.ben_gua.name === "泰", "快照恢复后盘面对象无损");
  assert(Core.findBoard("meihua", "gua|11-3-8|t1"), "仓库可按 rk 回查盘面");
  Core.drop("meihua");
});

t("归档轮凭 rk 回查盘面（历史回看不依赖 DOM）", function () {
  var s = Core.session("tarot");
  var rk1 = "tarot|three|deckA", rk2 = "tarot|three|deckB";
  s.setBoard({ feature: "tarot", kind: "tarot|three", roundKey: rk1, data: { cards: ["A"] }, params: {} });
  s.begin("问题一", rk1, []); s.finish(1, "A");
  s.setBoard({ feature: "tarot", kind: "tarot|three", roundKey: rk2, data: { cards: ["B"] }, params: {} });
  s.begin("问题二", rk2, []); s.finish(2, "B");
  s.archive();
  assert.strictEqual(s.archived[0].board.data.cards[0], "B", "归档轮持有自己的盘面对象");
  assert.strictEqual(Core.findBoard("tarot", rk1).data.cards[0], "A", "旧盘面仍在仓库可回看");
  Core.drop("tarot");
});

/* ============ v148：Session 快照 Board 单仓位 ============ */
function snapshotSession(rounds) {
  var s = new Core.ReadingSession("bazi", "");
  s.setBoard(new Core.Board({ feature: "bazi", kind: "chart", roundKey: "chart|1990-06-15",
    data: { marker: "完整盘面", payload: "甲乙丙丁戊己庚辛壬癸".repeat(500) },
    params: { year: 1990, month: 6, day: 15 }, castTime: "t1" }));
  for (var i = 1; i <= (rounds || 2); i++) {
    s.bindBoardToRound("bazi|scope-" + i);
    s.begin("第" + i + "问", "bazi|scope-" + i, []);
    s.finish(i, "第" + i + "答");
    if (i < (rounds || 2)) s.archive();
  }
  return s;
}
function legacySessionSnapshot(s) {
  var boards = {};
  Object.keys(s.boards).forEach(function (rk) { boards[rk] = s.boards[rk].toJSON(); });
  return { feature: s.feature, slot: s.slot,
    current: s.current ? s.current.toJSON() : null,
    archived: s.archived.map(function (r) { return r.toJSON(); }), busy: false,
    lastQ: s.lastQ, boardRk: s.boardRk, boards: boards,
    latestBoard: s.latestBoard ? s.latestBoard.toJSON() : null };
}

t("快照 v2：Session 中同一 Board 只有一份正文，Reading 只留 boardKey", function () {
  var snap = snapshotSession(2).toJSON();
  assert.strictEqual(snap.storageVersion, 2);
  assert.strictEqual(Object.keys(snap.boards).length, 1);
  assert(!Object.prototype.hasOwnProperty.call(snap.current, "board"));
  assert(!Object.prototype.hasOwnProperty.call(snap.archived[0], "board"));
  assert.strictEqual(snap.current.boardKey, "chart|1990-06-15");
  assert.strictEqual(snap.archived[0].boardKey, "chart|1990-06-15");
  assert.strictEqual(snap.boards["chart|1990-06-15"].data.marker, "完整盘面");
});

t("快照 v2：latestBoard 仅存键，别名仅存映射", function () {
  var snap = snapshotSession(2).toJSON();
  assert.strictEqual(snap.latestBoardKey, "chart|1990-06-15");
  assert(!Object.prototype.hasOwnProperty.call(snap, "latestBoard"));
  assert.strictEqual(snap.boardAliases["bazi|scope-1"], "chart|1990-06-15");
  assert.strictEqual(snap.boardAliases["bazi|scope-2"], "chart|1990-06-15");
});

t("快照 v2：往返保留盘面/答案/追问且 Reading 与仓库共享冻结对象", function () {
  var original = snapshotSession(2);
  original.current.addFollowup("再问", "追答", 501);
  var back = Core.ReadingSession.fromJSON(JSON.parse(JSON.stringify(original.toJSON())));
  assert.strictEqual(back.current.board.data.marker, "完整盘面");
  assert.strictEqual(back.archived[0].question, "第1问");
  assert.strictEqual(back.current.followups[0].answer, "追答");
  assert.strictEqual(back.current.board, back.getBoard("chart|1990-06-15"));
  assert.strictEqual(back.archived[0].board, back.getBoard("bazi|scope-1"));
  assert.strictEqual(back.latestBoard, back.current.board);
  assert(Object.isFrozen(back.current.board.data));
});

t("快照 v2：孤儿 Reading.board 未登记时也收进仓库，禁止去重丢盘", function () {
  var s = new Core.ReadingSession("meihua", "");
  s.current = new Core.Reading({ feature: "meihua", question: "问", rk: "round|unknown",
    board: new Core.Board({ feature: "meihua", roundKey: "gua|orphan", data: { marker: "孤盘" } }) });
  var snap = s.toJSON();
  assert.strictEqual(snap.current.boardKey, "gua|orphan");
  assert.strictEqual(snap.boards["gua|orphan"].data.marker, "孤盘");
  var back = Core.ReadingSession.fromJSON(JSON.parse(JSON.stringify(snap)));
  assert.strictEqual(back.current.board.data.marker, "孤盘");

  var anonymous = new Core.ReadingSession("tarot", "");
  anonymous.current = new Core.Reading({ feature: "tarot", question: "无键盘", rk: "",
    board: new Core.Board({ feature: "tarot", roundKey: "", data: { marker: "匿名也不丢" } }) });
  var anonymousSnap = anonymous.toJSON();
  assert(anonymousSnap.current.boardKey, "空 roundKey/rk 也必须生成持久化键");
  var anonymousBack = Core.ReadingSession.fromJSON(JSON.parse(JSON.stringify(anonymousSnap)));
  assert.strictEqual(anonymousBack.current.board.data.marker, "匿名也不丢");
});

t("快照兼容：旧版内嵌 board/latestBoard 仍完整恢复", function () {
  var old = legacySessionSnapshot(snapshotSession(2));
  var back = Core.ReadingSession.fromJSON(JSON.parse(JSON.stringify(old)));
  assert.strictEqual(back.current.board.data.marker, "完整盘面");
  assert.strictEqual(back.archived[0].board.params.year, 1990);
  assert.strictEqual(back.latestBoard.castTime, "t1");
  assert.strictEqual(back.current.question, "第2问");
});

t("兼容边界：直接 Reading.toJSON 仍自包含 Board，不强制外部调用方改协议", function () {
  var r = snapshotSession(1).current;
  var json = r.toJSON();
  assert(json.board && json.board.data.marker === "完整盘面");
  assert.strictEqual(Core.Reading.fromJSON(JSON.parse(JSON.stringify(json))).board.data.marker, "完整盘面");
});

t("体积回归：32 轮同盘快照低于旧格式 45%，并输出实测比例", function () {
  var s = snapshotSession(32);
  var before = JSON.stringify(legacySessionSnapshot(s)).length;
  var after = JSON.stringify(s.toJSON()).length;
  console.log("    snapshot_bytes 32_rounds: before=" + before + " after=" + after +
    " ratio=" + (after / before).toFixed(4));
  assert(after < before * 0.45, "去重后体积收益不足，可能仍有别名或 Reading 内嵌正文");
});

console.log("=== " + pass + " 项通过 ===");
