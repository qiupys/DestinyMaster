/* 页面舞台与同盘重绘保活：DOM 节点身份、事件绑定和正在流式写入的引用唯一所有者。 */
(function () {
  "use strict";
  var Portal = window.Portal;
  if (!Portal || !Portal.core || !Portal.state || !Portal.gate || !Portal.ui) {
    throw new Error("portal/base.js 未加载：stage.js 无法初始化");
  }
  if (Portal.stage) throw new Error("portal/stage.js 重复加载");
  var Core = Portal.core, S = Portal.state;
  var requestGate = Portal.gate;
  var $ = Portal.ui.$;
  var OUT_CACHE = {}; // 唯一输出节点仓库；快照只经下述窄接口读写，不持有字典。

  /* 重绘保护（全功能共用，禁止再给单个功能写 xxxKeepOutputs）。
   * 盘面身份不变的重绘必须把 AI 输出容器原样挂回；
   * 不在新视图的旧节点仍 append 回容器保活，不能悬空正在写入的 body。 */
  function preserveOutputs(container, paint, feature) {
    var f = feature || S.feature;
    if (!OUT_CACHE[f]) OUT_CACHE[f] = {};
    var sels = Core.outsOf(f);
    sels.forEach(function (sel) {
      var el = $(sel);
      if (el) OUT_CACHE[f][sel] = el;
    });
    paint();
    sels.forEach(function (sel) {
      var fresh = $(sel), old = OUT_CACHE[f][sel];
      if (!fresh) {
        // appendChild 对已挂载节点会自动移动，不要加 parentNode 守卫。
        if (old && container && old.parentNode !== container) container.appendChild(old);
        return;
      }
      if (old && old !== fresh) {
        if (fresh.parentNode) fresh.parentNode.replaceChild(old, fresh);
      } else OUT_CACHE[f][sel] = fresh;
    });
  }
  function clearOutCache(feature) { delete OUT_CACHE[feature || S.feature]; }
  function clearAllOutCache() { Object.keys(OUT_CACHE).forEach(function (key) { delete OUT_CACHE[key]; }); }

  // 每个功能持有自己的舞台容器；切到别的功能时只隐藏，AI 流可继续写原容器。
  function stageEl() {
    var f = S.feature;
    var el = S.stageCache[f];
    if (!el) {
      el = document.createElement("div");
      el.className = "p-wrap";
      el.id = "p-stage-" + f;
      el.dataset.feature = f;
      $("#p-content").appendChild(el);
      S.stageCache[f] = el;
    }
    return el;
  }
  function dropStages() {
    Object.keys(S.stageCache).forEach(function (k) {
      var el = S.stageCache[k];
      requestGate.invalidateOwner(el);
      if (el && el.parentNode) el.parentNode.removeChild(el);
      delete S.stageCache[k];
    });
    S.busyKeys = {};
  }

  function getOutput(featureName, selector, stage) {
    return $(selector, stage) || (OUT_CACHE[featureName] && OUT_CACHE[featureName][selector]) || null;
  }
  function outputSnapshot(featureName, stage) {
    var outHtml = {};
    Core.outsOf(featureName).forEach(function (selector) {
      var el = getOutput(featureName, selector, stage);
      if (el) outHtml[selector] = el.innerHTML;
    });
    return outHtml;
  }
  function restoreOutput(featureName, selector, source, root) {
    if (!source) return false;
    if (!OUT_CACHE[featureName]) OUT_CACHE[featureName] = {};
    var destination = $(selector, root);
    if (destination) {
      destination.innerHTML = source.innerHTML;
      OUT_CACHE[featureName][selector] = destination;
    } else {
      // 新视图没有的槽先保留节点，之后 preserveOutputs 负责原位挂回。
      OUT_CACHE[featureName][selector] = source;
    }
    return true;
  }

  Portal.stage = {
    el: stageEl,
    drop: dropStages,
    preserveStreams: preserveOutputs,
    clearOutCache: clearOutCache,
    clearAllOutCache: clearAllOutCache,
    outputSnapshot: outputSnapshot,
    restoreOutput: restoreOutput
  };
})();
