/* 奇门页面、Board 投影与单例备注；不创建第二份视图全局状态。 */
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

  if (Portal.features.qimen) throw new Error("qimen 重复注册");
  /* 奇门表单的「?」是真正的备注触发器：点击弹出说明，再点/点外部/ESC 关闭。
     舞台会整体重绘，故用 document 事件委托，气泡全局单例。 */
  var qmNoteEl = null, qmNoteFor = null;
  function qmNoteClose() {
    if (qmNoteEl) qmNoteEl.classList.add("hidden");
    qmNoteFor = null;
  }
  function qmNoteOpen(el) {
    if (qmNoteFor === el && qmNoteEl && !qmNoteEl.classList.contains("hidden")) { qmNoteClose(); return; }
    if (!qmNoteEl) {
      qmNoteEl = document.createElement("div");
      qmNoteEl.className = "qm-note hidden";
      qmNoteEl.setAttribute("role", "tooltip");
      document.body.appendChild(qmNoteEl);
    }
    qmNoteFor = el;
    qmNoteEl.textContent = el.getAttribute("data-note") || "";
    qmNoteEl.classList.remove("hidden");
    var r = el.getBoundingClientRect(), w = qmNoteEl.offsetWidth, h = qmNoteEl.offsetHeight;
    qmNoteEl.style.left = Math.max(8, Math.min(r.left - 8, window.innerWidth - w - 8)) + "px";
    var top = r.bottom + 8;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 8);
    qmNoteEl.style.top = top + "px";
  }
  document.addEventListener("click", function (e) {
    var h = e.target.closest && e.target.closest(".qm-help");
    if (h) { e.preventDefault(); qmNoteOpen(h); return; }
    if (qmNoteEl && !qmNoteEl.classList.contains("hidden")) qmNoteClose();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { qmNoteClose(); return; }
    if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("qm-help")) {
      e.preventDefault(); qmNoteOpen(e.target);
    }
  });
  window.addEventListener("scroll", qmNoteClose, true);

  /* ================= 奇门遁甲 ================= */
  function renderQimen() {
    stageEl().innerHTML =
      toolHero("奇门遁甲", "时家奇门 · 转盘排宫：可选拆补法或置闰法定局，以起局时刻排定九宫、八门、九星、八神与三奇六仪；问题只决定阅读焦点，不改变局数星门。") +
      '<div class="tool-card" id="qm-form-card"><div class="tool-form" id="qm-form">' +
        '<div class="tf-group"><div class="tf-gt">提出一个具体的问题</div>' +
          '<p class="p-note" style="margin:0 0 10px">写明事情进行到哪一步、有哪些选项、最担心什么；聚焦一件事更容易得到有用的解读。</p>' +
          '<input class="ti" id="qm-q" placeholder="例如：两个工作机会之间，未来三个月应重点核对哪些风险？" />' +
          '<div class="p-suggest"><button data-q="这次合作最大的推进阻力在哪里？">合作阻力</button>' +
          '<button data-q="当前阶段该如何推进这段关系？">关系推进</button>' +
          '<button data-q="近期出行需要注意什么？">出行决策</button></div></div>' +
        '<div class="tf-group"><div class="tf-gt">排盘方式 <i class="qm-help" role="button" tabindex="0" data-note="拆补法以节气为君，交节即换；置闰法以符头为纲，按正授/超神/接气定局，在芒种、大雪处置闰。两种口径局数可能不同，解读会标明本局所用口径。">?</i></div>' +
          '<div class="p-seg" id="qm-method"><button class="on" data-v="chaibu">拆补法</button><button data-v="zhirun">置闰法</button></div>' +
          '<p class="p-note qm-method-note" id="qm-method-note">拆补法：交节即换节气，三元由最近符头判定；不置闰，局数可逐宫复算。</p></div>' +
        '<div class="tf-group"><label class="p-switch qm-toggle"><input type="checkbox" id="qm-na-on" /><span>以年命代表求测人 <i class="qm-help" role="button" tabindex="0" data-note="可选。按出生年份取年命地支，标注求测人自身的参照宫；不参与起局定盘。">?</i></span></label>' +
          '<div id="qm-na-fields" style="display:none"><select class="ti" id="qm-na">' +
            (function () { var out = '', y = new Date().getFullYear(); for (var i = 0; i <= 70; i++) out += '<option value="' + (y - i) + '">' + (y - i) + ' 年生</option>'; return out; })() +
          '</select><p class="p-note qm-opt-note">选填。不填则以日干代表求测人。</p></div></div>' +
        '<div class="tf-group"><label class="p-switch qm-toggle"><input type="checkbox" id="qm-ys-on" /><span>指定用神 <i class="qm-help" role="button" tabindex="0" data-note="可选。选定后 AI 以此为解读主线；不参与起局定盘。未指定则按日干/时干取用。">?</i></span></label>' +
          '<div id="qm-ys-fields" style="display:none"><select class="ti" id="qm-ys">' +
            '<optgroup label="所测之人">' +
              '<option value="父母长辈（本局年干）">父母长辈（本局年干）</option>' +
              '<option value="兄弟同辈（本局月干）">兄弟同辈（本局月干）</option>' +
              '<option value="子女晚辈（本局时干）">子女晚辈（本局时干）</option>' +
              '<option value="丈夫（庚）">丈夫（庚）</option><option value="妻子（乙）">妻子（乙）</option>' +
            '</optgroup><optgroup label="专项">' +
              '<option value="事业（开门）">事业（开门）</option><option value="求财（生门、戊）">求财（生门、戊）</option>' +
              '<option value="感情婚姻（六合、乙、庚）">感情婚姻（六合、乙、庚）</option>' +
              '<option value="健康疾病（天芮、天心）">健康疾病（天芮、天心）</option>' +
              '<option value="考试文书（景门、丁）">考试文书（景门、丁）</option>' +
              '<option value="寻物失物（本局时干、六合、玄武）">寻物失物（本局时干、六合、玄武）</option>' +
            '</optgroup><optgroup label="指定八门">' +
              '休门 生门 伤门 杜门 景门 死门 惊门 开门'.split(" ").map(function (m) {
                return '<option value="' + m + '">' + m + '</option>';
              }).join("") +
            '</optgroup><optgroup label="指定天干">' +
              '甲乙丙丁戊己庚辛壬癸'.split("").map(function (g) { return '<option value="' + g + '">' + g + '</option>'; }).join("") +
            '</optgroup></select><p class="p-note qm-opt-note">选填。用神只决定阅读焦点，不改变局数星门。</p></div></div>' +
        '<div class="tf-group"><label class="p-switch qm-toggle"><input type="checkbox" id="qm-when-on" /><span>指定起局时间 <i class="qm-help" role="button" tabindex="0" data-note="可选。不指定则以当下时刻起局；复盘已发生的事可指定当时时刻，并在问题中说明。">?</i></span></label>' +
          '<div id="qm-when-fields" style="display:none">' +
            dateTimeHTML("qmt", { dateLabel: "起局日期", timeLabel: "起局时刻" }) +
          '</div><p class="p-note qm-opt-note">选填。带明确问题来问通常取起念当下；复盘往事才指定当时时刻。</p></div>' +
        '<button class="tool-submit" id="qm-start">立即起局</button><div class="p-err" id="qm-err"></div>' +
      '</div></div>' +
      '<div id="qm-result"></div>' +
      aboutDetails("关于奇门遁甲", [
        '<b>两种定局口径</b>：拆补法以节气为君，交节即换、不置闰；置闰法以符头为纲，按正授/超神/接气定局，在芒种、大雪处置闰。同刻两法局数可能不同，盘面会标明本局所用口径。',
        '<b>先定盘</b>：四柱 → 节气与阴阳遁 → 符头三元定局 → 三奇六仪地盘 → 值符值使 → 天盘九星 → 八门 → 八神。',
        '<b>九宫承载多层</b>：每宫同时看地盘干、天盘干、星、门、神，再叠加旬空、驿马、门迫、击刑、入墓等修正。',
        '<b>读盘顺序</b>：先定日干（求测人）与时干（所问之事）落宫，可选用年命或指定用神聚焦；再看宫与宫的生克，最后才讨论应期与行动。'
      ], "奇门为传统时空象征体系，盘面可逐宫复算；不同排盘流派不可直接比高低，解读不替代医疗、法律、财务或人身安全的专业判断。");
    $$(".p-suggest button", stageEl()).forEach(function (b) { b.onclick = function () { pickQuestion(b.dataset.q, "#qm-q"); }; });
    // 三个开关均为可选：关闭时不向后端传对应参数，由引擎用当下时刻 / 日干时干默认取用。
    function toggleOnce(id, fieldId, bind) {
      var t = $("#" + id), f = $("#" + fieldId);
      if (!t || !f) return;
      t.onchange = function () {
        f.style.display = t.checked ? "" : "none";
        if (t.checked && bind) bind();
      };
    }
    var nw = new Date();
    toggleOnce("qm-na-on", "qm-na-fields");
    toggleOnce("qm-ys-on", "qm-ys-fields");
    toggleOnce("qm-when-on", "qm-when-fields", function () {
      if ($("#qmt-date") && !$("#qmt-date").value) {
        dateTimeBind("qmt", { year: nw.getFullYear(), month: nw.getMonth() + 1,
          day: nw.getDate(), hour: nw.getHours(), minute: nw.getMinutes() });
      }
    });
    var METHOD_NOTE = {
      chaibu: "拆补法：交节即换节气，三元由最近符头判定；不置闰，局数可逐宫复算。",
      zhirun: "置闰法：以符头为纲，按正授/超神/接气定局，芒种与大雪处置闰；与拆补法局数可能不同。"
    };
    $$("#qm-method button").forEach(function (b) {
      b.onclick = function () {
        segSet($("#qm-method"), b.dataset.v);
        $("#qm-method-note").textContent = METHOD_NOTE[b.dataset.v] || METHOD_NOTE.chaibu;
      };
    });
    $("#qm-start").onclick = function () {
      var question = $("#qm-q").value.trim();
      if (!question) { toast("请先写下所问之事"); $("#qm-q").focus(); return; }
      $("#qm-err").textContent = "";
      var method = segVal($("#qm-method")) || "chaibu";
      var yearNa = $("#qm-na-on").checked ? $("#qm-na").value : "";
      var yongShen = $("#qm-ys-on").checked ? $("#qm-ys").value : "";
      var qs = "method=" + method;
      if (yearNa) qs += "&year_na=" + encodeURIComponent(yearNa);
      if (yongShen) qs += "&yongshen=" + encodeURIComponent(yongShen);
      var when = "";
      if ($("#qm-when-on").checked) {
        when = dateTimeCollect("qmt").when;
        if (!when) { toast("请选择起局时间"); return; }
        qs += "&when=" + encodeURIComponent(when);
      }
      var calcTicket = requestGate.begin("qimen:calc", stageEl());
      fetch("/api/qimen/calc?" + qs + "&question=" + encodeURIComponent(question))
        .then(function (r) { return r.json(); }).then(function (d) {
          if (!requestGate.isCurrent(calcTicket)) return;
          if (!d.ok) { $("#qm-err").textContent = d.error || "起局失败"; return; }
          var root = $("#qm-result");
          archiveRound(root, question, root.dataset.rk);
          root.innerHTML = renderQimenResult(d);
          // 轮次身份 = 起局时刻 + 定局口径 + 实际局数/状态 + 年命/用神；同问题重新起局会成新一轮
          var qmRk = "qimen|" + d.when + "|" + method + "|" + d.ju_jieqi + d.ju + "|" + d.dingju_state +
            "|" + yearNa + "|" + yongShen;
          root.dataset.rk = qmRk;
          // 起局时刻必须回传 calc 实际使用的 d.when：否则用户未勾选指定时间时，
          // deduce 会按「此刻」另起一局，AI 解读的盘与屏幕上看到的盘可能不同。
          var lock = "method=" + method +
            (yearNa ? "&year_na=" + encodeURIComponent(yearNa) : "") +
            (yongShen ? "&yongshen=" + encodeURIComponent(yongShen) : "") +
            "&when=" + encodeURIComponent(d.when || "");
          // v126：局盘数据存进 Board 对象（真相源），DOM 只是投影。
          putBoard("qimen", qmRk, d, { lock: lock, method: method }, d.when);
          $("#qm-ask").onclick = function () {
            var q = $("#qm-q").value.trim();
            if (!q) { toast("请先写下所问之事"); return; }
            if (q !== question) { toast("问题已更改，请重新起局"); return; }
            // 本轮 params 固定为发起时快照，不用此后改动的开关值。
            if (requireLogin()) return;
            streamAI("qimen", lock + "&q=" + encodeURIComponent(q) + authParam(), q, root, root.dataset.rk);
          };
          root.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }).catch(function (e) {
          if (!requestGate.isCurrent(calcTicket)) return;
          warn("奇门起局请求失败", e);
          $("#qm-err").textContent = "起局失败：网络或服务异常，请重试";
        });
    };
    applyGate("qimen");
  }
  function renderQimenResult(boardData) {
    return qmBoardView(boardData) +
      '<div class="bz-ask"><div class="bz-ask-h">就这一局提问<span>局数星门已锁定，问题只决定阅读焦点</span></div>' +
        '<button class="tool-ai" id="qm-ask">AI 解盘</button></div>';
  }
  /* v126：奇门盘面投影（纯函数）——从 Board.data 重建九宫盘，归档/快照走它。 */
  function qmBoardView(boardData) {
    // 洛书九宫展示顺序：4 9 2 / 3 5 7 / 8 1 6
    var order = [4, 9, 2, 3, 5, 7, 8, 1, 6];
    var byGong = {}; (boardData.palaces || []).forEach(function (palace) { byGong[palace.gong] = palace; });
    var cells = order.map(function (gong) {
      var palace = byGong[gong] || {};
      return '<div class="qm-cell' + (palace.xunkong ? ' kong' : '') + '">' +
        '<div class="qm-c-h"><b>' + esc(palace.name || "") + '</b><span>' + esc(palace.dir || "") + '</span></div>' +
        '<div class="qm-c-main"><span class="qm-c-tg">' + esc(palace.tiangan || "—") + '</span><i>天</i>' +
          '<span class="qm-c-dg">' + esc(palace.digan || "—") + '</span><i>地</i></div>' +
        '<div class="qm-c-row"><b>' + esc(palace.star || "—") + '</b><span>' + esc(palace.door || "—") + '</span></div>' +
        '<div class="qm-c-god">' + esc(palace.god || "—") + '</div>' +
        (palace.note ? '<div class="qm-c-note">' + esc(palace.note) + '</div>' : '') + '</div>';
    }).join("");
    var fourPillars = boardData.sizhu || {};
    return '<div class="p-result">' + resultTitle("奇门遁甲 · 九宫盘") +
      '<div class="p-card"><div class="qm-head">' +
        '<span>四柱 ' + esc([fourPillars.year, fourPillars.month, fourPillars.day, fourPillars.hour].join(" ")) + '</span>' +
        '<span>' + esc(boardData.jieqi || "") + ' · ' + esc(boardData.yinyang || "") + esc(boardData.ju || "") + '局 · ' + esc(boardData.yuan || "") +
          (boardData.method === 'zhirun' ? ' · 置闰法' + (boardData.dingju_state ? '（' + esc(boardData.dingju_state) + '）' : '') : ' · 拆补法') + '</span>' +
        '<span>值符 ' + esc(boardData.zhi_fu || "") + ' · 值使 ' + esc(boardData.zhi_shi || "") + '</span></div>' +
        (boardData.focus && (boardData.focus.year_na || boardData.focus.yongshen)
          ? '<div class="qm-focus">' +
            (boardData.focus.year_na ? '<span>年命 <b>' + esc(boardData.focus.year_na.ganzhi) + '</b> 寄' +
              esc(boardData.focus.year_na.gong ? boardData.focus.year_na.gong + '宫' : '—') +
              (boardData.focus.year_na.palace ? '（' + esc(boardData.focus.year_na.palace) + '）' : '') + '</span>' : '') +
            (boardData.focus.yongshen ? '<span>用神 <b>' + esc(boardData.focus.yongshen.name) + '</b>' +
              (boardData.focus.yongshen.gong ? ' 落' + esc(boardData.focus.yongshen.gong) + '宫（' + esc(boardData.focus.yongshen.palace) + '）' : '') + '</span>' : '') +
            '</div>' : '') +
        '<div class="qm-grid">' + cells + '</div>' +
      '</div></div>';
  }
  Portal.board.register("qimen", qmBoardView);

  Portal.features.qimen = { render: renderQimen };
})();
