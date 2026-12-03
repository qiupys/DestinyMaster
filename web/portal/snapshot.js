/* 共享会话快照：调用方通过 Portal.snapshot 使用唯一保存/恢复实现。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui ||
      !Portal.stage || !Portal.reading || !Portal.hooks) {
    throw new Error("portal 基础模块未加载完整：snapshot.js 无法初始化");
  }
  if (Portal.snapshot) throw new Error("portal/snapshot.js 重复加载");
  var Core = Portal.core, S = Portal.state;
  var requestGate = Portal.gate;
  var $ = Portal.ui.$, warn = Portal.ui.warn;

  /* ---------- 功能页会话快照（reload/重建后保留本会话提问） ----------
     把每个功能的结果区 + 归档区 HTML 存进 sessionStorage。命盘类盘面本就有 chart 缓存，
     但解读卡/追问链此前只活在内存 stage，reload 即丢。快照让它们跨 reload 存活，
     等价于「切回功能页提问还在」。按 uid 隔离，退出登录清除。 */
  var SNAP_PREFIX = "zs-snap-";
  function snapKey(feat) { return SNAP_PREFIX + feat + "-" + (S.profile ? S.profile.id : "anon"); }
  function saveStageSnap(feat) {
    if (!S.profile) return;
    // 双人择日的对象属于 huangli_pair，但舞台仍是共用的 huangli。
    var st = S.stageCache[feat] || (feat === "huangli_pair" ? S.stageCache["huangli"] : null);
    if (!st) return;
    var rootSel = Portal.reading.ROOT_SEL[feat];
    var root = rootSel ? $(rootSel, st) : null;
    var arc = $(".round-archive", st);
    if (!root && !arc) return;
    try {
      // v123：各输出槽单独存一份。紫微命格槽(#zw-ai-out)与宫位槽(#zw-d-ai-out)互斥，
      // 只读当前视图的 rootHtml 会丢掉另一槽的解读卡；缓存里保留暂未挂回的节点。
      var outHtml = Portal.stage.outputSnapshot(feat, st);
      sessionStorage.setItem(snapKey(feat), JSON.stringify({
        // v127：会话边界=本次打开页面。epoch 是内存随机值，刷新即变；
        // 恢复时 epoch 不符的快照一律丢弃，杜绝上次打开的对话串进当前功能页。
        pageEpoch: S.pageEpoch,
        profileToken: S.profile && S.profile.token ? S.profile.token : "",
        // v116：解读状态以对象为真相源（含轮次/归档/追问链）；DOM 仅作视觉投影。
        core: Core.serializeFeature(feat),
        rootHtml: root ? root.innerHTML : null,
        rootId: root ? root.id : null,
        outHtml: outHtml,
        // 紫微视图状态（选中宫位/视图/年份）：盘面是动态渲染的，快照必须记录身份，
        // 否则刷新后回到默认盘面，宫位槽的解读卡虽有对象却无处投影。
        zwState: feat === "ziwei" && S.zw ? { view: S.zw.view, sel: S.zw.sel, year: S.zw.year } : null,
        arcHtml: arc ? arc.innerHTML : null,
        formHidden: (function () {
          var fc = $(".tool-card[id$='-form-card']", st);
          return fc ? fc.style.display === "none" : false;
        })()
      }));
    } catch (e) { warn("保存舞台快照失败（不影响使用）", e); }
  }
  function restoreStageSnap(feat, stageFeat) {
    if (!S.profile) return;
    var raw;
    try { raw = sessionStorage.getItem(snapKey(feat)); } catch (e) { warn("读取舞台快照失败", e); }
    if (!raw) return;
    var snap;
    try { snap = JSON.parse(raw); } catch (e) { return; }
    // v127：会话边界=本次打开页面。epoch 对不上（刷新/重开标签页）或登录态变了（换号），
    // 就是上一次会话的残留——直接丢弃，不恢复任何对话/归档。这是「不要把历史对话
    // 展示在当前功能下」的架构保证：只有本次打开页面内产生的对话才会被恢复。
    var tokenNow = S.profile && S.profile.token ? S.profile.token : "";
    if (snap.pageEpoch !== S.pageEpoch || snap.profileToken !== tokenNow) {
      try { sessionStorage.removeItem(snapKey(feat)); } catch (e2) { warn("清除过期快照失败", e2); }
      return;
    }
    var st = S.stageCache[stageFeat || feat];
    if (!st || st.dataset.snapRestored === "1") return;
    var snapshotTicket = requestGate.begin("snapshot:" + feat, st);
    // 命盘类排盘是异步的（拉档案/算盘后 innerHTML 重建结果区）。等结果卡出现再恢复快照，
    // 否则会被随后落地的排盘覆盖。最多等 ~2s；纯占卜类结果区同步生成，立即可恢复。
    var rootSel = snap.rootId ? "#" + snap.rootId : (Portal.reading.ROOT_SEL[feat] || null);
    var tries = 0;
    function attempt() {
      if (!requestGate.isCurrent(snapshotTicket) || !st.isConnected) return;  // 换号/销毁后停止恢复
      if (st.dataset.snapRestored === "1") return;  // 已被别处恢复
      var root = rootSel ? $(rootSel, st) : null;
      // 结果区还没排盘且是命盘类 → 再等。紫微盘面没有 .p-result，
      // 此前只认它导致紫微快照每次都要空等 2s、甚至被随后重绘覆盖（刷新丢对话）。
      var ready = root && (root.querySelector(".p-result") ||
        root.querySelector("#zw-plate") || root.querySelector(".zw-pattern"));
      if (root && !ready && tries < 20 && ["bazi","astrology","ziwei"].indexOf(feat) >= 0) {
        tries++; setTimeout(attempt, 100); return;
      }
      var restored = false;
      // 对象先恢复，紫微再按快照的视图状态重绘盘面（事件随渲染重新绑定），
      // 最后回填解读槽——顺序反了会被 preserveOutputs 刷掉。
      Core.restoreFeature(snap.core || {});
      if (feat === "ziwei" && snap.zwState) {
        if (Portal.features[feat] && typeof Portal.features[feat].restoreSnapshot === "function") {
          restored = Portal.features[feat].restoreSnapshot(snap.zwState) || restored;
        }
      }
      if (feat === "ziwei" && root) {
        // v123：紫微盘面是动态渲染且 tab / 宫位 onclick 绑在节点上，绝不能用旧
        // innerHTML 整体覆盖（刷新后整盘点不动、像锁死在财帛宫）。只回填解读输出槽：
        // 当前视图没有的槽暂存，切到对应视图时由 preserveOutputs 挂回。
        var tmp = document.createElement("div");
        if (snap.rootHtml != null) tmp.innerHTML = snap.rootHtml;
        Core.outsOf(feat).forEach(function (sel) {
          var html = snap.outHtml && snap.outHtml[sel];
          var src = null;
          if (html != null) {
            src = document.createElement("div");
            src.innerHTML = html;
          } else {
            // 兼容 v122 及更早的快照（没有 outHtml 字段）：从 rootHtml 里挖。
            var id = sel.replace(/^#/, "");
            src = tmp.querySelector(sel) || tmp.querySelector("#" + id);
          }
          if (!src) return;
          restored = Portal.stage.restoreOutput(feat, sel, src, root) || restored;
        });
      } else if (snap.rootHtml != null && root) {
        // 其他功能结果区是静态 HTML，快照整块回填即可（盘面本身不重绘）。
        root.innerHTML = snap.rootHtml; restored = true;
      }
      if (snap.arcHtml != null) {
        var arc = $(".round-archive", st);
        if (!arc) { arc = document.createElement("div"); arc.className = "round-archive"; st.appendChild(arc); }
        arc.innerHTML = snap.arcHtml; restored = true;
        // v125：存量快照（v123 及之前）的归档卡里嵌着旧结构的 AI 按钮，
        // 恢复后统一只读化——历史回看不该留下触发新一轮解读的入口。
        Array.prototype.slice.call(arc.querySelectorAll(".p-ai-archived .tool-ai, .p-ai-archived .p-suggest, .p-ai-archived .p-switch"))
          .forEach(function (c) { if (c.parentNode) c.parentNode.removeChild(c); });
      }
      if (snap.formHidden) {
        var fc = $(".tool-card[id$='-form-card']", st);
        if (fc) fc.style.display = "none";
      }
      if (restored) {
        // 对象状态与 DOM 投影同步恢复：追问/去重判断从对象读，必须与画面一致。
        st.dataset.snapRestored = "1";
        Portal.reading.rebindFollows(st);
      }
    }
    setTimeout(attempt, 0);
  }
  /* v136：舞台已标 ready 但解读投影丢失时的极端竞态自愈（异常重绘/节点被移走）。
     只从有效快照回填输出槽与归档区，绝不重绘盘面、不碰提问框——
     v135 曾无条件复用 restoreStageSnap 重绘紫微，反而弄丢宫位提问框。
     对象先于 DOM：对象为空说明发生会话边界（刷新/退出），此时绝不允许恢复。 */
  function restoreOutputsOnly(featName, stage) {
    if (!S.profile || !stage) return false;
    var raw;
    try { raw = sessionStorage.getItem(snapKey(featName)); } catch (e) { return false; }
    if (!raw) return false;
    var snap;
    try { snap = JSON.parse(raw); } catch (e) { return false; }
    var tokenNow = S.profile.token || "";
    if (snap.pageEpoch !== S.pageEpoch || snap.profileToken !== tokenNow) return false;
    var restored = false;
    if (snap.arcHtml != null) {
      var arc = $(".round-archive", stage);
      if (!arc) { arc = document.createElement("div"); arc.className = "round-archive"; stage.appendChild(arc); }
      arc.innerHTML = snap.arcHtml;
      Array.prototype.slice.call(arc.querySelectorAll(
        ".p-ai-archived .tool-ai, .p-ai-archived .p-suggest, .p-ai-archived .p-switch"))
        .forEach(function (c) { if (c.parentNode) c.parentNode.removeChild(c); });
      restored = true;
    }
    var tmp = document.createElement("div");
    if (snap.rootHtml != null) tmp.innerHTML = snap.rootHtml;
    Core.outsOf(featName).forEach(function (sel) {
      var html = snap.outHtml && snap.outHtml[sel];
      var src = null;
      if (html != null) {
        src = document.createElement("div");
        src.innerHTML = html;
      } else {
        var id = sel.replace(/^#/, "");
        src = tmp.querySelector(sel) || tmp.querySelector("#" + id);
      }
      if (!src) return;
      restored = Portal.stage.restoreOutput(featName, sel, src, stage) || restored;
    });
    if (restored) Portal.reading.rebindFollows(stage);
    return restored;
  }
  function clearAllSnaps() {
    try {
      Object.keys(sessionStorage).forEach(function (k) {
        if (k && k.indexOf(SNAP_PREFIX) === 0) sessionStorage.removeItem(k);
      });
    } catch (e) { warn("清理舞台快照失败", e); }
  }
  Portal.snapshot = {
    save: saveStageSnap, restore: restoreStageSnap,
    restoreOutputs: restoreOutputsOnly, clearAll: clearAllSnaps
  };
  Portal.hooks.saveStageSnap = Portal.snapshot.save;
})();
