/* 三组合婚（八字/紫微/占星共用的双人对照实现）。P4C 从 portal.js 迁出，函数文本原样保留。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.board || !Portal.stage || !Portal.storage || !Portal.reading ||
      !Portal.snapshot || !Portal.hooks || !Portal.api || !Portal.forms ||
      !Portal.account || !Portal.features) {
    throw new Error("portal 基础模块未加载完整：marriage.js 无法初始化");
  }
  if (Portal.features.bazi_marriage) throw new Error("合婚页面 重复注册");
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

  /* ================= 合婚（八字 / 紫微）=================
     双人盘由确定性引擎先算完，再交给 AI 解读；不给匹配分数，只给可回到柱位/宫位核对的论据。 */
  function renderMarriage(kind) {
    var isBazi = kind === "bazi", isAstro = kind === "astro";
    var feat = isBazi ? "bazi_marriage" : (isAstro ? "astrology_marriage" : "ziwei_marriage");
    var title = isBazi ? "八字合婚" : (isAstro ? "占星合盘" : "紫微合婚");
    var pfxA = isBazi ? "bza" : (isAstro ? "asa" : "zwa");
    var pfxB = isBazi ? "bzb" : (isAstro ? "asb" : "zwb");
    var pre = isBazi ? "bzm" : (isAstro ? "asm" : "zm");
    var plateWord = isAstro ? "本命盘" : (isBazi ? "四柱" : "命盘");
    stageEl().innerHTML =
      toolHero(title, isBazi
        ? "分别排定两人四柱，再从日柱夫妻宫、十神交叉与大运流年读出相处中的省力与费力之处。本功能不给匹配分数。"
        : (isAstro
          ? "对照两张本命盘，从跨盘相位、金星火星落宫与日月要素读出相处的吸引与摩擦。本功能不给匹配分数。"
          : "对照两张完整紫微命盘，从夫妻宫、命宫、福德宫与双向四化交叉看清关系结构。本功能不给匹配分数。")) +
      '<div class="tool-card" id="' + pre + '-form-card"><div class="tool-form" id="' + pre + '-form">' +
        pairFormHTML(pfxA, pfxB, isAstro
          ? "双方分别填写出生日期、精确时分与出生城市（占星按出生地经纬度算宫位）；点「导入本人信息」可带入档案。盘面生成后，在下方提问卡里另起问题。"
          : "男女双方分别填写（或点「导入本人信息」带入档案），性别可按需调整；出生地用于真太阳时校正。盘面生成后，在下方提问卡里另起问题。") +
        '<button class="tool-submit" id="' + pre + '-calc" style="margin-top:14px">生成双人' + plateWord + '</button>' +
        '<div class="p-err" id="' + pre + '-err"></div>' +
      '</div></div>' +
      '<div id="' + pre + '-result"></div>' +
      aboutDetails("关于" + title, isBazi ? [
        '<b>三层结构</b>：各自命局 → 两盘交互 → 大运流年同步；每层都给出具体柱位与十神作为论据。',
        '<b>16 组柱位对照</b>：双方四柱逐一配对，判定天干五合/相冲、地支六合/半合/暗合/相冲/相刑/相害/相破；日柱夫妻宫权重最高。',
        '<b>神煞</b>：红鸾、天喜等只作辅助证据，须与喜忌、十神、柱位交叉验证，不作单星断言。'
      ] : (isAstro ? [
        '<b>先定盘再合盘</b>：按双方生日与出生地用 Swiss Ephemeris 排出两张本命盘，再建立跨盘关系，问题不改变盘面。',
        '<b>跨盘相位</b>：一方每颗个人星与对方的太阳/月亮/金星/火星等逐一比对合冲刑拱六合，标明容许度与基调。',
        '<b>落宫与要素</b>：金星/火星落入对方第几宫、双方日月星座要素配对，均可回到星曜-星座-宫位核对。'
      ] : [
        '<b>先定盘再合盘</b>：两张命盘的十二宫、星曜亮度、四化先由程序确定，再建立跨盘关系，问题不改变盘面。',
        '<b>六个维度</b>：夫妻宫、命宫、福德宫、四化交叉、桃花星、大限流年时间线，均可回到具体宫位核对。',
        '<b>四化交叉</b>：一方禄权科忌落在哪一地支宫位，映射到对方同地支的生活领域，双向各做一次。'
      ]), "合盘是关系观察框架，不证明谁是「正缘」，也不能替代真实相处、共同选择与专业建议。");

    pairFormBind(pfxA, pfxB);
    function pairQS(errSel) { return pairFormParams(pfxA, pfxB, errSel || null, { bothPlaces: isAstro }); }
    var lastPair = "";                       // 已生成双人盘的参数串；出生信息不变则盘面一次生成
    var calcBtn = $("#" + pre + "-calc");
    function calcLabel() {
      var now = pairQS();
      calcBtn.textContent = !lastPair ? "生成双人" + plateWord
        : (now === lastPair ? "沿用本次双人盘（在下方提问）" : "重新生成双人" + plateWord);
    }
    $("#" + pre + "-form").addEventListener("input", calcLabel);
    $("#" + pre + "-form").addEventListener("change", calcLabel);
    calcLabel();

    function ask(q, qs) {
      var root = $("#" + pre + "-result"), out = $("#" + pre + "-ai-out");
      if (!root || !root.dataset.rk || !out) { toast("请先生成双人" + plateWord); return; }
      streamAI(feat, qs + "&q=" + encodeURIComponent(q) + authParam(), q, out, root.dataset.rk);
    }
    function bindAsk() {
      var inp = $("#" + pre + "-q2"), askBtn = $("#" + pre + "-ask");
      if (!inp || !askBtn) return;
      $$("#" + pre + "-result .zw-chips button").forEach(function (b) {
        b.onclick = function () { pickQuestion(b.dataset.q, "#" + pre + "-q2"); };
      });
      var fire = function () {
        var q = (inp.value || "").trim();
        if (!q) { toast("请先写下你想问的问题"); inp.focus(); return; }
        if (requireLogin()) return;
        ask(q, lastPair);
      };
      askBtn.onclick = fire;
      inp.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); fire(); } };
    }
    function generate(qs) {
      var out = $("#" + pre + "-ai-out"), root = $("#" + pre + "-result");
      if (out && containerBusy(out)) { toast("解读进行中，请等完成后再重排"); return; }
      $("#" + pre + "-err").textContent = "";
      calcBtn.disabled = true;
      var calcTicket = requestGate.begin(feat + ":calc", stageEl());
      fetch("/api/" + feat + "/calc?" + qs).then(function (r) { return r.json(); }).then(function (d) {
        if (!requestGate.isCurrent(calcTicket)) return;
        calcBtn.disabled = false;
        if (!d.ok) { $("#" + pre + "-err").textContent = d.error || "排盘失败"; return; }
        // 换双人信息 = 新盘：旧轮（解读 + 追问）先平级归档，再重建盘面与提问卡。
        if (out && root.dataset.rk) archiveRound(out, out.dataset.lastQ || title, root.dataset.rk);
        lastPair = qs;
        var pairRoundKey = (isBazi ? "bazi-mar|" : (isAstro ? "astro-mar|" : "ziwei-mar|")) + qs;
        root.dataset.rk = pairRoundKey;
        // v126：双人合盘数据存进 Board 对象（真相源），DOM 只是投影。
        putBoard(feat, pairRoundKey, d, { params: qs }, "");
        root.dataset.lastQ = "";
        root.innerHTML = renderPairResult(d, isBazi, pre, isAstro);
        bindAsk();
        calcLabel();
        root.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }).catch(function () {
        if (requestGate.isCurrent(calcTicket)) calcBtn.disabled = false;
      });
    }
    calcBtn.onclick = function () {
      var qs = pairQS("#" + pre + "-err");
      if (!qs) return;
      var root = $("#" + pre + "-result");
      // 出生信息未变：盘面一次生成；换问题只在下方提问卡里走 AI，绝不重排双人盘。
      if (lastPair && qs === lastPair && root.dataset.rk) {
        var inp = $("#" + pre + "-q2");
        if (inp) { inp.scrollIntoView({ behavior: "smooth", block: "center" }); inp.focus(); }
        toast("双人盘未变化，请在下方提问卡里另起问题");
        return;
      }
      generate(qs);
    };
    applyGate(feat);
  }
  function renderPairResult(d, isBazi, pre, isAstro) {
    var a = d.a_data || {}, b = d.b_data || {}, cross = d.cross || {};
    function stars(list) {
      return (list || []).map(function (s) {
        return '<span class="mrg-star">' + esc(s.name) + (s.brightness ? '<i>' + esc(s.brightness) + '</i>' : '') +
          (s.mutagen ? '<b>' + esc(s.mutagen) + '</b>' : '') + '</span>';
      }).join("");
    }
    function astroCard(p, who) {
      var head = '<div class="mrg-p-hd"><b>' + esc(p.name || who) + '</b><span>' + esc(p.gender || "") + '</span></div>';
      var core = [["☉太阳", p.sun], ["☽月亮", p.moon], ["↑上升", p.asc]].map(function (x) {
        var o = x[1] || {};
        return '<div class="mrg-pal"><span>' + x[0] + '</span><div>' + esc(o.symbol || "") + ' ' +
          esc(o.sign || "—") + ' <i>' + esc(o.degree || "") + '</i></div></div>';
      }).join("");
      var venus = (p.planets || []).filter(function (x) { return x.key === "venus" || x.key === "mars"; })
        .map(function (x) {
          return '<div class="mrg-pal"><span>' + esc(x.name) + '</span><div>' + esc(x.symbol || "") + ' ' +
            esc(x.sign || "—") + ' · 第' + esc(x.house || "—") + '宫' + (x.retro ? '（逆行）' : '') + '</div></div>';
        }).join("");
      var el = p.element || {};
      var elLine = '<div class="mrg-line">' + ["火","土","风","水"].map(function (k) {
        return '<span>' + k + ' <b>' + esc(el[k] || 0) + '</b></span>';
      }).join("") + '</div>';
      return '<div class="mrg-p-card">' + head + core + venus + elLine + '</div>';
    }
    function personCard(p, who) {
      if (isAstro) return astroCard(p, who);
      var head = '<div class="mrg-p-hd"><b>' + esc(p.name || who) + '</b><span>' + esc(p.gender || "") +
        ' · ' + esc(p.chineseDate || ((p.pillars ? [p.pillars.year, p.pillars.month, p.pillars.day, p.pillars.hour].join(" ") : ""))) + '</span></div>';
      if (isBazi) {
        return '<div class="mrg-p-card">' + head +
          '<div class="mrg-pillars">' + ["year","month","day","hour"].map(function (k) {
            var gz = (p.pillars || {})[k]; if (!gz) return "";
            return '<div class="mrg-pil"><span>' + ({year:"年",month:"月",day:"日",hour:"时"})[k] + '</span><b>' + esc(gz) + '</b>' +
              '<i>' + esc((p.ten_gods || {})[k] || "") + '</i></div>';
          }).join("") + '</div>' +
          '<div class="mrg-line"><span>日主 <b>' + esc(p.day_master || "—") + '</b></span>' +
          '<span>强弱 <b>' + esc((p.strength || {}).level || "—") + '</b></span>' +
          '<span>喜忌 <b>' + esc((p.strength || {}).favor || "—") + '</b></span></div></div>';
      }
      return '<div class="mrg-p-card">' + head +
        ["命宫","夫妻宫","福德宫"].map(function (pn) {
          var pc = p[pn] || {};
          return '<div class="mrg-pal"><span>' + pn + ' · ' + esc(pc.branch || "—") + '</span><div>' +
            stars(pc.majorStars) + stars(pc.minorStars) + '</div></div>';
        }).join("") + '</div>';
    }
    var groups = (cross.pillar_groups || []).filter(function (g) {
      return (g.relations || []).some(function (r) { return !/无合冲刑害破/.test(r.relation || ""); });
    }).slice(0, 8);
    var crossHtml;
    if (isAstro) {
      var rows = (cross.aspects || []).slice(0, 10);
      crossHtml = '<div class="mrg-cross-h">跨盘相位（synastry · 节选）</div>' +
        (rows.length ? '<div class="mrg-rels">' + rows.map(function (r) {
          return '<div class="mrg-rel"><b>' + esc(r.name) + '</b><span>' + esc(r.a) + ' — ' + esc(r.b) +
            '（容许 ' + esc(r.orb) + '°）</span></div>';
        }).join("") + '</div>' : '<p class="p-note">两盘个人星之间未见主要相位。</p>');
    } else if (isBazi) {
      crossHtml = '<div class="mrg-cross-h">命中柱位关系（节选）</div>' +
        (groups.length ? '<div class="mrg-rels">' + groups.map(function (g) {
          return '<div class="mrg-rel"><b>' + esc(g.who) + '</b><span>' +
            (g.relations || []).filter(function (r) { return !/无合冲刑害破/.test(r.relation || ""); })
              .map(function (r) { return esc(r.relation); }).join("；") + '</span></div>';
        }).join("") + '</div>' : '<p class="p-note">两盘四柱之间未见显著合冲刑害。</p>');
    } else {
      crossHtml = '<div class="mrg-cross-h">四化交叉与关系宫位</div><div class="mrg-rels">' +
        Object.keys(cross).filter(function (k) { return cross[k] && typeof cross[k] === "object"; }).slice(0, 6).map(function (k) {
          return '<div class="mrg-rel"><b>' + esc(k) + '</b><span>已由引擎按双方落宫建立对照</span></div>';
        }).join("") + '</div>';
    }
    return '<div class="p-result">' + resultTitle(titleForPair(isBazi, isAstro)) +
      '<div class="p-card"><div class="mrg-pair">' + personCard(a, "甲方") + personCard(b, "乙方") + '</div>' +
        crossHtml +
      '</div></div>' +
      // 与八字/紫微命盘同构：盘面卡 + 独立提问卡 + AI 解读输出三段平级
      '<div class="bz-ask"><div class="bz-ask-h">就这段关系提问<span>解读基于以上双人盘面，不改变盘面本身</span></div>' +
        '<div class="p-suggest zw-chips">' +
          [["相处摩擦", "我们相处中反复出现的摩擦来自哪里？"],
           ["需求互补", "双方在感情中的需求与表达方式如何互补？"],
           ["阶段节奏", "未来两年关系推进需要注意哪些阶段？"]].map(function (c) {
            return '<button type="button" data-q="' + esc(c[1]) + '">' + esc(c[0]) + '</button>';
          }).join("") + '</div>' +
        '<div class="zw-ask-row"><input class="ti" id="' + pre + '-q2" placeholder="例如：我们相处中反复出现的摩擦来自哪里？" />' +
          '<button class="tool-ai zw-ask-btn" id="' + pre + '-ask" type="button">AI 解读</button></div>' +
      '</div>' +
      '<div id="' + pre + '-ai-out"></div>';
  }
  function titleForPair(isBazi, isAstro) { return isBazi ? "八字合婚 · 双人四柱对照" : (isAstro ? "占星合盘 · 双人本命盘对照" : "紫微合婚 · 双人命盘对照"); }
  function renderBaziMarriage() { renderMarriage("bazi"); }
  function renderZiweiMarriage() { renderMarriage("ziwei"); }
  function renderAstrologyMarriage() { renderMarriage("astro"); }

  Portal.features.bazi_marriage = { render: renderBaziMarriage };
  Portal.features.ziwei_marriage = { render: renderZiweiMarriage };
  Portal.features.astrology_marriage = { render: renderAstrologyMarriage };
})();
