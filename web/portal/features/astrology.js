/* 占星本命盘页面与星座符号表。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.board || !Portal.stage || !Portal.storage || !Portal.reading ||
      !Portal.snapshot || !Portal.hooks || !Portal.api || !Portal.forms ||
      !Portal.account || !Portal.features) {
    throw new Error("portal 基础模块未加载完整：astrology.js 无法初始化");
  }
  if (Portal.features.astrology) throw new Error("astrology 重复注册");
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

  /* ================= 占星命盘（完整本命盘） ================= */
  var SIGN_SYM = { "白羊座":"♈","金牛座":"♉","双子座":"♊","巨蟹座":"♋","狮子座":"♌","处女座":"♍",
    "天秤座":"♎","天蝎座":"♏","射手座":"♐","摩羯座":"♑","水瓶座":"♒","双鱼座":"♓" };
  function signSym(n) { return SIGN_SYM[n] || "✦"; }

  function renderAstrology() {
    // 命盘类：登录态用档案出生信息自动排盘并收起表单，结果区直接提问；
    // 出生信息不变则复用缓存、不重复排盘，仅档案变更时才重排。未登录态需在本页填写出生资料后手动生成。
    var asProfileBirth = null;   // 登录态档案出生信息副本
    var asEditing = false;       // 登录态是否处于「修改出生信息」编辑模式

    stageEl().innerHTML =
      toolHero("占星命盘 · 本命盘", "使用与你个人档案共用的出生资料排出完整本命盘：太阳、月亮、上升三大件，十大行星落座，十二宫宫位与主要相位。AI 将据此作一次结构化解读。") +
      '<div class="tool-card" id="as-form-card"><div class="tool-form" id="as-form">' +
        '<div class="tf-group"><div class="tf-gt">出生资料</div>' +
          birthFieldsHTML("as", { simple: true, compact: true }) +
          placeFieldsHTML("as") +
          '<p class="p-note" style="margin:8px 0 0">出生地决定上升与宫位；不知道精确时间时可用中午 12:00，但上升与宫位会有偏差。登录后会存入个人档案，供各功能共用。</p>' +
        '</div>' +
        '<button class="tool-submit" id="as-calc">生成本命盘</button>' +
        '<div class="p-err" id="as-err"></div>' +
      '</div></div>' +
      '<div id="as-result"></div>' +
      aboutDetails("关于本命盘", [
        '<b>太阳</b>代表核心自我与意志，<b>月亮</b>代表情绪与内在需求，<b>上升</b>代表外在呈现与人生态度，三者共同构成人格骨架。',
        '行星落在<b>十二星座</b>（如何表达）与<b>十二宫位</b>（在哪个生活领域），再结合与其他行星的<b>相位</b>（协作或张力）一并解读，才是完整的占星判断。',
        '本盘采用回归黄道、Placidus 宫制（高纬度自动回落整宫制），星历由 Swiss Ephemeris 计算；占星为性格与趋势的象征性参考，非命运定论。'
      ], "占星是一面象征之镜，帮助你理解性格倾向与人生课题；它提供视角而非答案，选择权始终在你手中。");

    // 表单始终绑定（登录态拉档案后回填、未登录态临时填写）
    birthFieldsBind("as", { calendar: "solar" });
    placeFieldsBind("as", {});

    // 排盘参数：登录态默认取档案；「修改出生信息」编辑态与未登录态取表单
    function asParams() {
      if (S.profile && !asEditing && asProfileBirth && asProfileBirth.year) {
        var b = asProfileBirth;
        var co = b.country || "中国", pv = b.province || "", ct = b.city || "";
        var place = (co === "中国" ? pv.replace(/(省|市|自治区|特别行政区)$/, "") : co) + (ct ? "·" + ct : "");
        return { y: b.year, m: b.month, d: b.day, h: b.hour != null ? b.hour : 12, mi: b.minute != null ? b.minute : 0,
                 country: co, province: pv, city: ct, place: place, lat: b.lat, lon: b.lon, tz: b.tz != null ? b.tz : 8 };
      }
      var fb = birthCollect("as");
      var pl = placeCollect("as");
      return { y: fb.year, m: fb.month, d: fb.day, h: fb.hour, mi: fb.minute,
               country: pl.country, province: pl.province, city: pl.city,
               place: pl.place, lat: pl.lat, lon: pl.lon, tz: pl.tz };
    }

    // 登录态排完盘后收起出生资料卡，结果标题右侧给出来源提示 + 修改入口（对齐八字/紫微）
    function collapseBirth() { var card = $("#as-form-card"); if (card) card.style.display = "none"; }
    function profileAside() {
      if (!S.profile || asEditing) return "";
      return '<span class="result-aside" id="as-edit">已使用档案中的出生信息 · ' +
        '<button type="button" class="link-btn" data-as-edit="1">修改出生信息</button></span>';
    }
    // 「修改出生信息」：展开已回填的表单卡供编辑（改动后重新生成会写回档案）
    document.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("[data-as-edit]");
      if (!b) return;
      asEditing = true;
      var card = $("#as-form-card"); if (card) card.style.display = "";
      var aside = $("#as-edit"); if (aside) aside.remove();
      var g = $("#as-form .tf-group"); if (g) g.scrollIntoView({ behavior: "smooth", block: "center" });
    });

    // 登录态：拉档案 → 回填表单 → 出生信息完整则自动出盘（命中缓存直接用，不重复排盘）
    if (S.profile) {
      profileRequest(stageEl(), "profile:astrology")
        .then(function (d) {
          if (!d) return;
          if (d.ok && d.profile && d.profile.birth) {
            var b = d.profile.birth;
            asProfileBirth = b; S.profileBirth = b;
            birthFieldsBind("as", { calendar: "solar", year: b.year, month: b.month, day: b.day,
              hour: b.hour != null ? b.hour : 12, minute: b.minute != null ? b.minute : 0,
              know_time: b.know_time !== false });
            placeFieldsBind("as", { country: b.country, province: b.province, city: b.city,
              lat: b.lat, lon: b.lon, tz: b.tz });
            // 出生日期 + 经纬度齐全才自动出盘；缺项则保留表单让用户补全
            if (b.year && b.month && b.day && b.lat != null && b.lon != null) autoCastAstro();
          }
        }).catch(function (e) { warn("占星页载入档案出生信息失败", e); });
    }
    function posLine(label, sym, sign, deg, house) {
      return '<div class="as-pos"><span class="as-pos-sym">' + sym + '</span>' +
        '<span class="as-pos-label">' + label + '</span>' +
        '<span class="as-pos-sign">' + esc(sign) + '</span>' +
        '<span class="as-pos-deg">' + esc(deg) + '</span>' +
        (house ? '<span class="as-pos-house">第' + house + '宫</span>' : '') + '</div>';
    }
    var asDrawing = false;
    var ASTRO_CHIPS = [
      { t: "性格优势", q: "我的性格优势与短板分别是什么？" },
      { t: "事业方向", q: "我现阶段的事业方向该如何选择？" },
      { t: "感情课题", q: "我的感情关系有哪些课题？" }
    ];
    function astroKey(pa) { return [pa.y, pa.m, pa.d, pa.h, pa.mi, pa.lat, pa.lon, pa.place].join("|"); }
    function buildQS(pa) {
      return "year=" + pa.y + "&month=" + pa.m + "&day=" + pa.d + "&hour=" + pa.h + "&minute=" + pa.mi +
        "&lat=" + pa.lat + "&lon=" + pa.lon + "&tz=" + pa.tz + "&place=" + encodeURIComponent(pa.place) +
        "&country=" + encodeURIComponent(pa.country) + "&province=" + encodeURIComponent(pa.province) +
        "&city=" + encodeURIComponent(pa.city) +
        (S.profile && asEditing ? "&save=1&gender=" + encodeURIComponent((asProfileBirth && asProfileBirth.gender) || "男") : "");
    }
    // 纯渲染：把排盘数据与提问卡画进结果区（三段平级，对齐八字）
    function paintAstro(d, pa, qs, rk, q) {
      // 与八字同构：只有出生参数变化（新盘）才归档整轮；同盘重绘必须保留解读容器。
      var asRoot = $("#as-result");
      if (asRoot.dataset.chartKey && asRoot.dataset.chartKey !== rk) {
        archiveBeforeRepaint(asRoot, "astrology");
      }
      asRoot.dataset.chartKey = rk;
      // v126：占星本命盘数据存进 Board 对象（真相源），DOM 只是投影。
      putBoard("astrology", rk, d, { params: qs }, "");
      preserveOutputs(asRoot, function () {
      var big = '<div class="as-big3">' +
        posLine("太阳 ☉", "☉", d.sun.sign, d.sun.degree, d.sun.house) +
        posLine("月亮 ☽", "☽", d.moon.sign, d.moon.degree, d.moon.house) +
        posLine("上升 ↑", "↑", d.asc.sign, d.asc.degree, null) +
        posLine("中天", "◈", d.mc.sign, d.mc.degree, null) +
      '</div>';
      var planets = (d.planets || []).filter(function (p) { return p.key !== "sun" && p.key !== "moon"; })
        .map(function (p) {
          return '<div class="as-planet"><b>' + esc(p.name) + '</b><span>' + signSym(p.sign) + ' ' + esc(p.sign) + ' ' + esc(p.degree) + '</span>' +
            '<em>第' + (p.house || "—") + '宫' + (p.retro ? ' · 逆行' : '') + '</em>' +
            (p.meaning ? '<div class="as-mean">主管' + esc(p.meaning) + '，落在' + esc(p.sign) + '使这一主题带上该星座的表达方式</div>' : '') +
          '</div>';
        }).join("");
      var houses = (d.houses || []).map(function (h) {
        return '<div class="as-house">' +
          '<div class="as-house-h"><i>' + h.num + '</i><span>' + signSym(h.sign) + ' ' + esc(h.sign) + '</span><em>' + esc(h.degree) + '</em></div>' +
          (h.meaning ? '<div class="as-house-mean">' + esc(h.meaning) + '</div>' : '') +
        '</div>';
      }).join("");
      var aspects = (d.aspects || []).map(function (a) {
        return '<div class="as-aspect"><b>' + esc(a.name) + '</b><span>' + esc(a.a) + ' — ' + esc(a.b) + '</span><em>容许 ' + a.orb + '°</em>' +
          (a.tone ? '<div class="as-mean">' + esc(a.tone) + '</div>' : '') + '</div>';
      }).join("") || '<p class="p-note">主要相位较少</p>';
      var elem = d.element || {};
      var elemLine = ['火','土','风','水'].map(function (k) { return k + (elem[k] || 0); }).join(' · ');

      $("#as-result").innerHTML = '<div class="p-result">' +
          '<div class="result-head">' + resultTitle("本命盘") + profileAside() + '</div>' +
          '<div class="p-card as-card">' +
            '<div class="as-meta">公历 ' + pa.y + '-' + String(pa.m).padStart(2,"0") + '-' + String(pa.d).padStart(2,"0") +
              ' ' + String(pa.h).padStart(2,"0") + ':' + String(pa.mi).padStart(2,"0") + ' · ' + esc(pa.place) +
              ' · ' + esc(d.house_system || "") + '宫制 · 元素 ' + elemLine + '</div>' +
            big +
            '<div class="as-sub-h">行星落座</div><div class="as-planets">' + planets + '</div>' +
            '<div class="as-sub-h">十二宫</div><div class="as-houses">' + houses + '</div>' +
            '<div class="as-sub-h">主要相位</div><div class="as-aspects">' + aspects + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="bz-ask as-ask">' +
          '<div class="bz-ask-h">就这张盘提问</div>' +
          '<div class="p-suggest zw-chips">' + ASTRO_CHIPS.map(function (c) {
            return '<button type="button" data-q="' + esc(c.q) + '">' + esc(c.t) + '</button>';
          }).join("") + '</div>' +
          '<div class="zw-ask-row"><input class="ti" id="as-q" placeholder="例如：我现阶段适合怎样发展事业？" />' +
            '<button class="tool-ai zw-ask-btn" id="as-ai" type="button">AI 解读</button></div>' +
        '</div>' +
        '<div id="as-ai-out"></div>';
      }, "astrology");
      $("#as-result").dataset.rk = rk;
      $("#as-result").dataset.roundQ = q || "";
      $$("#as-result .zw-chips button").forEach(function (b) { b.onclick = function () { pickQuestion(b.dataset.q, "#as-q"); }; });
      $("#as-ai").onclick = function () {
        var nq = $("#as-q").value.trim();
        if (!nq) { toast("请先写下你想问的事"); $("#as-q").focus(); return; }
        if (requireLogin()) return;
        streamAI("astrology", qs + "&q=" + encodeURIComponent(nq) + authParam(), nq, $("#as-ai-out"), rk);
      };
      $("#as-q").onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); $("#as-ai").click(); } };
      if (S.profile && !asEditing) collapseBirth();
    }
    // 排盘核心：命中缓存直接渲染（不请求），否则请求后端并写缓存
    function doCast(pa, auto) {
      var qs = buildQS(pa);
      var key = astroKey(pa);
      // 身份含经纬度/时区：同城同名但坐标或时区不同，星盘会变，必须另起一轮而非命中旧解读
      var rk = "astro|" + pa.y + "-" + pa.m + "-" + pa.d + "|" + pa.h + ":" + pa.mi + "|" + pa.place +
        "|" + pa.lat + "," + pa.lon + "," + pa.tz;
      var paint = function (d) {
        asDrawing = false;
        if (d.birth_saved) {
          profileBirthChanged(); asEditing = false;
          toast("出生信息已同步到个人档案，其它功能将使用新信息");
        }
        if (S.profile && !asEditing) chartCacheSet("astrology", { key: key, uid: S.profile.id, data: d });
        paintAstro(d, pa, qs, rk, auto ? "" : ($("#as-result").dataset.roundQ || ""));
        if (!auto) $("#as-result").scrollIntoView({ behavior: "smooth", block: "nearest" });
      };
      var cached = S.profile ? chartCacheGet("astrology") : null;
      if (cached && cached.key === key && cached.uid === S.profile.id && cached.data) { paint(cached.data); return; }
      asDrawing = true;
      $("#as-err").textContent = "";
      var calcTicket = requestGate.begin("astrology:calc", stageEl());
      fetch("/api/astrology/calc?" + qs).then(function (r) { return r.json(); }).then(function (d) {
        if (!requestGate.isCurrent(calcTicket)) return;
        if (!d.ok) { asDrawing = false; $("#as-err").textContent = d.error || "排盘失败"; return; }
        paint(d);
      }).catch(function () {
        if (!requestGate.isCurrent(calcTicket)) return;
        asDrawing = false; $("#as-err").textContent = "排盘失败，请检查出生资料后重试";
      });
    }
    function castAstro() {
      if (asDrawing) return;
      if (S.busyKeys && S.busyKeys["as-ai-out"]) { toast("当前解读进行中，请稍候"); return; }
      var pa = asParams();
      if (!pa.y || !pa.m || !pa.d) { toast(S.profile ? "档案尚无出生日期" : "请在出生资料里选择出生日期"); return; }
      if (pa.lat == null || pa.lon == null) { toast(S.profile ? "档案还没有出生地，请到个人中心补全" : "请选择出生国家 / 省份 / 城市"); return; }
      doCast(pa, false);
    }
    function autoCastAstro() {
      if (asDrawing) return;
      var pa = asParams();
      if (!pa.y || !pa.m || !pa.d || pa.lat == null || pa.lon == null) return;
      doCast(pa, true);
    }
    $("#as-calc").onclick = function () { castAstro(); };
    applyGate("astrology");
  }

  Portal.features.astrology = { render: renderAstrology };
})();
