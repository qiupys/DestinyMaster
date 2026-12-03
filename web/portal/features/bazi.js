/* 八字页面与十神/神煞只读分析投影。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.board || !Portal.stage || !Portal.storage || !Portal.reading ||
      !Portal.snapshot || !Portal.hooks || !Portal.api || !Portal.forms ||
      !Portal.account || !Portal.features) {
    throw new Error("portal 基础模块未加载完整：bazi.js 无法初始化");
  }
  if (Portal.features.bazi) throw new Error("bazi 重复注册");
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

  /* ================= 八字排盘 ================= */
  /* 八字「十神分析 / 神煞分析」投影（v130）：纯函数，从 Board.data 渲染，
     当前盘面与历史归档共用同一份——盘面数据来自后端确定性计算，前端不做命理推断。 */
  function bzAnalysisHTML(boardData) {
    var pillarNames = ["年柱", "月柱", "日柱", "时柱"], keys = ["year", "month", "day", "hour"];
    var detail = boardData.ten_god_detail || {}, byPillar = boardData.shensha_by_pillar || {};
    // 十神分析：逐柱列出天干十神（主气）+ 藏干十神，各带释义。
    var godCols = keys.map(function (key) {
      var cell = detail[key] || {};
      var hidden = (cell.hidden || []).map(function (h) {
        return '<span class="bz-god"><b>' + esc(h.shi_shen) + '</b>' +
          (h.desc ? '<i>' + esc(h.desc) + '</i>' : '') + '</span>';
      }).join("");
      return '<div class="bz-god-col"><div class="bz-god-h"><b>' + pillarNames[keys.indexOf(key)] + '</b>' +
        '<span>' + esc(cell.gan || "") + '</span></div>' +
        '<span class="bz-god main"><b>' + esc(cell.main || "—") + '</b>' +
        (cell.main_desc ? '<i>' + esc(cell.main_desc) + '</i>' : '') + '</span>' +
        hidden + '</div>';
    }).join("");
    var godCard = '<div class="p-card bz-analysis"><div class="bz-sec-h">十神分析<span>四柱天干与藏干的十神关系</span></div>' +
      '<div class="bz-god-grid">' + godCols + '</div>' +
      '<p class="p-note bz-analysis-note">十神描述的是日主与其余各字的生克关系，不同柱位对应不同人生阶段：年柱主早年与长辈，月柱主成长与父母，日柱主自我与配偶，时柱主晚年与子嗣；它们共同构成性格底色与人生面向。</p>' +
      '</div>';
    // 神煞分析：逐柱列出命中所带神煞，带吉凶角标与释义。
    var toneClass = { "吉": "good", "凶": "bad", "中": "mid" };
    var shaCols = keys.map(function (key) {
      var list = byPillar[key] || [];
      var items = list.length ? list.map(function (s) {
        return '<span class="bz-sha"><b>' + esc(s.name) + '</b>' +
          '<em class="' + (toneClass[s.tone] || "mid") + '">' + esc(s.tone) + '</em>' +
          (s.desc ? '<i>' + esc(s.desc) + '</i>' : '') + '</span>';
      }).join("") : '<span class="p-note">本柱未见常用神煞</span>';
      return '<div class="bz-sha-col"><div class="bz-sha-h">' + pillarNames[keys.indexOf(key)] +
        '<span>' + (list.length ? "共 " + list.length + " 项" : "—") + '</span></div>' + items + '</div>';
    }).join("");
    var shaCard = '<div class="p-card bz-analysis"><div class="bz-sec-h">神煞分析<span>神煞仅作辅助参考，不宜单独据以言吉凶</span></div>' +
      '<div class="bz-sha-grid">' + shaCols + '</div></div>';
    return godCard + shaCard;
  }

  function renderBazi() {
    S.bzFromProfile = false;
    stageEl().innerHTML =
      toolHero("八字排盘", "八字以四柱定命局，以大运流年观其变化；AI 提供解读与连续问答。") +
      '<div class="tool-card" id="bz-form-card"><div class="tool-form" id="bazi-form">' +
        '<div class="tf-group"><div class="tf-gt">基本信息</div>' +
          '<div class="tf-grid">' +
            '<div class="tf-field"><label>性别</label><select class="ti" id="bz-gender"><option>男</option><option>女</option></select></div>' +
          '</div>' +
        '</div>' +
        '<div class="tf-group">' + birthFieldsHTML("bz", { title: "时间信息" }) + '</div>' +
        // 出生地与占星/注册共用同一套三级联动控件；必填，仅收集入档，不做真太阳时校正。
        placeFieldsHTML("bz", { hint: "出生地用于统一档案资料；列表未含的城市可选邻近城市。" }) +
        '<button class="tool-submit" id="bz-calc">开始计算八字</button>' +
        '<div class="p-err" id="bz-err"></div>' +
      '</div></div>' +
      '<div id="bz-result"></div>' +
      aboutDetails("关于八字排盘", [
        '<b>四柱</b>：年、月、日、时各一柱，每柱一天干一地支，共八字。日柱天干为「日主」，代表命主自身。',
        '<b>十神</b>：以日主与其他天干的生克关系定正官、七杀、正印、比肩、食神、正财等，描述不同的人生力量。',
        '<b>纳音</b>：六十甲子配五行之音，如「沙中金」「杨柳木」，辅助判断气质与格局。',
        '<b>大运</b>：十年一运，依性别与年干阴阳顺逆排布，提示不同阶段的整体趋势。'
      ], "年柱以立春为界、月柱以节气为界；全部字段由程序确定性计算，同一出生信息永远得到同一盘面。登录后可直接带入档案里的出生资料。");

    birthFieldsBind("bz");
    placeFieldsBind("bz");
    var params = function () {
      var b = birthCollect("bz");
      b.gender = $("#bz-gender").value;
      // 出生地与占星/注册统一为三级联动：收集为身份字段并入 dedupe key，仅入档不校正排盘。
      var pl = placeCollect("bz");
      ["country", "province", "city", "place", "lat", "lon", "tz"].forEach(function (k) { b[k] = pl[k]; });
      b.birth_place = pl.place;
      return b;
    };
    var lastQS = "";   // 本次排盘的出生参数，供下方提问复用
    var autoCalcFlag = false;   // 自动带入排盘时不滚动，避免一进页面就跳过标题与表单
    $("#bz-calc").onclick = function () {
      var isAuto = autoCalcFlag; autoCalcFlag = false;
      var p = params();
      // 出生地必填：三级联动默认选中「中国·北京」，但显式校验经纬度，避免空值进入档案。
      if (!p.city || p.lat == null || p.lon == null) {
        $("#bz-err").textContent = "请选择出生地点"; return;
      }
      var qs = baziQS(p) +
        "&gender=" + encodeURIComponent(p.gender) + "&birth_place=" + encodeURIComponent(p.birth_place) +
        "&country=" + encodeURIComponent(p.country) + "&province=" + encodeURIComponent(p.province) +
        "&city=" + encodeURIComponent(p.city) + "&place=" + encodeURIComponent(p.place) +
        "&lat=" + p.lat + "&lon=" + p.lon + "&tz=" + p.tz;
      // 用户主动改过出生信息 → 排盘成功后写回档案（档案是全站唯一数据源）
      var saveBirth = S.bzSaveBirth && S.profile;
      if (saveBirth) qs += "&save=1" + authParam();
      lastQS = qs;
      // 登录态且非写回：命中缓存直接用缓存数据渲染，不重复请求排盘（档案变更会清缓存）
      var cacheKey = qs.replace(/&save=1.*$/, "");
      var cached = (S.profile && !saveBirth) ? chartCacheGet("bazi") : null;
      var calcTicket = requestGate.begin("bazi:calc", stageEl());
      var fetchJson = (cached && cached.key === cacheKey && cached.uid === S.profile.id && cached.data)
        ? (function () { return Promise.resolve(cached.data); })
        : (function () { return fetch("/api/bazi/calc?" + qs).then(function (r) { return r.json(); }); });
      fetchJson().then(function (d) {
        if (!requestGate.isCurrent(calcTicket)) return;
        if (!d.ok) { $("#bz-err").textContent = d.error || "排盘失败"; return; }
        if (S.profile && !saveBirth) chartCacheSet("bazi", { key: cacheKey, uid: S.profile.id, data: d });
        if (d.birth_saved) {
          S.bzSaveBirth = false;
          toast("出生信息已同步到个人档案，其它功能将使用新信息");
          // 档案变了：清掉各功能的本地命盘缓存，避免旧盘继续被复用
          profileBirthChanged();
        }
        var note = d.pillar_lookup ?
          '<p class="p-note" style="margin:0 0 12px">已按四柱反查出生时间：公历 ' + d.pillar_lookup.year + '年' +
          d.pillar_lookup.month + '月' + d.pillar_lookup.day + '日 ' + d.pillar_lookup.hour + '时' +
          (d.pillar_lookup.multiple ? '（同一八字可对应多个日期，取最早）' : '') + '。</p>' : "";
        var kv = '<div class="p-kv bz-kv">' + ["year","month","day","hour"].map(function (k, i) {
          var lbl = ["年柱","月柱","日柱","时柱"][i];
          var hg = ((d.ten_god_zhi || {})[k] || []).map(function (x) { return x.gan + x.shi_shen; }).join("·");
          return '<div class="p-kv-item"><div class="k">' + lbl + ' · ' + d.ten_gods[k] + '</div><div class="v">' + d.pillars[k] + '</div>' +
            '<div class="k" style="margin-top:4px">' + d.nayin[k] + '</div>' +
            (hg ? '<div class="k bz-hg">藏干 ' + hg + '</div>' : '') + '</div>';
        }).join("") + '</div>';

        // 五行分布（条形长度按本盘最大值归一，便于横向比较）
        var wx = d.wuxing || {};
        var wxMax = 1;
        ["木","火","土","金","水"].forEach(function (g) { if ((wx[g] || 0) > wxMax) wxMax = wx[g] || 0; });
        var wxHtml = '<div class="bz-wx">' + ["木","火","土","金","水"].map(function (g) {
          var n = wx[g] || 0;
          return '<span class="bz-wx-i"><b>' + g + '</b><i style="width:' + Math.round((n / wxMax) * 40) + 'px"></i><em>' + n + '</em></span>';
        }).join("") + '</div>';

        // 神煞
        var ssHtml = (d.shensha || []).length
          ? '<div class="bz-tags">' + d.shensha.map(function (s) {
              return '<span class="bz-tag" title="' + esc(s.desc) + '"><b>' + esc(s.name) + '</b><i>' + esc(s.pillars.join("/")) + '柱</i></span>';
            }).join("") + '</div>'
          : '<p class="p-note" style="margin:6px 0 0">本盘未见常用神煞。</p>';

        // 大运（10 步，标出当前，可点选后提问）
        var cur = d.current || {};
        var dyHtml = '<div class="bz-strip"><div class="bz-scroll">' + (d.dayun || []).map(function (y) {
          var on = cur.dayun && y.ganzhi === cur.dayun ? " on" : "";
          return '<button type="button" class="bz-step' + on + '" data-kind="dy" data-gz="' + esc(y.ganzhi) + '"' +
            ' data-from="' + y.start_year + '" data-to="' + y.end_year + '" data-age="' + y.age + '-' + y.end_age + '">' +
            '<b>' + esc(y.ganzhi) + '</b><span>' + y.age + '-' + y.end_age + '岁</span>' +
            '<i>' + y.start_year + '</i><em>' + esc(y.shi_shen) + '</em></button>';
        }).join("") + '</div></div>';

        // v143：流年按当前大运年份区间取，点大运换一整排；流月再按选中的流年取。
        // 后端已给出覆盖全部大运的 liunian（每年含节气流月），前端只做投影过滤，不自行推干支。
        var dayunList = d.dayun || [], liunianList = d.liunian || [];
        function findLiunian(year) {
          var found = null;
          liunianList.forEach(function (x) { if (String(x.year) === String(year)) found = x; });
          return found;
        }
        function liunianForDayun(dy) {
          if (!dy) return [];
          return liunianList.filter(function (x) { return x.year >= dy.start_year && x.year <= dy.end_year; });
        }
        function defaultLiunianFor(dy) {
          var years = liunianForDayun(dy);
          if (!years.length) return null;
          return years.filter(function (x) { return x.year === cur.year; })[0] || years[0];
        }
        function lnRowHTML(dy) {
          var years = liunianForDayun(dy);
          if (!years.length) {
            return '<div class="bz-strip"><div class="bz-scroll"><span class="p-note">请先在上方选中一个大运</span></div></div>';
          }
          return '<div class="bz-strip"><div class="bz-scroll">' + years.map(function (x) {
            var on = x.year === cur.year ? " on" : "";
            return '<button type="button" class="bz-step' + on + '" data-kind="ln" data-gz="' + esc(x.ganzhi) + '"' +
              ' data-year="' + x.year + '" data-age="' + x.age + '">' +
              '<b>' + esc(x.ganzhi) + '</b><span>' + x.year + '</span>' +
              '<i>' + x.age + '岁</i><em>' + esc(x.shi_shen) + '</em></button>';
          }).join("") + '</div></div>';
        }
        var curDy = dayunList.filter(function (x) { return x.ganzhi === cur.dayun; })[0] || null;
        var defLnForLy = curDy ? defaultLiunianFor(curDy) : findLiunian(cur.year);
        var lnHtml = lnRowHTML(curDy);

        // 流月：依附于选中的流年，十二个月的节气月柱由后端随流年一并返回（所见即所解）。
        function lyRowHTML(ln) {
          if (!ln || !(ln.liuyue || []).length) {
            return '<div class="bz-strip"><div class="bz-scroll"><span class="p-note">请先在上方选中一个流年</span></div></div>';
          }
          return '<div class="bz-strip"><div class="bz-scroll">' + ln.liuyue.map(function (month) {
            return '<button type="button" class="bz-step' + '" data-kind="ly" data-gz="' + esc(month.ganzhi) + '"' +
              ' data-year="' + ln.year + '" data-month="' + month.month + '">' +
              '<b>' + esc(month.ganzhi) + '</b><span>' + month.month + ' 月</span></button>';
          }).join("") + '</div></div>';
        }

        var curLine = cur.dayun
          ? '<p class="bz-cur">当前 ' + cur.year + ' 年 · ' + cur.age + ' 岁 · 行 ' + esc(cur.dayun) + ' 大运（' +
            (cur.dayun_range || []).join("-") + '）</p>'
          : '';

        var chips = [
          { t: "整体格局", q: "整体格局的优缺点是什么？" },
          { t: "事业与财运", q: "事业与财运如何？有哪些风险？" },
          { t: "性格与修习", q: "性格特点与需要修习的地方？" },
          { t: "感情婚姻", q: "感情与婚姻的走向如何？" }
        ];

        // 结构统一：盘面结果卡、独立提问卡、AI 解读输出三段平级（提问卡不再嵌在盘面卡内）
        // 同盘重绘（切回缓存/切大运流年）保留解读容器；换出生参数=新盘，先按旧 rk 归档整轮。
        var bzRoot = $("#bz-result");
        if (bzRoot.dataset.chartKey && bzRoot.dataset.chartKey !== cacheKey) {
          archiveBeforeRepaint(bzRoot, "bazi");
        }
        bzRoot.dataset.chartKey = cacheKey;
        // v126：八字盘数据存进 Board 对象（真相源）。rk = bazi|出生参数。
        var baziRoundKey = "bazi|" + cacheKey;
        putBoard("bazi", baziRoundKey, d, { params: cacheKey }, "");
        preserveOutputs(bzRoot, function () {
        bzRoot.innerHTML = '<div class="p-result">' +
          '<div class="result-head"><div class="result-title">四柱盘面</div>' + profileAside() + '</div>' +
          '<div class="p-card">' + note + kv + wxHtml +
            '<div class="bz-sec"><div class="bz-sec-h">神煞</div>' + ssHtml + '</div>' +
          '</div>' +
        '</div>' +
        bzAnalysisHTML(d) +
        // v141：大运/流年/流月是可点选的「选项」，不是四柱盘面的一部分；
        // 独立成卡放在神煞分析之后、提问卡之前，与紫微运势选择栏同一层级。
        '<div class="p-card bz-options">' +
          '<div class="bz-sec"><div class="bz-sec-h">大运<span>十年一运 · 点选后切换下方流年</span></div>' + curLine + dyHtml + '</div>' +
          '<div class="bz-sec"><div class="bz-sec-h">流年<span>该大运十年 · 点选后切换下方流月</span></div>' +
            '<div id="bz-liunian">' + lnHtml + '</div></div>' +
          '<div class="bz-sec"><div class="bz-sec-h">流月<span>节气月柱 · 点选可据此提问</span></div>' +
            '<div id="bz-liuyue">' + lyRowHTML(defLnForLy) + '</div></div>' +
        '</div>' +
        '<div class="bz-ask">' +
          '<div class="bz-ask-h">就这张盘提问<span id="bz-pick">未选择大运、流年或流月</span></div>' +
          '<div class="p-suggest zw-chips">' + chips.map(function (c) {
            return '<button type="button" data-q="' + esc(c.q) + '">' + esc(c.t) + '</button>';
          }).join("") + '</div>' +
          '<div class="zw-ask-row"><input class="ti" id="bz-q" placeholder="例如：事业与财运的格局，有哪些优势与需要警惕的短板？" />' +
            '<button class="tool-ai zw-ask-btn" id="bz-ai" type="button">AI 解读</button></div>' +
        '</div>' +
        '<div id="bz-ai-out"></div>';
        }, "bazi");

        // 大运 / 流年 / 流月点选：点大运换整排流年并重置流月，点流年只换流月。
        // 用事件委托绑在 #bz-result：动态刷新出的按钮无需重新绑定。
        function applyDayunScope(dy) {
          var lnHost = $("#bz-liunian");
          if (lnHost) lnHost.innerHTML = lnRowHTML(dy);
          var lyHost = $("#bz-liuyue");
          if (lyHost) lyHost.innerHTML = lyRowHTML(defaultLiunianFor(dy));
          $$("#bz-result .bz-step[data-kind=ln], #bz-result .bz-step[data-kind=ly]")
            .forEach(function (x) { x.classList.remove("on"); });
        }
        var defLn = defLnForLy;
        var pick = defLn
          ? { kind: "ln", gz: defLn.ganzhi, from: "", to: "", year: defLn.year, age: defLn.age, month: "" }
          : { kind: "", gz: "", from: "", to: "", year: "", age: "", month: "" };
        var pickTip = $("#bz-pick");
        if (defLn) pickTip.textContent = "已选流年 " + defLn.year + " " + defLn.ganzhi + "（" + defLn.age + "岁）";
        $("#bz-result").onclick = function (e) {
          var b = e.target.closest && e.target.closest(".bz-step");
          if (!b) return;
          var kind = b.dataset.kind;
          var same = pick.kind === kind && pick.gz === b.dataset.gz &&
            (kind !== "ly" || pick.month === b.dataset.month);
          $$("#bz-result .bz-step").forEach(function (x) {
            if (x.dataset.kind === kind && !same) x.classList.remove("on");
          });
          var on = b.classList.toggle("on", !same);
          if (!on) {
            pick = { kind: "", gz: "", from: "", to: "", year: "", age: "", month: "" };
            pickTip.textContent = "未选择大运、流年或流月";
            if (kind === "dy") applyDayunScope(curDy);
            return;
          }
          pick = { kind: kind, gz: b.dataset.gz, from: b.dataset.from, to: b.dataset.to,
            year: b.dataset.year, age: b.dataset.age, month: b.dataset.month || "" };
          if (kind === "dy") {
            pickTip.textContent = "已选大运 " + pick.gz + "（" + pick.from + "-" + pick.to + "，虚岁 " + pick.age + "）";
            $("#bz-q").value = "在 " + pick.gz + " 大运（" + pick.from + "-" + pick.to + "）期间，我的事业与财运趋势如何？";
            var dy = null;
            dayunList.forEach(function (x) {
              if (x.ganzhi === pick.gz && String(x.start_year) === String(pick.from) &&
                  String(x.end_year) === String(pick.to)) dy = x;
            });
            applyDayunScope(dy);
          } else if (kind === "ln") {
            pickTip.textContent = "已选流年 " + pick.year + " " + pick.gz + "（" + pick.age + "岁）";
            $("#bz-q").value = pick.year + " 年 " + pick.gz + " 流年，我的运势重点与需要留意的地方是什么？";
            // 刷新流月行：跟随刚选中的流年（五虎遁干支已从该流年的 liuyue 取）
            var host = $("#bz-liuyue");
            if (host) host.innerHTML = lyRowHTML(findLiunian(pick.year));
            // 流年变了，旧的流月选中作废
            $$("#bz-result .bz-step.ly").forEach(function (x) { x.classList.remove("on"); });
          } else if (kind === "ly") {
            pickTip.textContent = "已选 " + pick.year + " 年 " + pick.month + " 月 " + pick.gz + " 流月";
            $("#bz-q").value = pick.year + " 年 " + pick.month + " 月（" + pick.gz + " 流月），这个月的运势重点是什么？";
          }
          $("#bz-q").focus();
        };
        $$("#bz-result .zw-chips button").forEach(function (b) {
          b.onclick = function () { pickQuestion(b.dataset.q, "#bz-q"); };
        });
        var askBz = function () {
          var q = ($("#bz-q").value || "").trim();
          if (!q) { toast("请先写下想问的问题"); $("#bz-q").focus(); return; }
          var scope = "";
          if (pick.kind === "dy") scope = "（只看 " + pick.gz + " 大运 " + pick.from + "-" + pick.to + "）";
          if (pick.kind === "ln") scope = "（只看 " + pick.year + " " + pick.gz + " 流年）";
          if (pick.kind === "ly") scope = "（只看 " + pick.year + " 年 " + pick.month + " 月 " + pick.gz + " 流月）";
          streamAI("bazi", lastQS + "&q=" + encodeURIComponent(scope + q) + authParam(), q, $("#bz-ai-out"), lastQS + "|" + scope);
        };
        $("#bz-ai").onclick = askBz;
        $("#bz-q").onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); askBz(); } };

        if (!isAuto) $("#bz-result").scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    };
    // 登录后不再展示基本信息与时间信息：直接用档案出生信息排盘，只留提问与 AI 对话
    function collapseBirth() {
      S.bzFromProfile = true;
      var card = $("#bz-form-card"); if (card) card.style.display = "none";
    }
    /* 结果标题行右侧的档案来源提示 */
    function profileAside() {
      if (!S.bzFromProfile) return "";
      return '<span class="result-aside" id="bz-edit">已使用档案中的出生信息 · ' +
        '<button type="button" class="link-btn" data-bz-edit="1">修改出生信息</button></span>';
    }
    // 「修改出生信息」：展开表单卡并收起提示（结果标题可能在多处重绘，用事件委托）
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-bz-edit]");
      if (!b) return;
      S.bzFromProfile = false;
      // 标记「本次排盘后写回档案」：用户在档案态改过出生信息，档案要跟着更新
      S.bzSaveBirth = true;
      var card = $("#bz-form-card"); if (card) card.style.display = "";
      var aside = $("#bz-edit"); if (aside) aside.remove();
      var g = $("#bazi-form .tf-group"); if (g) g.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    // 登录后自动带入档案出生信息，并直接排出盘（无需再手动点计算）
    if (S.profile) {
      profileRequest(stageEl(), "profile:bazi")
        .then(function (d) {
          if (!d) return;
          if (d.ok && d.profile && d.profile.birth) {
            var b = d.profile.birth;
            var yyyy = b.year, mm = b.month, dd = b.day;
            if ((yyyy == null || mm == null || dd == null) && b.date) {
              var seg = String(b.date).split("-"); yyyy = +seg[0]; mm = +seg[1]; dd = +seg[2];
            }
            birthFieldsBind("bz", { calendar: "solar", year: yyyy, month: mm, day: dd,
              hour: b.hour != null ? b.hour : 12, minute: b.minute != null ? b.minute : 0,
              know_time: b.know_time !== false });
            placeFieldsBind("bz", b);
            if (b.gender) $("#bz-gender").value = (b.gender === "male" ? "男" : b.gender === "female" ? "女" : b.gender);
            // 自动排盘：填好档案出生信息后直接出结果
            if ($("#bz-date").value) { autoCalcFlag = true; $("#bz-calc").click(); }
            collapseBirth();
          }
        }).catch(function (e) { warn("八字页载入档案出生信息失败", e); });
    }
    applyGate("bazi");
  }

  Portal.features.bazi = { render: renderBazi };
})();
