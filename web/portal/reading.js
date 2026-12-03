/* 共享解读生命周期：会话、归档、参与人、SSE 与追问链的唯一所有者。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.stage || !Portal.board || !Portal.hooks) {
    throw new Error("portal 基础模块未加载完整：reading.js 无法初始化");
  }
  if (Portal.reading) throw new Error("portal/reading.js 重复加载");
  var Core = Portal.core, S = Portal.state;
  var requestGate = Portal.gate;
  var $ = Portal.ui.$, $$ = Portal.ui.$$, esc = Portal.ui.esc;
  var warn = Portal.ui.warn, toast = Portal.ui.toast;
  var stageEl = Portal.stage.el;
  var preserveOutputs = Portal.stage.preserveStreams;
  var clearOutCache = Portal.stage.clearOutCache;
  var boardView = Portal.board.view;

  /* 容器 → 解读会话：feature 显式传入优先；紫微运势盘用独立 slot 与命格盘隔离。
     黄历 personal/pair 共用 #hl-result，靠调用方传入的 feature 区分（不靠 DOM）。 */
  var SLOT_CONTAINERS = Core.slotMap();

  function sessOf(container, feature) {
    var f = feature || S.feature;
    var slot = "";
    if (container) {
      // 追问容器是 .ai-follow-slot（无 id），必须沿 DOM 祖先找到 #zw-d-ai-out，
      // 否则紫微宫位追问会记到 slot="" 的另一条会话上，与解读脱节。
      var node = container;
      while (node && node !== document.body) {
        if (node.id && SLOT_CONTAINERS[node.id]) { slot = SLOT_CONTAINERS[node.id]; break; }
        node = node.parentElement;
      }
      if (!feature && container.closest) {
        var stage = container.closest(".p-wrap[data-feature]");
        if (stage && stage.dataset.feature) f = stage.dataset.feature;
      }
    }
    // 双人择日是老黄历舞台的别名：S.feature/stage.dataset 都是 huangli，
    // 但对象模型与历史都按 huangli_pair（两个 Person）归属，不能退化成单人会话。
    if (!feature && f === "huangli" && document.querySelector('#hl-tabs button.on[data-v="pair"]')) {
      f = "huangli_pair";
    }
    return Core.session(f, slot);
  }
  /* 盘面身份变化（换盘/换卦/换牌/切子功能）时统一归档旧轮，对象与 DOM 同步后重建。
     rk+question 严格相等才算同轮：dataset 缺失时从 ReadingSession 兜底。 */
  function archiveBeforeRepaint(container, feature) {
    if (!container) return;
    var sess = sessOf(container, feature);
    var q = container.dataset.lastQ || sess.lastQ || "上一轮提问";
    var rk = container.dataset.rk || sess.boardRk || "";
    archiveRound(container, q, rk);
    // 多 slot 功能（紫微宫位槽）：归档区只有一份，但另一槽的对象也要从 current 移走
    Core.sessionsOf(sess.feature).forEach(function (s) {
      if (s !== sess && s.current) s.archive();
    });
    clearOutCache(sess.feature);
  }

  /* ================= 轮次管理：「新提问」与「追问」严格区分 =================
     一次「提问」= 确定性问题结果（牌面/卦象/盘面/历注）+ AI 解读 + 追问链，合称一轮。
     · 追问：沿用本轮牌/卦/盘继续问，插在本轮卡内，不动结果、不归档。
     · 新提问：换新问题 → 旧的一整轮折叠归档（功能页内可展开回看）→ 按新问题从头开始。
       塔罗/梅花还会真正重新抽牌/起卦；八字/紫微/黄历的盘固定，只换问题重解。
     归档区挂在结果容器【之外】（stage 层），因为塔罗/梅花重新抽牌会 innerHTML 重建结果容器。 */
  /* v116：选择器不再各功能抄一张表，统一从对象模型的注册表读取（单一来源）。 */
  function rootSel(feature) { var d = Core.def(feature || S.feature); return d ? d.root : null; }
  function qboxSel(feature) { var d = Core.def(feature || S.feature); return d ? d.qbox : null; }
  // 兼容旧变量名（其余代码仍有引用），值来自注册表。
  var ROOT_SEL = {}, QBOX_SEL = {};
  Object.keys(Core.FEATURES).forEach(function (f) { ROOT_SEL[f] = Core.def(f).root; QBOX_SEL[f] = Core.def(f).qbox; });

  function archiveHost(container) {
    var st = container.closest(".p-wrap") || stageEl();
    var host = st.querySelector(":scope > .round-archive");
    if (!host) {
      host = document.createElement("div");
      host.className = "round-archive";
      var root = st.querySelector(rootSel()) || container;
      if (root.parentNode) root.parentNode.insertBefore(host, root.nextSibling);
      else st.appendChild(host);
    }
    return host;
  }
  /* 归档轮只读化：移除会「触发新一轮解读」的控件（AI 解读按钮、快捷问题 chips、开关），
     保留解读正文、追问结果链与追问输入框——在归档轮里继续追问仍沿用本轮旧牌/旧卦，是合理的。
     这样归档轮不会再用旧牌去解读一个新问题（历史对话点 AI 解读触发新解读的怪逻辑）。 */
  /* 只读化：剥掉会触发新一轮解读的控件（AI 按钮/快捷问题/开关）。
     追问条用 .ai-follow-btn，不在清理名单内——归档轮沿用旧盘继续追问是合理的。 */
  function stripArchiveControls(node) {
    var clone = node.cloneNode(true);
    Array.prototype.slice.call(clone.querySelectorAll(".tool-ai, .p-suggest, .p-switch")).forEach(function (c) {
      if (c.parentNode) c.parentNode.removeChild(c);
    });
    return clone.innerHTML;
  }
  /* 从一轮的解读卡里提取可归档的正文（去掉卡壳/控制控件），用于装进归档卡卡体。 */
  function extractReviewBody(node) {
    var body = $(".p-ai-body", node);
    if (!body) return "";
    return stripArchiveControls(body);
  }
  /* 把 container 当前一轮打包成【一张 .p-ai.p-ai-archived 卡】归档。
     结构刻意与「新提问的解读卡」完全同构：卡头=问题（点按折叠/展开），卡体=解读正文。
     彻底摒弃旧的 .round-item-hd + .round-item-bd 双层套壳（卡套卡的嵌套感来源）。
     原子记录门禁：只有 AI 解读卡（.p-ai）存在才算一条记录；纯抽卡/起卦轮直接丢弃。 */
  function archiveRound(container, question, rk) {
    if (!container) return 0;
    var ais = Array.prototype.slice.call(container.querySelectorAll(".p-ai"));
    // 排除追问子卡（在 .ai-follow-slot 内）：只归档顶层解读卡
    ais = ais.filter(function (n) { return !n.closest(".ai-follow"); });
    if (!ais.length) {
      // 无解读卡：清掉本轮的纯结果卡（盘面）后返回 0
      Array.prototype.slice.call(container.children).forEach(function (n) {
        if (n.classList && n.classList.contains("p-result") && n.parentNode) n.parentNode.removeChild(n);
      });
      return 0;
    }
    var main = ais[0];
    var bodyHtml = extractReviewBody(main);
    // 追问链并入归档卡正文，保证回看时能读到完整对话。
    // v127：追问已内联成 .pf-hist-fu（自带「追问：问 + 答」），直接取其 HTML；
    // 兼容存量快照里旧结构 .p-ai（从 .p-ai-body 提取）。
    var slot = $(".ai-follow-slot", main);
    if (slot && slot.children.length) {
      bodyHtml += Array.prototype.slice.call(slot.children).map(function (fu) {
        if (fu.classList && fu.classList.contains("pf-hist-fu")) return fu.innerHTML;
        return '<div class="pf-hist-fu">' + (extractReviewBody(fu) || (fu.textContent || "")) + '</div>';
      }).join("");
    }
    // 盘面摘要并入卡体顶部，避免再套一层结果卡。
    // v126：优先从 Board 对象重新投影（只读、天然无按钮/事件）——盘面是对象，
    // 历史回看读的是解读那一刻冻结的盘面数据，不是从旧 DOM 复制 HTML。
    // 仅当该轮尚未登记 Board（老快照/未接入功能）才回退到 DOM 并清理控件。
    var factHtml = "";
    var roundSess = sessOf(container);
    // 盘面身份未必与轮次身份同键：双人择日/导入八字的 rk 还含双方出生参数，
    // 而 loadDay 登记 Board 时只有日期键。此时 Reading.board 才是该轮真相源，
    // 必须回退到它，不能只查 boards[rk]（曾导致归档卡摘要整段消失）。
    var roundReading = roundSess.find(question, rk);
    if (!roundReading) {
      var rounds = roundSess.all();
      for (var ri = 0; ri < rounds.length; ri++) {
        if (rounds[ri].rk === rk) { roundReading = rounds[ri]; break; }
      }
    }
    // 最可靠的一端是解读卡自身的 hid：全局定位该轮 Reading，直接读取它冻结的 Board。
    var cardHid = Number(main.dataset.hid || 0);
    var located = cardHid ? Core.findReadingById(cardHid) : null;
    var board = Core.findBoard(roundSess.feature, rk) ||
      (located && located.reading && located.reading.board) ||
      (roundReading && roundReading.board) || (main.board || null);
    var projected = boardView(roundSess.feature, board);
    if (projected) {
      factHtml = '<div class="pf-arch-fact">' + projected + '</div>';
    } else {
      var resultCard = container.querySelector(":scope > .p-result");
      if (resultCard) {
        var rc = $(".p-ai-body", resultCard) || resultCard;
        factHtml = '<div class="pf-arch-fact">' + stripArchiveControls(rc) + '</div>';
      }
    }
    var host = archiveHost(container);
    var item = document.createElement("div");
    item.className = "p-ai p-ai-archived";       // 与新提问解读卡同构的单卡
    if (rk) item.dataset.rk = rk;
    item.dataset.archQ = question || "上一轮提问";
    // 归档轮保留追问能力：沿用本轮 hid，追问仍写回同一条历史链（沿用旧盘面）。
    // 用户反馈「历史卡里追问框不见了」——此前只把追问结果文本并入正文，却丢了可交互的追问条。
    var archHid = main.dataset.hid;
    if (archHid) item.dataset.hid = archHid;
    item.innerHTML = '<div class="p-ai-head"><span class="dot"></span>' +
      '<span class="p-ai-title">历史 · ' + esc(question || "上一轮提问") + '</span></div>' +
      '<div class="p-ai-body">' + factHtml + bodyHtml + '</div>';
    host.insertBefore(item, host.firstChild);   // 最新一轮置顶
    if (archHid) attachFollow(item, archHid, followNote(S.feature));
    // v116：对象状态同步归档——DOM 投影归档后，真相源也必须从 current 移到 archived。
    // 用 DOM 上的 hid 校正对象（流式落盘可能晚于归档发生），保证追问挂回同一条历史链。
    var sess = sessOf(container);
    if (sess.current) {
      if (archHid) sess.current.id = Number(archHid) || sess.current.id;
      sess.current.answer = sess.current.answer || $(".p-ai-body", main).textContent;
      sess.archive();
    }
    // 清空本轮结果容器（盘面 + 解读 + 追问槽一次性移除）
    Array.prototype.slice.call(container.children).forEach(function (n) { n.parentNode.removeChild(n); });
    container.dataset.lastQ = "";
    return 1;
  }
  function qboxFor(container) {
    // 紫微提问框选择器由紫微模块的描述符提供；无适配器时退回原硬编码，保持兼容。
    if (Portal.features[S.feature] && typeof Portal.features[S.feature].questionSelector === "function") {
      return Portal.features[S.feature].questionSelector(container);
    }
    if (S.feature === "ziwei") return container.id === "zw-d-ai-out" ? "#zw-dq" : "#zw-q";
    return QBOX_SEL[S.feature] || "#bz-q";
  }
  /* 在本会话已解读的问题里查找「问题文本 q + 确定性结果身份 rk」：先查归档轮 .round-item，再查当前轮 .p-ai。
     rk 为空（模板问题点击、当前尚未起局）时跨所有轮匹配；rk 非空时【严格】只匹配同一结果身份的轮。
     塔罗三张牌/凯尔特十字、梅花不同卦、奇门不同局、黄历不同日期——同问题不同 rk 属于不同轮，不算重复。
     返回 {node, isArchive} 或 null。供模板问题点击与重复解读拦截共用。 */
  function findAnswered(st, q, rk) {
    if (!st || !q) return null;
    // v116：真相源是 ReadingSession 对象——严格按 question + rk 判断，不再扫 DOM 文本。
    // rk 为空时对象只按 question 跨轮匹配（模板定位）。
    // 多 slot 功能（紫微宫位）必须跨槽查，否则已解读问题在另一个槽里找不到。
    var hit = null;
    var sessions = Core.sessionsOf(S.feature);
    for (var si = 0; si < sessions.length; si++) {
      var sess = sessions[si];
      hit = sess.find(q, rk);
      if (hit) break;
    }
    if (!hit) return null;
    // 对象命中后再到 DOM 找到对应视觉节点（供滚动/展开）；DOM 找不到只说明尚未渲染，
    // 不影响「已解读」判断——这正是对象模型带来的健壮性。
    var node = null;
    if (hit.archived) {
      var items = st.querySelectorAll(".round-archive .p-ai-archived");
      for (var i = 0; i < items.length; i++) {
        if (items[i].dataset.archQ === hit.reading.question &&
            (!rk || items[i].dataset.rk === hit.reading.rk)) { node = items[i]; break; }
      }
    } else {
      var ais = st.querySelectorAll(".p-ai:not(.p-ai-archived)");
      for (var j = 0; j < ais.length; j++) {
        if (ais[j].closest(".round-archive") || ais[j].closest(".ai-follow")) continue;
        if (ais[j].dataset.hid && hit.reading.id && Number(ais[j].dataset.hid) === hit.reading.id) {
          node = ais[j]; break;
        }
        if (!hit.reading.id && (!rk || ais[j].dataset.rk === hit.reading.rk)) { node = ais[j]; break; }
      }
    }
    return { node: node, isArchive: hit.archived, reading: hit.reading };
  }
  /* 定位到某次已解读：归档卡展开、滚动到视野，给出提示。
     归档卡是只读回看（不再挂追问框），追问请回到当前轮。 */
  function revealAnswered(hit, msg) {
    if (!hit) return;
    var target = hit.node;
    // 对象可能已解读但输出槽尚未投影/被暂时移走；只回对象状态，不解引用空节点。
    if (!target) return;
    if (hit.isArchive) target.classList.add("p-ai-open");
    else target.classList.remove("p-ai-folded");   // 当前卡若被收起，定位时展开
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    toast(msg || "已定位到这次解读，点卡头可展开回看");
  }
  /* 当前轮的确定性结果身份：结果容器（或当前解读卡）的 data-rk。
     重新起卦/抽牌/排盘后容器 rk 已更新，快捷问题也必须按新的 rk 判断，
     否则「同一问题 + 新卦」会被误认成旧轮、只定位回旧解读。 */
  function currentRoundRk() {
    // v116：从对象读当前盘面身份；DOM dataset 作为兜底（例如对象尚未 begin 的模板定位场景）。
    var sessions = Core.sessionsOf(S.feature);
    for (var si = 0; si < sessions.length; si++) {
      var liveRk = sessions[si].boardRk || "";
      if (liveRk) return liveRk;
    }
    var rk = "";
    var st = stageEl();
    var sel = rootSel();
    var c = sel && st.querySelector(sel);
    rk = c && c.dataset ? (c.dataset.rk || "") : "";
    if (!rk) {
      var ai = st.querySelector(".p-ai:not(.p-ai-archived):not(.ai-follow)[data-rk]");
      rk = ai ? (ai.dataset.rk || "") : "";
    }
    return rk;
  }
  /* 模板/快捷问题点击：先填入输入框；只有「问题文本 + 当前结果身份」都相同才算已解读，
     才定位回看；重新起卦/抽牌/换宫位后同问题视为新问题，只填框等待手动解读。 */
  function pickQuestion(question, inputSel) {
    var q = (question || "").trim();
    var inp = $(inputSel || qboxForDefault());
    if (inp) { inp.value = q; inp.focus(); }
    if (!q) return;
    var hit = findAnswered(stageEl(), q, currentRoundRk());
    if (hit) revealAnswered(hit);
  }
  function qboxForDefault() { return QBOX_SEL[S.feature] || "#bz-q"; }
  /* 某结果容器当前是否有解读在流式输出中（与 streamToUrl 的 busy key 规则一致） */
  function containerBusy(container) {
    if (!container) return false;
    var key = container.id || (container.dataset && container.dataset.bkey);
    return !!(key && S.busyKeys && S.busyKeys[key]);
  }
  /* 新提问前置：并发保护 + 结果身份/问题变化则归档旧轮 + 同一「问题+结果身份」拦截。返回 true 表示可继续解读。
     rk = 本轮确定性结果身份。关键：仅当问题文本【且】结果身份都相同才算重复；换了牌阵/卦象/日期
     即使文字一样也是新一轮，旧轮必须平级归档，不能留在同一容器里造成嵌套。 */
  function prepareNewQuestion(container, question, rk) {
    // 并发保护：本轮解读仍在流式输出时，任何新解读/归档都拦下，避免清空正在写入的容器导致卡死
    if (containerBusy(container)) { toast("当前解读进行中，请等解读完成后再提问"); return false; }
    var oldQ = container.dataset.lastQ || "";
    var oldRk = container.dataset.rk || "";
    // 同一「问题 + 结果身份」才算重复：同问题换了牌阵/卦象/日期属不同轮，不拦截
    var hit = findAnswered(stageEl(), question, rk);
    if (hit) {
      revealAnswered(hit, "这一轮已解读过该问题，已定位到那次对话；换牌阵/换卦/换日期会作为新一轮");
      return false;
    }
    // 问题变了【或】结果身份变了 = 新一轮 → 把上一整轮平级归档（含旧的 rk），绝不再往旧轮里塞
    if ((oldQ && oldQ !== question) || (oldRk && oldRk !== rk)) {
      archiveRound(container, oldQ || "上一轮提问", oldRk);
    }
    container.dataset.lastQ = question;
    container.dataset.rk = rk || "";
    sessOf(container).setBoard(question, rk);   // v116：盘面身份写入对象，供 currentRoundRk 读取
    return true;
  }
  /* ================= AI 流式解读（共用） ================= */
  /* 从 deduce URL 反推 feature：全功能统一 /api/<feat>/deduce（含紫微） */
  function featureOfUrl(url) {
    var m = /\/api\/([a-z_]+)\/deduce/.exec(url);
    return m ? m[1] : "ziwei";
  }
  /* 对话导入用户信息：按注册表 arity 造 Person 快照。
     本人来自登录档案 S.profile / S.profileBirth；对方信息由双人功能在发起解读前
     调用 setPartner() 写入临时槽（见下）。追究其来源统一收口于此，功能代码不各自拼。 */
  var _partnerDraft = null;
  function setPartner(person) { _partnerDraft = person; }
  function currentPersons(feature) {
    var d = Core.def(feature);
    if (!d || !d.needsBirth || !S.profile) return [];
    var self = new Core.Person({
      role: "self", name: S.profile.name || "", profileId: S.profile.id || 0,
      birth: S.profileBirth || null
    });
    var persons = [self];
    if (d.arity === 2) {
      var mate = _partnerDraft ? Core.Person.fromJSON(_partnerDraft) : new Core.Person({ role: "partner" });
      persons.push(mate);
    }
    return persons;
  }
  function streamAI(feature, query, question, container, rk) {
    if (!prepareNewQuestion(container, question, rk)) return;
    // v126：解读发起时把「最近排出的盘面」绑定到本轮 rk（rk 含提问后才确定的 scope，
    // 如八字大运/流年）。盘面数据已在 calc 时存进 Board，这里只补索引键；
    // 追问/归档凭 rk 从对象仓库取回同一张盘，不依赖 DOM。
    var sess = sessOf(container, feature);
    sess.bindBoardToRound(rk);
    streamToUrl("/api/" + feature + "/deduce?" + query, "AI 解读", question, container, false, rk);
  }
  /* 通用 SSE 流式渲染：解读 / 历史追问共用 */
  function streamToUrl(url, tag, question, container, noRefresh, rk, onDone) {
    // AI 解读与追问一律要求登录（后端也要鉴权，这里先拦一层给出明确引导）
    if (typeof Portal.hooks.requireLogin !== "function") throw new Error("Portal.hooks.requireLogin 未注册：无法发起解读");
    if (Portal.hooks.requireLogin()) return;
    // busy 按容器隔离：一个功能在解读，不影响切到别的功能发起新解读（后台并行）
    var bkey = container.id || (container.dataset && container.dataset.bkey) || ("c" + Math.random());
    if (!container.id && container.dataset) container.dataset.bkey = bkey;
    if (!S.busyKeys) S.busyKeys = {};
    if (S.busyKeys[bkey]) { toast("此处解读进行中，请稍候"); return; }
    S.busyKeys[bkey] = true;
    var streamTicket = requestGate.begin("stream:" + bkey, container);
    function streamCurrent() { return requestGate.isCurrent(streamTicket); }
    var holderId = "ai-" + Date.now();
    // 新提问的旧轮归档已在 streamAI / 抽牌流程里完成（整轮移出结果容器）。
    // v127：追问不再渲染成独立 .p-ai 卡（带卡头/展开按钮的一条条），而是内联段落
    // （「问+答」连续铺在解读卡正文里，与个人中心历史详情同构）——取消追问卡壳与展开。
    var isNewQuestion = tag === "AI 解读";
    var isFollow = tag === "追问";
    var headLabel = isNewQuestion ? "新提问" : esc(tag);
    var html = isFollow
      ? '<div class="pf-hist-fu" id="' + holderId + '"><p class="pf-fu-q"><b>追问：</b>' + esc(question) + '</p>' +
        '<div class="pf-fu-body"><span class="p-cursor"></span></div></div>'
      : '<div class="p-ai" id="' + holderId + '"' + (rk ? ' data-rk="' + esc(rk) + '"' : '') + '><div class="p-ai-head"><span class="dot"></span>' +
        '<span class="p-ai-title">' + headLabel + ' · ' + esc(question) + '</span></div>' +
        '<div class="p-ai-body"><span class="p-cursor"></span></div></div>';
    if (isNewQuestion) {
      // 失败卡不进入历史、不占轮次；同轮重试时先移除其视觉占位。
      Array.prototype.slice.call(container.querySelectorAll(".p-ai.p-ai-failed"))
        .forEach(function (node) { if (node.parentNode) node.parentNode.removeChild(node); });
      // 解读卡一律排在【提问框下方】：先提问、再解读，符合阅读顺序。
      // 六爻/奇门的提问框(.bz-ask)与盘面(.p-result)同在结果容器内，若插到盘面之后会
      // 落在提问框上方（截图反馈的问题）；故优先插到提问框之后。
      // 塔罗/梅花提问框在表单区、容器内只有盘面卡 → 插到盘面之后；
      // 八字/紫微/占星/合婚的 AI 输出是独立空容器 → 插到容器内即可。
      var askCard = container.querySelector(":scope > .bz-ask, :scope > .zw-ask");
      if (askCard) askCard.insertAdjacentHTML("afterend", html);
      else {
        var resultCard = container.querySelector(":scope > .p-result");
        if (resultCard) resultCard.insertAdjacentHTML("afterend", html);
        else container.insertAdjacentHTML("afterbegin", html);
      }
    } else container.insertAdjacentHTML("beforeend", html);
    var holder = $("#" + holderId);
    var body = $(".pf-fu-body", holder) || $(".p-ai-body", holder);
    // 点击 AI 解读后立即滚到解读框，避免停留在结果上方
    $("#" + holderId).scrollIntoView({ behavior: "smooth", block: "nearest" });
    // serverCompleted 是真实完成门闩，reader Done/[DONE] 只有传输结束语义。
    var full = "", buf = "", hid = 0, reader = null;
    var serverCompleted = false, terminal = false;
    // v116：对象联动。新解读=创建 Reading（带参与人快照）；追问=定位所属 Reading。
    // 参与人快照从当前登录档案构造，解读一旦开始即冻结，追问沿用同一份。
    var sess = sessOf(container);
    var reading = null, sourceFeature = "";
    if (isNewQuestion) {
      reading = sess.begin(question, rk, currentPersons(featureOfUrl(url)));
    } else {
      var m = /[?&]id=([^&]+)/.exec(url);
      var rootId = m ? Number(decodeURIComponent(m[1])) : 0;
      // 个人中心历史详情卡的追问：会话属于原功能（不是 profile），必须全局按 hid 找，
      // 否则回答只写进 DOM、Reading 对象丢追问链——「画面在、对象丢」。
      var located = Core.findReadingById(rootId);
      if (located) {
        reading = located.reading;
        sourceFeature = located.feature;
      } else {
        reading = sess.findById(rootId) || sess.current;
        sourceFeature = sess.feature;
      }
    }

    function failStream(message) {
      if (terminal || !streamCurrent()) return false;
      terminal = true;
      S.busyKeys[bkey] = false;
      var card = $("#" + holderId);
      if (card) card.classList.add("p-ai-failed");
      // 已生成的 partial 可见但显式标失败；错误绝不拼进 Reading.answer。
      body.insertAdjacentHTML("beforeend", '<div class="p-err">解读失败：' +
        esc(message || "解读流未完整结束，请重试") + '</div>');
      if (isNewQuestion && reading) sess.abort(reading);
      if (reader) reader.cancel().catch(function (e) { warn("停止失败解读流", e); });
      if (onDone) onDone(false);
      return false;
    }

    fetch(url)
      .then(function (resp) {
        if (!streamCurrent()) return;
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        // 错误路径后端返回 JSON（非 SSE）：直接在卡内显示明确原因，不留空白卡
        var ct = resp.headers.get("content-type") || "";
        if (ct.indexOf("event-stream") < 0) {
          return resp.json().then(function (o) {
            throw new Error((o && o.error) || "解读失败，请稍后重试");
          });
        }
        reader = resp.body.getReader();
        var decoder = new TextDecoder();
        function pump() {
          return reader.read().then(function (res) {
            if (!streamCurrent()) {
              reader.cancel().catch(function (e) { warn("结束过期解读流", e); });
              return;
            }
            if (terminal) return;
            if (res.done) { finish(); return; }
            buf += decoder.decode(res.value, { stream: true });
            var lines = buf.split("\n\n"); buf = lines.pop();
            lines.forEach(function (line) {
              if (terminal || !streamCurrent() || line.indexOf("data:")) return;
              var data = line.slice(5).trim();
              if (data === "[DONE]") return;
              try {
                var o = JSON.parse(data);
                if (o.error) { failStream(o.error); return; }
                if (o.completed === false) {
                  failStream("解读未完整结束，请重试");
                  return;
                }
                if (o.completed === true && o.status === "completed") serverCompleted = true;
                if (o.cached) { full = ""; }
                if (o.delta) { full += o.delta; render(); }
                if (o.hid) { hid = o.hid; }
              } catch (e) { warn("跳过一条非 JSON 的 SSE 增量", e); }
            });
            if (terminal) return;
            return pump();
          });
        }
        return pump();
      })
      .catch(function (e) {
        failStream(e && e.message ? e.message : "network error");
      });
    function render() {
      if (terminal || !streamCurrent()) return;
      try { body.innerHTML = SafeMarkdown.render(full) + '<span class="p-cursor"></span>'; }
      catch (e) { body.innerHTML = esc(full) + '<span class="p-cursor"></span>'; }
      body.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    function finish() {
      if (terminal || !streamCurrent()) return false;
      if (!serverCompleted) {
        failStream("解读流未完整结束，请重试");
        return;
      }
      terminal = true;
      S.busyKeys[bkey] = false;
      try { body.innerHTML = SafeMarkdown.render(full); }
      catch (e) { body.innerHTML = esc(full); }
      // 免责声明由后端在正文之后统一附加并计入落盘，前端不再重复追加（避免一次解读出现多条声明）。
      // 用 .done 作为「流结束」信号，供测试与追问定位。
      var card = $("#" + holderId);
      if (card) card.classList.add("done");
      // v116：流结束把结果写回对象——对象才是真相源，DOM 只是投影。
      if (reading && !isFollow) sess.finish(hid || reading.id, full);
      if (reading && isFollow) reading.addFollowup(question, full, hid);
      // 每一处【首轮解读】都支持「继续追问」：有 hid（登录且已落盘）时在卡底挂追问条。
      // 追问结果卡（tag=追问）不再挂新追问框——追问链沿用触发它的那条追问条继续输入，
      // 避免每追问一次就多堆叠一个追问框（用户反馈「追问后仍有追问框」）。
      if (hid && tag !== "追问") attachFollow(card, hid, followNote(S.feature));
      if (!noRefresh && S.feature === "profile") Portal.hooks.onReadingPersisted();
      // 解读/追问稳定后存会话快照：reload 后仍能恢复本会话提问。
      // 历史追问写回的是原功能会话，快照也要存到原功能键，否则刷新后追问丢失。
      // 快照必须按 Reading 所属功能存：双人择日舞台的 S.feature 是 huangli，
      // 但对象/历史属于 huangli_pair，否则刷新后对象恢复不到正确会话。
      Portal.hooks.saveStageSnap(isNewQuestion ? featureOfUrl(url) : (sourceFeature || S.feature));
      if (isFollow && sourceFeature && sourceFeature !== S.feature) Portal.hooks.saveStageSnap(sourceFeature);
      if (onDone) onDone(true);
    }
  }

  /* 追问备注：文案由 reading-core 注册表统一维护（单一来源），此处只做转发。 */
  function followNote(feature) { return Core.followNote(feature); }

  /* AI 解读卡通用追问条：复用 /api/history/followup，沿用本次盘面事实，可无限多轮。
     card 为 .p-ai 节点，hid 为该解读落盘后的历史 id。追问结果由 streamToUrl 渲染进
     追问条内的子容器，子结果卡再挂新的追问条，形成连续对话。 */
  function attachFollow(card, hid, noteText) {
    if (!card || !hid) return;
    card.dataset.hid = String(hid);   // 供会话快照恢复后重绑
    var old = $(".ai-follow", card);
    if (old) old.remove();
    // 追问结果槽（slot）与追问输入栏（wrap）分离：slot 在输入栏上方，
    // 每次追问结果追加进 slot，输入栏永远留在所有追问结果的最下方——
    // 用户要的是「追问栏一直在问题下方，包括追问后的追问」。
    var slot = $(".ai-follow-slot", card);
    if (!slot) {
      slot = document.createElement("div");
      slot.className = "ai-follow-slot";
      card.appendChild(slot);
    }
    var wrap = document.createElement("div");
    wrap.className = "ai-follow";
    // 追问提示放在追问条内部、输入框上方，作为追问区域的说明。
    wrap.innerHTML = (noteText ? '<p class="p-note pf-follow-note">' + esc(noteText) + '</p>' : '') +
      '<div class="ai-follow-row">' +
        '<input class="ti" placeholder="就这次解读继续追问…" />' +
        '<button class="ai-follow-btn" type="button">追问</button></div>';
    // 输入栏紧跟 slot 之后（而非把 slot 塞进输入栏内部）
    if (slot.parentNode === card) card.insertBefore(wrap, slot.nextSibling);
    else card.appendChild(wrap);
    bindFollowBar(card);
  }
  /* 把一张解读卡的追问框绑定到它的 hid（可重复调用，供会话快照恢复后重绑）。
     用 onclick 覆盖式赋值，避免重复绑定叠加。 */
  function bindFollowBar(card) {
    var wrap = $(".ai-follow", card);
    if (!wrap || card.dataset.bound === "1") return;
    var hid = card.dataset.hid;
    if (!hid) return;
    card.dataset.bound = "1";
    var inp = $("input", wrap), btn = $(".ai-follow-btn", wrap);
    function ask() {
      var q = inp.value.trim();
      if (!q) { toast("请输入追问内容"); inp.focus(); return; }
      if (btn.disabled) { toast("追问进行中，请稍候"); return; }
      btn.disabled = true; inp.value = "";
      var slot = $(".ai-follow-slot", card);
      if (typeof Portal.hooks.profileAuth !== "function") throw new Error("Portal.hooks.profileAuth 未注册：无法发起追问");
      var url = "/api/history/followup?" + Portal.hooks.profileAuth() + "&id=" + hid + "&q=" + encodeURIComponent(q);
      streamToUrl(url, "追问", q, slot, true);
      setTimeout(function () { btn.disabled = false; }, 1200);
    }
    btn.onclick = ask;
    inp.onkeydown = function (e) { if (e.key === "Enter") { e.preventDefault(); ask(); } };
  }
  /* 会话快照恢复后：重新绑定所有带 data-hid 的解读卡追问框 */
  function rebindFollows(root) {
    var scope = root || document;
    // v127：存量快照里的追问曾是可折叠 .p-ai 卡，清掉折叠类让「问+答」常开内联呈现。
    $$(".ai-follow-slot > .p-ai.p-ai-folded", scope).forEach(function (c) { c.classList.remove("p-ai-folded"); });
    $$(".p-ai[data-hid]", scope).forEach(function (card) { bindFollowBar(card); });
  }

  Portal.reading = {
    sessOf: sessOf,
    archiveBeforeRepaint: archiveBeforeRepaint,
    rootSelector: rootSel,
    qboxSelector: qboxSel,
    ROOT_SEL: ROOT_SEL,
    QBOX_SEL: QBOX_SEL,
    archiveRound: archiveRound,
    qboxFor: qboxFor,
    findAnswered: findAnswered,
    revealAnswered: revealAnswered,
    currentRoundRk: currentRoundRk,
    pickQuestion: pickQuestion,
    qboxForDefault: qboxForDefault,
    containerBusy: containerBusy,
    prepareNewQuestion: prepareNewQuestion,
    featureOfUrl: featureOfUrl,
    setPartner: setPartner,
    currentPersons: currentPersons,
    streamAI: streamAI,
    streamToUrl: streamToUrl,
    followNote: followNote,
    attachFollow: attachFollow,
    bindFollowBar: bindFollowBar,
    rebindFollows: rebindFollows
  };
})();
