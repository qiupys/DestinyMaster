/* 首页视图：只登记页面 renderer，不持有路由或对话状态。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.board || !Portal.stage || !Portal.forms || !Portal.reading || !Portal.account) {
    throw new Error("portal 基础模块未加载完整：页面模块无法初始化");
  }
  var Core = Portal.core, S = Portal.state, requestGate = Portal.gate;
  var $ = Portal.ui.$, $$ = Portal.ui.$$, esc = Portal.ui.esc;
  var warn = Portal.ui.warn, toast = Portal.ui.toast;
  var toolHero = Portal.ui.toolHero, resultTitle = Portal.ui.resultTitle;
  var aboutDetails = Portal.ui.aboutDetails;
  var stageEl = Portal.stage.el, preserveOutputs = Portal.stage.preserveStreams;
  var putBoard = Portal.board.put, boardView = Portal.board.view;
  var authParam = Portal.account.authParam, requireLogin = Portal.account.requireLogin;
  var applyGate = Portal.account.applyGate, profileBirthChanged = Portal.account.profileBirthChanged;
  var streamAI = Portal.reading.streamAI, pickQuestion = Portal.reading.pickQuestion;
  var archiveRound = Portal.reading.archiveRound, archiveBeforeRepaint = Portal.reading.archiveBeforeRepaint;
  var containerBusy = Portal.reading.containerBusy;
  var segBind = Portal.forms.segBind, segVal = Portal.forms.segVal, segSet = Portal.forms.segSet;
  var dateTimeHTML = Portal.forms.dateTimeHTML, dateTimeBind = Portal.forms.dateTimeBind;
  var dateTimeCollect = Portal.forms.dateTimeCollect;

  if (Portal.features.home) throw new Error("home 重复注册");
  /* ================= 落地首页 ================= */
  function renderHome() {
    var FEATURES = [
      { feat: "bazi",   tag: "八字命理", name: "八字排盘", desc: "四柱十神、五行喜忌、大运流年，就一张盘继续追问。",
        icon: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>' },
      { feat: "bazi_marriage", tag: "八字命理", name: "八字合婚", desc: "双方四柱对照：夫妻宫、十神交叉与大运流年，只给可核对的论据，不打分数。",
        icon: '<path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/>' },
      { feat: "ziwei",  tag: "紫微斗数", name: "紫微斗数", desc: "十二宫格局、四化飞星、大限流年，命盘可点宫提问。",
        icon: '<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z"/>' },
      { feat: "ziwei_marriage", tag: "紫微斗数", name: "紫微合婚", desc: "两张命盘的夫妻宫、命宫、福德宫与双向四化交叉，看清关系结构。",
        icon: '<circle cx="8" cy="12" r="4"/><circle cx="16" cy="12" r="4"/><path d="M12 8v8"/>' },
      { feat: "meihua", tag: "周易占卜", name: "梅花易数", desc: "时间或手动起卦，本卦互卦变卦与动爻，逐层解读。",
        icon: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2.1 5-5 2.1 2.1-5 5-2.1z"/>' },
      { feat: "liuyao", tag: "周易占卜", name: "六爻", desc: "铜钱/时间/数字起卦，纳甲六亲世应与动变，逐爻可核对。",
        icon: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 8h10M7 12h4M7 16h10"/>' },
      { feat: "qimen",  tag: "周易占卜", name: "奇门遁甲", desc: "时家转盘拆补定局，九宫八门九星八神与格局，逐宫可复算。",
        icon: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>' },
      { feat: "astrology", tag: "西方占卜", name: "占星命盘", desc: "按生日与出生地排出完整本命盘：日月上升、行星落座、宫位与相位。",
        icon: '<circle cx="12" cy="12" r="9"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="2.5"/>' },
      { feat: "astrology_marriage", tag: "西方占卜", name: "占星合盘", desc: "两张本命盘的跨盘相位、金星火星落宫与日月要素对照，看清相处结构，不打分数。",
        icon: '<circle cx="8" cy="12" r="4"/><circle cx="16" cy="12" r="4"/><path d="M12 8v8"/>' },
      { feat: "tarot",  tag: "西方占卜", name: "塔罗牌", desc: "三张或凯尔特十字牌阵，先写问题再抽牌，按牌位成文。",
        icon: '<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3z"/><path d="M5 20h14"/>' },
      { feat: "huangli",tag: "其他功能", name: "老黄历", desc: "宜忌、值神、冲煞与物候；内含「个人今日运势」与「双人择日」两个子功能。",
        icon: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01"/>' },
      /* 双人择日已并入老黄历作为子功能，不再单列入口 */
    ];
    function cardHTML(f) {
      return '<button type="button" class="home-card" data-feature="' + f.feat + '">' +
        '<span class="home-card-ic"><svg class="ic" viewBox="0 0 24 24">' + f.icon + '</svg></span>' +
        '<span class="home-card-name">' + esc(f.name) + '</span>' +
        '<span class="home-card-desc">' + esc(f.desc) + '</span>' +
        '<span class="home-card-go" aria-hidden="true">→</span>' +
        '</button>';
    }
    // 按 tag 分类分组：首次出现顺序即分类展示顺序，组内保留原卡片次序。
    var groupNames = [];
    FEATURES.forEach(function (f) { if (groupNames.indexOf(f.tag) < 0) groupNames.push(f.tag); });
    var sections = groupNames.map(function (g) {
      var items = FEATURES.filter(function (f) { return f.tag === g; });
      return '<section class="home-group">' +
        '<h2 class="home-group-h"><span class="home-group-bar"></span>' + esc(g) + '</h2>' +
        '<div class="home-grid">' + items.map(cardHTML).join('') + '</div>' +
        '</section>';
    }).join('');
    stageEl().innerHTML =
      '<div class="home-page">' +
        '<div class="home-hero">' +
          '<span class="home-mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 12c-1.889-2.554-3.77-4-6-4a4 4 0 0 0 0 8c2.23 0 4.111-1.446 6-4 1.889-2.554 3.77-4 6-4a4 4 0 0 1 0 8c-2.23 0-4.111-1.446-6-4Z"/></svg></span>' +
          '<h1>观象 · 知变 · 自省</h1>' +
          '<p>以传统命理与象征体系为镜，照见当下、理解自己。选择一个入口开始，所有推演都可继续追问。</p>' +
        '</div>' +
        sections +
        '<p class="home-footnote">所有解读仅供自我探索与文化娱乐，不构成现实决策建议。</p>' +
      '</div>';
    $$(".home-card", stageEl()).forEach(function (c) {
      c.onclick = function () { location.hash = c.dataset.feature; };
    });
  }

  Portal.features.home = { render: renderHome };
})();
