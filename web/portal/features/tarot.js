/* 塔罗页面、牌面闭包与只读牌阵投影。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.board || !Portal.stage || !Portal.storage || !Portal.reading ||
      !Portal.snapshot || !Portal.hooks || !Portal.api || !Portal.forms ||
      !Portal.account || !Portal.features) {
    throw new Error("portal 基础模块未加载完整：tarot.js 无法初始化");
  }
  if (Portal.features.tarot) throw new Error("tarot 重复注册");
  var Core = Portal.core, S = Portal.state, requestGate = Portal.gate;
  var $ = Portal.ui.$, $$ = Portal.ui.$$, esc = Portal.ui.esc;
  var warn = Portal.ui.warn, toast = Portal.ui.toast;
  var hero = Portal.ui.hero, sec = Portal.ui.sec, term = Portal.ui.term;
  var toolHero = Portal.ui.toolHero, resultTitle = Portal.ui.resultTitle;
  var aboutDetails = Portal.ui.aboutDetails, steps = Portal.ui.steps;
  var stageEl = Portal.stage.el;
  var putBoard = Portal.board.put, boardView = Portal.board.view;
  var chartCacheGet = Portal.storage.getChart, chartCacheSet = Portal.storage.setChart;
  var authParam = Portal.account.authParam, requireLogin = Portal.account.requireLogin;
  var applyGate = Portal.account.applyGate, profileBirthChanged = Portal.account.profileBirthChanged;
  var profileRequest = Portal.api.profileRequest;
  var baziQS = Portal.forms.baziQS;
  var segBind = Portal.forms.segBind, segVal = Portal.forms.segVal, segSet = Portal.forms.segSet;
  var birthFieldsHTML = Portal.forms.birthFieldsHTML, birthFieldsBind = Portal.forms.birthFieldsBind;
  var birthCollect = Portal.forms.birthCollect;
  var placeFieldsHTML = Portal.forms.placeFieldsHTML, placeFieldsBind = Portal.forms.placeFieldsBind;
  var placeCollect = Portal.forms.placeCollect;
  var dateTimeHTML = Portal.forms.dateTimeHTML, dateTimeBind = Portal.forms.dateTimeBind;
  var dateTimeCollect = Portal.forms.dateTimeCollect;
  var archiveRound = Portal.reading.archiveRound;
  var archiveBeforeRepaint = Portal.reading.archiveBeforeRepaint;
  var preserveOutputs = Portal.stage.preserveStreams;
  var pickQuestion = Portal.reading.pickQuestion;
  var streamAI = Portal.reading.streamAI;
  function xcard(c, num, over) {
    return '<div class="x-card xc' + (over ? ' x-over' : '') + '">' +
      '<div class="imgwrap"><img src="/tarot-img/' + c.slug + '.jpg" alt="' + esc(c.name) + '" /><span class="x-num">' + num + '</span></div>' +
    '</div>';
  }
  /* 牌义注释：序号 · 牌位 · 牌名 · 正逆位 + 完整简介（象征 + 代表，与卡面序号一一对应） */
  function noteItem(c, i) {
    var meta = (S.tarotCards || {}) || {};
    meta = meta[c.slug] || {};
    var intro = String(meta.intro || "");
    return '<div class="tc-note"><div class="nm"><i class="no">' + (i + 1) + '</i>' + esc(meta.zh || c.name) +
      ' <em>' + esc(c.position) + ' · ' + (c.reversed ? '逆位' : '正位') + '</em></div>' +
      (intro ? '<p class="tc-intro">' + esc(intro) + '</p>' : '') + '</div>';
  }
  function showCards(cards, spread) {
    var notes = '<div class="tc-notes">' + cards.map(noteItem).join("") + '</div>';
    if (spread === "celtic_cross") {
      /* 凯尔特十字（十张）标准编号：十字区 1状况居中、2障碍横覆其上（只看正位）、3基础居下、4过去居左、5主观看法居上、6将来居右；权杖柱 7自己/8环境/9希望恐惧/10结果 自下而上。
         左列放牌阵（权杖柱按十字三行总高自动缩放），右列同行并排展示十张牌的牌义。 */
      return '<div class="tc-wrap">' +
        '<div class="tc-cross">' +
          '<div class="x-grid">' +
            '<div class="x-top">' + xcard(cards[4], 5) + '</div>' +
            '<div class="x-left">' + xcard(cards[3], 4) + '</div>' +
            '<div class="x-center">' + xcard(cards[0], 1) + xcard(cards[1], 2, true) + '</div>' +
            '<div class="x-right">' + xcard(cards[5], 6) + '</div>' +
            '<div class="x-below">' + xcard(cards[2], 3) + '</div>' +
          '</div>' +
          '<div class="x-staff">' + xcard(cards[9], 10) + xcard(cards[8], 9) + xcard(cards[7], 8) + xcard(cards[6], 7) + '</div>' +
        '</div>' +
        notes +
      '</div>';
    }
    return '<div class="tcard-grid' + (cards.length === 3 ? ' t3' : '') + '">' + cards.map(function (c) {
      var meta = (S.tarotCards || {})[c.slug] || {};
      return '<div class="tcard-big">' +
        '<div class="imgwrap"><img src="/tarot-img/' + c.slug + '.jpg" alt="' + esc(c.name) + '" loading="lazy" />' +
        '<span class="ori-badge">' + (c.reversed ? '逆位' : '正位') + '</span></div>' +
        '<div class="nm">' + esc(meta.zh || c.name) + '</div>' +
        '<div class="en">' + esc(meta.en || "") + '</div>' +
        '<div class="pos">' + esc(c.position) + '</div>' +
        (meta.intro ? '<p class="tc-intro">' + esc(meta.intro) + '</p>' : '') +
      '</div>';
    }).join("") + '</div>';
  }
  // v126：牌面投影（纯函数）——从 Board.data 重建，供归档/快照使用。
  function trBoardView(boardData) {
    return '<div class="p-result">' + resultTitle("牌面") +
      '<div class="p-card">' + showCards(boardData.cards || [], boardData.spread) + '</div></div>';
  }
  Portal.board.register("tarot", trBoardView);

  /* ================= 塔罗牌 ================= */
  function renderTarot() {
    stageEl().innerHTML =
      toolHero("塔罗牌占卜", "以图像与象征映照问题的不同侧面。写下明确的问题，程序会结合所问之事与当下机缘抽牌；确认牌面后，由 AI 按牌位和正逆位组织成一条与你有关的叙事——包含主线，也指出盲点。") +
      '<div class="tool-card"><div class="tool-form" id="tr-form">' +
        (S.profile
          ? '<div class="p-bazi-gate ok tr-star-gate"><span class="bg-ic">◈</span><span class="bg-txt">解牌将自动结合您档案生日换算的太阳星座（性格基调），让解读更贴合本人。</span></div>'
          : '<div class="p-bazi-gate warn tr-star-gate"><span class="bg-ic">◈</span><span class="bg-txt">登录后，塔罗解牌将自动结合档案生日换算的太阳星座，让解读更贴合本人。</span></div>') +
        '<div class="tf-group"><div class="tf-gt">提出您的问题</div>' +
          '<p class="p-note" style="margin:0 0 10px">请输入一个明确的问题，程序会结合所问之事与当下机缘抽牌；同一问题每次抽牌也可能不同。确认牌面后，可让 AI 按牌位和正逆位解读</p>' +
          '<input class="ti" id="tr-q" placeholder="例如：创业还是留在大公司更适合我？" />' +
          '<div class="p-suggest tr-chips"><button data-q="创业还是留在大公司更适合我？">创业还是留在大公司更适合我？</button><button data-q="对方不喜欢我，我该如何让自己放下？">对方不喜欢我，我该如何让自己放下？</button><button data-q="为何我在社交场中难以做真实的自己？">为何我在社交场中难以做真实的自己？</button></div>' +
        '</div>' +
        '<div class="tf-group"><div class="tf-gt">牌阵</div>' +
          '<div class="p-seg" id="tr-spread"><button class="on" data-v="three">三张牌 · 过去现在未来</button><button data-v="celtic_cross">凯尔特十字（十张）</button></div>' +
        '</div>' +
        '<label class="p-switch tr-star-switch"><input type="checkbox" id="tr-star"' + (S.profile ? ' checked' : ' disabled') + ' /><span>结合我的太阳星座解牌</span></label>' +
        '<button class="tool-submit" id="tr-draw">抽取塔罗牌</button>' +
        '<div class="p-err" id="tr-err"></div>' +
      '</div></div>' +
      '<div id="tr-result"></div>' +
      aboutDetails("关于塔罗牌", [
        '完整牌组 78 张：大阿卡纳 22 张如人生章节，小阿卡纳 56 张把主题落到行动（权杖）、情绪（圣杯）、思虑（宝剑）与现实（星币）。本站采用 Rider-Waite-Smith 体系，牌面取自经典 RWS 图像。',
        '正位 / 逆位会改变牌的表达方式；牌面（牌名、牌位、正逆位）在解读前全部确定，不随语气切换而改变。',
        '「过去·现在·未来」是帮助叙事的时间框架，不是三句预言；牌与牌之间的重复、冲突与转折，比单张吉凶更有信息。'
      ], "塔罗像一面带象征语言的镜子，帮助看见期待、恐惧与尚未承认的选择；它是自我探索工具，不是心理诊断或命运判决。");

    segBind($("#tr-spread"));
    $$(".p-suggest button", stageEl()).forEach(function (b) { b.onclick = function () { pickQuestion(b.dataset.q, "#tr-q"); }; });
    // 牌义清单（78 张：中英文名 / 牌面图 / 正逆位关键词 / 简介），一次加载全站复用
    if (!S.tarotCards) {
      fetch("/tarot-cards.json").then(function (r) { return r.json(); }).then(function (j) { S.tarotCards = j; }).catch(function (e) { warn("塔罗牌义表加载失败", e); });
    }
    function trParam() { return "spread=" + segVal($("#tr-spread")); }
    /* 单张牌面（十字布局用小图 + 序号角标） */
    function askTarot(deck, q) {
      var useStar = $("#tr-star") && $("#tr-star").checked && S.profile ? "&use_star=1" : "";
      streamAI("tarot", trParam() + "&q=" + encodeURIComponent(q) + "&deck=" + encodeURIComponent(deck) + useStar + authParam(), q, $("#tr-result"), $("#tr-result").dataset.rk);
    }
    var trDrawing = false;
    function drawTarot(autoAskQ) {
      if (trDrawing) return;
      // 并发保护：本轮 AI 解读仍在流式输出时，禁止重新抽牌（否则会清空正在写入的容器导致卡死）
      if (S.busyKeys && S.busyKeys["tr-result"]) { toast("当前解读进行中，请等解读完成后再抽新牌"); return; }
      var q0 = $("#tr-q").value.trim();
      if (!q0) { toast("请先写下你想问的事，再抽牌"); $("#tr-q").focus(); return; }
      trDrawing = true;
      var calcTicket = requestGate.begin("tarot:calc", stageEl());
      // 所问之事作为抽牌变量之一随 calc 下发（与时刻/随机源共同参与抽牌，问题唯一改变也会改变牌面分布）
      fetch("/api/tarot/calc?" + trParam() + "&question=" + encodeURIComponent(q0)).then(function(r){return r.json();}).then(function(d){
        if (!requestGate.isCurrent(calcTicket)) return;
        trDrawing = false;
        if (!d.ok) { $("#tr-err").textContent = d.error || "抽牌失败"; return; }
        // 每次抽牌 = 新一轮：先把上一整轮（牌面+解读+追问链）折叠归档，再渲染新牌面。
        // 归档区在结果容器之外，所以这里 innerHTML 重建 #tr-result 不会冲掉归档。
        // 带上旧轮 rk：同问题三张牌/凯尔特十字是不同身份，各自成平级轮，不嵌套、不互相去重。
        archiveRound($("#tr-result"), $("#tr-result").dataset.roundQ || $("#tr-result").dataset.lastQ || "上一轮抽牌", $("#tr-result").dataset.rk);
        // 锁定本次抽牌结果：slug|正逆位串随 AI 解读回传，保证解读用的牌 == 用户看到的牌
        var deck = (d.cards || []).map(function(c){ return c.slug + "|" + (c.reversed ? 1 : 0); }).join(",");
        var spreadNow = d.spread || segVal($("#tr-spread"));
        // 牌阵身份 = 牌阵类型 + 实际牌面串；换牌阵或重新抽牌都会得到新的 rk
        var trRk = "tarot|" + spreadNow + "|" + deck;
        $("#tr-result").dataset.rk = trRk;
        // v126：牌面数据存进 Board 对象（真相源），DOM 只是投影。
        putBoard("tarot", trRk, d, { deck: deck, spread: spreadNow }, d.when);
        // 结构统一（v124）：牌面卡 + 独立提问卡 + AI 解读输出三段平级，
        // 与六爻/奇门/八字/紫微同构；此前按钮内嵌在牌面卡里，是全站唯一的例外。
        $("#tr-result").innerHTML = trBoardView(d) +
          '<div class="bz-ask"><div class="bz-ask-h">就这一组牌提问<span>牌面已锁定，问题只决定解读焦点</span></div>' +
          '<button class="tool-ai" id="tr-ai">AI 解读牌义</button></div>';
        $("#tr-result").dataset.roundQ = q0;
        $("#tr-result").dataset.deck = deck;
        $("#tr-ai").onclick = function () {
          var q = $("#tr-q").value.trim();
          if (!q) { toast("请先写下你的问题"); $("#tr-q").focus(); return; }
          // 入口2：问题文本变了 = 真正的新提问 → 自动重新抽牌，并按新问题解读
          if (q !== $("#tr-result").dataset.roundQ) { toast("问题已更改，正在按新问题重新抽牌"); drawTarot(q); return; }
          askTarot($("#tr-result").dataset.deck, q);
        };
        if (autoAskQ) askTarot(deck, autoAskQ);
        $("#tr-result").scrollIntoView({ behavior:"smooth", block:"nearest" });
      }).catch(function () { trDrawing = false; });
    }
    $("#tr-draw").onclick = function () { drawTarot(null); };
    applyGate("tarot");
  }

  Portal.features.tarot = { render: renderTarot };
})();
