/* 出生/地点/双人/日期时间共用控件：不直接拥有 Reading 与账号状态。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.state || !Portal.ui || !Portal.api || !Portal.stage || !Portal.hooks) {
    throw new Error("portal 基础模块未加载完整：forms.js 无法初始化");
  }
  if (Portal.forms) throw new Error("portal/forms.js 重复加载");
  var S = Portal.state;
  var $ = Portal.ui.$, $$ = Portal.ui.$$, esc = Portal.ui.esc;
  var warn = Portal.ui.warn, toast = Portal.ui.toast;
  var stageEl = Portal.stage.el;
  var pairPartner = null;
  function configure(options) {
    if (!options || typeof options.onPartner !== "function") throw new Error("双人表单缺少 onPartner 适配器");
    pairPartner = options.onPartner;
  }

  function segBind(seg) {
    if (!seg) return;
    $$("button", seg).forEach(function (b) { b.onclick = function () {
      $$("button", seg).forEach(function (x) { x.classList.remove("on"); }); b.classList.add("on");
    }; });
  }
  function segVal(seg) { var b = $(".on", seg || document); return b ? b.dataset.v : ""; }

  /* ---------------- 出生信息控件组（八字页与注册弹窗共用） ----------------
     排版严格按参考样式：标题行右侧「输入方式：日期/八字」，左列出生日期，
     右列「我知道出生时间」开关 + 时/分下拉；日期经「选择日期」弹窗挑选。 */
  var LN_DAYS = (function () {
    var cn = ["一","二","三","四","五","六","七","八","九","十"], out = [];
    for (var i = 1; i <= 30; i++) {
      if (i === 10) out.push("初十");
      else if (i === 20) out.push("二十");
      else if (i === 30) out.push("三十");
      else if (i < 10) out.push("初" + cn[i - 1]);
      else if (i < 20) out.push("十" + cn[i - 11]);
      else out.push("廿" + cn[i - 21]);
    }
    return out;
  })();
  var GZ60 = (function () {
    var G = "甲乙丙丁戊己庚辛壬癸".split(""), Z = "子丑寅卯辰巳午未申酉戌亥".split(""), a = [];
    for (var i = 0; i < 60; i++) a.push(G[i % 10] + Z[i % 12]);
    return a;
  })();
  var CAL_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  function birthFieldsHTML(pfx, opts) {
    opts = opts || {};
    var hours = "", mins = "";
    for (var h = 0; h < 24; h++) hours += '<option value="' + h + '">' + h + '时</option>';
    for (var m2 = 0; m2 < 60; m2++) mins += '<option value="' + m2 + '">' + m2 + '分</option>';
    var gzOpts = GZ60.map(function (g) { return '<option>' + g + '</option>'; }).join("");
    // 输入方式切换（日期/八字）与历法切换（阳历/农历）是两件事，分开控制：
    //   noBazi   —— 隐藏「日期/八字」切换（档案、占星等只用日期输入的场景）
    //   noLunar  —— 隐藏「农历」按钮（确无农历转换能力的场景）
    //   simple   —— 兼容旧调用：等价于 noBazi + noLunar
    var hideMode = opts.noBazi || opts.simple;
    var hideLunar = opts.noLunar || opts.simple;
    var head = opts.title ?
      '<div class="bf-head"><span class="bf-title">' + opts.title + '</span>' +
        (hideMode ? '' :
          '<span class="bf-modes">输入方式：<span class="p-seg bf-mode" id="' + pfx + '-mode">' +
            '<button class="on" data-v="date">日期</button><button data-v="bazi">八字</button></span></span>') +
      '</div>' : "";
    var pillars = [["py","年柱"],["pm","月柱"],["pd","日柱"],["pt","时柱"]].map(function (it) {
      return '<div class="tf-field"><label>' + it[1] + '</label><select class="ti" id="' + pfx + '-' + it[0] + '">' + gzOpts + '</select></div>';
    }).join("");
    var mbazi = '<div id="' + pfx + '-mbazi" style="display:none">' +
      '<div class="bf-pillars">' + pillars + '</div>' +
      '<p class="p-note">直接输入已知的四柱干支，系统将反查对应的出生日期后排盘。</p>' +
    '</div>';
    var labDate = '<label class="bf-lab">出生日期</label>';
    var labTime = '<label class="bf-lab" id="' + pfx + '-tlabel" for="' + pfx + '-hour">出生时间</label>';
    var calHTML = '<div class="p-seg bf-cal" id="' + pfx + '-cal"><button class="on" data-v="solar">阳历</button>' +
      (hideLunar ? '' : '<button data-v="lunar">农历</button>') + '</div>';
    var dateHTML = '<button type="button" class="bf-datebtn" id="' + pfx + '-datebtn"><span id="' + pfx + '-datebtn-t">1990年6月15日</span><i>' + CAL_ICON + '</i></button>' +
      '<input type="hidden" id="' + pfx + '-date" value="1990-06-15" />' +
      '<input type="hidden" id="' + pfx + '-ly" value="1990" />' +
      '<input type="hidden" id="' + pfx + '-lm" value="1" />' +
      '<input type="hidden" id="' + pfx + '-ld" value="1" />';
    var knowHTML = '<label class="p-switch"><input type="checkbox" id="' + pfx + '-knowtime" checked /><span>我知道出生时间</span></label>';
    var hintHTML = '<p class="p-note bf-hint" id="' + pfx + '-kthint">如果不知道确切出生时间，可以不选择</p>';
    var timeHTML = '<div class="bf-time" id="' + pfx + '-time">' +
      '<select class="ti" id="' + pfx + '-hour">' + hours + '</select>' +
      '<select class="ti" id="' + pfx + '-minute">' + mins + '</select>' +
    '</div>';
    // roomy（双人表单）专用：标签与它所属控件绑成 .bf-field，段与段之间统一间距。
    // 旧版把标签/控件拆成 6 个 grid item 全用 11px row-gap，标签下空一大截。
    if (opts.roomy) {
      // v143：阳历/农历保持与出生日期同行且等高；早晚子时是无消费点的死开关，已删除。
      return '<div class="bf-wrap bf-roomy">' + head +
        '<div class="bf-fields">' +
          '<div class="bf-sec"><div class="bf-field bf-date-field">' + labDate + calHTML + '</div>' + dateHTML + '</div>' +
          '<div class="bf-sec">' + knowHTML +
            '<div class="bf-field" id="' + pfx + '-timewrap">' + labTime + timeHTML + '</div>' + hintHTML +
          '</div>' +
        '</div>' + mbazi +
      '</div>';
    }
    return '' +
      '<div class="bf-wrap' + (opts.compact ? " bf-compact" : "") + '">' + head +
        '<div id="' + pfx + '-mdate">' +
          '<div class="bf-grid">' +
            '<div class="bf-a1">' + labDate + '</div>' +
            '<div class="bf-b1">' + labTime + '</div>' +
            '<div class="bf-a2">' + calHTML + '</div>' +
            '<div class="bf-b2">' + knowHTML + hintHTML + '</div>' +
            '<div class="bf-a3">' + dateHTML + '</div>' +
            '<div class="bf-b3">' + timeHTML + '</div>' +
          '</div>' +
        '</div>' + mbazi +
      '</div>';
  }
  var LN_MONTHS = ["正月","二月","三月","四月","五月","六月","七月","八月","九月","十月","冬月","腊月"];
  var CN_DIGITS = ["〇","一","二","三","四","五","六","七","八","九"];
  function cnYear(y) { return String(y).split("").map(function (c) { return CN_DIGITS[+c]; }).join(""); }
  function refreshBirthBtn(pfx) {
    var cal = segVal($("#" + pfx + "-cal")) || "solar";
    var t;
    if (cal === "solar") {
      var v = ($("#" + pfx + "-date").value || "1990-06-15").split("-");
      t = (+v[0]) + "年" + (+v[1]) + "月" + (+v[2]) + "日";
    } else {
      t = "农历 " + cnYear(+$("#" + pfx + "-ly").value || 1990) + "年" +
        LN_MONTHS[(+$("#" + pfx + "-lm").value || 1) - 1] + LN_DAYS[(+$("#" + pfx + "-ld").value || 1) - 1];
    }
    $("#" + pfx + "-datebtn-t").textContent = t;
  }
  function birthSetDate(pfx, y, m, d) {
    $("#" + pfx + "-date").value = y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    refreshBirthBtn(pfx);
  }
  function birthSetLunar(pfx, y, m, d) {
    $("#" + pfx + "-ly").value = y; $("#" + pfx + "-lm").value = m; $("#" + pfx + "-ld").value = d;
    refreshBirthBtn(pfx);
  }
  /* 历法切换换算：农历算法唯一事实源在后端 lunar_python，前端只发单点换算请求。
     calSeq 是全局序号门闩——快速连点只有最后一次的回填生效，避免中途结果覆盖。 */
  var calSeq = 0;
  function convertCalendar(pfx, target, seq) {
    var cal = $("#" + pfx + "-cal");
    var source = target === "lunar" ? "solar" : "lunar";
    var year, month, day;
    if (source === "solar") {
      var v = ($("#" + pfx + "-date").value || "").split("-");
      year = +v[0]; month = +v[1]; day = +v[2];
    } else {
      year = +$("#" + pfx + "-ly").value; month = +$("#" + pfx + "-lm").value; day = +$("#" + pfx + "-ld").value;
    }
    if (!year || !month || !day) { warn("calendar.convert", "源日期不完整"); return; }
    fetch("/api/calendar/convert?from=" + source + "&y=" + year + "&m=" + month + "&d=" + day)
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) {
        if (seq !== calSeq || segVal(cal) !== target) return;  // 竞态：仅最后一次点击胜出
        if (!d || !d.ok) throw new Error((d && d.error) || "换算失败");
        if (target === "lunar") birthSetLunar(pfx, d.year, d.month, d.day);
        else birthSetDate(pfx, d.year, d.month, d.day);
        refreshBirthBtn(pfx);
      })
      .catch(function (e) {
        warn("calendar.convert", e);
        if (seq !== calSeq) return;
        segSet(cal, source);  // 失败回滚 seg，字段不改写
        refreshBirthBtn(pfx);
        if (toast) toast("历法换算失败，已恢复原输入");
      });
  }
  // 绑定控件组行为；init = {mode, calendar, year, month, day, hour, minute, know_time, pillars}
  function birthFieldsBind(pfx, init) {
    var cal = (init && init.calendar) || "solar";
    $$("#" + pfx + "-cal button").forEach(function (b) {
      b.onclick = function () {
        var target = b.dataset.v;
        if (segVal($("#" + pfx + "-cal")) === target) return;
        // 先确认源日期存在，再切换并换算；初始化路径（下方 init 分支）不触发换算。
        var seq = ++calSeq;
        segSet($("#" + pfx + "-cal"), target);
        convertCalendar(pfx, target, seq);
      };
    });
    $("#" + pfx + "-datebtn").onclick = function () {
      if (segVal($("#" + pfx + "-cal")) === "lunar") openLunarPicker(pfx);
      else openDatePicker(pfx);
    };
    function applyTime() {
      var kt = $("#" + pfx + "-knowtime").checked;
      var t = $("#" + pfx + "-time"), l = $("#" + pfx + "-tlabel"), h = $("#" + pfx + "-kthint");
      if (t) t.style.display = kt ? "grid" : "none";
      if (l) l.style.display = kt ? "" : "none";
      if (h) h.style.display = kt ? "none" : "";
      // roomy 结构里标签与控件同属 .bf-field，整体隐藏才不会留下空标签位
      var wrap = $("#" + pfx + "-timewrap");
      if (wrap) wrap.style.display = kt ? "" : "none";
    }
    $("#" + pfx + "-knowtime").onchange = applyTime;
    function applyMode() {
      var modeEl = $("#" + pfx + "-mode");
      var v = modeEl ? (segVal(modeEl) || "date") : "date";  // simple 模式无切换器，固定日期
      var mdate = $("#" + pfx + "-mdate"), mbazi = $("#" + pfx + "-mbazi");
      if (mdate) mdate.style.display = v === "date" ? "" : "none";
      if (mbazi) mbazi.style.display = v === "bazi" ? "" : "none";
    }
    $$("#" + pfx + "-mode button").forEach(function (b) {
      b.onclick = function () { segSet($("#" + pfx + "-mode"), b.dataset.v); applyMode(); };
    });
    if (init) {
      if (init.mode && $("#" + pfx + "-mode")) segSet($("#" + pfx + "-mode"), init.mode);
      segSet($("#" + pfx + "-cal"), cal);
      if (init.year) {
        if (cal === "lunar") birthSetLunar(pfx, init.year, init.month, init.day);
        else birthSetDate(pfx, init.year, init.month, init.day);
      }
      if (init.pillars) {
        $("#" + pfx + "-py").value = init.pillars.year;
        $("#" + pfx + "-pm").value = init.pillars.month;
        $("#" + pfx + "-pd").value = init.pillars.day;
        $("#" + pfx + "-pt").value = init.pillars.time;
      }
      if (init.hour != null) $("#" + pfx + "-hour").value = String(init.hour);
      if (init.minute != null) $("#" + pfx + "-minute").value = String(init.minute);
      $("#" + pfx + "-knowtime").checked = init.know_time !== false;
    }
    refreshBirthBtn(pfx); applyTime(); applyMode();
  }
  // 收集控件组数值；日期方式 {mode:"date", calendar, year, month, day, hour, minute, know_time}
  // 八字方式 {mode:"bazi", pillar_year, pillar_month, pillar_day, pillar_time}
  function birthCollect(pfx) {
    var modeEl = $("#" + pfx + "-mode");
    var mode = modeEl ? (segVal(modeEl) || "date") : "date";
    if (mode === "bazi") {
      return { mode: "bazi",
        pillar_year: $("#" + pfx + "-py").value, pillar_month: $("#" + pfx + "-pm").value,
        pillar_day: $("#" + pfx + "-pd").value, pillar_time: $("#" + pfx + "-pt").value };
    }
    var cal = segVal($("#" + pfx + "-cal")) || "solar";
    var out = { mode: "date", calendar: cal };
    if (cal === "solar") {
      var d = $("#" + pfx + "-date").value.split("-");
      out.year = +d[0]; out.month = +d[1]; out.day = +d[2];
    } else {
      out.year = +$("#" + pfx + "-ly").value || 1990;
      out.month = +$("#" + pfx + "-lm").value || 1;
      out.day = +$("#" + pfx + "-ld").value || 1;
    }
    var kt = $("#" + pfx + "-knowtime").checked;
    out.know_time = kt;
    out.hour = kt ? (+$("#" + pfx + "-hour").value || 0) : 12;
    out.minute = kt ? (+$("#" + pfx + "-minute").value || 0) : 0;
    return out;
  }

  /* ---------------- 出生地三级联动（国家 / 省份 / 城市） ----------------
     数据源：中国全部省级行政区（含港澳台）+ 主要城市，另含常见国家/地区。
     每项 = [城市名, 纬度, 经度, 时区]；中国城市统一东八区。
     与出生日期时间一起构成档案共用的出生信息，供八字/占星等排盘。 */
  // 三级出生地数据：[名称, 纬度, 经度, UTC时区]。中国覆盖 34 个省级行政区的主要地级市。
  var GEO_DATA = {
    "中国": {
      "北京市": [["北京",39.9042,116.4074,8]],
      "天津市": [["天津",39.3434,117.3616,8]],
      "上海市": [["上海",31.2304,121.4737,8]],
      "重庆市": [["重庆",29.5630,106.5516,8]],
      "河北省": [["石家庄",38.0428,114.5149,8],["唐山",39.6305,118.1802,8],["秦皇岛",39.9354,119.6005,8],["邯郸",36.6256,114.5391,8],["邢台",37.0681,114.5048,8],["保定",38.8740,115.4646,8],["张家口",40.7688,114.8860,8],["承德",40.9515,117.9638,8],["沧州",38.3036,116.8388,8],["廊坊",39.5379,116.6836,8],["衡水",37.7391,115.6696,8]],
      "山西省": [["太原",37.8706,112.5489,8],["大同",40.0768,113.3001,8],["阳泉",37.8576,113.5801,8],["长治",36.1953,113.1164,8],["晋城",35.4906,112.8514,8],["朔州",39.3319,112.4327,8],["晋中",37.6870,112.7523,8],["运城",35.0263,111.0038,8],["忻州",38.4174,112.7343,8],["临汾",36.0880,111.5190,8],["吕梁",37.5185,111.1441,8]],
      "辽宁省": [["沈阳",41.8057,123.4315,8],["大连",38.9140,121.6147,8],["鞍山",41.1086,122.9944,8],["抚顺",41.8385,123.9560,8],["本溪",41.2974,123.7533,8],["丹东",40.1242,124.3640,8],["锦州",41.0953,121.1215,8],["营口",40.6715,122.2330,8],["阜新",42.0219,121.6694,8],["辽阳",41.2697,123.1704,8],["盘锦",41.1248,122.0706,8],["铁岭",42.2241,123.8394,8],["朝阳",41.5738,120.4512,8],["葫芦岛",40.7116,120.8275,8]],
      "吉林省": [["长春",43.8171,125.3235,8],["吉林",43.8379,126.5496,8],["四平",43.1658,124.3506,8],["辽源",42.9024,125.1444,8],["通化",41.7231,125.9400,8],["白山",41.9390,126.4243,8],["松原",45.1407,124.8250,8],["白城",45.6192,122.8406,8],["延吉",42.9048,129.5077,8]],
      "黑龙江省": [["哈尔滨",45.8038,126.5349,8],["齐齐哈尔",47.3543,123.9181,8],["鸡西",45.2950,130.9798,8],["鹤岗",47.2584,130.2823,8],["双鸭山",46.6370,131.1637,8],["大庆",46.5891,125.1143,8],["伊春",47.7276,128.8993,8],["佳木斯",46.8196,130.3613,8],["七台河",45.7687,130.8329,8],["牡丹江",44.5548,129.6386,8],["黑河",50.2450,127.5281,8],["绥化",46.6391,126.9823,8]],
      "江苏省": [["南京",32.0603,118.7969,8],["无锡",31.4912,120.3119,8],["徐州",34.2058,117.2847,8],["常州",31.8108,119.9736,8],["苏州",31.2989,120.5853,8],["南通",31.9802,120.8944,8],["连云港",34.5966,119.2217,8],["淮安",33.5979,119.0213,8],["盐城",33.3452,120.1625,8],["扬州",32.3936,119.4128,8],["镇江",32.1874,119.4254,8],["泰州",32.4558,119.9231,8],["宿迁",33.9631,118.2755,8]],
      "浙江省": [["杭州",30.2741,120.1551,8],["宁波",29.8683,121.5440,8],["温州",27.9938,120.6993,8],["嘉兴",30.7461,120.7554,8],["湖州",30.8932,120.0867,8],["绍兴",30.0304,120.5826,8],["金华",29.0792,119.6547,8],["衢州",28.9369,118.8557,8],["舟山",30.0183,122.1069,8],["台州",28.6560,121.4208,8],["丽水",28.4543,119.9211,8]],
      "安徽省": [["合肥",31.8206,117.2272,8],["芜湖",31.3529,118.4334,8],["蚌埠",32.9170,117.3898,8],["淮南",32.6255,117.0004,8],["马鞍山",31.6704,118.5073,8],["淮北",33.9524,116.7983,8],["铜陵",30.9451,117.8129,8],["安庆",30.5431,117.0518,8],["黄山",29.7176,118.3374,8],["滁州",32.3018,118.3169,8],["阜阳",32.8897,115.8180,8],["宿州",33.6461,116.9870,8],["六安",31.7537,116.5034,8],["亳州",33.8445,115.7785,8],["池州",30.6565,117.4911,8],["宣城",30.9456,118.7583,8]],
      "福建省": [["福州",26.0745,119.2965,8],["厦门",24.4798,118.0894,8],["莆田",25.4315,119.2408,8],["三明",26.2658,117.6124,8],["泉州",24.8742,118.6757,8],["漳州",24.5124,117.6477,8],["南平",26.6374,118.1799,8],["龙岩",25.0912,117.0287,8],["宁德",26.6597,119.5496,8]],
      "江西省": [["南昌",28.6829,115.8581,8],["景德镇",29.2713,117.1772,8],["萍乡",27.6210,113.8543,8],["九江",29.7127,116.0018,8],["新余",27.8175,114.9277,8],["鹰潭",28.2457,117.0322,8],["赣州",25.8315,114.9355,8],["吉安",27.1121,114.9928,8],["宜春",27.8113,114.3782,8],["抚州",27.9798,116.3578,8],["上饶",28.4545,117.9439,8]],
      "山东省": [["济南",36.6512,117.1201,8],["青岛",36.0671,120.3826,8],["淄博",36.8135,118.0551,8],["枣庄",34.8107,117.3182,8],["东营",37.4360,118.6737,8],["烟台",37.4636,121.4479,8],["潍坊",36.7070,119.1613,8],["济宁",35.4142,116.5871,8],["泰安",36.1953,117.0938,8],["威海",37.5139,122.1247,8],["日照",35.4155,119.5268,8],["临沂",35.1043,118.3564,8],["德州",37.4367,116.3590,8],["聊城",36.4545,115.9859,8],["滨州",37.3820,117.9690,8],["菏泽",35.2346,115.4809,8]],
      "河南省": [["郑州",34.7466,113.6254,8],["开封",34.7972,114.3116,8],["洛阳",34.6197,112.4540,8],["平顶山",33.7713,113.1929,8],["安阳",36.1039,114.3930,8],["鹤壁",35.7488,114.2934,8],["新乡",35.3027,113.9269,8],["焦作",35.2223,113.2424,8],["濮阳",35.7615,115.0273,8],["许昌",34.0357,113.8346,8],["漯河",33.5820,114.0261,8],["三门峡",34.7765,111.1941,8],["南阳",32.9906,112.5284,8],["商丘",34.4109,115.6506,8],["信阳",32.1470,114.0890,8],["周口",33.6294,114.6505,8],["驻马店",32.9795,114.0224,8]],
      "湖北省": [["武汉",30.5928,114.3055,8],["黄石",30.1998,115.0388,8],["十堰",32.6293,110.7982,8],["宜昌",30.6919,111.2865,8],["襄阳",32.0090,112.1224,8],["鄂州",30.3961,114.8906,8],["荆门",31.0357,112.1994,8],["孝感",30.9259,113.9136,8],["荆州",30.3350,112.2390,8],["黄冈",30.4476,114.8724,8],["咸宁",29.8680,114.3286,8],["随州",31.6901,113.3829,8],["恩施",30.2714,109.4825,8]],
      "湖南省": [["长沙",28.2282,112.9388,8],["株洲",27.8270,113.1339,8],["湘潭",27.8290,112.9414,8],["衡阳",26.8937,112.5715,8],["邵阳",27.2438,111.4693,8],["岳阳",29.3704,113.1290,8],["常德",29.0520,111.7048,8],["张家界",29.1324,110.4793,8],["益阳",28.5801,112.3558,8],["郴州",25.7758,113.0087,8],["永州",26.4234,111.6082,8],["怀化",27.5497,109.9787,8],["娄底",27.7005,112.0008,8],["湘西",28.3116,109.7395,8]],
      "广东省": [["广州",23.1291,113.2644,8],["韶关",24.8019,113.5945,8],["深圳",22.5431,114.0579,8],["珠海",22.2707,113.5767,8],["汕头",23.3541,116.6816,8],["佛山",23.0218,113.1214,8],["江门",22.5789,113.0944,8],["湛江",21.2707,110.3588,8],["茂名",21.6636,110.9193,8],["肇庆",23.0473,112.4692,8],["惠州",23.1116,114.4166,8],["梅州",24.2879,116.1228,8],["汕尾",22.7857,115.3758,8],["河源",23.7439,114.6970,8],["阳江",21.8578,111.9765,8],["清远",23.6824,113.0562,8],["东莞",23.0207,113.7518,8],["中山",22.5177,113.3926,8],["潮州",23.6564,116.6225,8],["揭阳",22.5277,116.3732,8],["云浮",22.9217,112.0260,8]],
      "广西壮族自治区": [["南宁",22.8170,108.3669,8],["柳州",24.3264,109.4287,8],["桂林",25.2736,110.2900,8],["梧州",23.4768,111.3079,8],["北海",21.4814,109.1200,8],["防城港",21.6146,108.3534,8],["钦州",21.9785,108.6243,8],["贵港",23.0959,109.6028,8],["玉林",22.6552,110.1800,8],["百色",23.9024,106.6149,8],["贺州",24.3966,111.5678,8],["河池",24.6904,108.0753,8],["来宾",23.7490,109.2307,8],["崇左",22.3763,107.3648,8]],
      "海南省": [["海口",20.0442,110.1999,8],["三亚",18.2528,109.5119,8],["三沙",16.8300,112.3400,8],["儋州",19.5215,109.5789,8]],
      "四川省": [["成都",30.5728,104.0668,8],["自贡",29.5658,104.7753,8],["攀枝花",26.5806,101.7186,8],["泸州",28.8700,105.4435,8],["德阳",31.1317,104.3978,8],["绵阳",31.4674,104.6796,8],["广元",32.4356,105.8431,8],["遂宁",30.5247,105.5926,8],["内江",29.5739,104.6801,8],["乐山",29.5564,103.7658,8],["南充",30.8343,106.0851,8],["眉山",30.0488,103.8500,8],["宜宾",28.7667,104.6417,8],["广安",30.4743,106.6333,8],["达州",31.2081,107.5015,8],["雅安",29.9806,103.0126,8],["巴中",31.8716,106.7534,8],["资阳",30.1223,104.6417,8]],
      "贵州省": [["贵阳",26.6470,106.6302,8],["六盘水",26.5930,104.8303,8],["遵义",27.7259,106.9270,8],["安顺",26.2549,105.9478,8],["毕节",27.3019,105.2897,8],["铜仁",27.7176,109.2020,8],["兴义",25.0881,104.8957,8],["凯里",26.5836,107.9687,8],["都匀",26.2584,107.5178,8]],
      "云南省": [["昆明",25.0389,102.7183,8],["曲靖",25.5012,103.7975,8],["玉溪",24.3505,102.5475,8],["保山",25.1115,99.1617,8],["昭通",27.5520,103.7176,8],["丽江",26.8721,100.2327,8],["普洱",22.7803,100.9785,8],["临沧",23.8869,100.0892,8],["楚雄",25.0466,101.5239,8],["个旧",23.3549,103.1532,8],["文山",23.3732,104.2440,8],["景洪",22.0036,100.7968,8],["大理",25.6065,100.2676,8],["芒市",24.4308,98.5845,8],["香格里拉",27.8250,99.7060,8]],
      "西藏自治区": [["拉萨",29.6520,91.1721,8],["日喀则",29.2677,88.8812,8],["昌都",31.1366,97.1770,8],["林芝",29.6465,94.3626,8],["山南",29.2390,91.7735,8],["那曲",31.4765,92.0600,8],["阿里",32.5000,80.1000,8]],
      "陕西省": [["西安",34.3416,108.9398,8],["铜川",34.8967,108.9446,8],["宝鸡",34.3616,107.2363,8],["咸阳",34.3297,108.7092,8],["渭南",34.5008,109.5108,8],["延安",36.5859,109.4809,8],["汉中",33.0676,107.0238,8],["榆林",38.2855,109.7347,8],["安康",32.6906,109.0290,8],["商洛",33.8736,109.9401,8]],
      "甘肃省": [["兰州",36.0611,103.8343,8],["嘉峪关",39.7715,98.2890,8],["金昌",38.5147,102.1876,8],["白银",36.5559,104.1393,8],["天水",34.5809,105.7249,8],["武威",37.9267,102.6411,8],["张掖",38.9253,100.4498,8],["平凉",35.5424,106.6655,8],["酒泉",39.7306,98.5120,8],["庆阳",35.7340,107.6384,8],["定西",35.5804,104.6260,8],["陇南",33.4010,104.9318,8],["临夏",35.6005,103.2121,8],["合作",34.9780,102.9127,8]],
      "青海省": [["西宁",36.6171,101.7782,8],["海东",36.5026,102.1041,8],["海北",36.8860,100.9000,8],["黄南",35.5180,102.0100,8],["海南州",36.2830,100.6200,8],["果洛",34.4800,99.9900,8],["玉树",33.0000,97.0100,8],["海西",37.3700,97.3700,8]],
      "宁夏回族自治区": [["银川",38.4872,106.2309,8],["石嘴山",39.0230,106.3820,8],["吴忠",37.9906,106.1990,8],["固原",36.0164,106.2414,8],["中卫",37.4579,105.1897,8]],
      "新疆维吾尔自治区": [["乌鲁木齐",43.8256,87.6168,8],["克拉玛依",45.5996,84.8893,8],["吐鲁番",42.9500,89.1900,8],["哈密",42.8330,93.5100,8],["昌吉",44.0100,87.3000,8],["博乐",44.9030,82.0740,8],["库尔勒",41.7250,86.1700,8],["阿克苏",41.1700,80.2600,8],["阿图什",39.7130,76.1680,8],["喀什",39.4704,75.9898,8],["和田",37.1120,79.9220,8],["伊宁",43.9220,81.3179,8],["塔城",46.7460,82.9850,8],["阿勒泰",47.8480,88.1390,8]],
      "内蒙古自治区": [["呼和浩特",40.8426,111.7492,8],["包头",40.6575,109.8403,8],["乌海",39.7020,106.7950,8],["赤峰",42.2580,118.9565,8],["通辽",43.6520,122.2430,8],["鄂尔多斯",39.8200,109.9900,8],["呼伦贝尔",49.2120,119.7660,8],["巴彦淖尔",40.7420,107.3870,8],["乌兰察布",40.9940,113.1330,8],["乌兰浩特",46.0580,122.0360,8],["锡林浩特",43.9330,116.0470,8],["阿拉善左旗",38.8300,105.6700,8]],
      "香港特别行政区": [["香港",22.3193,114.1694,8]],
      "澳门特别行政区": [["澳门",22.1987,113.5439,8]],
      "台湾省": [["台北",25.0330,121.5654,8],["新北",25.0110,121.4200,8],["桃园",24.9937,121.3011,8],["台中",24.1477,120.6736,8],["台南",23.0000,120.2000,8],["高雄",22.6273,120.3014,8],["基隆",25.1330,121.7400,8],["新竹",24.8039,120.9698,8],["嘉义",23.4800,120.4500,8]]
    },
    "新加坡": { "新加坡": [["新加坡",1.3521,103.8198,8]] },
    "日本": { "关东": [["东京",35.6895,139.6917,9],["横滨",35.4437,139.6380,9],["埼玉",35.8600,139.6500,9]], "关西": [["大阪",34.6937,135.5023,9],["京都",35.0116,135.7681,9],["神户",34.6901,135.1955,9]], "中部": [["名古屋",35.1815,136.9066,9]], "九州": [["福冈",33.5904,130.4017,9]], "北海道": [["札幌",43.0618,141.3545,9]] },
    "韩国": { "京畿道": [["首尔",37.5665,126.9780,9]], "庆尚南道": [["釜山",35.1796,129.0756,9]], "仁川": [["仁川",37.4563,126.7052,9]], "大邱": [["大邱",35.8714,128.6014,9]], "大田": [["大田",36.3504,127.3845,9]], "光州": [["光州",35.1595,126.8526,9]] },
    "马来西亚": { "雪兰莪": [["吉隆坡",3.1390,101.6869,8]], "槟城": [["槟城",5.4141,100.3288,8]], "柔佛": [["新山",1.4927,103.7414,8]], "马六甲": [["马六甲",2.1896,102.2501,8]] },
    "泰国": { "曼谷": [["曼谷",13.7563,100.5018,7]], "清迈": [["清迈",18.7883,98.9853,7]], "普吉": [["普吉",7.8804,98.3923,7]], "芭提雅": [["芭提雅",12.9236,100.8825,7]] },
    "越南": { "河内": [["河内",21.0278,105.8342,7]], "胡志明市": [["胡志明市",10.8231,106.6297,7]], "岘港": [["岘港",16.0680,108.2239,7]] },
    "美国": { "加利福尼亚州": [["洛杉矶",34.0522,-118.2437,-8],["旧金山",37.7749,-122.4194,-8],["圣迭戈",32.7157,-117.1611,-8],["圣何塞",37.3382,-121.8863,-8]], "纽约州": [["纽约",40.7128,-74.0060,-5],["布法罗",42.8864,-78.8784,-5]], "华盛顿州": [["西雅图",47.6062,-122.3321,-8]], "德克萨斯州": [["休斯顿",29.7604,-95.3698,-6],["达拉斯",32.7767,-96.7970,-6]], "伊利诺伊州": [["芝加哥",41.8781,-87.6298,-6]], "马萨诸塞州": [["波士顿",42.3601,-71.0589,-5]], "夏威夷州": [["檀香山",21.3069,-157.8583,-10]] },
    "加拿大": { "安大略省": [["多伦多",43.6532,-79.3832,-5],["渥太华",45.4215,-75.6972,-5]], "不列颠哥伦比亚省": [["温哥华",49.2827,-123.1207,-8]], "魁北克省": [["蒙特利尔",45.5017,-73.5673,-5]], "阿尔伯塔省": [["卡尔加里",51.0447,-114.0719,-7],["埃德蒙顿",53.5461,-113.4938,-7]] },
    "英国": { "英格兰": [["伦敦",51.5074,-0.1278,0],["曼彻斯特",53.4808,-2.2426,0],["伯明翰",52.4862,-1.8904,0]], "苏格兰": [["爱丁堡",55.9533,-3.1883,0],["格拉斯哥",55.8642,-4.2518,0]] },
    "澳大利亚": { "新南威尔士州": [["悉尼",-33.8688,151.2093,10]], "维多利亚州": [["墨尔本",-37.8136,144.9631,10]], "昆士兰州": [["布里斯班",-27.4698,153.0251,10]], "西澳大利亚州": [["珀斯",-31.9505,115.8605,8]], "南澳大利亚州": [["阿德莱德",-34.9285,138.6007,10]] },
    "法国": { "法兰西岛": [["巴黎",48.8566,2.3522,1]], "奥弗涅-罗讷-阿尔卑斯": [["里昂",45.7640,4.8357,1]], "普罗旺斯-阿尔卑斯-蓝色海岸": [["马赛",43.2965,5.3698,1]] },
    "德国": { "柏林": [["柏林",52.5200,13.4050,1]], "巴伐利亚": [["慕尼黑",48.1351,11.5820,1]], "北莱茵-威斯特法伦": [["科隆",50.9375,6.9603,1],["杜塞尔多夫",51.2277,6.7735,1]], "汉堡": [["汉堡",53.5511,9.9937,1]] },
    "新西兰": { "奥克兰": [["奥克兰",-36.8485,174.7633,12]], "惠灵顿": [["惠灵顿",-41.2865,174.7762,12]] }
  };
  function placeFieldsHTML(pfx, opts) {
    opts = opts || {};
    return '<div class="place-fields" id="' + pfx + '-place">' +
      '<div class="pl-grid">' +
        '<div class="pl-col"><label class="bf-lab">国家 / 地区</label><select class="ti" id="' + pfx + '-country"></select></div>' +
        '<div class="pl-col"><label class="bf-lab">省 / 州</label><select class="ti" id="' + pfx + '-province"></select></div>' +
        '<div class="pl-col"><label class="bf-lab">城市</label><select class="ti" id="' + pfx + '-city"></select></div>' +
      '</div>' +
      '<input type="hidden" id="' + pfx + '-lat" /><input type="hidden" id="' + pfx + '-lon" /><input type="hidden" id="' + pfx + '-tz" />' +
      '<p class="p-note pl-hint">' + esc(opts.hint || "出生地决定占星的上升与宫位；列表未含的城市可选邻近城市或手动调整经纬度。") + '</p>' +
    '</div>';
  }
  // 绑定三级联动；init = {country, province, city, lat, lon, tz}
  function placeFieldsBind(pfx, init) {
    init = init || {};
    var cEl = $("#" + pfx + "-country"), pEl = $("#" + pfx + "-province"), ctyEl = $("#" + pfx + "-city");
    function fillProvinces(keep) {
      var provs = GEO_DATA[cEl.value] || {};
      var keys = Object.keys(provs);
      pEl.innerHTML = keys.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + '</option>'; }).join("");
      if (keep && provs[keep]) pEl.value = keep;
      fillCities(init && init.city);
    }
    function fillCities(keep) {
      var cities = (GEO_DATA[cEl.value] || {})[pEl.value] || [];
      ctyEl.innerHTML = cities.map(function (c) { return '<option value="' + esc(c[0]) + '" data-lat="' + c[1] + '" data-lon="' + c[2] + '" data-tz="' + c[3] + '">' + esc(c[0]) + '</option>'; }).join("");
      var chosen = keep && ctyEl.querySelector('option[value="' + String(keep).replace(/"/g, '\\"') + '"]');
      if (chosen) ctyEl.value = keep;
      applyGeo();
    }
    function applyGeo() {
      var o = ctyEl.options[ctyEl.selectedIndex];
      $("#" + pfx + "-lat").value = o ? (o.dataset.lat || "") : "";
      $("#" + pfx + "-lon").value = o ? (o.dataset.lon || "") : "";
      $("#" + pfx + "-tz").value = o ? (o.dataset.tz || 8) : 8;
    }
    cEl.innerHTML = Object.keys(GEO_DATA).map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + '</option>'; }).join("");
    cEl.onchange = function () { init = null; fillProvinces(); };
    pEl.onchange = function () { init = null; fillCities(); };
    ctyEl.onchange = applyGeo;
    // 回填档案：优先按名称精确匹配三级；匹配不到但有经纬度时，补一个"自定义"城市项
    var country = init.country || "中国";
    var prov = init.province || "", city = init.city || "";
    if (!GEO_DATA[country]) country = "中国";
    cEl.value = country;
    var provs = GEO_DATA[country] || {};
    if (!provs[prov]) prov = Object.keys(provs)[0] || "";
    pEl.innerHTML = Object.keys(provs).map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + '</option>'; }).join("");
    pEl.value = prov;
    var cities = provs[prov] || [];
    var found = cities.some(function (c) { return c[0] === city; });
    if (city && !found && init.lat != null && init.lon != null) {
      cities = cities.slice();
      cities.push([city, init.lat, init.lon, init.tz != null ? init.tz : 8]);
    }
    ctyEl.innerHTML = cities.map(function (c) { return '<option value="' + esc(c[0]) + '" data-lat="' + c[1] + '" data-lon="' + c[2] + '" data-tz="' + c[3] + '">' + esc(c[0]) + '</option>'; }).join("");
    if (city && ctyEl.querySelector('option[value="' + String(city).replace(/"/g, '\\"') + '"]')) ctyEl.value = city;
    if ((!city || !found) && init.lat != null && init.lon != null && city) {
      ctyEl.value = city; // 自定义项已追加
    }
    applyGeo();
  }
  function placeCollect(pfx) {
    var co = $("#" + pfx + "-country").value;
    var pr = $("#" + pfx + "-province").value;
    var city = $("#" + pfx + "-city").value;
    var lat = $("#" + pfx + "-lat").value, lon = $("#" + pfx + "-lon").value, tz = $("#" + pfx + "-tz").value || 8;
    return { country: co, province: pr, city: city, place: (co === "中国" ? pr.replace(/(省|市|自治区|特别行政区)$/, "") : co) + (city ? "·" + city : ""),
             lat: lat === "" ? null : +lat, lon: lon === "" ? null : +lon, tz: +tz };
  }

  /* ---------------- 双人表单共用组件（八字合婚 / 紫微合婚 / 双人择日复用） ----------------
     两人并列、字段完全一致：姓名 + 性别 + 出生信息 + 出生地 + 导入本人信息。
     不默认带入档案；登录用户点「导入本人信息」才把档案填入当前这一方。 */
  function pairPersonHTML(pfx, side, label) {
    return '<div class="mrg-person">' +
      '<div class="mrg-ph"><span>' + esc(label) + '</span>' +
        (S.profile ? '<button type="button" class="mrg-import" data-import="' + pfx + '">导入本人信息</button>' : '') +
      '</div>' +
      '<div class="tf-grid">' +
        '<div class="tf-field"><label>姓名</label><input class="ti" id="' + pfx + '-name" placeholder="如：' + esc(side) + '方" /></div>' +
        '<div class="tf-field"><label>性别</label><select class="ti" id="' + pfx + '-gender">' +
          '<option' + (side === "男" ? " selected" : "") + '>男</option>' +
          '<option' + (side === "女" ? " selected" : "") + '>女</option></select></div>' +
      '</div>' +
      birthFieldsHTML(pfx, { title: "出生信息", noBazi: true, roomy: true }) +
      placeFieldsHTML(pfx, { hint: "出生地用于真太阳时校正，未收录城市可选邻近城市。" }) +
    '</div>';
  }
  function pairFormHTML(pfxA, pfxB, note) {
    return '<div class="mrg-pair">' + pairPersonHTML(pfxA, "男", "男方信息") +
      pairPersonHTML(pfxB, "女", "女方信息") + '</div>' +
      (note ? '<p class="p-note mrg-pair-note">' + esc(note) + '</p>' : '');
  }
  function pairFormBind(pfxA, pfxB) {
    [pfxA, pfxB].forEach(function (p) { birthFieldsBind(p); placeFieldsBind(p); });
    $$(".mrg-import[data-import]").forEach(function (btn) {
      btn.onclick = function () {
        if (!S.profile) { if (typeof Portal.hooks.requireLogin !== "function") throw new Error("登录门禁未配置"); Portal.hooks.requireLogin(); return; }
        var pfx = btn.getAttribute("data-import");
        Portal.api.profileRequest(stageEl(), "profile:pair-import")
          .then(function (d) {
            if (!d) return;
            var b = d.ok && d.profile && d.profile.birth;
            if (!b || !(b.year || b.date)) { toast("档案中还没有完整出生信息，请先到个人中心补全"); return; }
            var seg = String(b.date || "").split("-");
            birthFieldsBind(pfx, { calendar: b.calendar || "solar",
              year: b.year || +seg[0], month: b.month || +seg[1], day: b.day || +seg[2],
              hour: b.hour != null ? b.hour : 12, minute: b.minute != null ? b.minute : 0,
              know_time: b.know_time !== false });
            placeFieldsBind(pfx, b);
            var nameEl = $("#" + pfx + "-name"), genderEl = $("#" + pfx + "-gender");
            if (nameEl && S.profile.name) nameEl.value = S.profile.name;
            if (genderEl) genderEl.value = (b.gender === "female" ? "女" : b.gender === "male" ? "男" : (b.gender || genderEl.value));
            toast("已导入本人信息，可继续修改");
          }).catch(function () { toast("读取档案失败，请重试"); });
      };
    });
  }
  function pairCollect(pfx, label, errSel) {
    var b = birthCollect(pfx);
    var err = $(errSel);
    if (b.mode === "bazi") { if (err) err.textContent = "请使用日期方式填写" + label + "的出生信息"; return null; }
    if (!b.year || !b.month || !b.day) { if (err) err.textContent = "请完整填写" + label + "的出生日期"; return null; }
    var pl = placeCollect(pfx);
    ["country", "province", "city", "place", "lat", "lon", "tz"].forEach(function (k) { b[k] = pl[k]; });
    return b;
  }
  function pairFormParams(pfxA, pfxB, errSel, opts) {
    var err = $(errSel);
    if (err) err.textContent = "";
    var a = pairCollect(pfxA, "男方", errSel);
    if (!a) return null;
    var b = pairCollect(pfxB, "女方", errSel);
    if (!b) return null;
    var out = [];
    // bothPlaces：占星合盘双方都要出生地（宫位按各自出生地算）；八字/紫微合婚只需男方的一组。
    var bothPlaces = !!(opts && opts.bothPlaces);
    function put(p, prefix, pfx) {
      var gender = $("#" + pfx + "-gender").value;
      var name = ($("#" + pfx + "-name").value || "").trim();
      out.push(prefix + "year=" + p.year, prefix + "month=" + p.month, prefix + "day=" + p.day,
        prefix + "hour=" + p.hour, prefix + "minute=" + p.minute, prefix + "calendar=" + p.calendar,
        prefix + "gender=" + encodeURIComponent(gender), prefix + "name=" + encodeURIComponent(name));
      if (!prefix || bothPlaces) {
        ["country", "province", "city", "place", "lat", "lon", "tz"].forEach(function (k) {
          if (p[k] !== null && p[k] !== undefined && p[k] !== "") out.push(prefix + k + "=" + encodeURIComponent(p[k]));
        });
      }
    }
    put(a, "", pfxA);
    put(b, "p2_", pfxB);
    // v116：把表单里这双方的信息存为 Person 快照，供对话对象导入（合婚/双人择日）。
    // 与查询串同源，避免「AI 读的年份 ≠ 用户填的年份」这类脱节。
    if (typeof pairPartner !== "function") throw new Error("Partner 注入未配置：双人表单不能生成 Reading");
    pairPartner({
      role: "partner",
      name: ($("#" + pfxB + "-name").value || "").trim(),
      gender: $("#" + pfxB + "-gender").value,
      birth: b
    });
    return out.join("&");
  }

  /* ---------------- 「选择日期」弹窗（年月下拉 + 周一起始月历网格） ---------------- */
  var DP_CN_M = ["一月","二月","三月","四月","五月","六月","七月","八月","九月","十月","十一月","十二月"];
  var dpEl = null, dpPfx = null, dpY = 0, dpM = 1, dpOnPick = null, dpPickVal = "";
  function dpSync() {
    $("#dp-y", dpEl).value = String(dpY);
    $("#dp-m", dpEl).value = String(dpM);
  }
  function dpRender() {
    $("#dp-cap", dpEl).textContent = DP_CN_M[dpM - 1] + " " + dpY;
    var lead = (new Date(dpY, dpM - 1, 1).getDay() + 6) % 7;   // 周一起始
    var dim = new Date(dpY, dpM, 0).getDate();
    var prevDim = new Date(dpY, dpM - 1, 0).getDate();
    var total = Math.ceil((lead + dim) / 7) * 7;
    var sel = dpOnPick ? String(dpPickVal || "").split("-").map(Number)
                       : (($("#" + dpPfx + "-date") || { value: "" }).value || "").split("-").map(Number);
    var td = new Date();
    var html = "";
    for (var i = 0; i < total; i++) {
      var dnum, mm, yy, cls = "dp-cell";
      if (i < lead) { dnum = prevDim - lead + 1 + i; mm = dpM - 1; yy = dpY; cls += " dim"; if (mm < 1) { mm = 12; yy--; } }
      else if (i >= lead + dim) { dnum = i - lead - dim + 1; mm = dpM + 1; yy = dpY; cls += " dim"; if (mm > 12) { mm = 1; yy++; } }
      else { dnum = i - lead + 1; mm = dpM; yy = dpY; }
      if (sel.length === 3 && sel[0] === yy && sel[1] === mm && sel[2] === dnum) cls += " sel";
      else if (yy === td.getFullYear() && mm === td.getMonth() + 1 && dnum === td.getDate()) cls += " today";
      html += '<div class="' + cls + '" data-y="' + yy + '" data-m="' + mm + '" data-d="' + dnum + '">' + dnum + '</div>';
    }
    $("#dp-grid", dpEl).innerHTML = html;
  }
  function dpEnsure() {
    if (dpEl) return;
    dpEl = document.createElement("div");
    dpEl.className = "dp-mask hidden";
    dpEl.innerHTML =
      '<div class="dp-modal">' +
        '<div class="dp-head"><b>选择日期</b><button type="button" class="dp-x">✕</button></div>' +
        '<div class="dp-ym"><select class="ti" id="dp-y"></select><select class="ti" id="dp-m">' +
          DP_CN_M.map(function (t, i) { return '<option value="' + (i + 1) + '">' + t + '</option>'; }).join("") +
        '</select></div>' +
        '<div class="dp-card">' +
          '<div class="dp-title"><button type="button" class="dp-nav" id="dp-prev">‹</button><b id="dp-cap"></b><button type="button" class="dp-nav" id="dp-next">›</button></div>' +
          '<div class="dp-wk">' + ["一","二","三","四","五","六","日"].map(function (t) { return "<span>" + t + "</span>"; }).join("") + '</div>' +
          '<div class="dp-grid" id="dp-grid"></div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(dpEl);
    var years = "";
    for (var y = 1901; y <= 2099; y++) years += '<option value="' + y + '">' + y + '年</option>';
    $("#dp-y", dpEl).innerHTML = years;
    $("#dp-y", dpEl).onchange = function () { dpY = +this.value; dpRender(); };
    $("#dp-m", dpEl).onchange = function () { dpM = +this.value; dpRender(); };
    $("#dp-prev", dpEl).onclick = function () { dpM--; if (dpM < 1) { dpM = 12; dpY--; } dpSync(); dpRender(); };
    $("#dp-next", dpEl).onclick = function () { dpM++; if (dpM > 12) { dpM = 1; dpY++; } dpSync(); dpRender(); };
    $(".dp-x", dpEl).onclick = dpClose;
    dpEl.addEventListener("mousedown", function (e) { if (e.target === dpEl) dpClose(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") dpClose(); });
    $("#dp-grid", dpEl).addEventListener("click", function (e) {
      var c = e.target.closest(".dp-cell");
      if (!c) return;
      if (dpOnPick) {
        dpOnPick(+c.dataset.y, +c.dataset.m, +c.dataset.d);
      } else {
        birthSetDate(dpPfx, +c.dataset.y, +c.dataset.m, +c.dataset.d);
      }
      dpClose();
    });
  }
  function openDatePicker(pfx) {
    dpEnsure();
    dpPfx = pfx; dpOnPick = null;
    var v = ($("#" + pfx + "-date").value || "").split("-");
    var td = new Date();
    dpY = +v[0] || td.getFullYear();
    dpM = +v[1] || td.getMonth() + 1;
    dpSync(); dpRender();
    dpEl.classList.remove("hidden");
  }
  // 通用「选日期」弹窗（个人中心按日期查找）：复用出生日期同款日历，选完回调，不写入任何出生字段
  function openDateLookup(initial, onPick) {
    dpEnsure();
    dpOnPick = onPick;
    dpPickVal = initial || "";
    var v = dpPickVal.split("-");
    var td = new Date();
    dpY = +v[0] || td.getFullYear();
    dpM = +v[1] || td.getMonth() + 1;
    dpSync(); dpRender();
    dpEl.classList.remove("hidden");
  }
  function dpClose() { if (dpEl) dpEl.classList.add("hidden"); dpOnPick = null; }

  /* ================= 统一「日期时间选择」组件（架构约定 · 所有需选公历时刻的功能共用） =================
     契约：任何“选一个公历日期 + 时分”的场景（出生资料、梅花指定起卦时刻、择日参照等）
     必须复用本组件与同一个日历弹窗 openDateLookup，禁止再各自造原生 <input type="datetime-local">。
     出生资料 birthFieldsHTML 是本组件在「出生」语境的扩展（额外含农历/八字输入/know_time 开关）。
       dateTimeHTML(pfx, opts)    渲染「日期按钮 + 时/分下拉」，视觉复用 .bf-datebtn / .bf-time
       dateTimeBind(pfx, init)    绑定行为；日期按钮走 openDateLookup 回调回填，不写任何出生字段
       dateTimeCollect(pfx)       {year,month,day,hour,minute,when(ISO)}
     新增功能需要选时刻时，直接调用这三个函数即可，无需再实现日历。 */
  function dateTimeHTML(pfx, opts) {
    opts = opts || {};
    var hours = "", mins = "";
    for (var h = 0; h < 24; h++) hours += '<option value="' + h + '">' + h + '时</option>';
    for (var m = 0; m < 60; m++) mins += '<option value="' + m + '">' + m + '分</option>';
    return '<div class="dt-field">' +
      '<div class="bf-grid" style="grid-template-columns:minmax(0,1.1fr) minmax(0,1fr)">' +
        '<div><label class="bf-lab">' + (opts.dateLabel || "日期") + '</label>' +
          '<button type="button" class="bf-datebtn" id="' + pfx + '-dtbtn"><span id="' + pfx + '-dtbtn-t">选择日期</span><i>' + CAL_ICON + '</i></button>' +
          '<input type="hidden" id="' + pfx + '-date" /></div>' +
        '<div><label class="bf-lab">' + (opts.timeLabel || "时间") + '</label>' +
          '<div class="bf-time" id="' + pfx + '-dttime"><select class="ti" id="' + pfx + '-hour">' + hours + '</select>' +
          '<select class="ti" id="' + pfx + '-minute">' + mins + '</select></div></div>' +
      '</div></div>';
  }
  function dateTimeSet(pfx, y, m, d) {
    $("#" + pfx + "-date").value = y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    var t = $("#" + pfx + "-dtbtn-t");
    if (t) t.textContent = y + "年" + m + "月" + d + "日";
  }
  function dateTimeBind(pfx, init) {
    var d = init || {};
    if (d.year && d.month && d.day) dateTimeSet(pfx, d.year, d.month, d.day);
    if (d.hour != null) $("#" + pfx + "-hour").value = String(d.hour);
    if (d.minute != null) $("#" + pfx + "-minute").value = String(d.minute);
    $("#" + pfx + "-dtbtn").onclick = function () {
      var v = ($("#" + pfx + "-date").value || "").split("-");
      var initial = v.length === 3 ? v.join("-") : "";
      openDateLookup(initial, function (yy, mm, dd) { dateTimeSet(pfx, yy, mm, dd); });
    };
  }
  function dateTimeCollect(pfx) {
    var v = ($("#" + pfx + "-date").value || "").split("-");
    var y = +v[0], m = +v[1], d = +v[2];
    var h = +$("#" + pfx + "-hour").value || 0, mi = +$("#" + pfx + "-minute").value || 0;
    return { year: y, month: m, day: d, hour: h, minute: mi,
      when: y ? (y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0") +
        " " + String(h).padStart(2, "0") + ":" + String(mi).padStart(2, "0")) : "" };
  }

  /* ---------------- 「选择农历日期」弹窗（年份/月份/日期 三下拉 + 确认） ---------------- */
  var lpEl = null, lpPfx = null;
  function openLunarPicker(pfx) {
    if (!lpEl) {
      lpEl = document.createElement("div");
      lpEl.className = "dp-mask hidden";
      var yOpts = "";
      for (var y = 1901; y <= 2099; y++) yOpts += '<option value="' + y + '">' + y + '年</option>';
      var mOpts = LN_MONTHS.map(function (t, i) { return '<option value="' + (i + 1) + '">' + t + '</option>'; }).join("");
      var dOpts = LN_DAYS.map(function (t, i) { return '<option value="' + (i + 1) + '">' + t + '</option>'; }).join("");
      lpEl.innerHTML =
        '<div class="dp-modal">' +
          '<div class="dp-head"><b>选择农历日期</b><button type="button" class="dp-x">✕</button></div>' +
          '<div class="lp-grid">' +
            '<div class="lp-f"><label>年份</label><select class="ti" id="lp-y">' + yOpts + '</select></div>' +
            '<div class="lp-f"><label>月份</label><select class="ti" id="lp-m">' + mOpts + '</select></div>' +
            '<div class="lp-f"><label>日期</label><select class="ti" id="lp-d">' + dOpts + '</select></div>' +
          '</div>' +
          '<div class="lp-foot"><button type="button" class="dp-ok" id="lp-ok">确认</button></div>' +
        '</div>';
      document.body.appendChild(lpEl);
      $(".dp-x", lpEl).onclick = lpClose;
      lpEl.addEventListener("mousedown", function (e) { if (e.target === lpEl) lpClose(); });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape") lpClose(); });
      $("#lp-ok", lpEl).onclick = function () {
        birthSetLunar(lpPfx, +$("#lp-y", lpEl).value, +$("#lp-m", lpEl).value, +$("#lp-d", lpEl).value);
        lpClose();
      };
    }
    lpPfx = pfx;
    $("#lp-y", lpEl).value = $("#" + pfx + "-ly").value || "1990";
    $("#lp-m", lpEl).value = $("#" + pfx + "-lm").value || "1";
    $("#lp-d", lpEl).value = $("#" + pfx + "-ld").value || "1";
    lpEl.classList.remove("hidden");
  }
  function lpClose() { if (lpEl) lpEl.classList.add("hidden"); }

  function segSet(seg, v) { $$("button", seg).forEach(function (b) { b.classList.toggle("on", b.dataset.v === v); }); }

  /* ================= 梅花易数 ================= */
  // 八字日期部分查询串：日期方式带 calendar/year/...；八字方式带四柱干支
  function baziQS(p) {
    if (p.mode === "bazi")
      return "pillar_year=" + encodeURIComponent(p.pillar_year) + "&pillar_month=" + encodeURIComponent(p.pillar_month) +
        "&pillar_day=" + encodeURIComponent(p.pillar_day) + "&pillar_time=" + encodeURIComponent(p.pillar_time);
    return "calendar=" + p.calendar + "&year=" + p.year + "&month=" + p.month + "&day=" + p.day +
      "&hour=" + p.hour + "&minute=" + p.minute;
  }

  Portal.forms = {
    configure: configure, baziQS: baziQS,
    CAL_ICON: CAL_ICON,
    segBind: segBind, segVal: segVal, segSet: segSet,
    birthFieldsHTML: birthFieldsHTML, birthFieldsBind: birthFieldsBind, birthCollect: birthCollect,
    refreshBirthBtn: refreshBirthBtn, birthSetDate: birthSetDate, birthSetLunar: birthSetLunar,
    convertCalendar: convertCalendar,
    placeFieldsHTML: placeFieldsHTML, placeFieldsBind: placeFieldsBind, placeCollect: placeCollect,
    pairFormHTML: pairFormHTML, pairFormBind: pairFormBind, pairFormParams: pairFormParams,
    openDateLookup: openDateLookup, dateTimeHTML: dateTimeHTML,
    dateTimeBind: dateTimeBind, dateTimeCollect: dateTimeCollect
  };
})();
