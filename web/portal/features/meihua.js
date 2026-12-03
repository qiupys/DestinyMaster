/* 梅花页面、手动起卦闭包与只读卦象投影。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.board || !Portal.stage || !Portal.storage || !Portal.reading ||
      !Portal.snapshot || !Portal.hooks || !Portal.api || !Portal.forms ||
      !Portal.account || !Portal.features) {
    throw new Error("portal 基础模块未加载完整：meihua.js 无法初始化");
  }
  if (Portal.features.meihua) throw new Error("meihua 重复注册");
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
  function guaCard(tag, gua, upper, lower, isBian, movingLabel) {
    return '<div class="mh-gua-card' + (isBian ? ' bian' : '') + '">' +
      '<div class="tag">' + tag + '</div>' +
      '<div class="sym">' + esc(upper.symbol || "") + '<span>' + esc(lower.symbol || "") + '</span></div>' +
      '<div class="nm">' + esc(gua.name) + '</div>' +
      '<div class="sub">' + esc((gua.index || "—")) + '卦 · 上' + esc(upper.name) + '下' + esc(lower.name) + '</div>' +
      (movingLabel ? '<div class="mv">' + esc(movingLabel) + '</div>' : '') +
    '</div>';
  }
  // v126：卦面投影（纯函数）——从 Board.data 重建盘面卡，归档/快照都走它，不读旧 DOM。
  function mhBoardView(boardData) {
    var bianUpper = (boardData.bian_gua && boardData.bian_gua.upper) || boardData.upper;
    var bianLower = (boardData.bian_gua && boardData.bian_gua.lower) || boardData.lower;
    return '<div class="p-result">' + resultTitle("卦象") +
      '<div class="p-card"><div style="text-align:center;margin-bottom:14px"><div class="p-hero-tag">第' + boardData.ben_gua.index + '卦</div>' +
      '<div class="mh-pv-name">' + esc(boardData.ben_gua.name) + '</div>' +
      '<div class="mh-pv-move">第 ' + boardData.moving + ' 爻动 · 变卦 ' + esc(boardData.bian_gua.name) + '</div></div>' +
      '<div class="mh-gua-row">' +
        guaCard("本卦", boardData.ben_gua, boardData.upper, boardData.lower, false, "第 " + boardData.moving + " 爻动") +
        guaCard("互卦", boardData.hu_gua || boardData.ben_gua, (boardData.hu_gua || boardData).upper, (boardData.hu_gua || boardData).lower, false) +
        guaCard("变卦", boardData.bian_gua, bianUpper, bianLower, true, "第 " + boardData.moving + " 爻动") +
      '</div></div></div>';
  }
  Portal.board.register("meihua", mhBoardView);

  function renderMeihua() {
    stageEl().innerHTML =
      toolHero("梅花易数 · 每日决策", "梅花易数取象于当下，观变于一事：所问之事与起卦时刻、机缘共同参与成卦，卦成之后由 AI 结合《周易》原文解读。") +
      '<div class="tool-card"><div class="tool-form" id="mh-form">' +
        '<div class="p-bazi-gate" id="mh-bazi-gate"><span class="bg-ic">◈</span><span class="bg-txt">正在检查您的命局资料…</span></div>' +
        '<div class="tf-group"><div class="tf-gt">提出您的决策问题</div>' +
          '<p class="p-note" style="margin:0 0 10px">请输入一个明确的问题，系统将自动为您起卦</p>' +
          '<input class="ti" id="mh-q" placeholder="例如：我是否应该接受这个工作机会？" />' +
          '<div class="p-suggest"><button data-q="事业上顺势推进还是另寻他途？">事业去向</button><button data-q="这段关系下一步如何？">感情走向</button><button data-q="眼下这个决定是否明智？">当下决策</button></div>' +
        '</div>' +
        '<div class="tf-group"><div class="tf-gt">起卦方式</div>' +
          '<div class="p-seg" id="mh-method">' +
            '<button class="on" data-v="time">时间起卦</button><button data-v="number">数字起卦</button><button data-v="random">随机数起卦</button><button data-v="manual">手动起卦</button></div>' +
          '<div id="mh-inputs"></div>' +
        '</div>' +
        '<button class="tool-submit" id="mh-calc">生成卦象</button>' +
        '<div class="p-err" id="mh-err"></div>' +
      '</div></div>' +
      '<div id="mh-result"></div>' +
      '<div id="mh-ai-box"></div>' +
      aboutDetails("起卦规则", [
        '<b>时间起卦</b>：根据起卦时刻的农历年月日时起卦。上卦 =（年支数＋月数＋日数）mod 8，下卦 =（年支数＋月数＋日数＋时辰数）mod 8，动爻 = 总数 mod 6。',
        '<b>数字起卦</b>：第一个数字取下卦，第二个数字取上卦，动爻 =（两数之和）mod 6。',
        '先天八卦数：乾1 · 兑2 · 离3 · 震4 · 巽5 · 坎6 · 艮7 · 坤8；年数以立春为界的年支序数计（子1…亥12），不是公历年份；余数为 0 时按第 8 卦 / 第 6 爻处理。',
        '<b>手动起卦</b>：点击爻位设置阴阳，再选择变爻位置；本卦、动爻、变卦随之确定。'
      ], "随机起卦把所问之事与起卦时刻、机缘共同作为变量，问题并非唯一决定因素——同一问题在不同时刻起卦也会有不同卦象；时间/数字/手动起卦仍按各自传统规则。每一次卦象与所问之事绑定：本卦、动爻与变卦在同一轮解读和追问中保持不变。AI 解读引用的卦爻辞是《周易》真实文本。");

    $$(".p-suggest button", stageEl()).forEach(function (b) { b.onclick = function () { pickQuestion(b.dataset.q, "#mh-q"); updateBtn(); }; });
    var GUA_NAMES = ["乾","兑","离","震","巽","坎","艮","坤"];
    var GUA_SYMBOL = { "乾":"☰","兑":"☱","离":"☲","震":"☳","巽":"☴","坎":"☵","艮":"☶","坤":"☷" };
    var GUA_BITS = { "乾":"111","兑":"011","离":"101","震":"001","巽":"110","坎":"010","艮":"100","坤":"000" };
    // 文王六十四卦：(上卦,下卦) → 全名。手动起卦预览随爻变实时显示本卦/变卦。
    var KINGWEN64 = {"乾":{"乾":"乾为天","兑":"天泽履","离":"天火同人","震":"天雷无妄","巽":"天风姤","坎":"天水讼","艮":"天山遁","坤":"天地否"},"兑":{"乾":"泽天夬","兑":"兑为泽","离":"泽火革","震":"泽雷随","巽":"泽风大过","坎":"泽水困","艮":"泽山咸","坤":"泽地萃"},"离":{"乾":"火天大有","兑":"火泽睽","离":"离为火","震":"火雷噬嗑","巽":"火风鼎","坎":"火水未济","艮":"火山旅","坤":"火地晋"},"震":{"乾":"雷天大壮","兑":"雷泽归妹","离":"雷火丰","震":"震为雷","巽":"雷风恒","坎":"雷水解","艮":"雷山小过","坤":"雷地豫"},"巽":{"乾":"风天小畜","兑":"风泽中孚","离":"风火家人","震":"风雷益","巽":"巽为风","坎":"风水涣","艮":"风山渐","坤":"风地观"},"坎":{"乾":"水天需","兑":"水泽节","离":"水火既济","震":"水雷屯","巽":"水风井","坎":"坎为水","艮":"水山蹇","坤":"水地比"},"艮":{"乾":"山天大畜","兑":"山泽损","离":"山火贲","震":"山雷颐","巽":"山风蛊","坎":"山水蒙","艮":"艮为山","坤":"山地剥"},"坤":{"乾":"地天泰","兑":"地泽临","离":"地火明夷","震":"地雷复","巽":"地风升","坎":"地水师","艮":"地山谦","坤":"坤为地"}};
    var manualYaos = [1,1,1,1,1,1];   // 自下而上，1=阳；手动起卦编辑器状态
    var manualMoving = 0;             // 0=未选变爻
    var lastGua = null;               // 最近一次起卦结果，供 AI 解卦用
    var mhBaziReady = false;          // 档案是否具备完整八字（梅花解卦强制要求）

    /* 梅花解卦强制结合本人八字：进入时拉取档案判断出生信息是否完整，
       据更新顶部提示条；未登录/缺出生时间则由后端最终拦截，这里先给出引导。 */
    function refreshBaziGate() {
      var gate = $("#mh-bazi-gate");
      if (!gate) return;
      if (!S.profile) {
        mhBaziReady = false;
        gate.className = "p-bazi-gate warn";
        gate.innerHTML = '<span class="bg-ic">◈</span><span class="bg-txt">梅花解卦将结合您的八字命局以提高准确度——请先登录并补全出生信息。</span>';
        return;
      }
      profileRequest(stageEl(), "profile:meihua").then(function (d) {
        if (!d) return;
        var b = (d.ok && d.profile && d.profile.birth) || {};
        var complete = !!(b.year && b.month && b.day && b.know_time !== false && b.hour !== null && b.hour !== undefined && b.hour !== "");
        mhBaziReady = complete;
        gate.className = "p-bazi-gate " + (complete ? "ok" : "warn");
        gate.innerHTML = complete
          ? '<span class="bg-ic">◈</span><span class="bg-txt">解卦将自动结合您档案中的八字命局（四柱喜忌），使命盘与卦象相互印证，结论更贴合本人。</span>'
          : '<span class="bg-ic">◈</span><span class="bg-txt">您的档案尚缺完整出生时间，梅花解卦需结合八字命局——请先到「个人中心」补全出生年月日与时辰。</span>';
      }).catch(function () {
        mhBaziReady = false;
        gate.className = "p-bazi-gate warn";
        gate.innerHTML = '<span class="bg-ic">◈</span><span class="bg-txt">命局资料读取失败，请刷新重试或到个人中心补全出生信息。</span>';
      });
    }
    refreshBaziGate();

    /* 爻线图形：阳爻一条长横，阴爻两段 */
    function yaoGlyph(yang, moving) {
      return '<span class="yao-line' + (yang ? ' yang' : ' yin') + (moving ? ' moving' : '') + '">' +
        (yang ? '<i></i>' : '<i></i><i></i>') + '</span>';
    }
    function posName(i) { return i === 1 ? "初爻" : (i === 6 ? "上爻" : "二爻 三爻 四爻 五爻".split(" ")[i - 2]); }
    function trigramName(bits3) {   // bits3: 自下而上三爻
      // 必须强制转字符串：数字 + 数字会相加（1+1+1=3），永远匹配不到 "111"，
      // 导致预览始终是「乾上乾下」——手动起卦改爻不更新卦名的真正原因。
      var key = String(bits3[2]) + String(bits3[1]) + String(bits3[0]);
      for (var n in GUA_BITS) if (GUA_BITS[n] === key) return n;
      return "乾";
    }
    function guaFullName(bits) {
      var up = trigramName(bits.slice(3)), lo = trigramName(bits.slice(0, 3));
      return { name: (KINGWEN64[up] || {})[lo] || (up + "上" + lo + "下"),
               up: up, lo: lo };
    }
    function hexLinesHTML(bits, moving) {   // 自上而下画六爻，动爻标红
      return [6,5,4,3,2,1].map(function (i) {
        return '<div class="mh-pv-line">' + yaoGlyph(bits[i - 1] === 1, moving === i) + '</div>';
      }).join("");
    }
    function drawEditor() {
      $("#mh-editor").innerHTML = [6,5,4,3,2,1].map(function (i) {
        var yang = manualYaos[i - 1] === 1, mv = manualMoving === i;
        return '<div class="mh-yao-row"><span class="pos">' + posName(i) + '</span>' +
          '<button class="yao-toggle" data-i="' + i + '" aria-label="切换阴阳">' + yaoGlyph(yang, mv) + '</button>' +
          '<span class="yy">' + (yang ? '阳爻' : '阴爻') + '</span>' +
          '<button class="mv-toggle' + (mv ? ' on' : '') + '" data-i="' + i + '">' + (mv ? '动爻' : '不变') + '</button></div>';
      }).join("");
      var ben = guaFullName(manualYaos);
      var hint = $("#mh-mhint");
      if (hint) hint.textContent = "本卦 " + ben.up + "上 " + ben.lo + "下 · 点爻线切换阴阳，点“不变/动爻”指定变爻";
      // 卦象预览：每次点击爻线 / 变爻都实时重画本卦与变卦，让改动立刻对应到具体卦象
      var pv = $("#mh-gua-preview");
      if (pv) {
        var bianBits = manualYaos.slice();
        if (manualMoving) bianBits[manualMoving - 1] = bianBits[manualMoving - 1] === 1 ? 0 : 1;
        var bian = guaFullName(bianBits);
        pv.innerHTML =
          '<div class="mh-pv-card"><div class="mh-pv-tag">本卦</div>' +
            '<div class="mh-pv-sym">' + (GUA_SYMBOL[ben.up] || "") + (GUA_SYMBOL[ben.lo] || "") + '</div>' +
            '<div class="mh-pv-lines">' + hexLinesHTML(manualYaos, manualMoving) + '</div>' +
            '<div class="mh-pv-nm">' + esc(ben.name) + '</div>' +
            '<div class="mh-pv-sub">' + esc(ben.up) + '上 ' + esc(ben.lo) + '下</div></div>' +
          (manualMoving
            ? '<div class="mh-pv-card bian"><div class="mh-pv-tag">变卦 · 第' + manualMoving + '爻动</div>' +
              '<div class="mh-pv-sym">' + (GUA_SYMBOL[bian.up] || "") + (GUA_SYMBOL[bian.lo] || "") + '</div>' +
              '<div class="mh-pv-lines">' + hexLinesHTML(bianBits, 0) + '</div>' +
              '<div class="mh-pv-nm">' + esc(bian.name) + '</div>' +
              '<div class="mh-pv-sub">' + esc(bian.up) + '上 ' + esc(bian.lo) + '下</div></div>'
            : '');
      }
    }
    // 起卦输入区统一事件委托：避免动态重渲染后绑定丢失导致"点了没反应"
    $("#mh-inputs").addEventListener("click", function (e) {
      var yt = e.target.closest(".yao-toggle");
      if (yt) { var i = +yt.dataset.i; manualYaos[i - 1] = manualYaos[i - 1] === 1 ? 0 : 1; drawEditor(); return; }
      var mt = e.target.closest(".mv-toggle");
      if (mt) { var j = +mt.dataset.i; manualMoving = manualMoving === j ? 0 : j; drawEditor(); return; }
    });

    function renderInputs() {
      var m = segVal($("#mh-method")), box = $("#mh-inputs");
      if (m === "number") {
        box.innerHTML = '<div class="tf-grid" style="margin-top:12px">' +
          '<div class="tf-field"><label>下卦之数（第一个数字）</label><input class="ti" id="mh-n1" type="number" value="23" /></div>' +
          '<div class="tf-field"><label>上卦之数（第二个数字）</label><input class="ti" id="mh-n2" type="number" value="45" /></div></div>';
      } else if (m === "time") {
        // 时间起卦始终复用统一的 dateTimeHTML + 同一个日历弹窗，默认填当前时刻；
        // 不再另造「此刻 / 指定时间」小控件，避免两套时间选择器并存。
        var nw = new Date();
        box.innerHTML = '<div class="tf-group" style="margin-top:12px"><div class="tf-gt">占卜日期和时间</div>' +
          dateTimeHTML("mhw", { dateLabel: "起卦日期", timeLabel: "起卦时刻" }) +
          '<p class="p-note" style="margin:8px 0 0">默认取当前时刻；点日期按钮可在同一日历中改选任意公历时刻。</p></div>';
        dateTimeBind("mhw", { year: nw.getFullYear(), month: nw.getMonth() + 1, day: nw.getDate(),
          hour: nw.getHours(), minute: nw.getMinutes() });
      } else if (m === "manual") {
        box.innerHTML = '<div class="tf-group" style="margin-top:12px"><div class="tf-gt">卦象预览</div>' +
          '<p class="p-note" id="mh-mhint" style="margin:0 0 8px">点爻线切换阴阳，点“不变/动爻”指定变爻</p>' +
          '<div class="mh-yaos" id="mh-editor"></div>' +
          '<div class="mh-gua-preview" id="mh-gua-preview"></div></div>';
        drawEditor();
      } else {
        box.innerHTML = '<p class="p-note">系统会结合你所问之事与当下机缘给出两个数：第一数取下卦，第二数取上卦，动爻以两数之和除 6 取余。同一个问题在不同时刻起卦，卦象也会不同。</p>';
      }
    }
    renderInputs();
    $$("#mh-method button").forEach(function (b) {
      b.onclick = function () { segSet($("#mh-method"), b.dataset.v); renderInputs(); };
    });
    // 生成卦象始终可点：未填问题时点击给出明确提示，避免"点了没反应"的观感
    function updateBtn() {}
    $("#mh-q").addEventListener("input", updateBtn);

    function mhParams() {
      var m = segVal($("#mh-method")), p = "method=" + m;
      if (m === "number") p += "&num1=" + ($("#mh-n1").value || 1) + "&num2=" + ($("#mh-n2").value || 1);
      if (m === "time" && $("#mhw-date") && $("#mhw-date").value) {
        p += "&when=" + encodeURIComponent(dateTimeCollect("mhw").when);
      }
      if (m === "manual") {
        var bits = manualYaos.map(String).join("");
        var upBits = bits.slice(3).split("").reverse().join(""), loBits = bits.slice(0, 3).split("").reverse().join("");
        var name2 = {}; for (var n in GUA_BITS) name2[GUA_BITS[n]] = n;
        p += "&upper=" + encodeURIComponent(name2[upBits] || "乾") + "&lower=" + encodeURIComponent(name2[loBits] || "乾") + "&moving=" + (manualMoving || 1);
      }
      return p;
    }
    var mhDrawing = false;
    function castMeihua(autoAskQ) {
      if (mhDrawing) return;
      // 并发保护：本轮 AI 解卦仍在流式输出时，禁止重新起卦（否则会清空正在写入的容器导致卡死）
      if (S.busyKeys && S.busyKeys["mh-result"]) { toast("当前解卦进行中，请等解读完成后再起新卦"); return; }
      var q0 = $("#mh-q").value.trim();
      if (!q0) { toast("请先写下你的决策问题"); $("#mh-q").focus(); return; }
      mhDrawing = true;
      $("#mh-err").textContent = "";
      var calcTicket = requestGate.begin("meihua:calc", stageEl());
      // 所问之事作为起卦变量之一随 calc 下发（随机起卦时与时刻/随机源共同参与起数）
      fetch("/api/meihua/calc?" + mhParams() + "&question=" + encodeURIComponent(q0)).then(function(r){return r.json();}).then(function(d){
        if (!requestGate.isCurrent(calcTicket)) return;
        mhDrawing = false;
        if (!d.ok) { $("#mh-err").textContent = d.error || "起卦失败"; return; }
        var bianUpper = (d.bian_gua && d.bian_gua.upper) || d.upper;
        var bianLower = (d.bian_gua && d.bian_gua.lower) || d.lower;
        // 每次起卦 = 新一轮：先折叠归档上一整轮（卦象+解读+追问链），再渲染新卦象。
        // 带上旧轮的 rk，归档项才有完整身份；同问题不同卦因 rk 不同而各成平级轮。
        archiveRound($("#mh-result"), $("#mh-result").dataset.roundQ || $("#mh-result").dataset.lastQ || "上一轮起卦", $("#mh-result").dataset.rk);
        // 卦象身份 = 本卦序 + 动爻 + 变卦序；同问题不同卦是两轮，不能按问题文本去重
        // 身份含起卦时刻：同一卦不同时辰，外应与时令旺衰不同，属不同轮
        var mhRk = "gua|" + d.ben_gua.index + "-" + d.moving + "-" + d.bian_gua.index + "|" + (d.when || "");
        // 锁定本次卦象与起卦时刻：deduce 用 manual + 这组上下卦/动爻重算，并沿用 calc 的实际时刻。
        // 少了 when，用户指定了起卦时间也会被 deduce 的「当前时刻」覆盖，时令旺衰与所见不一致。
        var mhLock = "method=manual&upper=" + encodeURIComponent(d.upper.name) +
          "&lower=" + encodeURIComponent(d.lower.name) + "&moving=" + d.moving +
          "&when=" + encodeURIComponent(d.when || "");
        // v126：盘面数据存进 Board 对象（真相源），DOM 只是投影。
        putBoard("meihua", mhRk, d, { lock: mhLock, upper: d.upper.name, lower: d.lower.name, moving: d.moving }, d.when);
        // 结构统一（v124）：卦象卡 + 独立提问卡 + AI 解读输出三段平级，与六爻/奇门同构。
        $("#mh-result").innerHTML = mhBoardView(d) +
          '<div class="bz-ask"><div class="bz-ask-h">就这一卦提问<span>卦盘已锁定，追问与解读使用同一卦</span></div>' +
          '<button class="tool-ai" id="mh-ai">AI 解卦</button></div>';
        lastGua = d;
        $("#mh-result").dataset.roundQ = q0;
        $("#mh-result").dataset.rk = mhRk;
        $("#mh-ai").onclick = function () {
          var q = $("#mh-q").value.trim();
          if (!q) { toast("请先写下所问之事"); return; }
          if (requireLogin()) return;
          if (!mhBaziReady) { toast("请先在个人中心补全出生年月日与出生时间，梅花解卦需结合您的八字命局"); return; }
          // 问题文本变了 = 新提问 → 重新起卦并按新问题解卦
          if (q !== $("#mh-result").dataset.roundQ) { toast("问题已更改，正在按新问题重新起卦"); castMeihua(q); return; }
          streamAI("meihua", mhLock + "&q=" + encodeURIComponent(q) + authParam(), q, $("#mh-result"), mhRk);
        };
        if (autoAskQ && mhBaziReady && S.profile) streamAI("meihua", mhLock + "&q=" + encodeURIComponent(autoAskQ) + authParam(), autoAskQ, $("#mh-result"), mhRk);
        $("#mh-result").scrollIntoView({ behavior: "smooth", block: "nearest" });
      }).catch(function () { mhDrawing = false; });
    }
    $("#mh-calc").onclick = function () { castMeihua(null); };
    applyGate("meihua");
  }

  Portal.features.meihua = { render: renderMeihua };
})();
