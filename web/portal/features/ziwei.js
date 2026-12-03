/* 紫微斗数（站内原生命盘与三视图）。P4C 从 portal.js 迁出，函数文本原样保留。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.board || !Portal.stage || !Portal.storage || !Portal.reading ||
      !Portal.snapshot || !Portal.hooks || !Portal.api || !Portal.forms ||
      !Portal.account || !Portal.features) {
    throw new Error("portal 基础模块未加载完整：ziwei.js 无法初始化");
  }
  if (Portal.features.ziwei) throw new Error("紫微页面 重复注册");
  var Core = Portal.core, S = Portal.state;
  var requestGate = Portal.gate;
  var $ = Portal.ui.$, $$ = Portal.ui.$$, esc = Portal.ui.esc;
  var warn = Portal.ui.warn, toast = Portal.ui.toast;
  var putBoard = Portal.board.put, boardView = Portal.board.view;
  var stageEl = Portal.stage.el;
  var dropStages = Portal.stage.drop;
  var preserveOutputs = Portal.stage.preserveStreams;
  var clearOutCache = Portal.stage.clearOutCache;
  var PROFILE_REQUEST_OWNER = Portal.api.profileOwner;
  var hero = Portal.ui.hero, sec = Portal.ui.sec, term = Portal.ui.term;
  var toolHero = Portal.ui.toolHero, resultTitle = Portal.ui.resultTitle;
  var aboutDetails = Portal.ui.aboutDetails, steps = Portal.ui.steps;
  var baziQS = Portal.forms.baziQS;

  var chartCacheGet = Portal.storage.getChart, chartCacheSet = Portal.storage.setChart;
  var saveStageSnap = Portal.snapshot.save;
  var restoreStageSnap = Portal.snapshot.restore;
  var restoreOutputsOnly = Portal.snapshot.restoreOutputs;
  var clearAllSnaps = Portal.snapshot.clearAll;
  var authParam = Portal.account.authParam, requireLogin = Portal.account.requireLogin;
  var applyGate = Portal.account.applyGate, profileBirthChanged = Portal.account.profileBirthChanged;
  var clearUserData = Portal.account.clearUserData, profileRequest = Portal.api.profileRequest;
  var loadProfileBirth = Portal.account.loadProfileBirth, setProfile = Portal.account.setProfile;
  var renderUser = Portal.account.renderUser, openAuth = Portal.account.openAuth;
  var doAuth = Portal.account.doAuth, submitAuth = Portal.account.submitAuth;
  var pfAuth = Portal.account.profileAuth;
  var CAL_ICON = Portal.forms.CAL_ICON;
  var segBind = Portal.forms.segBind, segVal = Portal.forms.segVal, segSet = Portal.forms.segSet;
  var birthFieldsHTML = Portal.forms.birthFieldsHTML, birthFieldsBind = Portal.forms.birthFieldsBind;
  var birthCollect = Portal.forms.birthCollect;
  var placeFieldsHTML = Portal.forms.placeFieldsHTML, placeFieldsBind = Portal.forms.placeFieldsBind;
  var placeCollect = Portal.forms.placeCollect;
  var pairFormHTML = Portal.forms.pairFormHTML, pairFormBind = Portal.forms.pairFormBind;
  var pairFormParams = Portal.forms.pairFormParams;
  var openDateLookup = Portal.forms.openDateLookup;
  var dateTimeHTML = Portal.forms.dateTimeHTML, dateTimeBind = Portal.forms.dateTimeBind;
  var dateTimeCollect = Portal.forms.dateTimeCollect;
  var sessOf = Portal.reading.sessOf;
  var archiveBeforeRepaint = Portal.reading.archiveBeforeRepaint;
  var ROOT_SEL = Portal.reading.ROOT_SEL, QBOX_SEL = Portal.reading.QBOX_SEL;
  var rootSel = Portal.reading.rootSelector, qboxSel = Portal.reading.qboxSelector;
  var archiveRound = Portal.reading.archiveRound, qboxFor = Portal.reading.qboxFor;
  var findAnswered = Portal.reading.findAnswered, revealAnswered = Portal.reading.revealAnswered;
  var currentRoundRk = Portal.reading.currentRoundRk, pickQuestion = Portal.reading.pickQuestion;
  var qboxForDefault = Portal.reading.qboxForDefault;
  var containerBusy = Portal.reading.containerBusy;
  var prepareNewQuestion = Portal.reading.prepareNewQuestion;
  var featureOfUrl = Portal.reading.featureOfUrl;
  var setPartner = Portal.reading.setPartner, currentPersons = Portal.reading.currentPersons;
  var streamAI = Portal.reading.streamAI, streamToUrl = Portal.reading.streamToUrl;
  var followNote = Portal.reading.followNote, attachFollow = Portal.reading.attachFollow;
  var bindFollowBar = Portal.reading.bindFollowBar, rebindFollows = Portal.reading.rebindFollows;

  /* ================= 紫微斗数：站内原生命盘（固定尺寸，无 iframe） =================
     数据来自 /api/chart（十二宫星曜）+ /api/horoscope（大限流年）。
     三视图：命格（格局概览+十二宫主星）/ 本命盘（固定尺寸命盘）/ 运势盘（大限流年叠加）。 */
  var ZW_SLOT = [3, 4, 5, 6, 2, -1, -1, 7, 1, -1, -1, 8, 0, 11, 10, 9];   // 4×4 槽位 → 宫索引
  var ZW_ABBR = { "命宫": "命", "兄弟": "兄", "夫妻": "夫", "子女": "子", "财帛": "财", "疾厄": "疾",
    "迁移": "迁", "仆役": "友", "交友": "友", "官禄": "官", "田宅": "田", "福德": "福", "父母": "父" };
  var ZW_MUT = ["禄", "权", "科", "忌"];
  function zwPN(n) { return n && n.slice(-1) === "宫" ? n : (n || "") + "宫"; }   // 命宫本身即含「宫」，避免出现「命宫宫」
  function zwS() { return S.zw || (S.zw = { chart: null, id: null, key: null, birth: null, year: new Date().getFullYear(), view: "plate", sel: null, horo: null, busy: false }); }  /* 命盘缓存：同一组出生信息（含星座参数）直接复用，登录用户不必每次重新起盘 */
  var ZW_STORE = Portal.storage.chartKey("ziwei");
  function zwBirthKey(b) {
    return [b.date, b.timeIndex, b.gender || "男", b.calendar || "solar"].join("|");
  }
  function zwStoreGet() {
    try { return JSON.parse(sessionStorage.getItem(ZW_STORE) || "null"); } catch (e) { return null; }
  }
  function zwStoreSet(o) {
    try { sessionStorage.setItem(ZW_STORE, JSON.stringify(o)); } catch (e) { warn("紫微会话缓存写入失败", e); }
  }
  function zwStoreSync() {
    var st = zwS();
    if (!st.id || !st.chart || !st.key) return;
    zwStoreSet({ key: st.key, id: st.id, chart: st.chart, birth: st.birth,
      uid: S.profile ? S.profile.id : 0, view: st.view, year: st.year,
      fromProfile: !!S.zwFromProfile });
  }
  function zwPalaces() {
    var st = zwS(), out = {};
    (st.chart && st.chart.palaces || []).forEach(function (p) { out[p.index] = p; });
    return out;
  }
  /* 某颗星落在第几宫（用于把运限四化填进对应宫位） */
  function zwStarPalaceIdx(name) {
    var pals = (zwS().chart && zwS().chart.palaces) || [];
    for (var i = 0; i < pals.length; i++) {
      var p = pals[i], all = (p.majorStars || []).concat(p.minorStars || []);
      for (var j = 0; j < all.length; j++) if (all[j].name === name) return p.index;
    }
    return -1;
  }
  /* 四化表：{ 宫索引: [{n:星名, i:0..3}] } */
  function zwMutMap(mutagen) {
    var m = {};
    (mutagen || []).forEach(function (nm, i) {
      var pi = zwStarPalaceIdx(nm);
      if (pi < 0) return;
      (m[pi] = m[pi] || []).push({ n: nm, i: i });
    });
    return m;
  }
  function zwMutOf(star, mutagenList) {
    if (!mutagenList || !star || !star.name) return "";
    var i = mutagenList.indexOf(star.name);
    return i >= 0 ? ZW_MUT[i] : "";
  }
  function zwStarHTML(name, extra, mut) {
    return '<span class="zw-star">' + esc(name) +
      (extra ? '<i>' + esc(extra) + '</i>' : '') +
      (mut ? '<b class="zw-mut m' + ZW_MUT.indexOf(mut) + '">' + mut + '</b>' : '') + '</span>';
  }
  /* 手机端命盘改为纵向宫位列表：按十二宫逆时针顺序（命→兄→夫→子→财→疾→迁→友→官→田→福→父）排列。
     桌面端命盘是 4×4 网格、每个宫位已显式定位 grid-column/grid-row，order 不改变其排布。 */
  function zwOrder(p) {
    var pals = (zwS().chart && zwS().chart.palaces) || [], soul = 0, i;
    for (i = 0; i < pals.length; i++) {
      if (pals[i].isSoulPalace || pals[i].name === "命宫") { soul = pals[i].index; break; }
    }
    return (soul - p.index + 12) % 12;
  }
  function zwPalaceHTML(p, slot, overlay) {
    var st = zwS(), cls = "zw-pal";
    var isSoul = !!(p.isSoulPalace || p.name === "命宫");
    /* 运势盘的「运命」与本命盘的「命宫」用同一套金色标记（淡金底 + 金色描边），两盘视觉语言一致 */
    if (overlay && overlay.decadalIdx === p.index) cls += " hl-d soulpal";
    if (overlay && overlay.yearlyIdx === p.index) cls += " hl-y";
    if (st.sel === p.index) cls += " sel";
    /* 本命盘：命宫同样给淡金底 + 金色描边，明确「特意展示」 */
    if (st.view !== "fortune" && isSoul) cls += " soulpal";
    /* 四化直接标在对应星曜下方：生年 / 大限 / 流年各占一行，只出一个字 */
    var dMap = {}, yMap = {};
    if (overlay) {
      (overlay.dMut && overlay.dMut[p.index] || []).forEach(function (x) { dMap[x.n] = x.i; });
      (overlay.yMut && overlay.yMut[p.index] || []).forEach(function (x) { yMap[x.n] = x.i; });
    }
    /* 每颗星固定四层：名 → 庙旺 → 生年 → 大限 → 流年；空位留占位，四化永远落在同一行 */
    function starCell(s, showBright, isMajor) {
      function slot(mut, extra) {
        return '<span class="zw-scslot">' +
          (mut ? '<b class="zw-sc' + extra + ' m' + ZW_MUT.indexOf(mut) + '">' + esc(mut) + '</b>' : '') + '</span>';
      }
      var br = showBright && s.brightness ? s.brightness : "";
      return '<span class="zw-starwrap">' +
        '<span class="zw-star' + (isMajor ? " major" : "") + '">' + esc(s.name) + '</span>' +
        '<span class="zw-scslot br">' + (br ? '<i>' + esc(br) + '</i>' : '') + '</span>' +
        slot(s.mutagen || "", "") +
        slot(dMap[s.name] != null ? ZW_MUT[dMap[s.name]] : "", "") +
        slot(yMap[s.name] != null ? ZW_MUT[yMap[s.name]] : "", "") +
      '</span>';
    }
    var majors = (p.majorStars || []).map(function (s) { return starCell(s, true, true); }).join("");
    var minors = (p.minorStars || []).map(function (s) { return starCell(s, false, false); }).join("");
    /* 杂曜与主星同行展示：同样竖写一列，字号更小颜色更淡 */
    var adj = (p.adjectiveStars || []).slice(0, 8).map(function (s) {
      return '<span class="zw-star adj">' + esc(s.name) + '</span>';
    }).join("");
    var pills = "";
    if (overlay && overlay.dNames && overlay.dNames[p.index]) {
      var dn = ZW_ABBR[overlay.dNames[p.index]] || overlay.dNames[p.index];
      pills += '<i class="zw-pill d' + (overlay.decadalIdx === p.index ? " soul" : "") + '">运' + esc(dn) + '</i>';
    }
    if (overlay && overlay.yNames && overlay.yNames[p.index]) {
      var yn = ZW_ABBR[overlay.yNames[p.index]] || overlay.yNames[p.index];
      pills += '<i class="zw-pill y' + (overlay.yearlyIdx === p.index ? " soul" : "") + '">流' + esc(yn) + '</i>';
    }
    /* 命宫标记提到宫名旁（与「身」「来因」同级），不再缩在宫格右下角 */
    if (pills) cls += " has-pill";
    var rng = p.decadal && p.decadal.range ? p.decadal.range[0] + "-" + p.decadal.range[1] : "";
    var col = slot % 4 + 1, row = Math.floor(slot / 4) + 1;
    return '<div class="' + cls + ' zw-o-' + zwOrder(p) + '" data-bi="' + p.index + '" style="grid-column:' + col + ';grid-row:' + row + '">' +
      '<div class="zw-pal-h"><b>' + esc(zwPN(p.name)) + '</b>' +
        (isSoul ? '<em class="soul">命</em>' : '') +
        (p.isBodyPalace ? '<em>身</em>' : '') + (p.isOriginalPalace ? '<em class="g">来因</em>' : '') +
        '<span>' + esc(p.heavenlyStem + p.earthlyBranch) + '</span></div>' +
      '<div class="zw-pal-stars">' + majors + minors + adj + '</div>' +
      ((pills || rng) ? '<div class="zw-pal-foot">' +
        '<span class="zw-pal-rng">' + rng + '</span>' +
        (pills ? '<span class="zw-pal-pills">' + pills + '</span>' : "") + '</div>' : "") +
    '</div>';
  }
  function zwCenterHTML() {
    var c = zwS().chart;
    if (!c) return "";
    var pillars = String(c.chineseDate || "").trim().split(/\s+/).slice(0, 4);
    var pl = ["年", "月", "日", "时"];
    var yearStem = (pillars[0] || "")[0] || "";
    var yy = ("甲丙戊庚壬".indexOf(yearStem) >= 0 ? "阳" : "阴") + (c.gender || "男");
    var row = pillars.map(function (t, i) {
      return '<div class="zw-p2"><i>' + pl[i] + '</i><b>' + esc(t[0] || "") + '</b><span>' + esc(t.slice(1)) + '</span></div>';
    }).join("");
    return '<div class="zw-center">' +
      '<div class="zw-c1">' + esc(yy) + ' · ' + esc(c.fiveElementsClass || "") + '</div>' +
      '<div class="zw-c2">阳历 ' + esc(String(c.solarDate || "").replace(/-/g, ".")) + ' ' + esc(c.timeRange || "") + '</div>' +
      '<div class="zw-c2">农历 ' + esc(c.lunarDate || "") + ' · ' + esc(c.time || "") + '</div>' +
      '<div class="zw-cp">' + row + '</div>' +
      '<div class="zw-c3"><span>命主 <b>' + esc(c.soul || "") + '</b></span><span>身主 <b>' + esc(c.body || "") + '</b></span>' +
        '<span>生肖 <b>' + esc(c.zodiac || "") + '</b></span><span>星座 <b>' + esc(c.sign || "") + '</b></span></div>' +
    '</div>';
  }
  function zwOverlay() {
    var st = zwS(), h = st.horo;
    if (!h) return null;
    var grid = st.view === "fortune";
    return {
      dNames: grid && h.decadal ? h.decadal.palaceNames : null,
      decadalIdx: grid && h.decadal ? h.decadal.index : -1,
      yNames: grid && h.yearly ? h.yearly.palaceNames : null,
      yearlyIdx: grid && h.yearly ? h.yearly.index : -1,
      dMut: grid && h.decadal ? zwMutMap(h.decadal.mutagen) : null,
      yMut: grid && h.yearly ? zwMutMap(h.yearly.mutagen) : null
    };
  }
  /* 三方四正虚线：已按需求移除，命盘不再绘制任何连线 */
  /* 固定尺寸十二宫盘：4×4 网格，中宫跨 2×2 */
  function zwPlate() {
    var pals = zwPalaces(), ov = zwOverlay(), html = "";
    for (var slot = 0; slot < 16; slot++) {
      var bi = ZW_SLOT[slot];
      if (bi === -1) { if (slot === 5) html += zwCenterHTML(); continue; }
      var p = pals[bi];
      if (p) html += zwPalaceHTML(p, slot, ov);
    }
    return '<div class="zw-plate" id="zw-plate">' + html + '</div>';
  }
  function zwDetailHTML() {
    var st = zwS(), p = zwPalaces()[st.sel];
    if (!p) return '<p class="p-note zw-detail-hint">点选任一宫位，查看该宫的星曜与运限细节。</p>';
    function starLine(list) {
      if (!list || !list.length) return '<span class="zw-none">—</span>';
      return list.map(function (s) {
        return '<span class="zw-dstar">' + esc(s.name) +
          (s.brightness ? '<i>' + esc(s.brightness) + '</i>' : '') +
          (s.mutagen ? '<b class="zw-mut m' + ZW_MUT.indexOf(s.mutagen) + '">' + esc(s.mutagen) + '</b>' : '') + '</span>';
      }).join("");
    }
    // 三方四正 = 本宫 + 三合二宫(+4/+8) + 对宫(+6)，与命格解析口径一致；旧值 [1,5,7] 是错的
    var trine = [4, 8, 6].map(function (d) { return zwPalaces()[(p.index + d) % 12]; }).filter(Boolean)
      .map(function (x) { return '<button class="zw-jump" data-bi="' + x.index + '">' + esc(zwPN(x.name)) + '</button>'; }).join("");
    var dom = ZW_DOMAIN[p.name] || "人生", pn = zwPN(p.name);
    var chips = [
      { t: "这一宫的特点", q: "以「" + pn + "」为主体，结合三方四正与四化，说明我在" + dom + "上有什么特点？" },
      { t: "优势与警惕", q: "以「" + pn + "」为主体，结合三方四正与四化，我的优势与需要警惕之处分别是什么？" },
      { t: "如何改善", q: "想改善" + dom + "，以「" + pn + "」为主体，结合三方四正与四化看该怎么做？" }
    ].map(function (c) { return '<button data-q="' + esc(c.q) + '">' + esc(c.t) + '</button>'; }).join("");
    return '<div class="zw-detail">' +
      '<div class="zw-d-h"><b>' + esc(zwPN(p.name)) + '</b><span>' + esc(p.heavenlyStem + p.earthlyBranch) + '</span>' +
        (p.isBodyPalace ? '<em>身宫</em>' : '') +
        '<button class="zw-close" id="zw-close" type="button">收起</button></div>' +
      '<div class="zw-d-row"><label>主星</label><div>' + starLine(p.majorStars) + '</div></div>' +
      '<div class="zw-d-row"><label>辅星</label><div>' + starLine(p.minorStars) + '</div></div>' +
      '<div class="zw-d-row"><label>杂曜</label><div>' + starLine(p.adjectiveStars) + '</div></div>' +
      '<div class="zw-d-row"><label>十二神</label><div class="zw-d-small">长生 ' + esc(p.changsheng12 || "—") +
        ' · 博士 ' + esc(p.boshi12 || "—") + ' · 将前 ' + esc(p.jiangqian12 || "—") + ' · 岁前 ' + esc(p.suiqian12 || "—") + '</div></div>' +
      '<div class="zw-d-row"><label>大限</label><div class="zw-d-small">' +
        (p.decadal && p.decadal.range ? p.decadal.range[0] + "–" + p.decadal.range[1] + " 岁（" + esc(p.decadal.heavenlyStem + p.decadal.earthlyBranch) + "）" : "—") + '</div></div>' +
      '<div class="zw-d-row"><label>三方四正</label><div>' + trine + '</div></div>' +
    '</div>' +
    // 结构统一：宫位提问区独立成卡（带边框），从宫位详情卡里移出，AI 输出紧随其后
    '<div class="zw-ask zw-d-ask">' +
      '<div class="zw-d-ask-h">就「' + esc(pn) + '」提问<span>' + esc(dom) + '</span></div>' +
      '<div class="p-suggest zw-chips zw-dchips">' + chips + '</div>' +
      '<div class="zw-ask-row"><input class="ti" id="zw-dq" placeholder="例如：以这一宫为主体，结合三方四正与四化，我在' + esc(dom) + '上会怎样？" />' +
        '<button class="tool-ai zw-ask-btn" id="zw-dask" type="button">AI 解读</button></div>' +
    '</div>' +
    '<div id="zw-d-ai-out"></div>';
  }
  /* 格局启发式、星曜/四化含义（沿用原紫微服务的命盘总览口径） */
  var ZW_GE = [
    { stars: ["七杀", "破军", "贪狼"], name: "杀破狼格", type: "开创型", desc: "人生主旋律是开新局、破旧局，变动中成事。" },
    { stars: ["紫微", "天府", "廉贞", "武曲", "天相"], name: "紫府相格", type: "领导型", desc: "稳中掌局，善统御资源、组织人事，以守成与经营见长。" },
    { stars: ["太阳", "巨门", "天机"], name: "巨日格", type: "支援型", desc: "以言才与专业策动他人，宜传播、参谋与专业路线。" },
    { stars: ["天同", "天梁", "太阴"], name: "机月同梁格", type: "合作型", desc: "温和周全，长于协调稳健，细水长流。" }
  ];
  var ZW_STAR_MEAN = {
    "紫微": "帝座主尊贵领导", "天府": "库星主稳健守成", "武曲": "财星主刚毅执行", "天相": "印星主辅佐公正",
    "廉贞": "主事业心与原则", "七杀": "主变革冲劲", "破军": "主破旧立新", "贪狼": "主多才交际",
    "太阳": "主博爱名声", "太阴": "主细腻蓄藏", "天梁": "荫星主原则庇荫", "天同": "福星主安逸亲和",
    "天机": "智星主谋略机变", "巨门": "主口才思辨"
  };
  var ZW_MUT_MEAN = { "禄": "财禄顺遂", "权": "掌控主导", "科": "名誉贵人", "忌": "执念阻滞" };
  var ZW_STAR_NICK = {
    "紫微": "帝座", "天府": "库星", "武曲": "财星", "天相": "印星", "廉贞": "事业之星",
    "七杀": "将星", "破军": "耗星", "贪狼": "桃花星", "太阳": "光明星", "太阴": "富星",
    "天梁": "荫星", "天同": "福星", "天机": "智星", "巨门": "口舌星"
  };
  var ZW_MUT_TAIL = {
    "禄": "机遇在此流通，进益顺遂，易得实质好处与人脉助力",
    "权": "能量强势主导，掌控与成就欲在此放大，有成亦有压力",
    "科": "名声显扬于此，贵人多助，处事得体有分寸",
    "忌": "执念与阻滞较重，易纠结内耗，需防反复与是非"
  };
  var ZW_DOMAIN = {
    "命宫": "性格本质", "兄弟": "平辈情缘", "夫妻": "感情婚姻", "子女": "子嗣晚辈",
    "财帛": "理财进财", "疾厄": "健康体质", "迁移": "在外机遇", "仆役": "人脉合作",
    "官禄": "事业模式", "田宅": "家运不动产", "福德": "精神生活", "父母": "长上缘"
  };
  var ZW_BR_W = { "庙": 3, "旺": 2.5, "得": 2, "利": 1.5, "平": 1, "不": 0.5, "陷": 0 };
  function zwMingGe(soul, pals) {
    var names = (soul.majorStars || []).map(function (s) { return s.name; });
    if (!names.length) {
      var opp = pals[(soul.index + 6) % 12];
      names = opp ? (opp.majorStars || []).map(function (s) { return s.name; }) : [];
    }
    var hit = null;
    for (var i = 0; i < ZW_GE.length; i++) {
      if (ZW_GE[i].stars.some(function (n) { return names.indexOf(n) >= 0; })) { hit = ZW_GE[i]; break; }
    }
    hit = hit || ZW_GE[3];
    return { name: hit.name, type: hit.type, desc: hit.desc, starNames: names };
  }
  function zwMeaning(p) {
    var majors = (p.majorStars || []).slice().sort(function (a, b) {
      return (ZW_BR_W[b.brightness] != null ? ZW_BR_W[b.brightness] : 1.5) - (ZW_BR_W[a.brightness] != null ? ZW_BR_W[a.brightness] : 1.5);
    });
    if (!majors.length) return "无主星，格局随对宫与夹宫流动，断事需借参。";
    return majors.slice(0, 2).map(function (s) {
      var t = s.name + (ZW_STAR_MEAN[s.name] || "");
      if (s.brightness === "陷" || s.brightness === "不") t += "（落" + s.brightness + "力弱）";
      if (s.mutagen && ZW_MUT_MEAN[s.mutagen]) t += "，化" + s.mutagen + "主" + ZW_MUT_MEAN[s.mutagen];
      return t;
    }).join("；") + "。";
  }
  /* 命格：原「命盘总览」的格局解析 / 生年四化 + 十二宫一览 + 提问 */
  function zwPatternHTML() {
    var st = zwS(), c = st.chart;
    if (!c) return "";
    var pals = (c.palaces || []).slice().sort(function (a, b) { return a.index - b.index; });
    var soul = null;
    for (var i = 0; i < pals.length; i++) if (pals[i].name === "命宫") soul = pals[i];
    if (!soul) return "";
    var ge = zwMingGe(soul, pals);
    var pillars = String(c.chineseDate || "").trim().split(/\s+/);
    var yy = ("甲丙戊庚壬".indexOf((pillars[0] || "")[0] || "") >= 0 ? "阳" : "阴") + (c.gender || "男");
    var soulStars = (soul.majorStars || []).map(function (s) { return s.name + (s.brightness || ""); }).join("·") ||
      "空宫（借对宫" + ge.starNames.join("·") + "）";

    // 格局解析：命宫 + 三方四正
    var tri = [soul.index, (soul.index + 4) % 12, (soul.index + 8) % 12, (soul.index + 6) % 12];
    var cards = tri.map(function (idx, k) {
      var p = pals[idx];
      if (!p) return "";
      var stars = (p.majorStars || []).map(function (s) {
        return '<span class="zw-tstar">' + esc(s.name) + (s.brightness ? '<i>' + esc(s.brightness) + '</i>' : '') +
          (s.mutagen ? '<b class="zw-mut m' + ZW_MUT.indexOf(s.mutagen) + '">' + esc(s.mutagen) + '</b>' : '') + '</span>';
      }).join("") || '<span class="zw-none">无主星</span>';
      var minors = (p.minorStars || []).slice(0, 3).map(function (s) { return esc(s.name); }).join(" ");
      return '<div class="zw-gcard' + (k === 0 ? " life" : "") + '">' +
        '<div class="zw-gcard-h"><b>' + esc(zwPN(p.name)) + '</b>' + (k === 0 ? '<em>' + esc(p.earthlyBranch) + '</em>' : "") +
          (p.isBodyPalace ? '<em>身</em>' : "") + '<span>' + esc(p.heavenlyStem + p.earthlyBranch) + '</span></div>' +
        '<div class="zw-gcard-stars">' + stars + (minors ? '<span class="zw-gcard-minor">' + minors + '</span>' : "") + '</div>' +
        '<div class="zw-gcard-mean"><b>' + esc(ZW_DOMAIN[p.name] || "") + '</b>：' + esc(zwMeaning(p)) + '</div>' +
      '</div>';
    }).join("");

    // 生年四化
    var found = {};
    pals.forEach(function (p) {
      [(p.majorStars || []), (p.minorStars || [])].forEach(function (list) {
        list.forEach(function (s) { if (s.mutagen && !found[s.mutagen]) found[s.mutagen] = { star: s.name, palace: p.name }; });
      });
    });
    var mutLine = ["禄", "权", "科", "忌"].filter(function (m) { return found[m]; }).map(function (m) {
      var f = found[m];
      return '<div class="zw-mutitem"><div class="zw-mutitem-h"><b>' + esc(f.star) + '</b>' +
        '<span class="zw-mut m' + ZW_MUT.indexOf(m) + '">' + m + '</span>' +
        '<i>落' + esc(f.palace) + '宫 · ' + esc(ZW_DOMAIN[f.palace] || "人生领域") + '</i></div>' +
        '<p>' + esc((ZW_STAR_NICK[f.star] ? ZW_STAR_NICK[f.star] + "化" + m + "，" : "") + ZW_MUT_TAIL[m]) + '。</p></div>';
    }).join("");

    // 十二宫一览（从命宫起）
    var ORDER = ["命宫", "兄弟", "夫妻", "子女", "财帛", "疾厄", "迁移", "仆役", "官禄", "田宅", "福德", "父母"];
    var soulIdx = ORDER.indexOf("命宫");
    var rows = pals.slice().sort(function (a, b) {
      var ia = (ORDER.indexOf(a.name) - soulIdx + 12) % 12, ib = (ORDER.indexOf(b.name) - soulIdx + 12) % 12;
      return ia - ib;
    }).map(function (p) {
      var majors = (p.majorStars || []).map(function (s) {
        return esc(s.name) + (s.brightness ? '<i>' + esc(s.brightness) + '</i>' : '') +
          (s.mutagen ? '<b class="zw-mut m' + ZW_MUT.indexOf(s.mutagen) + '">' + esc(s.mutagen) + '</b>' : '');
      }).join("、") || '<span class="zw-none">空宫</span>';
      var minors = (p.minorStars || []).slice(0, 3).map(function (s) { return esc(s.name); }).join("、");
      var rng = p.decadal && p.decadal.range ? p.decadal.range[0] + "-" + p.decadal.range[1] : "";
      return '<tr><td class="zw-td-n">' + esc(zwPN(p.name)) + (p.isBodyPalace ? '<em>身</em>' : '') + '</td>' +
        '<td>' + esc(p.heavenlyStem + p.earthlyBranch) + '</td>' +
        '<td>' + majors + '</td><td class="zw-td-m">' + minors + '</td><td class="zw-td-r">' + rng + '</td></tr>';
    }).join("");

    return '<div class="zw-pattern">' +
      '<div class="zw-hero">' +
        '<div class="zw-hero-n">' + esc(ge.name) + '<span>· ' + esc(ge.type) + '</span></div>' +
        '<div class="zw-hero-d">' + esc(ge.desc) + '</div>' +
        '<div class="zw-hero-m"><b>' + esc(soulStars) + '</b> 坐命' + esc(soul.earthlyBranch) + '宫 · ' + esc(yy) +
          ' · ' + esc(c.fiveElementsClass || "") + ' · 命主' + esc(c.soul || "") + ' 身主' + esc(c.body || "") + '</div>' +
      '</div>' +
      '<div class="zw-sec-h">格局解析<span>命宫三方四正 · 每宫含义</span></div>' +
      '<div class="zw-gcards">' + cards + '</div>' +
      (mutLine ? '<div class="zw-sec-h">生年四化<span>这一生的能量落点</span></div><div class="zw-muts">' + mutLine + '</div>' : "") +
      '<div class="zw-sec-h">十二宫一览<span>主星 · 辅星 · 大限</span></div>' +
      '<div class="zw-tbl-wrap"><table class="zw-tbl"><thead><tr><th>宫位</th><th>干支</th><th>主星</th><th>辅星</th><th>大限</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' +
    '</div>' +
    // 结构统一：提问区（带边框独立卡）+ AI 输出与命格内容卡平级，提问框不再嵌在内容卡内
    '<div class="zw-ask">' +
      '<div class="zw-ask-h">就这张命盘提问</div>' +
      '<div class="p-suggest zw-chips"><button data-q="我的命格格局如何？优势与短板分别是什么？">格局与性格</button>' +
        '<button data-q="事业方向适合什么？有哪些需要注意的短板？">事业方向</button>' +
        '<button data-q="财运格局如何？哪些阶段财运会明显转好？">财运</button></div>' +
      '<div class="zw-ask-row"><input class="ti" id="zw-q" placeholder="输入你想问的问题…" />' +
        '<button class="tool-ai zw-ask-btn" id="zw-ask">AI 解读</button></div>' +
    '</div>' +
    '<div id="zw-ai-out"></div>';
  }

  /* 运势盘：大限 / 流年直接点选（不用左右箭头），选中后叠加显示四化与宫位标注 */
  function zwGZ(y) {
    var g = "甲乙丙丁戊己庚辛壬癸", z = "子丑寅卯辰巳午未申酉戌亥";
    return g[((y - 4) % 10 + 10) % 10] + z[((y - 4) % 12 + 12) % 12];
  }
  function zwFortuneHTML() {
    var st = zwS(), h = st.horo, c = st.chart;
    if (!c) return "";
    var by = parseInt(String(c.solarDate || "").slice(0, 4), 10) || 0;
    var decs = (c.palaces || []).filter(function (p) { return p.decadal && p.decadal.range; })
      .sort(function (a, b) { return a.decadal.range[0] - b.decadal.range[0]; });
    var curIdx = 0;
    decs.forEach(function (p, i) {
      var s = by + p.decadal.range[0] - 1, e = by + p.decadal.range[1] - 1;
      if (st.year >= s && st.year <= e) curIdx = i;
    });
    var cur = decs[curIdx];
    var ys = cur ? by + cur.decadal.range[0] - 1 : st.year;
    var ye = cur ? by + cur.decadal.range[1] - 1 : st.year;
    var decBtns = decs.map(function (p, i) {
      var s = by + p.decadal.range[0] - 1, e = by + p.decadal.range[1] - 1;
      return '<button class="zw-pickb' + (i === curIdx ? " on" : "") + '" type="button" data-at="' + s + '">' +
        '<b>' + p.decadal.range[0] + '-' + p.decadal.range[1] + '</b><span>' + s + '-' + e + '</span></button>';
    }).join("");
    var yearBtns = "";
    for (var y = ys; y <= ye; y++) {
      yearBtns += '<button class="zw-pickb y' + (y === st.year ? " on" : "") + '" type="button" data-at="' + y + '">' +
        '<b>' + y + '</b><span>' + (y - by + 1) + ' 岁</span></button>';
    }
    /* 选择栏放命盘下方：本命 / 运势两盘的命盘位置一致，切换视图不跳动 */
    return '<div class="zw-fortune">' +
      zwPlate() +
      '<div class="zw-pick">' +
        '<div class="zw-pick-h"><span class="zw-pick-l">大限</span>' +
          '<span class="zw-pick-n">' + esc(cur ? zwPN(cur.name) : "") + ' · ' + ys + '-' + ye +
            (h && h.decadal ? ' · ' + esc(h.decadal.heavenlyStem + h.decadal.earthlyBranch) : "") + '</span>' +
          '<button class="zw-ynow" id="zw-ynow" type="button">回到今年</button></div>' +
        '<div class="zw-pick-grid">' + decBtns + '</div>' +
        '<div class="zw-pick-h"><span class="zw-pick-l">流年</span>' +
          '<span class="zw-pick-n">' + st.year + ' 年 · ' + zwGZ(st.year) + '</span></div>' +
        '<div class="zw-pick-grid y">' + yearBtns + '</div>' +
      '</div>' +
      zwDetailHTML() +
    '</div>';
  }
  /* 紫微点宫位/切视图的重绘走全功能共用的 preserveOutputs（容器清单来自注册表）。 */
  /* 渲染当前视图 */
  function zwRender() {
    var st = zwS(), wrap = $("#zw-result");
    if (!wrap) return;
    if (!st.chart) { wrap.innerHTML = ""; return; }
    var body;
    if (st.view === "pattern") body = zwPatternHTML();
    else if (st.view === "fortune") body = zwFortuneHTML();
    else body = zwPlate() + zwDetailHTML();
    preserveOutputs(wrap, function () {
      wrap.innerHTML =
        '<div class="zw-bar">' +
          '<div class="zw-tabs" id="zw-tabs">' +
            '<button type="button" data-v="pattern"' + (st.view === "pattern" ? ' class="on"' : "") + '>命格</button>' +
            '<button type="button" data-v="plate"' + (st.view === "plate" ? ' class="on"' : "") + '>本命</button>' +
            '<button type="button" data-v="fortune"' + (st.view === "fortune" ? ' class="on"' : "") + '>运势</button>' +
          '</div>' +
          zwProfileAside() +
        '</div>' +
        '<div class="zw-body">' + body + '</div>';
    });
    zwBind();
  }
  /* 紫微结果标题行右侧的档案来源提示（与八字同一套措辞与样式） */
  function zwProfileAside() {
    if (!S.zwFromProfile) return "";
    return '<span class="result-aside" id="zw-edit">已使用档案中的出生信息 · ' +
      '<button type="button" class="link-btn" data-zw-edit="1">修改出生信息</button></span>';
  }
  // 「修改出生信息」：展开紫微表单并移除提示（结果区会重绘，用事件委托）
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-zw-edit]");
    if (!b) return;
    S.zwFromProfile = false;
    // 标记「本次排盘后写回档案」：用户在档案态改过出生信息，档案要跟着更新
    S.zwSaveBirth = true;
    var fw = $("#zw-form-wrap"); if (fw) fw.style.display = "";
    var aside = $("#zw-edit"); if (aside) aside.remove();
    var g = $("#zw-form .tf-group"); if (g) g.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  function zwBind() {
    var st = zwS();
    $$("#zw-tabs button").forEach(function (b) {
      b.onclick = function () {
        st.view = b.dataset.v; st.sel = null;
        zwRender(); zwStoreSync();
        // 运势盘的大限 / 流年叠加数据按需拉取（刷新后直接切到运势时 horo 还没加载）
        if (st.view === "fortune" && !st.horo) zwHoro().then(zwRender);
      };
    });
    $$("#zw-plate .zw-pal").forEach(function (el) {
      el.onclick = function () {
        var bi = +el.dataset.bi;
        st.sel = st.sel === bi ? null : bi;
        zwRender();
        var d = $(".zw-detail") || $(".zw-detail-hint");
        if (d && st.sel != null) d.scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
    });
    var close = $("#zw-close");
    if (close) close.onclick = function () { st.sel = null; zwRender(); };
    $$(".zw-jump").forEach(function (b) {
      b.onclick = function () { st.sel = +b.dataset.bi; zwRender(); };
    });
    if (st.view === "fortune") {
      var load = function (y) { st.year = y; return zwHoro().then(zwRender); };
      $$(".zw-pickb").forEach(function (b) {
        b.onclick = function () { load(+b.dataset.at); };
      });
      var ynow = $("#zw-ynow");
      if (ynow) ynow.onclick = function () { load(new Date().getFullYear()); };
      // 选中项居中（用 rect 计算，offsetLeft 会受定位祖先影响导致滚到最右、选中项被滚出视野）
      $$(".zw-pick-grid").forEach(function (g) {
        var on = $(".zw-pickb.on", g);
        if (!on) return;
        var center = function () {
          var gr = g.getBoundingClientRect(), br = on.getBoundingClientRect();
          var d = (br.left - gr.left) - (g.clientWidth - on.offsetWidth) / 2;
          g.scrollLeft = Math.max(0, Math.min(g.scrollWidth - g.clientWidth, g.scrollLeft + d));
        };
        center();
        requestAnimationFrame(center);
      });
    }
    // 宫位详情里的「就此宫提问」（本命盘 / 运势盘通用）
    var dq = $("#zw-dq"), dask = $("#zw-dask"), psel = zwPalaces()[st.sel];
    if (dq && dask && psel) {
      var runPalAsk = function () {
        var v = dq.value.trim();
        if (!v) { toast("请先写下你想问的问题"); dq.focus(); return; }
        // 点名某宫 = 以它为主体、据其三方四正与四化展开解读，不是孤立只看这一宫。
        // chips 里已含完整主体措辞（以「X宫」为主体…）时不重复添加。
        var q = v.indexOf("为主体") >= 0 ? v : "（以「" + zwPN(psel.name) + "」为主体，结合三方四正与四化）" + v;
        zwAsk(q, "#zw-d-ai-out", "#zw-dq", zwPN(psel.name));
      };
      dask.onclick = runPalAsk;
      dq.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); runPalAsk(); } };
      $$(".zw-dchips button").forEach(function (b) {
        b.onclick = function () { pickQuestion(b.dataset.q, "#zw-dq"); };
      });
    }
    if (st.view === "pattern") {
      $$(".zw-chips button").forEach(function (b) {
        b.onclick = function () { pickQuestion(b.dataset.q, "#zw-q"); };
      });
      var ask = $("#zw-ask"), input = $("#zw-q");
      if (ask) ask.onclick = function () { zwAsk(input ? input.value.trim() : ""); };
      if (input) input.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); zwAsk(input.value.trim()); } };
    }
  }
  /* AI 推演：紫微与其余功能走同一个统一工厂（/api/ziwei/deduce → SSE → hid → 追问）。
     出生参数用通用 year/month/day/hour，目标流年像八字一样拼进问题文本（不造专属参数），
     宫位主体措辞本身已在问题里；盘面事实由后端从出生参数确定性重建。 */
  function zwAsk(q, outSel, inputSel, focusPalace) {
    var st = zwS();
    if (!q) { toast("请先写下你想问的问题"); var i0 = $(inputSel || "#zw-q"); if (i0) i0.focus(); return; }
    if (!st.id || !st.birth) { toast("命盘未就绪，请稍候"); return; }
    var out = $(outSel || "#zw-ai-out");
    if (!out) return;
    // 运势盘选中的流年拼进问题文本——与八字「只看 2027 流年」同一套语义，
    // 后端从问题解析目标时点；命格/本命视图不拼，保持只论本命的口径。
    var year = st.view === "fortune" ? (parseInt(st.year, 10) || "") : "";
    if (year && q.indexOf(String(year)) < 0) q = "（只看 " + year + " 年流年）" + q;
    // 轮次身份与后端 payload 对齐：命盘身份 + 时点 + 主体宫。变化即新一轮。
    var focus = focusPalace ? ("|" + focusPalace) : "";
    var rk = "chart|" + st.id + (year ? "|" + year : "") + focus;
    if (!prepareNewQuestion(out, q, rk)) return;
    var birth = st.birth;
    var seg = String(birth.date || "").split("-");
    var params = new URLSearchParams({
      year: seg[0] || "", month: seg[1] || "", day: seg[2] || "",
      hour: birth.hour != null ? birth.hour : (birth.timeIndex === 12 ? 23 : (birth.timeIndex === 0 ? 0 : birth.timeIndex * 2 - 1)),
      minute: birth.minute || 0, gender: birth.gender || "男",
      calendar: birth.calendar || "solar", q: q
    });
    var url = "/api/ziwei/deduce?" + params.toString() + authParam();
    streamToUrl(url, "AI 解读", q, out, false, rk);
  }
  function zwHoro(retried) {
    var st = zwS();
    if (!st.id) return Promise.resolve(false);
    var chartId = st.id, year = st.year;
    var ticket = requestGate.begin("ziwei:horoscope", st);
    function isCurrentHoro() {
      return requestGate.isCurrent(ticket) && zwS() === st && st.id === chartId && st.year === year;
    }
    return fetch("/api/horoscope?id=" + encodeURIComponent(chartId) + "&year=" + year)
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!isCurrentHoro()) return false;
        if (d.ok) { st.horo = d.horoscope; return true; }
        st.horo = null;
        // 缓存的盘 id 失效：只允许当前盘重建一次；旧盘失败不得触发现盘重排。
        if (!retried && st.birth && !st._horoRebuilt) {
          st._horoRebuilt = true;
          try { sessionStorage.removeItem(ZW_STORE); } catch (e) { warn("清理紫微会话缓存失败", e); }
          st.key = null;
          return zwStart(st.birth, true, true);
        }
        warn("紫微运限暂不可用，本轮不叠加运限", new Error(d.error || "接口返回失败"));
        return false;
      })
      .catch(function (e) {
        if (!isCurrentHoro()) return false;
        st.horo = null; warn("紫微运限请求失败", e);
        return false;
      });
  }
  function zwStart(birth, force, keepView) {
    var wrap = $("#zw-result");
    if (!wrap) return;
    var st = zwS();
    requestGate.invalidateOwner(st);   // 新盘/重排开始，旧 chart 与 horo 都不得再回写
    var key = zwBirthKey(birth);
    var hit = force ? null : zwStoreGet();
    if (hit && hit.key === key && hit.chart && hit.id) {
      // 命中缓存：直接出盘，没有「正在起盘」闪屏，也不发请求
      st.chart = hit.chart; st.id = hit.id; st.key = key; st.birth = birth;
      st.sel = null; st.view = keepView && st.view ? st.view : (hit.view || "plate");
      st.year = hit.year || new Date().getFullYear();
      // v126：紫微命盘数据存进 Board 对象（真相源），DOM/宫位渲染只是投影。
      putBoard("ziwei", "chart|" + st.id, st.chart, { chartId: st.id, birthKey: key }, "");
      zwRender();
      if (st.view === "fortune") zwHoro().then(zwRender);
      return;
    }
    // 真正换盘（不是命中缓存）：先按「旧盘 rk + 问题」归档旧轮（对象与 DOM 一起），
    // 再清输出容器缓存，避免旧盘解读卡被挂回新盘造成「对象与画面脱节」。
    archiveBeforeRepaint(wrap, "ziwei");
    wrap.innerHTML = '<p class="p-note" style="text-align:center;margin:16px 0">正在起盘…</p>';
    st.chart = null; st.id = null; st.sel = null;
    if (!(keepView && st.view)) st.view = "plate";
    st.year = new Date().getFullYear();
    st.key = key; st.birth = birth;
    var p = new URLSearchParams({
      date: birth.date, timeIndex: birth.timeIndex, gender: birth.gender || "男",
      calendar: birth.calendar || "solar", fixLeap: "true"
    });
    // 用户主动改过出生信息 → 写回档案（档案是全站唯一数据源）
    if (S.zwSaveBirth && S.profile) {
      p.set("save", "1");
      p.set("profile_id", String(S.profile.id));
      p.set("token", S.profile.token);
      if (birth.hour != null) p.set("hour", String(birth.hour));
      if (birth.minute != null) p.set("minute", String(birth.minute));
      if (birth.know_time != null) p.set("know_time", birth.know_time ? "1" : "0");
    }
    var chartTicket = requestGate.begin("ziwei:chart", st);
    function chartCurrent() {
      return requestGate.isCurrent(chartTicket) && zwS() === st && st.key === key;
    }
    fetch("/api/chart?" + p.toString()).then(function (r) { return r.json(); }).then(function (d) {
      if (!chartCurrent()) return false;
      if (!d.ok) throw new Error(d.error || "排盘失败");
      st.chart = d.chart; st.id = d.id;
      // v126：命盘数据存进 Board 对象（真相源）。
      putBoard("ziwei", "chart|" + st.id, st.chart, { chartId: st.id }, "");
      if (S.zwSaveBirth && S.profile) {
        S.zwSaveBirth = false;
        toast("出生信息已同步到个人档案，其它功能将使用新信息");
        profileBirthChanged();
      }
      zwStoreSync();
      return zwHoro();
    }).then(function () {
      if (!chartCurrent()) return;
      zwRender();
      var bar = $(".zw-bar");
      if (bar) bar.scrollIntoView({ behavior: "smooth", block: "start" });
    }).catch(function (e) {
      if (!chartCurrent()) return;
      wrap.innerHTML = '<p class="p-err" style="text-align:center">' + esc(e.message || "排盘失败") + '</p>';
      var fw = $("#zw-form-wrap"); if (fw) fw.style.display = "";
    });
  }

  function renderZiweiEntry() {
    stageEl().innerHTML =
      toolHero("紫微斗数", "以命盘十二宫观人生格局：命宫、财帛、事业、姻缘一目了然；登录后自动带入档案出生信息。") +
      '<div id="zw-form-wrap"><div class="tool-card"><div class="tool-form" id="zw-form">' +
        '<div class="tf-group"><div class="tf-gt">基本信息</div>' +
          '<div class="tf-grid">' +
            '<div class="tf-field"><label>性别</label><select class="ti" id="zw-gender"><option>男</option><option>女</option></select></div>' +
          '</div>' +
        '</div>' +
        '<div class="tf-group">' + birthFieldsHTML("zw", { title: "时间信息" }) + '</div>' +
        '<button class="tool-submit" id="zw-calc">开始排盘</button>' +
        '<div class="p-err" id="zw-err"></div>' +
      '</div></div></div>' +
      '<div id="zw-result"></div>' +
      aboutDetails("关于紫微斗数", [
        '<b>命盘</b>：以出生时间安十二宫与主星，命宫为自我根基，财帛、事业、迁移等宫位各司其职。',
        '<b>四化</b>：化禄、化权、化科、化忌描述星曜能量的流动方向，是看运势变化的关键。',
        '<b>大限流年</b>：十年一大限、一年一流年，命盘随时间推移呈现不同阶段的主题。'
      ], "全部排盘由程序确定性计算；登录后档案出生信息自动带入，无需重复填写。");
    birthFieldsBind("zw");
    S.zwFromProfile = false;
    S.zwSaveBirth = false;
    $("#zw-calc").onclick = function () {
      var b = birthCollect("zw");
      if (b.mode === "bazi") { $("#zw-err").textContent = "紫微排盘请使用「日期」方式输入"; return; }
      if (!b.year || !b.month || !b.day) { $("#zw-err").textContent = "请先选择出生日期"; return; }
      $("#zw-err").textContent = "";
      // 时辰序数：0=早子…12=晚子；未知出生时间默认午时（与档案口径一致）
      var ti = b.know_time ? (b.hour === 23 ? 12 : Math.floor((b.hour + 1) / 2)) : 6;
      S.zwFromProfile = false;
      zwStart({ date: b.year + "-" + b.month + "-" + b.day, timeIndex: ti,
        gender: $("#zw-gender").value, calendar: b.calendar,
        hour: b.hour, minute: b.minute, know_time: b.know_time });
    };
    // 已有缓存的命盘：直接出盘（登录用户不再每次重新排盘）
    var cached = zwStoreGet();
    var restoreCache = function () {
      if (!cached || !cached.birth || !cached.chart) return false;
      if (S.profile && cached.uid !== S.profile.id) return false;
      // 先把表单回填好（点「修改出生信息」时不会是一张空表），再直接出盘
      var seg = String(cached.birth.date || "").split("-"), ti0 = +cached.birth.timeIndex || 0;
      var hr0 = ti0 === 12 ? 23 : (ti0 === 0 ? 0 : ti0 * 2 - 1);
      birthFieldsBind("zw", { calendar: cached.birth.calendar || "solar",
        year: +seg[0], month: +seg[1], day: +seg[2], hour: hr0, minute: 0, know_time: true });
      if ($("#zw-gender")) $("#zw-gender").value = cached.birth.gender || "男";
      zwStart(cached.birth);
      return true;
    };
    // 登录态：始终以档案出生信息为准（与八字一致），不再让缓存抢先决定走哪条路径
    if (S.profile) {
      profileRequest(stageEl(), "profile:ziwei")
        .then(function (d) {
          if (!d) return;
          if (d.ok && d.profile && d.profile.birth) {
            var b = d.profile.birth;
            var yyyy = b.year, mm = b.month, dd = b.day;
            if ((yyyy == null || mm == null || dd == null) && b.date) {
              var seg = String(b.date).split("-"); yyyy = +seg[0]; mm = +seg[1]; dd = +seg[2];
            }
            birthFieldsBind("zw", { calendar: "solar", year: yyyy, month: mm, day: dd,
              hour: b.hour != null ? b.hour : 12, minute: b.minute != null ? b.minute : 0,
              know_time: b.know_time !== false });
            if (b.gender) $("#zw-gender").value = (b.gender === "male" ? "男" : b.gender === "female" ? "女" : b.gender);
            var ti = b.know_time === false ? 6 : (b.hour === 23 ? 12 : Math.floor(((b.hour != null ? b.hour : 12) + 1) / 2));
            // 档案带入：与八字一致，收起表单并给出「已使用档案中的出生信息」提示
            S.zwFromProfile = true;
            var fw = $("#zw-form-wrap"); if (fw) fw.style.display = "none";
            zwStart({ date: yyyy + "-" + mm + "-" + dd, timeIndex: ti,
              gender: $("#zw-gender").value, calendar: b.calendar || "solar",
              hour: b.hour != null ? b.hour : 12, minute: b.minute != null ? b.minute : 0,
              know_time: b.know_time !== false });
          } else {
            // 档案里没有出生信息：退回手动填写
            restoreCache();
          }
        }).catch(function () { restoreCache(); });
      return;
    }
    // 未登录：用上次的手动排盘结果，否则展示表单
    restoreCache();
    applyGate("ziwei");
  }


  Portal.features.ziwei = {
    render: renderZiweiEntry,
    restoreSnapshot: function (state) {
      if (!zwS().chart) return false;
      var z = zwS();
      z.view = state.view || z.view;
      z.sel = state.sel != null ? state.sel : null;
      z.year = state.year || z.year;
      zwRender();
      return true;
    },
    questionSelector: function (container) {
      return container && container.id === "zw-d-ai-out" ? "#zw-dq" : "#zw-q";
    }
  };
})();
