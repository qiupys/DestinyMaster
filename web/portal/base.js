/* portal 装配基座：共享状态、请求门闩、DOM 工具与功能注册容器。
 * 所有脚本保持 classic script；此文件必须先于其它 portal 模块加载。 */
(function () {
  "use strict";
  if (window.Portal && window.Portal.state) throw new Error("portal/base.js 重复加载");
  var Core = window.ReadingCore;
  if (!Core) throw new Error("reading-core.js 未加载：请先检查 index.html 脚本顺序");
  if (!window.RequestGate) throw new Error("request-gate.js 未加载：请先检查 index.html 脚本顺序");

  // v116：一次 AI 解读 = 一个 Reading 对象；DOM 只是它的投影。
  var S = {
    feature: "home",
    profile: null,       // {id, token, name}
    busy: false,
    stageCache: {},      // feature -> 持久 DOM 容器；切页只隐藏/显示，不销毁
    pageEpoch: "",       // 本次打开页面（内存随机值，不持久化）：同一 SPA 切功能页不变，刷新即新
  };
  // v127：刷新即新会话，旧快照的 epoch 对不上即失效。
  try { S.pageEpoch = String(Date.now()) + "-" + Math.random().toString(36).slice(2); }
  catch (e) { S.pageEpoch = String(Math.random()); }

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  // 静默失败留痕：降级场景至少进 console，关键操作给用户提示。
  function warn(tag, e) { if (window.console && console.warn) console.warn("[命理馆] " + tag, e || ""); }
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c];
  }); };
  function toast(msg) {
    var t = $("#p-toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 2200);
  }

  var Portal = window.Portal || {};
  Portal.core = Core;
  Portal.state = S;
  Portal.gate = new window.RequestGate();
  Portal.ui = { $: $, $$: $$, esc: esc, warn: warn, toast: toast };
  Portal.features = Object.create(null); // P4 起功能只注册渲染器，不接管共享解读状态。
  Portal.hooks = Portal.hooks || {};
  window.Portal = Portal;
})();
