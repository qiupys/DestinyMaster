/* portal 装配入口：只做启动、路由与具名 hook 编排；功能页均为独立描述符模块。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.board || !Portal.stage || !Portal.storage || !Portal.reading ||
      !Portal.snapshot || !Portal.hooks || !Portal.api || !Portal.forms ||
      !Portal.account || !Portal.admin || !Portal.features ||
      !Portal.features.home || typeof Portal.features.home.render !== "function" ||
      !Portal.features.bazi || typeof Portal.features.bazi.render !== "function" ||
      !Portal.features.meihua || typeof Portal.features.meihua.render !== "function" ||
      !Portal.features.tarot || typeof Portal.features.tarot.render !== "function" ||
      !Portal.features.astrology || typeof Portal.features.astrology.render !== "function" ||
      !Portal.features.liuyao || typeof Portal.features.liuyao.render !== "function" ||
      !Portal.features.qimen || typeof Portal.features.qimen.render !== "function" ||
      !Portal.features.huangli || typeof Portal.features.huangli.render !== "function" ||
      !Portal.features.huangli_pair || typeof Portal.features.huangli_pair.render !== "function" ||
      !Portal.features.bazi_marriage || typeof Portal.features.bazi_marriage.render !== "function" ||
      !Portal.features.ziwei_marriage || typeof Portal.features.ziwei_marriage.render !== "function" ||
      !Portal.features.astrology_marriage || typeof Portal.features.astrology_marriage.render !== "function" ||
      !Portal.features.ziwei || typeof Portal.features.ziwei.render !== "function" ||
      typeof Portal.features.ziwei.restoreSnapshot !== "function" ||
      typeof Portal.features.ziwei.questionSelector !== "function" ||
      !Portal.features.profile || typeof Portal.features.profile.render !== "function") {
    throw new Error("portal 基础模块未加载完整：请检查 index.html 脚本顺序");
  }
  var Core = Portal.core, S = Portal.state;
  var requestGate = Portal.gate;
  var $ = Portal.ui.$, $$ = Portal.ui.$$, esc = Portal.ui.esc;
  var warn = Portal.ui.warn, toast = Portal.ui.toast;
  var putBoard = Portal.board.put, boardView = Portal.board.view;
  var stageEl = Portal.stage.el;
  var clearOutCache = Portal.stage.clearOutCache;
  var hero = Portal.ui.hero, sec = Portal.ui.sec, term = Portal.ui.term;
  var toolHero = Portal.ui.toolHero, resultTitle = Portal.ui.resultTitle;
  var aboutDetails = Portal.ui.aboutDetails, steps = Portal.ui.steps;

  var restoreStageSnap = Portal.snapshot.restore;
  var restoreOutputsOnly = Portal.snapshot.restoreOutputs;
  var authParam = Portal.account.authParam, requireLogin = Portal.account.requireLogin;
  var applyGate = Portal.account.applyGate, profileBirthChanged = Portal.account.profileBirthChanged;
  var clearUserData = Portal.account.clearUserData, profileRequest = Portal.api.profileRequest;
  var loadProfileBirth = Portal.account.loadProfileBirth, setProfile = Portal.account.setProfile;
  var renderUser = Portal.account.renderUser, openAuth = Portal.account.openAuth;
  var doAuth = Portal.account.doAuth, submitAuth = Portal.account.submitAuth;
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
  var archiveRound = Portal.reading.archiveRound;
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
    // 所有页面统一经描述符；huangli_pair 是 huangli 舞台的别名描述符（stageFeature 指回 huangli）。
    var route = Portal.features[feat];
    if (!route || typeof route.render !== "function") {
      throw new Error("portal 页面描述符缺失：" + feat);
    }
    var pairAlias = feat === "huangli_pair";
    var stageFeature = route.stageFeature || feat;
    var changed = S.feature !== stageFeature;
    S.feature = stageFeature;
    closeNav();
    $$(".p-navitem").forEach(function (b) { b.classList.toggle("active", b.dataset.feature === stageFeature); });
    var ab = $("#p-auth-btn");
    if (ab) ab.classList.toggle("current", feat === "profile");
    var names = { home:"首页",bazi:"八字排盘",ziwei:"紫微斗数",meihua:"梅花易数",liuyao:"六爻",qimen:"奇门遁甲",
      tarot:"塔罗牌",astrology:"占星命盘",huangli:"老黄历",profile:"个人中心",
      bazi_marriage:"八字合婚",ziwei_marriage:"紫微合婚",astrology_marriage:"占星合盘" };
    $("#p-crumb").textContent = names[feat] || names[stageFeature] || feat;
    // 隐藏所有已建舞台，只显示当前功能的；DOM 不销毁 → 提问框/解读/追问/进行中的 SSE 全部保留
    Object.keys(S.stageCache).forEach(function (k) { S.stageCache[k].style.display = "none"; });
    var st = stageEl();
    st.style.display = "";
    // 个人中心每次进入都刷新（历史/统计可能已变）
    if (feat === "profile") { Portal.features.profile.render(); return; }
    if (st.dataset.ready === "1" && !force) {
      if (route.onRoute) route.onRoute(pairAlias);
      // v136：舞台标了 ready 却丢解读投影时按快照回填，但只回填 DOM——
      // 对象为空（刷新/退出等会话边界）绝不恢复，避免把上次会话的对话串回来。
      var backFeat = pairAlias ? "huangli_pair" : feat;
      var hasCurrent = Core.sessionsOf(backFeat).some(function (sessItem) { return !!sessItem.current; });
      var firstOut = (Core.outsOf(backFeat) || [])[0];
      if (hasCurrent && firstOut && !$(firstOut + " .p-ai", st)) restoreOutputsOnly(backFeat, st);
      return;
    }
    st.dataset.ready = "1";
    route.render();
    if (route.onRoute) route.onRoute(pairAlias);
    // renderXxx 重建了结果区骨架；若本会话此前有解读快照（reload 后），此刻恢复之。
    // 双人择日是老黄历舞台的别名：快照按 huangli_pair 存、舞台按 huangli 建。
    restoreStageSnap(pairAlias ? "huangli_pair" : feat, stageFeature);
  }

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


  Portal.hooks.rerenderCurrentPage = function () {
    if (S.feature === "profile") Portal.features.profile.render();
    else navigate(S.feature, true);
  };
  Portal.hooks.closeNavigation = closeNav;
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
