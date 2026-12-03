/* portal 装配入口：P2 起共享解读、快照与缓存也迁入独立模块。
 * P4B：首页/八字/梅花/塔罗/占星/六爻/奇门/管理员迁为描述符模块，其余页面保留兼容映射。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.board || !Portal.stage || !Portal.storage || !Portal.reading ||
      !Portal.snapshot || !Portal.hooks || !Portal.api || !Portal.forms || !Portal.account ||
      !Portal.admin || !Portal.features.home || typeof Portal.features.home.render !== "function" ||
      !Portal.features.bazi || typeof Portal.features.bazi.render !== "function" ||
      !Portal.features.meihua || typeof Portal.features.meihua.render !== "function" ||
      !Portal.features.tarot || typeof Portal.features.tarot.render !== "function" ||
      !Portal.features.astrology || typeof Portal.features.astrology.render !== "function" ||
      !Portal.features.liuyao || typeof Portal.features.liuyao.render !== "function" ||
      !Portal.features.qimen || typeof Portal.features.qimen.render !== "function") {
    throw new Error("portal 基础模块未加载完整：请检查 index.html 脚本顺序");
  }
  // 以下仅是指向单例的类型安全别名，不创建第二份状态或实现。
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

  // 老黄历的两个子功能共用同一舞台；旧链接 #/huangli_pair 通过它切到双人择日 tab。
  var hlApplyMode = null;
  // 每个功能持有自己的舞台容器。切到别的功能时只隐藏，正在进行的 AI 流式解读
  // 仍写到原容器里继续跑；切回来时提问框、解读结果、追问链都原样还在。
  /* ---------------- 工具 ---------------- */
  /* ---------------- 路由 ---------------- */
  function parseHash() {
    var h = (location.hash || "").replace(/^#\/?/, "");
    var feat = h.split("?")[0] || "home";
    return feat;
  }
  /* 移动端抽屉导航 */
  function closeNav() {
    if (!document.body.classList.contains("nav-open")) return;
    document.body.classList.remove("nav-open");
    var b = $("#p-burger");
    if (b) b.setAttribute("aria-expanded", "false");
  }
  function toggleNav() {
    var open = document.body.classList.toggle("nav-open");
    var b = $("#p-burger");
    if (b) b.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function go(feat) {
    location.hash = feat; // 统一 #/xxx
  }
  function navigate(feat, force) {
    // 双人择日已改为老黄历内子功能：旧 hash /huangli_pair 复用同一舞台并切到 pair tab，
    // 不再单独建 stage（否则 #hl-cal/#hl-day 重复 id → 日历恒「加载中」）。
    var pairAlias = feat === "huangli_pair";
    if (pairAlias) feat = "huangli";
    var changed = S.feature !== feat;
    S.feature = feat;
    closeNav();
    $$(".p-navitem").forEach(function (b) { b.classList.toggle("active", b.dataset.feature === feat); });
    var ab = $("#p-auth-btn");
    if (ab) ab.classList.toggle("current", feat === "profile");
    var names = { home:"首页",bazi:"八字排盘",ziwei:"紫微斗数",meihua:"梅花易数",liuyao:"六爻",qimen:"奇门遁甲",
      tarot:"塔罗牌",astrology:"占星命盘",huangli:"老黄历",profile:"个人中心",
      bazi_marriage:"八字合婚",ziwei_marriage:"紫微合婚",astrology_marriage:"占星合盘" };
    $("#p-crumb").textContent = names[feat] || feat;
    // 隐藏所有已建舞台，只显示当前功能的；DOM 不销毁 → 提问框/解读/追问/进行中的 SSE 全部保留
    Object.keys(S.stageCache).forEach(function (k) { S.stageCache[k].style.display = "none"; });
    var st = stageEl();
    st.style.display = "";
    // 个人中心每次进入都刷新（历史/统计可能已变）；其余功能首次渲染或强制时才重建
    if (feat === "profile") { renderProfile(); return; }
    if (st.dataset.ready === "1" && !force) {  // 已有内容，切回来直接复用
      if (pairAlias && hlApplyMode) hlApplyMode("pair");
      // v136：舞台标了 ready 却丢解读投影时按快照回填，但只回填 DOM——
      // 对象为空（刷新/退出等会话边界）绝不恢复，避免把上次会话的对话串回来；
      // 也不重绘盘面/提问框，杜绝 v135 那种"修好切换却弄丢紫微提问框"的回归。
      var backFeat = pairAlias ? "huangli_pair" : feat;
      var hasCurrent = Core.sessionsOf(backFeat).some(function (sessItem) { return !!sessItem.current; });
      var firstOut = (Core.outsOf(backFeat) || [])[0];
      if (hasCurrent && firstOut && !$(firstOut + " .p-ai", st)) restoreOutputsOnly(backFeat, st);
      return;
    }
    st.dataset.ready = "1";
    if (feat === "home") {
      if (!Portal.features.home || typeof Portal.features.home.render !== "function") throw new Error("portal 基础模块未加载完整：home 未注册");
      Portal.features.home.render(); return;
    }
    // 紫微同样是命盘类：此前直接 return 漏掉快照恢复，刷新后对话与对象全丢。
    if (feat === "ziwei") { renderZiweiEntry(); restoreStageSnap(feat); return; }
    var route = Portal.features[feat];
    var fn = route && typeof route.render === "function" ? route.render :
      { huangli: renderHuangli, bazi_marriage: renderBaziMarriage,
        ziwei_marriage: renderZiweiMarriage, astrology_marriage: renderAstrologyMarriage }[feat];
    if (fn) {
      fn();
      if (pairAlias && hlApplyMode) hlApplyMode("pair");
      // renderXxx 重建了结果区骨架；若本会话此前有解读快照（reload 后），此刻恢复之。
      // 双人择日是老黄历舞台的别名：快照按 huangli_pair 存、舞台按 huangli 建。
      restoreStageSnap(pairAlias ? "huangli_pair" : feat, feat);
    }
  }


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

  /* ================= 个人中心 ================= */
  /* 个人中心统计与首页同分类：双人择日已并入老黄历，不再单列卡片；
     后端仍按 huangli_pair 存历史，筛选「黄历」时一并取回两种记录。 */
  var PF_GROUPS = [
    { tag: "八字命理", feats: [["bazi", "八字"], ["bazi_marriage", "八字合婚"]] },
    { tag: "紫微斗数", feats: [["ziwei", "紫微"], ["ziwei_marriage", "紫微合婚"]] },
    { tag: "周易占卜", feats: [["meihua", "梅花"], ["liuyao", "六爻"], ["qimen", "奇门"]] },
    { tag: "西方占卜", feats: [["astrology", "占星"], ["astrology_marriage", "占星合盘"], ["tarot", "塔罗"]] },
    { tag: "其他功能", feats: [["huangli", "黄历"]] }
  ];
  var PF_FEATS = [].concat.apply([], PF_GROUPS.map(function (g) { return g.feats; }));
  function pfFeaturesOf(key) { return key === "huangli" ? "huangli,huangli_pair" : key; }
  var pfState = { filter: "", date: "", items: [], dates: [], editBirth: false, editAccount: false,
    birth: null, memories: [], editMem: 0, memDraft: "", memCat: "综合", memImportOpen: false, memSelected: [], memBusy: false,
    batchMode: false, selected: {} };

  function pfAuth() {
    return "profile_id=" + S.profile.id + "&token=" + encodeURIComponent(S.profile.token);
  }
  function renderProfile() {
    var stage = stageEl();
    if (!S.profile) {
      stage.innerHTML = hero("PROFILE", "个人中心", "登录后在此查看你的档案与全部历史提问。") +
        '<div class="p-card" style="text-align:center;padding:50px"><p>尚未登录</p><button class="p-primary" style="width:200px;margin-top:10px" onclick="document.getElementById(\'p-auth-btn\').click()">登录 / 注册</button></div>';
      return;
    }
    stage.innerHTML = hero("PROFILE", "个人中心 · " + esc(S.profile.name), "你的出生档案与各功能的提问历史都保存在云端，随时回看、继续追问。") +
      '<div class="p-card" id="pf-body"><p>加载中…</p></div>';
    pfState.filter = "";
    pfState.date = "";
    loadProfile();
  }
  function loadProfile() {
    var stage = stageEl();
    var ticket = requestGate.begin("profile:load", stage);
    var ap = pfAuth();
    var apP = "id=" + S.profile.id + "&token=" + encodeURIComponent(S.profile.token);
    var listUrl = "/api/history/list?" + ap + "&limit=60" +
      (pfState.filter ? "&feature=" + encodeURIComponent(pfFeaturesOf(pfState.filter)) : "") +
      (pfState.date ? "&date=" + encodeURIComponent(pfState.date) : "");
    Promise.all([
      fetch("/api/history/stats?" + ap).then(function (r) { return r.json(); }),
      fetch(listUrl).then(function (r) { return r.json(); }),
      fetch("/api/profile/get?" + apP).then(function (r) { return r.json(); }),
      fetch("/api/memory/list?" + ap).then(function (r) { return r.json(); })
    ]).then(function (res) {
      if (!requestGate.isCurrent(ticket)) return;
      pfState.items = (res[1] && res[1].items) || [];
      pfState.dates = (res[0] && res[0].dates) || [];
      pfState.memories = (res[3] && res[3].items) || [];
      paintProfile(res[0] || {}, res[1] || {}, res[2] || {});
    }).catch(function (e) {
      if (!requestGate.isCurrent(ticket)) return;
      var body = $("#pf-body");
      if (body) body.innerHTML = '<p style="color:var(--cinnabar)">加载失败：' + esc(e.message) + '</p>';
    });
  }
  function paintProfile(stats, list, prof) {
    var by = stats.by_feature || {};
    var birth = (prof.profile && prof.profile.birth) ? prof.profile.birth : {};
    pfState.birth = birth;
    var bSeg = birthSegment(birth);
    var cur = PF_FEATS.filter(function (f) { return f[0] === pfState.filter; })[0];
    // 功能卡片：按首页分类分组，可点击 → 只看该功能的历史对话；黄历含双人择日子功能
    function countOf(key) {
      return key === "huangli" ? (by.huangli || 0) + (by.huangli_pair || 0) : (by[key] || 0);
    }
    var cards = PF_GROUPS.map(function (g) {
      var chips = g.feats.map(function (f) {
        var on = pfState.filter === f[0];
        return '<button type="button" class="p-stat p-stat-btn' + (on ? ' on' : '') + '" data-f="' + f[0] + '">' +
          '<div class="n">' + countOf(f[0]) + '</div><div class="l">' + f[1] + '</div></button>';
      }).join("");
      return '<div class="pf-stat-group"><div class="pf-stat-gt">' + esc(g.tag) + '</div>' +
        '<div class="p-stat-row">' + chips + '</div></div>';
    }).join("");
    // 批量删除模式：全选 / 单选由 pfState.batchMode + pfState.selected 驱动
    var batch = !!pfState.batchMode;
    var selCount = pfState.items.filter(function (h) { return !!pfState.selected[h.id]; }).length;
    var allChecked = batch && pfState.items.length > 0 && selCount === pfState.items.length;
    // 历史缩略卡：功能 + 日期 + 单行问题摘要；纵向列表在固定高度内上下滚动，点击查看详情/追问
    var items = pfState.items.map(function (h) {
      var summary = String(h.question || "").replace(/\s+/g, " ");
      if (summary.length > 54) summary = summary.slice(0, 54) + "…";
      var sel = batch && !!pfState.selected[h.id];
      var inner = '<div class="pf-hcard-top"><span class="p-hist-feat">' + esc(h.feature_name) + '</span>' +
        '<span class="pf-hcard-tools"><span class="pf-hcard-date">' + esc(h.ts || "") + '</span>' +
        (batch ? '' : '<button type="button" class="p-hist-del" data-del="' + h.id + '">删除</button>') +
        '</span></div>' +
        '<span class="pf-hcard-q">' + esc(summary) + '</span>';
      return '<div class="pf-hcard' + (batch ? ' batch' : '') + (sel ? ' checked' : '') + '" data-hid="' + h.id + '" role="button" tabindex="0">' +
        (batch ? '<input type="checkbox" class="pf-hcard-ck" data-id="' + h.id + '"' + (sel ? ' checked' : '') + ' />' : '') +
        (batch ? '<div class="pf-hcard-main">' + inner + '</div>' : inner) +
        '</div>';
    }).join("") || ('<p class="p-note">' + (pfState.date ? "这一天没有提问记录。" : (cur ? "「" + cur[1] + "」还没有提问记录。" : "还没有提问记录，去各功能里问一句吧。")) + '</p>');
    $("#pf-body").innerHTML =
      '<div class="p-profile-head"><div class="p-profile-avatar">' + esc(S.profile.name.charAt(0).toUpperCase()) + '</div>' +
      '<div><h3>' + esc(S.profile.name) + '</h3>' +
      '<p class="p-profile-sub">累计 ' + (stats.total || 0) + ' 次提问</p></div></div>' +
      '<div class="pf-birth">' +
        '<div class="pf-birth-h"><h3>基本信息</h3>' +
          '<button type="button" class="p-navitem pf-birth-edit">' +
            (pfState.editBirth ? "收起" : "编辑") + '</button></div>' +
        (pfState.editBirth ? pfBirthForm(birth) :
          '<div class="pf-birth-list">' + bSeg.map(function (x) {
            return '<div class="pf-birth-item"><span class="k">' + esc(x[0]) + '</span><span class="v">' + esc(x[1]) + '</span></div>';
          }).join("") + '</div>' +
          '<p class="p-note pf-hint pf-birth-tip">此处出生信息是八字、紫微、黄历共用的唯一来源；修改后各功能会同步更新。</p>') +
      '</div>' +
      '<div class="pf-account">' +
        '<div class="pf-birth-h"><h3>账号设置</h3>' +
          '<button type="button" class="p-navitem pf-account-toggle">' +
            (pfState.editAccount ? "收起" : "修改") + '</button></div>' +
        (pfState.editAccount ? pfAccountForm() : '<p class="p-note pf-hint">可修改用户名与登录密码，不影响你的历史对话。</p>') +
      '</div>' +
      pfMemoryHTML() +
      '<div class="pf-stat-h"><h3>历史统计</h3>' +
        '<span class="pf-hint">点击卡片查看该功能的历史对话</span></div>' +
      '<div class="pf-stat-groups">' + cards + '</div>' +
      '<div class="pf-hist-zone"><div class="pf-hist-head"><h3>' +
        (cur ? esc(cur[1]) + ' · 历史对话' : '历史提问') + '</h3>' +
        '<div class="pf-hist-tools">' +
          (batch
            ? '<label class="pf-selall"><input type="checkbox" id="pf-selall"' + (allChecked ? ' checked' : '') + ' /> 全选</label>' +
              '<span class="pf-selcount">已选 ' + selCount + '</span>' +
              '<button type="button" class="p-navitem pf-batch-del"' + (selCount ? '' : ' disabled') + '>删除选中</button>' +
              '<button type="button" class="p-navitem pf-batch-exit" style="width:auto;padding:4px 10px">退出批量</button>'
            : (pfState.date ? '<button type="button" class="pf-dateclear" title="清除日期">' + esc(pfState.date) + ' ✕</button>' : '') +
              '<button type="button" class="pf-date-btn" id="pf-date-btn">' + CAL_ICON + '<span>' + (pfState.date ? '更改日期' : '按日期查找') + '</span></button>' +
              (cur || pfState.date ? '<button class="p-navitem pf-clear" style="width:auto;padding:4px 10px">清除筛选</button>' : '') +
              '<button type="button" class="p-navitem pf-batch-enter" style="width:auto;padding:4px 10px">批量删除</button>') +
        '</div>' +
      '</div>' +
      '<div class="pf-hscroll">' + items + '</div>' +
      '<p class="p-note pf-hint">' + (batch ? '勾选要删除的提问，点「删除选中」并确认；追问会随原问题一起删除' : '上下滚动查看更多；点击卡片查看完整解读并继续追问') + '</p>' +
      '</div>';
    $$(".p-stat-btn", $("#pf-body")).forEach(function (b) {
      b.onclick = function () {
        pfState.filter = pfState.filter === b.dataset.f ? "" : b.dataset.f;
        loadProfile();
      };
    });
    var be = $(".pf-birth-edit", $("#pf-body"));
    if (be) be.onclick = function () { pfState.editBirth = !pfState.editBirth; paintProfile(stats, list, prof); };
    // 编辑态：用共用组件回填档案出生资料（日期时间 + 三级出生地）
    if (pfState.editBirth && $("#pfb-date")) pfBirthFormBind(birth);
    var bs = $("#pf-birth-save", $("#pf-body"));
    if (bs) bs.onclick = function () { pfSaveBirth(birth); };
    var at = $(".pf-account-toggle", $("#pf-body"));
    if (at) at.onclick = function () { pfState.editAccount = !pfState.editAccount; paintProfile(stats, list, prof); };
    var an = $("#pf-name-save", $("#pf-body"));
    if (an) an.onclick = function () { pfSaveAccount("name"); };
    var ap = $("#pf-pass-save", $("#pf-body"));
    if (ap) ap.onclick = function () { pfSaveAccount("password"); };
    var clr = $(".pf-clear", $("#pf-body"));
    if (clr) clr.onclick = function () { pfState.filter = ""; pfState.date = ""; loadProfile(); };
    // 日期查找：右侧按钮 → 弹出与出生日期同款的日历，选完按日期过滤历史
    var db = $("#pf-date-btn", $("#pf-body"));
    if (db) db.onclick = function () {
      openDateLookup(pfState.date, function (y, m, d) {
        pfState.date = y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
        loadProfile();
      });
    };
    var dclr = $(".pf-dateclear", $("#pf-body"));
    if (dclr) dclr.onclick = function () { pfState.date = ""; loadProfile(); };
    // 批量删除：进入/退出/全选/单选/删除选中
    function repaintBatch() { paintProfile(stats, list, prof); }
    var be = $(".pf-batch-enter", $("#pf-body"));
    if (be) be.onclick = function () {
      pfState.batchMode = true; pfState.selected = {}; repaintBatch();
    };
    var bx = $(".pf-batch-exit", $("#pf-body"));
    if (bx) bx.onclick = function () {
      pfState.batchMode = false; pfState.selected = {}; repaintBatch();
    };
    var sa = $("#pf-selall", $("#pf-body"));
    if (sa) sa.onchange = function () {
      $$(".pf-hcard", $("#pf-body")).forEach(function (card) {
        var id = +card.dataset.hid;
        pfState.selected[id] = sa.checked;
        var ck = $(".pf-hcard-ck", card); if (ck) ck.checked = sa.checked;
        card.classList.toggle("checked", sa.checked);
      });
      updateBatchBar();
    };
    function updateBatchBar() {
      var n = pfState.items.filter(function (h) { return !!pfState.selected[h.id]; }).length;
      var cnt = $(".pf-selcount", $("#pf-body")); if (cnt) cnt.textContent = "已选 " + n;
      var del = $(".pf-batch-del", $("#pf-body")); if (del) del.disabled = !n;
      var all = $("#pf-selall", $("#pf-body"));
      if (all) all.checked = pfState.items.length > 0 && n === pfState.items.length;
    }
    // 缩略卡：批量模式下点卡片切换选中；普通模式点卡片查看；点卡内「删除」按钮两步确认，并阻止冒泡
    $$(".pf-hcard", $("#pf-body")).forEach(function (card) {
      card.onclick = function (e) {
        var id = +card.dataset.hid;
        if (pfState.batchMode) {
          if (e && e.target && e.target.classList && e.target.classList.contains("pf-hcard-ck")) return; // checkbox 自己处理
          pfState.selected[id] = !pfState.selected[id];
          var ck = $(".pf-hcard-ck", card); if (ck) ck.checked = !!pfState.selected[id];
          card.classList.toggle("checked", !!pfState.selected[id]);
          updateBatchBar();
          return;
        }
        toggleHistory(id, card);
      };
    });
    $$(".pf-hcard-ck", $("#pf-body")).forEach(function (ck) {
      ck.onclick = function (e) { e.stopPropagation(); };
      ck.onchange = function () {
        var id = +ck.dataset.id;
        pfState.selected[id] = ck.checked;
        ck.closest(".pf-hcard").classList.toggle("checked", ck.checked);
        updateBatchBar();
      };
    });
    var bd = $(".pf-batch-del", $("#pf-body"));
    if (bd) bd.onclick = function () {
      var ids = pfState.items.filter(function (h) { return !!pfState.selected[h.id]; }).map(function (h) { return h.id; });
      if (!ids.length) { toast("请先勾选要删除的提问"); return; }
      if (!bd.classList.contains("arm")) {
        bd.classList.add("arm"); bd.textContent = "确认删除 " + ids.length + " 项";
        setTimeout(function () { if (bd.isConnected) { bd.classList.remove("arm"); bd.textContent = "删除选中"; } }, 5000);
        return;
      }
      bd.disabled = true;
      fetch("/api/history/delete_batch", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile_id: S.profile.id, token: S.profile.token, ids: ids })
      }).then(function (r) { return r.json(); }).then(function (d) {
        if (!d.ok) { toast(d.error || "删除失败"); bd.disabled = false; return; }
        toast("已删除 " + (d.deleted != null ? d.deleted : ids.length) + " 条");
        pfState.batchMode = false; pfState.selected = {}; loadProfile();
      }).catch(function () { toast("删除失败，请稍后再试"); bd.disabled = false; });
    };
    $$(".p-hist-del", $("#pf-body")).forEach(function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        if (!b.classList.contains("arm")) {
          b.classList.add("arm"); b.textContent = "确认删除";
          setTimeout(function () { b.classList.remove("arm"); b.textContent = "删除"; }, 4000);
          return;
        }
        fetch("/api/history/delete", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profile_id: S.profile.id, token: S.profile.token, id: +b.dataset.del })
        }).then(function (r) { return r.json(); }).then(function (d) {
          if (!d.ok) { toast(d.error || "删除失败"); return; }
          toast("已删除"); loadProfile();
        }).catch(function () { toast("删除失败，请稍后再试"); });
      };
    });
    bindMemory();
  }
  /* 档案出生信息 → 展示用的键值对 */
  function birthSegment(birth) {
    birth = birth || {};
    var y = birth.year, m = birth.month, d = birth.day;
    if (!(y && m && d) && birth.date) {
      var seg = String(birth.date).split("-");
      y = +seg[0]; m = +seg[1]; d = +seg[2];
    }
    var g = birth.gender;
    if (g === "male") g = "男"; else if (g === "female") g = "女";
    var knowTime = birth.know_time !== false;
    var hh = birth.hour != null ? birth.hour : null;
    var mm = birth.minute != null ? birth.minute : null;
    var place = [birth.country, birth.province, birth.city].filter(function (x) { return !!x; }).join(" · ");
    return [
      ["出生日期", (y && m && d) ? (y + "年" + m + "月" + d + "日") : "未填写"],
      ["出生时间", knowTime ? (hh != null ? (hh + "时" + (mm || 0) + "分") : "未填写") : "未知（按午时排盘）"],
      ["出生地", place || "未填写"],
      ["性别", g || "未填写"]
    ];
  }
  /* 个人中心里的档案出生信息编辑表单：与占星页共用同一套出生资料模板 */
  function pfBirthForm(birth) {
    birth = birth || {};
    var g = birth.gender === "male" ? "男" : (birth.gender === "female" ? "女" : (birth.gender || "男"));
    // 档案编辑：保留阳历/农历互转（后端写入端统一转公历），只隐藏「八字输入」这种非日期方式。
    return '<div class="pf-birth-form">' +
      birthFieldsHTML("pfb", { noBazi: true, compact: true }) +
      '<div class="pf-birth-gender"><label>性别</label><div class="p-seg" id="pfb-gender">' +
        '<button type="button" class="' + (g === "男" ? "on" : "") + '" data-v="男">男</button>' +
        '<button type="button" class="' + (g === "女" ? "on" : "") + '" data-v="女">女</button></div></div>' +
      placeFieldsHTML("pfb") +
      '<div class="pf-form-foot">' +
        '<button class="pf-btn" type="button" id="pf-birth-save">保存出生信息</button>' +
        '<span class="p-note" style="margin:0">保存后八字、紫微、黄历、占星会同步使用这份出生信息</span>' +
      '</div>' +
    '</div>';
  }
  /* 渲染档案编辑表单后，用共用组件回填档案值 */
  function pfBirthFormBind(birth) {
    birth = birth || {};
    var y = birth.year, m = birth.month, d = birth.day;
    if (!(y && m && d) && birth.date) {
      var s = String(birth.date).split("-"); y = +s[0]; m = +s[1]; d = +s[2];
    }
    birthFieldsBind("pfb", { calendar: "solar", year: y || 1990, month: m || 1, day: d || 1,
      hour: birth.hour != null ? birth.hour : 12, minute: birth.minute != null ? birth.minute : 0,
      know_time: birth.know_time !== false });
    placeFieldsBind("pfb", birth);
    // 性别分段：档案存的是「男/女」，回填到 .p-seg 选中态
    var g = birth.gender === "male" ? "男" : (birth.gender === "female" ? "女" : (birth.gender || "男"));
    if ($("#pfb-gender")) segSet($("#pfb-gender"), g);
  }
  /* 保存档案出生信息 */
  function pfSaveBirth(old) {
    var b = birthCollect("pfb");
    if (!b.year || !b.month || !b.day) { toast("请选择出生日期"); return; }
    var pl = placeCollect("pfb");
    var birth = {
      year: b.year, month: b.month, day: b.day,
      hour: b.hour, minute: b.minute,
      gender: segVal($("#pfb-gender")) || "男",
      know_time: b.know_time, calendar: b.calendar || "solar"
    };
    ["country", "province", "city", "lat", "lon", "tz"].forEach(function (k) {
      if (pl[k] != null && pl[k] !== "") birth[k] = pl[k];
    });
    var body = { profile_id: S.profile.id, token: S.profile.token, birth: birth };
    fetch("/api/profile/update", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.ok) { toast(d.error || "保存失败"); return; }
      pfState.editBirth = false;
      profileBirthChanged();
      toast("基本信息已更新");
      loadProfile();
    }).catch(function () { toast("保存失败，请稍后再试"); });
  }
  /* 账号设置表单：用户名 + 密码（改密码须填当前密码） */
  function pfAccountForm() {
    return '<div class="pf-acct-form">' +
      '<div class="pf-acct-row"><div class="tf-field"><label>用户名</label>' +
        '<input class="ti" id="pf-newname" value="' + esc(S.profile.name) + '" placeholder="2~24 位字母/数字/下划线" /></div>' +
        '<button class="pf-btn" type="button" id="pf-name-save">保存用户名</button></div>' +
      '<div class="pf-acct-sep"></div>' +
      '<div class="pf-acct-row"><div class="tf-field"><label>当前密码</label>' +
        '<input class="ti" type="password" id="pf-oldpass" placeholder="修改密码时必填" /></div>' +
        '<div class="tf-field"><label>新密码</label>' +
        '<input class="ti" type="password" id="pf-newpass" placeholder="至少 6 位" /></div>' +
        '<button class="pf-btn" type="button" id="pf-pass-save">修改密码</button></div>' +
      '<p class="p-note pf-hint">密码修改后会退出其他设备的登录状态。</p>' +
      '</div>';
  }
  var MEM_CATS = ["性格特质", "事业方向", "感情关系", "健康作息", "综合"];
  /* 个人记忆卡片区：稳定自我认知的沉淀，支持编辑 / 删除 / 从历史导入 AI 压缩 */
  /* AI 画像卡：展示 AI 从历史对话中提炼的长期记忆（独立于历史提问表），
     让用户看清「它记住了什么」并可一键清空——删除历史提问并不会清除画像。 */
  function pfMemoryHTML() {
    var mems = pfState.memories || [];
    var cards = mems.map(function (m) {
      if (pfState.editMem === m.id) {
        return '<div class="pf-mem-card editing" data-mid="' + m.id + '">' +
          '<div class="pf-mem-cats">' + MEM_CATS.map(function (c) {
            return '<button type="button" data-mem-cat="' + c + '" class="' + (pfState.memCat === c ? "on" : "") + '">' + c + '</button>';
          }).join("") + '</div>' +
          '<textarea class="ti pf-mem-edit" rows="4">' + esc(pfState.memDraft || m.content) + '</textarea>' +
          '<div class="pf-mem-acts"><button type="button" class="pf-btn pf-mem-save" data-mid="' + m.id + '">保存</button>' +
          '<button type="button" class="pf-btn pf-mem-cancel">取消</button></div></div>';
      }
      return '<div class="pf-mem-card" data-mid="' + m.id + '">' +
        '<div class="pf-mem-top"><span class="pf-mem-cat">' + esc(m.category || "综合") + '</span>' +
        '<span class="pf-mem-tools"><button type="button" class="pf-mem-editbtn" data-mid="' + m.id + '">编辑</button>' +
        '<button type="button" class="pf-mem-del" data-mid="' + m.id + '">删除</button></span></div>' +
        '<div class="pf-mem-text">' + esc(m.content) + '</div>' +
        '<div class="pf-mem-src">来源：' + esc(m.source || "手动添加") + (m.updated_at && m.updated_at !== m.ts ? ' · 更新于 ' + esc(m.updated_at) : '') + '</div>' +
        '</div>';
    }).join("");

    // 新建草稿
    var draft = pfState.editMem === -1 ?
      '<div class="pf-mem-card editing">' +
        '<div class="pf-mem-cats">' + MEM_CATS.map(function (c) {
          return '<button type="button" data-mem-cat="' + c + '" class="' + (pfState.memCat === c ? "on" : "") + '">' + c + '</button>';
        }).join("") + '</div>' +
        '<textarea class="ti pf-mem-edit" rows="4" placeholder="写下一条关于自己的稳定认知…">' + esc(pfState.memDraft || "") + '</textarea>' +
        '<div class="pf-mem-acts"><button type="button" class="pf-btn pf-mem-save" data-mid="0">保存</button>' +
        '<button type="button" class="pf-btn pf-mem-cancel">取消</button></div></div>' : "";

    // 从历史导入面板
    var importPanel = "";
    if (pfState.memImportOpen) {
      var hist = (pfState.items || []).slice(0, 30);
      importPanel = '<div class="pf-mem-import">' +
        '<div class="pf-mem-import-h">选择要导入的历史解读（可多选，最多 8 条），AI 会压缩成一条记忆</div>' +
        '<div class="pf-mem-import-list">' + (hist.map(function (h) {
          return '<label class="pf-mem-opt"><input type="checkbox" value="' + h.id + '"' +
            (pfState.memSelected.indexOf(h.id) >= 0 ? " checked" : "") + '/>' +
            '<span class="pf-mem-opt-f">' + esc(h.feature_name || "") + '</span>' +
            '<span class="pf-mem-opt-q">' + esc(String(h.question || "").slice(0, 40)) + '</span></label>';
        }).join("") || '<p class="p-note">暂无历史对话可导入</p>') + '</div>' +
        '<div class="pf-mem-acts"><button type="button" class="pf-btn pf-mem-doimport"' + (pfState.memBusy ? " disabled" : "") + '>' +
          (pfState.memBusy ? "正在压缩生成…" : "AI 压缩生成记忆") + '</button>' +
          '<button type="button" class="pf-btn pf-mem-closeimport">取消</button></div></div>';
    }

    return '<div class="pf-memory">' +
      '<div class="pf-birth-h"><h3>个人记忆</h3>' +
      '<span class="pf-mem-actions">' +
        '<button type="button" class="p-navitem pf-mem-new">新建</button>' +
        '<button type="button" class="p-navitem pf-mem-importbtn">从历史导入</button>' +
      '</span></div>' +
      '<p class="p-note pf-hint">把解读中对你稳定成立的认知沉淀成卡片，随时编辑；也可从历史对话导入并让 AI 压缩生成。</p>' +
      (draft || cards || (!importPanel ? '<p class="p-note pf-mem-empty">还没有记忆卡片，点「新建」或「从历史导入」开始沉淀。</p>' : "")) +
      importPanel +
      '</div>';
  }
  /* 个人记忆区事件绑定 */
  function bindMemory() {
    var root = $("#pf-body");
    if (!root) return;
    var newBtn = $(".pf-mem-new", root);
    if (newBtn) newBtn.onclick = function () {
      pfState.editMem = -1; pfState.memDraft = ""; pfState.memCat = "综合"; pfState.memImportOpen = false;
      loadProfile();
    };
    var impBtn = $(".pf-mem-importbtn", root);
    if (impBtn) impBtn.onclick = function () {
      pfState.memImportOpen = !pfState.memImportOpen; pfState.editMem = 0; pfState.memSelected = [];
      loadProfile();
    };
    var closeImp = $(".pf-mem-closeimport", root);
    if (closeImp) closeImp.onclick = function () { pfState.memImportOpen = false; loadProfile(); };
    // 分类分段（新建/编辑态）
    $$(".pf-mem-cats button", root).forEach(function (b) {
      b.onclick = function () { pfState.memCat = b.dataset.memCat; loadProfile(); };
    });
    // 编辑草稿随输入保存（不重绘，避免光标丢失）
    var ta = $(".pf-mem-edit", root);
    if (ta) ta.oninput = function () { pfState.memDraft = ta.value; };
    var cancel = $(".pf-mem-cancel", root);
    if (cancel) cancel.onclick = function () { pfState.editMem = 0; pfState.memDraft = ""; loadProfile(); };
    var save = $(".pf-mem-save", root);
    if (save) save.onclick = function () {
      var text = (pfState.memDraft || (ta ? ta.value : "") || "").trim();
      if (!text) { toast("请先填写记忆内容"); return; }
      var mid = +save.dataset.mid || 0;
      fetch("/api/memory/save", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile_id: S.profile.id, token: S.profile.token,
          id: mid, content: text, category: pfState.memCat })
      }).then(function (r) { return r.json(); }).then(function (d) {
        if (!d.ok) { toast(d.error || "保存失败"); return; }
        toast(mid ? "记忆已更新" : "记忆已添加");
        pfState.editMem = 0; pfState.memDraft = ""; loadProfile();
      }).catch(function () { toast("保存失败，请稍后再试"); });
    };
    $$(".pf-mem-editbtn", root).forEach(function (b) {
      b.onclick = function () {
        var m = pfState.memories.filter(function (x) { return x.id === +b.dataset.mid; })[0];
        if (!m) return;
        pfState.editMem = m.id; pfState.memDraft = m.content; pfState.memCat = m.category || "综合";
        pfState.memImportOpen = false; loadProfile();
      };
    });
    $$(".pf-mem-del", root).forEach(function (b) {
      b.onclick = function () {
        if (!b.classList.contains("arm")) {
          b.classList.add("arm"); b.textContent = "确认删除";
          setTimeout(function () { b.classList.remove("arm"); b.textContent = "删除"; }, 4000);
          return;
        }
        fetch("/api/memory/delete", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ profile_id: S.profile.id, token: S.profile.token, id: +b.dataset.mid })
        }).then(function (r) { return r.json(); }).then(function (d) {
          if (!d.ok) { toast(d.error || "删除失败"); return; }
          toast("已删除"); loadProfile();
        }).catch(function () { toast("删除失败，请稍后再试"); });
      };
    });
    // 导入面板：勾选历史
    $$(".pf-mem-opt input", root).forEach(function (cb) {
      cb.onchange = function () {
        var v = +cb.value, arr = pfState.memSelected.slice();
        if (cb.checked) { if (arr.indexOf(v) < 0 && arr.length < 8) arr.push(v); else cb.checked = false; }
        else arr = arr.filter(function (x) { return x !== v; });
        pfState.memSelected = arr;
      };
    });
    var doImp = $(".pf-mem-doimport", root);
    if (doImp) doImp.onclick = function () {
      if (!pfState.memSelected.length) { toast("请先选择要导入的历史对话"); return; }
      pfState.memBusy = true; loadProfile();
      fetch("/api/memory/compress", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile_id: S.profile.id, token: S.profile.token, ids: pfState.memSelected,
          category: pfState.memCat })
      }).then(function (r) { return r.json(); }).then(function (d) {
        pfState.memBusy = false;
        if (!d.ok) { toast(d.error || "生成失败"); loadProfile(); return; }
        // 生成后进入编辑态让用户确认/微调再保存
        pfState.memImportOpen = false; pfState.editMem = -1;
        pfState.memDraft = d.content; pfState.memCat = "综合";
        toast("已生成，确认后保存"); loadProfile();
      }).catch(function () { pfState.memBusy = false; toast("生成失败，请稍后再试"); loadProfile(); });
    };
  }
  function pfSaveAccount(kind) {
    var body = { profile_id: S.profile.id, token: S.profile.token };
    if (kind === "name") {
      var nm = (($("#pf-newname") || {}).value || "").trim();
      if (!nm) { toast("请输入用户名"); return; }
      body.name = nm;
    } else {
      var op = (($("#pf-oldpass") || {}).value || "");
      var np = (($("#pf-newpass") || {}).value || "");
      if (!op || !np) { toast("请填写当前密码与新密码"); return; }
      if (np.length < 6) { toast("新密码至少 6 位"); return; }
      body.old_password = op; body.new_password = np;
    }
    fetch("/api/profile/update", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.ok) { toast(d.error || "保存失败"); return; }
      if (kind === "name" && d.name) {
        S.profile.name = d.name;
        try { localStorage.setItem("zw-profile", JSON.stringify(S.profile)); }
        catch (e) { warn("保存登录态失败", e); }
        renderUser();
      }
      pfState.editAccount = false;
      var opEl = $("#pf-oldpass"), npEl = $("#pf-newpass");
      if (opEl) opEl.value = ""; if (npEl) npEl.value = "";
      toast(kind === "name" ? "用户名已更新" : "密码已修改");
      loadProfile();
    }).catch(function () { toast("保存失败，请稍后再试"); });
  }
  // 历史解读：同一项再点一次收起；切换项时先收起旧项，避免重复堆积
  function toggleHistory(id, btn) {
    var existing = $("#pf-body").querySelector('[data-hbox="' + id + '"]');
    if (existing) { existing.remove(); if (btn) btn.classList.remove("on"); return; }
    $$("#pf-body [data-hbox]").forEach(function (n) { n.remove(); });
    $$("#pf-body .pf-hcard").forEach(function (x) { x.classList.remove("on"); });
    if (btn) btn.classList.add("on");
    var ap = pfAuth() + "&id=" + id;
    fetch("/api/history/detail?" + ap).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.ok) { toast("未找到该记录"); return; }
      var it = d.item;
      // 历史解读不再套 .p-card 外壳（外层卡 + 内层 p-ai 两层边框 = 嵌套感）。
      // 直接用 .p-ai 卡作为同宽平级元素，宽度走统一 var(--content-w)，与上方问题卡对齐。
      var card = document.createElement("div");
      card.className = "p-ai p-hist-detail";
      card.dataset.hbox = id;
      // 追问已合并进这一条：在同一张详情卡里按时间正序铺出「原问题 + 各轮追问」的完整对话，
      // 不再让追问散落成多条历史。每轮之间用细分隔线区分。
      var incomplete = it.completion_status && it.completion_status !== "completed";
      var chain = '<p><b>问：</b>' + esc(it.question) + '</p><hr/>' +
        (incomplete ? '<p class="p-err">本次生成未完成，仅作留痕，不作为成功答案回放。</p>' : '') +
        SafeMarkdown.render(it.answer);
      (it.followups || []).forEach(function (fu) {
        chain += '<div class="pf-hist-fu">' +
          '<p><b>追问：</b>' + esc(fu.question) + '</p>' +
          (fu.completion_status && fu.completion_status !== "completed" ?
            '<p class="p-err">本次追问未完成，仅作留痕。</p>' : '') +
          SafeMarkdown.render(fu.answer) + '</div>';
      });
      card.innerHTML = '<div class="p-ai-head"><span class="dot"></span>历史解读 · ' + esc(it.ts) + '</div>' +
        '<div class="p-ai-body">' + chain + '</div>';
      $("#pf-body").appendChild(card);
      // 小字灰色备注放在追问条内部（输入框上方），不再紧跟免责声明、避免像答案的一部分。
      if (!incomplete) attachFollow(card, id, followNote(it.feature));
      card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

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

  /* ---------------- 启动 ---------------- */
  // 盘面事实不再对用户展开：所有功能由引擎确定性运算保证正确，结果区只展示可读盘面。
  window.addEventListener("hashchange", function () {
    navigate(parseHash());
  });
  $("#p-navlist").addEventListener("click", function (e) {
    var btn = e.target.closest(".p-navitem");
    if (btn) { e.preventDefault(); go(btn.dataset.feature); }
  });
  // 移动端抽屉：汉堡开合 / 遮罩关闭 / Esc 关闭
  var burger = $("#p-burger");
  if (burger) burger.onclick = toggleNav;
  var navMask = $("#p-nav-mask");
  if (navMask) navMask.onclick = closeNav;
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeNav();
  });
  // 桌面↔移动切换时清掉残留的抽屉状态
  window.addEventListener("resize", function () {
    if (window.innerWidth > 900) closeNav();
  });
  /* iOS Safari 聚焦字号 < 16px 的输入框会自动放大整页。提问框按卡片层级用 14px，
     因此在手指按下（聚焦之前）临时提到 16px，失焦后再还原：既不缩放页面，也不牺牲字号层级 */
  (function () {
    var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!isIOS) return;
    document.addEventListener("touchstart", function (e) {
      var t = e.target;
      if (t && t.classList && t.classList.contains("ti")) t.style.fontSize = "16px";
    }, true);
    document.addEventListener("focusout", function (e) {
      var t = e.target;
      if (t && t.classList && t.classList.contains("ti")) t.style.fontSize = "";
    }, true);
  })();
  $("#p-theme").onclick = function () {
    var cur = document.documentElement.dataset.theme;
    var next = cur === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("zw-theme", next); } catch (e) { warn("保存主题偏好失败", e); }
  };

  // 解读卡点卡头收起/展开（事件委托，切页后仍有效）：归档卡默认收起 → p-ai-open 展开；
  // 当前卡与追问子卡默认展开 → p-ai-folded 收起。两类卡同一交互规则。
  document.addEventListener("click", function (e) {
    var h = e.target.closest && e.target.closest(".p-ai > .p-ai-head");
    if (!h || !h.parentElement) return;
    var card = h.parentElement;
    if (card.classList.contains("p-ai-archived")) card.classList.toggle("p-ai-open");
    else card.classList.toggle("p-ai-folded");
  });
  // 「关于本功能」开合：委托到 document，页面重渲染后依然有效
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".ad-toggle");
    if (!b || !b.parentElement) return;
    var box = b.parentElement;
    if (!box.classList.contains("about-details")) return;
    var body = box.querySelector(".ad-body");
    if (!body) return;
    var open = !box.classList.contains("open");
    box.classList.toggle("open", open);
    b.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) setTimeout(function () { body.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, 40);
  });

  // 全站会话同步：内嵌紫微服务内登录/退出会写 zw-profile，此处实时跟随（写入方自身不触发 storage，故不自激）
  Portal.hooks.onReadingPersisted = function Promised() { renderProfile(); };
  Portal.hooks.rerenderCurrentPage = function () {
    if (S.feature === "profile") renderProfile();
    else navigate(S.feature, true);
  };
  Portal.hooks.resetProfileView = function () {
    pfState = { filter: "", date: "", items: [], dates: [], editBirth: false, editAccount: false,
      birth: null, memories: [], editMem: 0, memDraft: "", memCat: "综合", memImportOpen: false, memSelected: [], memBusy: false };
  };
  Portal.hooks.closeNavigation = closeNav;
  Portal.features.ziwei = {
    restoreSnapshot: function (state) {
      if (!zwS().chart) return false;
      var z = zwS();
      z.view = state.view || z.view;
      z.sel = state.sel != null ? state.sel : null;
      z.year = state.year || z.year;
      zwRender();
      return true;
    }
  };
  Portal.account.restoreLocal();
  renderUser();
  loadProfileBirth();   // localStorage 恢复的登录态没走 setProfile，这里补加载档案出生资料
  var init = parseHash();
  // 品牌区点击返回首页
  var brand = $(".p-brand");
  if (brand) {
    brand.setAttribute("role", "link");
    brand.setAttribute("tabindex", "0");
    brand.style.cursor = "pointer";
    brand.title = "返回首页";
    var goHome = function () { go("home"); };
    brand.addEventListener("click", goHome);
    brand.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goHome(); } });
  }
  navigate(init);
})();
