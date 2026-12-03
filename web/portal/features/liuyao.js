/* 六爻页面与 Board 投影；起卦参数、事件和归档使用公开接口。 */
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

  if (Portal.features.liuyao) throw new Error("liuyao 重复注册");
  /* ================= 六爻 ================= */
  function renderLiuyao() {
    stageEl().innerHTML =
      toolHero("六爻占卜", "一事一占：先确定本卦、动爻与变卦，再装入纳甲、六亲、六神、世应与旬空。AI 只基于已排定的卦盘解读。") +
      '<div class="tool-card" id="ly-form-card"><div class="tool-form" id="ly-form">' +
        '<div class="tf-group"><div class="tf-gt">提出一个具体的问题</div>' +
          '<p class="p-note" style="margin:0 0 10px">一次只问一件事，并写明必要背景与时间范围；起卦后请专注这一卦。</p>' +
          '<input class="ti" id="ly-q" placeholder="例如：未来三个月是否适合接受这份外地工作？" />' +
          '<div class="p-suggest"><button data-q="这份工作机会是否值得接受？">工作机会</button>' +
          '<button data-q="这次合作能否顺利推进？">合作推进</button>' +
          '<button data-q="遗失的物品还能否找到？">遗失寻找</button></div></div>' +
        '<div class="tf-group"><div class="tf-gt">起卦方式</div>' +
          '<div class="p-seg" id="ly-method"><button class="on" data-v="coin">铜钱摇卦</button>' +
          '<button data-v="time">时间起卦</button><button data-v="number">数字起卦</button>' +
          '<button data-v="random">随机起卦</button><button data-v="manual">手动起卦</button></div>' +
          '<div id="ly-inputs"></div></div>' +
        '<button class="tool-submit" id="ly-cast">起卦</button><div class="p-err" id="ly-err"></div>' +
      '</div></div>' +
      '<div id="ly-result"></div>' +
      aboutDetails("关于六爻", [
        '<b>六层规则链</b>：起卦成爻 → 本卦/动爻/变卦 → 纳甲装干支 → 卦宫六亲世应 → 月建日辰旬空 → 取用神综合判断。',
        '<b>用神</b>：问工作看官鬼、问财看妻财、问文书长辈看父母；判断须能回到具体爻位。',
        '<b>起卦方式</b>：四种方式只决定六爻如何得到；卦成之后，装卦与解读规则完全一致。'
      ], "六爻卦盘是传统规则生成的结构，AI 解读是有依据的参考而非确定预言；重大事项请以现实证据与专业意见为准。");
    $$(".p-suggest button", stageEl()).forEach(function (b) { b.onclick = function () { pickQuestion(b.dataset.q, "#ly-q"); }; });
    var manualYaos = [7, 7, 7, 7, 7, 7];  // 自下而上，7少阳 8少阴 9老阳动 6老阴动
    function renderInputs() {
      var m = segVal($("#ly-method")), box = $("#ly-inputs");
      if (m === "time") {
        var nw = new Date();
        box.innerHTML = dateTimeHTML("lyt", { dateLabel: "起卦日期", timeLabel: "起卦时刻" });
        dateTimeBind("lyt", { year: nw.getFullYear(), month: nw.getMonth() + 1, day: nw.getDate(),
          hour: nw.getHours(), minute: nw.getMinutes() });
      } else if (m === "number") {
        box.innerHTML = '<div class="tf-grid" style="margin-top:12px">' +
          '<div class="tf-field"><label>第一个数字（下卦）</label><input class="ti" id="ly-n1" type="number" value="23" /></div>' +
          '<div class="tf-field"><label>第二个数字（上卦）</label><input class="ti" id="ly-n2" type="number" value="45" /></div></div>';
      } else if (m === "manual") {
        box.innerHTML = '<div class="mh-yaos" id="ly-editor" style="margin-top:12px"></div>';
        drawManual();
      } else {
        box.innerHTML = '<p class="p-note">铜钱摇卦由程序按三枚铜钱的六种组合生成六次结果；所问之事与当下时刻共同参与，问题不是唯一决定因素。</p>';
      }
    }
    function drawManual() {
      var box = $("#ly-editor"); if (!box) return;
      box.innerHTML = [6,5,4,3,2,1].map(function (i) {
        var v = manualYaos[i - 1];
        return '<div class="mh-yao-row"><span class="pos">' + (i === 1 ? "初爻" : i === 6 ? "上爻" : ["","二爻","三爻","四爻","五爻"][i-1]) + '</span>' +
          '<select class="ti ly-yao-sel" data-i="' + i + '" style="width:auto">' +
          [[7,"少阳 —"],[8,"少阴 - -"],[9,"老阳 ○ 动"],[6,"老阴 × 动"]].map(function (o) {
            return '<option value="' + o[0] + '"' + (v === o[0] ? " selected" : "") + '>' + o[1] + '</option>';
          }).join("") + '</select></div>';
      }).join("");
      $$(".ly-yao-sel", box).forEach(function (s) {
        s.onchange = function () { manualYaos[+s.dataset.i - 1] = +s.value; };
      });
    }
    renderInputs();
    $$("#ly-method button").forEach(function (b) { b.onclick = function () { segSet($("#ly-method"), b.dataset.v); renderInputs(); }; });
    function castQS() {
      var m = segVal($("#ly-method")), q = "method=" + m;
      if (m === "time") q += "&when=" + encodeURIComponent(dateTimeCollect("lyt").when);
      if (m === "number") q += "&num1=" + ($("#ly-n1").value || 1) + "&num2=" + ($("#ly-n2").value || 1);
      if (m === "manual") q += "&yaos=" + manualYaos.join(",");
      return q;
    }
    $("#ly-cast").onclick = function () {
      var question = $("#ly-q").value.trim();
      if (!question) { toast("请先写下所问之事"); $("#ly-q").focus(); return; }
      $("#ly-err").textContent = "";
      var calcTicket = requestGate.begin("liuyao:calc", stageEl());
      fetch("/api/liuyao/calc?" + castQS() + "&question=" + encodeURIComponent(question))
        .then(function (r) { return r.json(); }).then(function (d) {
          if (!requestGate.isCurrent(calcTicket)) return;
          if (!d.ok) { $("#ly-err").textContent = d.error || "起卦失败"; return; }
          var root = $("#ly-result");
          archiveRound(root, question, root.dataset.rk);
          root.innerHTML = renderLiuyaoResult(d);
          // 身份 = 起卦时刻 + 六爻 deck；同一爻象不同月建日辰也属不同轮
          var lyRk = "liuyao|" + (d.when || "") + "|" + d.deck;
          root.dataset.rk = lyRk;
          var lock = "deck=" + encodeURIComponent(d.deck) + "&when=" + encodeURIComponent(d.when || "");
          // v126：卦象数据存进 Board 对象（真相源），DOM 只是投影。
          putBoard("liuyao", lyRk, d, { lock: lock, deck: d.deck }, d.when);
          $("#ly-ask").onclick = function () {
            var q = $("#ly-q").value.trim();
            if (!q) { toast("请先写下所问之事"); return; }
            if (q !== question) { toast("问题已更改，请重新起卦"); return; }
            if (requireLogin()) return;
            streamAI("liuyao", lock + "&q=" + encodeURIComponent(q) + authParam(), q, root, root.dataset.rk);
          };
          root.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }).catch(function (e) {
          if (!requestGate.isCurrent(calcTicket)) return;
          warn("六爻起卦请求失败", e);
          $("#ly-err").textContent = "起卦失败：网络或服务异常，请重试";
        });
    };
    applyGate("liuyao");
  }
  function renderLiuyaoResult(boardData) {
    return liuyaoBoardView(boardData) +
      '<div class="bz-ask"><div class="bz-ask-h">就这一卦提问<span>卦盘已锁定，追问与解读使用同一卦</span></div>' +
        '<button class="tool-ai" id="ly-ask">AI 解卦</button></div>';
  }
  /* v126：六爻盘面投影（纯函数）——从 Board.data 重建盘面卡，归档/快照走它。 */
  function liuyaoBoardView(boardData) {
    function renderGua(gua) {
      return '<div class="ly-gua' + (gua && boardData.bian_gua && gua.name === boardData.bian_gua.name ? ' bian' : '') + '">' +
        '<div class="ly-gua-tag">' + (gua && boardData.bian_gua && gua.name === boardData.bian_gua.name ? '变卦' : '本卦') + '</div>' +
        '<div class="ly-gua-nm">' + esc((gua || {}).name || "—") + '</div>' +
        '<div class="ly-gua-sub">第' + esc((gua || {}).index || "—") + '卦 · 上' + esc((gua || {}).upper || "") + '下' + esc((gua || {}).lower || "") + '</div>' +
        '<div class="ly-gua-sub">' + esc((gua || {}).gong || "") + '宫 · ' + esc((gua || {}).gong_wuxing || "") + '</div></div>';
    }
    var yaoRows = (boardData.yaos || []).slice().reverse().map(function (yao) {
      var movingMark = yao.value === 9 ? ' <b>○</b>' : yao.value === 6 ? ' <b>×</b>' : '';
      return '<div class="ly-yao' + (yao.moving ? ' moving' : '') + '">' +
        '<span class="ly-pos">' + esc(yao.name) + '</span>' +
        '<span class="ly-line ' + (yao.yang ? 'yang' : 'yin') + '">' +
          (yao.yang ? '<i></i>' : '<i></i><i></i>') + '</span><span class="ly-mv">' + movingMark + '</span>' +
        '<span>' + esc(yao.gan || "") + esc(yao.zhi || "") + '(' + esc(yao.wuxing || "") + ')</span>' +
        '<span>' + esc(yao.liuqin || "") + '</span><span>' + esc(yao.liushen || "") + '</span>' +
        '<span class="ly-sy">' + esc(yao.shiying || "") + '</span></div>';
    }).join("");
    var movingYaos = (boardData.yaos || []).filter(function (yao) { return yao.moving; });
    var movingNote = movingYaos.length
      ? '动爻 ' + movingYaos.length + ' 个（' + movingYaos.map(function (yao) { return yao.name; }).join('、') + '）'
      : '六爻皆静（无动爻），传统称「静卦」，故无变卦——这是正常的起卦结果，不是缺漏';
    var coinDetail = '';
    if (boardData.method === 'coin' && boardData.deck) {
      var names = ['初爻','二爻','三爻','四爻','五爻','上爻'];
      var valueNames = { 6: '老阴×动', 7: '少阳', 8: '少阴', 9: '老阳○动' };
      coinDetail = '<div class="ly-coins"><div class="ly-coins-h">铜钱六掷明细（自下而上）</div><div class="ly-coins-row">' +
        names.map(function (name, index) {
          var value = +String(boardData.deck)[index];
          return '<span class="' + (value === 6 || value === 9 ? 'mv' : '') + '">' + name + ' ' + (valueNames[value] || value) + '</span>';
        }).join('') + '</div><div class="ly-coins-note">三枚铜钱每掷求和：三阳=9老阳、二阳一阴=8少阴、一阳二阴=7少阳、三阴=6老阴；老阴老阳为动爻，其余为静爻。</div></div>';
    }
    return '<div class="p-result">' + resultTitle("六爻卦盘") +
      '<div class="p-card"><div class="ly-gua-row">' + renderGua(boardData.ben_gua) + (boardData.bian_gua ? renderGua(boardData.bian_gua) : '') + '</div>' +
        '<div class="ly-meta">月建 ' + esc(boardData.yuejian || "—") + '　日辰 ' + esc(boardData.richen || "—") + '　旬空 ' + esc(boardData.xunkong || "—") + '</div>' +
        '<div class="ly-meta">' + esc(movingNote) + '</div>' + coinDetail +
        '<div class="ly-yaos">' + yaoRows + '</div>' +
      '</div></div>';
  }
  Portal.board.register("liuyao", liuyaoBoardView);

  Portal.features.liuyao = { render: renderLiuyao };
})();
