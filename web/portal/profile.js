/* 个人中心（档案、历史解读与记忆管理）。P4C 从 portal.js 迁出，函数文本原样保留。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.board || !Portal.stage || !Portal.storage || !Portal.reading ||
      !Portal.snapshot || !Portal.hooks || !Portal.api || !Portal.forms ||
      !Portal.account || !Portal.features) {
    throw new Error("portal 基础模块未加载完整：profile.js 无法初始化");
  }
  if (Portal.features.profile) throw new Error("个人中心页面 重复注册");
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

  Portal.features.profile = { render: renderProfile };
  Portal.hooks.onReadingPersisted = function Promised() { renderProfile(); };
  Portal.hooks.resetProfileView = function () {
    pfState = { filter: "", date: "", items: [], dates: [], editBirth: false, editAccount: false,
      birth: null, memories: [], editMem: 0, memDraft: "", memCat: "综合", memImportOpen: false, memSelected: [], memBusy: false,
      batchMode: false, selected: {} };
  };
})();
