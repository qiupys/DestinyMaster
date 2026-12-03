/* 老黄历（个人今日运势与双人择日共用同一舞台）。P4C 从 portal.js 迁出，函数文本原样保留。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.board || !Portal.stage || !Portal.storage || !Portal.reading ||
      !Portal.snapshot || !Portal.hooks || !Portal.api || !Portal.forms ||
      !Portal.account || !Portal.features) {
    throw new Error("portal 基础模块未加载完整：huangli.js 无法初始化");
  }
  if (Portal.features.huangli) throw new Error("黄历页面 重复注册");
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
  var hlApplyMode = null;

  /* ================= 黄历（月历视图 + 默认当日历注 + AI 问事） ================= */
  function renderHuangli() {
    var isPair = false;          // 当前子功能：个人今日运势 / 双人择日
    var feat = "huangli";        // 双人择日沿用后端 huangli_pair 端点（历史分类不变）
    var pfxA = "hlpa", pfxB = "hlpb";
    var now = new Date();
    var view = { y: now.getFullYear(), m: now.getMonth() + 1 };
    var sel = { y: view.y, m: view.m, d: now.getDate() };
    var owner = stageEl();

    /* 两个子功能共用同一张日历与当日历注（上方），只切换下方提问卡。
       此前拆成两个 stage 会重复 #hl-cal/#hl-day id，全局选择器命中隐藏舞台 → 日历恒「加载中」。 */
    function formCard() {
      if (isPair) return '<div class="p-bazi-gate ok hl-bazi-gate"><span class="bg-ic">◈</span><span class="bg-txt">双人择日会并列男女双方八字，与上方所选日子的干支双向核对；任一方都可手动填写或导入本人档案。</span></div>' +
        pairFormHTML(pfxA, pfxB, "男女双方分别填写，性别可按需调整；出生地用于真太阳时校正。") +
        '<div class="tf-group" style="margin-top:14px"><div class="tf-gt">你想问什么？（结合上方所选日期）</div>' +
          '<input class="ti" id="hl-q" placeholder="例如：这天适合我们订婚吗？" />' +
          '<div class="p-suggest"><button data-q="这天适合我们订婚吗？">订婚择日</button><button data-q="这天适合我们一起搬家吗？">共同搬家</button><button data-q="这天签约对双方都合适吗？">共同签约</button></div>' +
        '</div>' +
        '<button class="tool-ai" id="hl-ai">AI 双人择日</button>';
      return (S.profile
          ? '<div class="p-bazi-gate ok hl-bazi-gate"><span class="bg-ic">◈</span><span class="bg-txt">择日答疑将自动结合您档案中的八字（日主与喜忌），让答案更贴合本人。</span></div>'
          : '<div class="p-bazi-gate warn hl-bazi-gate"><span class="bg-ic">◈</span><span class="bg-txt">登录后，择日答疑将自动结合档案里的八字（日主与喜忌），让答案更贴合本人。</span></div>') +
        '<div class="tf-group"><div class="tf-gt">AI 择日答疑</div>' +
          '<p class="p-note" style="margin:0">结合上方所选日期的完整历注，解释宜忌与你所想之事的关系。</p>' +
        '</div>' +
        '<div class="tf-field"><label>你想问什么？（结合上方所选日期）</label>' +
          '<input class="ti" id="hl-q" placeholder="例如：这天适合搬家吗？" />' +
          '<div class="p-suggest"><button data-q="今天适合做什么事情？">今天适合做什么</button><button data-q="这周哪天最适合搬家？">本周搬家吉日</button><button data-q="这天适合签约开业吗？">签约开业</button></div>' +
        '</div>' +
        '<label class="p-switch hl-bazi-switch"><input type="checkbox" id="hl-bazi"' + (S.profile ? ' checked' : ' disabled') + ' /><span>导入本人八字信息</span></label>' +
        '<button class="tool-ai" id="hl-ai">AI 择日答疑</button>';
    }
    function bindAI() {
      $("#hl-ai").onclick = function () {
        var q = $("#hl-q").value.trim();
        if (!q) { toast("请先写下想问的事"); $("#hl-q").focus(); return; }
        var extra = "";
        if (isPair) {
          // 双人择日：复用合婚并列表单，双方出生参数纳入去重身份
          var pairQs = pairFormParams(pfxA, pfxB, "#hl-err");
          if (!pairQs) return;
          extra = pairQs;
        } else {
          // 个人今日运势：勾选「导入本人八字信息」时把档案八字一并交给 AI 作择日参考
          extra = $("#hl-bazi") && $("#hl-bazi").checked && S.profile ? "&use_bazi=1" : "";
        }
        // 身份含个人约束：同日同问题先不导入八字、后导入，是两轮，不能被 findAnswered 命中旧卡
        var rk = "day|" + sel.y + "-" + sel.m + "-" + sel.d + (extra ? "|" + extra : "");
        streamAI(feat, hlParam() + "&q=" + encodeURIComponent(q) + extra + authParam(), q, $("#hl-result"), rk);
      };
    }
    function drawForm() {
      var card = $("#hl-ai-card");
      card.className = "tool-card hl-ai-card" + (isPair ? " hl-pair-ai-card" : "");
      card.innerHTML = '<div class="tool-form" id="hl-form">' + formCard() + '<div class="p-err" id="hl-err"></div></div>';
      if (isPair) pairFormBind(pfxA, pfxB);
      $$(".p-suggest button", card).forEach(function (b) { b.onclick = function () { pickQuestion(b.dataset.q, "#hl-q"); }; });
      bindAI();
      applyGate(isPair ? "huangli_pair" : "huangli");
    }
    function setMode(v) {
      var next = v === "pair";
      if (next === isPair) return;
      // 先按旧功能归档，再换身份；否则 huangli_pair 无法接管 huangli 的 current。
      var oldFeat = feat;
      requestGate.invalidateScope("huangli:day", owner);
      archiveBeforeRepaint($("#hl-result"), oldFeat);
      isPair = next;
      feat = isPair ? "huangli_pair" : "huangli";
      segSet($("#hl-tabs"), isPair ? "pair" : "personal");
      $("#hl-result").innerHTML = "";
      drawForm();
      loadDay();   // 两个子功能共用日期，但 Board 仍归属各自功能
    }
    // 旧链接 #/huangli_pair 直达双人择日子功能：切回来时也能定位
    hlApplyMode = function (v) { setMode(v); };
    stageEl().innerHTML =
      toolHero("老黄历", "以干支、节气与日值辨一日之宜忌。上方日历与历注供两个子功能共用；看完历注再选择「个人今日运势」或「双人择日」，就在同一历注上继续提问。") +
      '<div class="tool-card hl-cal" id="hl-cal"><p class="p-note" style="text-align:center">日历加载中…</p></div>' +
      '<div id="hl-day"><p class="p-note" style="text-align:center;margin:18px 0">当日历注加载中…</p></div>' +
      '<div class="p-seg hl-subfn" id="hl-tabs"><button class="on" data-v="personal">个人今日运势</button><button data-v="pair">双人择日</button></div>' +
      '<div class="tool-card hl-ai-card" id="hl-ai-card"></div>' +
      '<div id="hl-result"></div>' +
      aboutDetails("关于黄历与双人择日", [
        '<b>宜 / 忌</b>：传统上认为适合或不适合进行的事项类别；<b>值神</b>分黄道黑道，<b>十二建星</b>（建除满平定执破危成收开闭）描述日的性质；<b>冲煞空亡</b>、神位与物候是辅助参考层。',
        '<b>个人今日运势</b>：结合所选日期的完整历注（登录后可带本人八字），解释宜忌与你所想之事的关系。',
        '<b>双人择日</b>：先由程序定日，再并列双方八字作双向参照；分别看当日干支与男女双方年柱/日柱的合冲刑害，不偏袒任一方。'
      ], "黄历描述「这一天在传统体系中的位置」，不是针对某个人的命运判断；双人择日属民俗参考，不保证关系结果。所有字段由程序确定性计算，重大事项请以现实证据与专业意见为准。");

    $("#hl-tabs").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-v]");
      if (b) setMode(b.dataset.v);
    });
    drawForm();
    function hlParam() { return "year=" + sel.y + "&month=" + sel.m + "&day=" + sel.d; }

    /* ---- 月历 ---- */
    function renderCal() {
      var requestedView = { y: view.y, m: view.m };
      var ticket = requestGate.begin("huangli:calendar", owner);
      fetch("/api/huangli/month?year=" + requestedView.y + "&month=" + requestedView.m)
        .then(function (r) { return r.json(); }).then(function (d) {
          if (!requestGate.isCurrent(ticket)) return;
          if (!d.ok) { $("#hl-cal").innerHTML = '<p class="p-err">' + esc(d.error || "加载失败") + '</p>'; return; }
          var years = [], y0 = requestedView.y - 6;
          for (var i = 0; i < 13; i++) years.push(y0 + i);
          var html =
            '<div class="hl-head">' +
              '<div><div class="hl-title">' + requestedView.y + '年' + requestedView.m + '月</div>' +
              '<div class="hl-sub">农历' + esc(d.lunar_year) + '年' + esc(d.lunar_month) + '</div></div>' +
              '<div class="hl-ctl">' +
                '<select class="ti" id="hl-year">' + years.map(function (y) { return '<option value="' + y + '"' + (y === requestedView.y ? ' selected' : '') + '>' + y + '年</option>'; }).join("") + '</select>' +
                '<select class="ti" id="hl-month">' + [1,2,3,4,5,6,7,8,9,10,11,12].map(function (m) { return '<option value="' + m + '"' + (m === requestedView.m ? ' selected' : '') + '>' + m + '月</option>'; }).join("") + '</select>' +
                '<button class="hl-nav" id="hl-prev" aria-label="上个月">‹</button>' +
                '<button class="hl-nav" id="hl-next" aria-label="下个月">›</button>' +
              '</div>' +
            '</div>' +
            '<div class="hl-week">' + ["日","一","二","三","四","五","六"].map(function (w) { return '<div>' + w + '</div>'; }).join("") + '</div>' +
            '<div class="hl-grid">' + d.lead.concat(d.days, d.tail).map(function (c) {
              var cls = "hl-cell" + (c.off ? " dim" : "") + (c.today ? " today" : "") +
                (c.off === 0 && c.d === sel.d && sel.y === requestedView.y && sel.m === requestedView.m ? " sel" : "");
              return '<div class="' + cls + '" data-d="' + c.d + '" data-off="' + c.off + '" data-today="' + (c.today ? 1 : 0) + '">' +
                '<b>' + c.d + '</b><span>' + esc(c.lunar) + '</span>' + (c.mark ? '<em>' + esc(c.mark) + '</em>' : '') + '</div>';
            }).join("") + '</div>';
          $("#hl-cal").innerHTML = html;
          function jump(delta) {
            var m = view.m + delta;
            if (m < 1) { m = 12; view.y--; } else if (m > 12) { m = 1; view.y++; }
            view.m = m; renderCal();
          }
          $("#hl-prev").onclick = function () { jump(-1); };
          $("#hl-next").onclick = function () { jump(1); };
          $("#hl-year").onchange = function () { view.y = +this.value; renderCal(); };
          $("#hl-month").onchange = function () { view.m = +this.value; renderCal(); };
          $$(".hl-cell", $("#hl-cal")).forEach(function (cell) {
            cell.onclick = function () {
              var off = +cell.dataset.off, dd = +cell.dataset.d;
              if (off) {   // 点击前后月补位天：翻到对应月份再选中
                var m = view.m + off, y = view.y;
                if (m < 1) { m = 12; y--; } else if (m > 12) { m = 1; y++; }
                view = { y: y, m: m };
                sel = { y: y, m: m, d: dd };
                renderCal();
              } else {
                sel = { y: view.y, m: view.m, d: dd };
                $$(".hl-cell.sel", $("#hl-cal")).forEach(function (x) { x.classList.remove("sel"); });
                cell.classList.add("sel");
              }
              loadDay();
            };
          });
        }).catch(function () {
          if (requestGate.isCurrent(ticket)) $("#hl-cal").innerHTML = '<p class="p-err">日历加载失败，请刷新重试</p>';
        });
    }

    /* ---- 当日历注（开放式面板，按参考样式排版） ---- */
    function loadDay() {
      var selected = { y: sel.y, m: sel.m, d: sel.d };
      var featureAtStart = feat;
      var ticket = requestGate.begin("huangli:day", owner);
      var qs = "year=" + selected.y + "&month=" + selected.m + "&day=" + selected.d;
      fetch("/api/huangli/calc?" + qs).then(function (r) { return r.json(); }).then(function (d) {
        if (!requestGate.isCurrent(ticket)) return;
        if (!d.ok) { $("#hl-day").innerHTML = '<p class="p-err" style="text-align:center">' + esc(d.error || "查询失败") + '</p>'; return; }
        // 标题、rk、事实必须都来自同一个日期快照，杜绝「标题 11 号 / 事实 10 号」。
        putBoard(featureAtStart, "day|" + selected.y + "-" + selected.m + "-" + selected.d, d,
          { date: selected.y + "-" + selected.m + "-" + selected.d }, "");
        var yiItems = (d.yi || []).slice(0, 14), jiItems = (d.ji || []).slice(0, 14);
        var yi = yiItems.length ? yiItems.map(function (t) { return "• " + esc(t); }).join("  ") : "诸事不宜";
        var ji = jiItems.length ? jiItems.map(function (t) { return "• " + esc(t); }).join("  ") : "—";
        var jq = d.jieqi_info || {};
        var cur = jq.current || jq.prev || { name: "—" };
        var curTime = (cur.time || "").replace(" ", " · ");
        var nx = jq.next || { name: "—" };
        var nxTime = (nx.time || "").replace(" ", " · ");
        $("#hl-day").innerHTML =
          '<div class="hl-panel">' +
            '<div class="hlp-top"><span class="hlp-tag">当日历注</span>' +
              '<button class="hlp-share" id="hl-share"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="6" cy="12" r="2.6"/><circle cx="17" cy="6" r="2.6"/><circle cx="17" cy="18" r="2.6"/><path d="M8.3 10.8l6.4-3.5M8.3 13.2l6.4 3.5"/></svg>分享图片</button></div>' +
            '<h2 class="hlp-date">' + selected.y + '年' + selected.m + '月' + selected.d + '日</h2>' +
            '<div class="hlp-sub"><span>农历 ' + esc(d.lunar) + '</span><span>星期' + esc(d.week) + '</span></div>' +
            '<div class="hlp-tri">' +
              '<div><i>生肖</i><b>' + esc([d.shengxiao.year, d.shengxiao.month, d.shengxiao.day].join(" · ")) + '</b></div>' +
              '<div><i>干支</i><b>' + esc(d.ganzhi.year) + ' · ' + esc(d.ganzhi.month) + ' · ' + esc(d.ganzhi.day) + '</b></div>' +
              '<div><i>纳音</i><b>' + esc([d.nayin.year, d.nayin.month, d.nayin.day].join(" · ")) + '</b></div>' +
            '</div>' +
            '<div class="hlp-jq">' +
              '<div><i>当前节气</i><b>' + esc(cur.name) + '</b><span>' + esc(curTime) + '</span></div>' +
              '<div class="hlp-dotline"><i></i><em></em></div>' +
              '<div class="r"><i>下一节气</i><b>' + esc(nx.name) + '</b><span>' + esc(nxTime) + '</span></div>' +
            '</div>' +
            '<div class="hlp-yiji">' +
              '<div class="col"><h4>宜</h4><div class="items">' + yi + '</div>' +
                '<div class="hlp-foot"><i>吉神</i><b>' + esc((d.jishen || []).join("、") || "—") + '</b></div></div>' +
              '<div class="col"><h4>忌</h4><div class="items">' + ji + '</div>' +
                '<div class="hlp-foot"><i>凶煞</i><b>' + esc((d.xiongsha || []).join("、") || "—") + '</b></div></div>' +
            '</div>' +
            '<div class="hlp-two">' +
              '<div class="hlp-block"><h4>日值关系</h4><div class="hlp-grid">' +
                '<div><i>冲煞</i><b>' + esc(d.shengxiao.day) + '日冲' + esc(d.chong_desc) + ' 煞' + esc(d.sha) + '</b></div>' +
                '<div><i>空亡</i><b>' + esc(d.kongwang || "—") + '</b></div>' +
                '<div><i>胎神</i><b>' + esc(d.taishen || "—") + '</b></div>' +
                '<div><i>天神</i><b>' + esc(d.tianshen) + '(' + esc(d.tianshen_type) + '日)</b></div>' +
              '</div></div>' +
              '<div class="hlp-block"><h4>神位方位</h4><div class="hlp-grid">' +
                '<div><i>财神位</i><b>' + esc(d.positions.cai || "—") + '</b></div>' +
                '<div><i>喜神位</i><b>' + esc(d.positions.xi || "—") + '</b></div>' +
                '<div><i>福神位</i><b>' + esc(d.positions.fu || "—") + '</b></div>' +
                '<div><i>阳贵神</i><b>' + esc(d.positions.yanggui || "—") + '</b></div>' +
              '</div></div>' +
            '</div>' +
            '<div class="hlp-xing"><h4>星历物候</h4><div class="hlp-grid wide">' +
              '<div><i>二十八宿</i><b>' + esc(d.xiu_full || d.xiu) + ' (' + esc(d.xiu_luck) + ')</b></div>' +
              '<div><i>月相</i><b>' + esc(d.yue_xiang || "—") + '</b></div>' +
              '<div><i>九星</i><b>' + esc(d.nine_star || "—") + '</b></div>' +
              '<div><i>物候</i><b>' + esc(d.hou || "") + ' ' + esc(d.wuhou || "") + '</b></div>' +
            '</div></div>' +
          '</div>';
        $("#hl-share").onclick = function () { shareDay(d, selected); };
      }).catch(function () {
        if (requestGate.isCurrent(ticket)) $("#hl-day").innerHTML = '<p class="p-err" style="text-align:center">历注加载失败，请重试</p>';
      });
    }
    /* 分享图片：导出所用日期固定为该面板发起计算时的快照。 */
    function shareDay(d, selected) {
      var c = document.createElement("canvas");
      c.width = 900; c.height = 640;
      var ctx = c.getContext("2d");
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, 900, 640);
      ctx.fillStyle = "#9ca3af"; ctx.font = "22px sans-serif";
      ctx.fillText("当日历注 · Destiny Master", 60, 70);
      ctx.fillStyle = "#111827"; ctx.font = "bold 52px sans-serif";
      ctx.fillText(selected.y + "年" + selected.m + "月" + selected.d + "日", 60, 150);
      ctx.fillStyle = "#6b7280"; ctx.font = "26px sans-serif";
      ctx.fillText("农历 " + d.lunar + "　星期" + d.week, 60, 200);
      ctx.fillStyle = "#374151"; ctx.font = "28px sans-serif";
      ctx.fillText("干支 " + d.ganzhi.year + " · " + d.ganzhi.month + " · " + d.ganzhi.day, 60, 260);
      ctx.fillText("冲煞 " + d.shengxiao.day + "日冲" + d.chong_desc + "　财神位 " + d.positions.cai, 60, 310);
      ctx.font = "bold 30px sans-serif"; ctx.fillStyle = "#111827";
      ctx.fillText("宜", 60, 390);
      ctx.font = "26px sans-serif"; ctx.fillStyle = "#374151";
      wrapText(ctx, (d.yi || []).slice(0, 10).join(" · ") || "诸事不宜", 60, 430, 780, 38);
      ctx.font = "bold 30px sans-serif"; ctx.fillStyle = "#111827";
      ctx.fillText("忌", 470, 390);
      ctx.font = "26px sans-serif"; ctx.fillStyle = "#374151";
      wrapText(ctx, (d.ji || []).slice(0, 10).join(" · ") || "—", 470, 430, 370, 38);
      ctx.fillStyle = "#9ca3af"; ctx.font = "20px sans-serif";
      ctx.fillText("仅供自我探索与文化娱乐，不构成现实决策建议", 60, 600);
      var a = document.createElement("a");
      a.download = "huangli-" + selected.y + "-" + selected.m + "-" + selected.d + ".png";
      a.href = c.toDataURL("image/png");
      a.click();
      toast("历注图片已生成");
      function wrapText(ctx2, text, x, y, maxW, lh) {
        var line = "", yy = y;
        for (var i = 0; i < text.length; i++) {
          if (ctx2.measureText(line + text[i]).width > maxW) { ctx2.fillText(line, x, yy); line = text[i]; yy += lh; }
          else line += text[i];
        }
        ctx2.fillText(line, x, yy);
      }
    }

    renderCal();
    loadDay();   // 打开页面默认直接给出当日历注
    // 门禁已由 drawForm() 按当前子功能插入，此处不再重复插入
  }

  Portal.features.huangli = {
    render: renderHuangli,
    stageFeature: "huangli",
    onRoute: function (pairAlias) { if (pairAlias && hlApplyMode) hlApplyMode("pair"); }
  };
  Portal.features.huangli_pair = {
    render: renderHuangli,
    stageFeature: "huangli",
    onRoute: function (pairAlias) { if (pairAlias && hlApplyMode) hlApplyMode("pair"); }
  };
})();
